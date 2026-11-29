import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, realpathSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { devCopyFolder } from '../launch/dev-copy.ts';
import { iso, many, one } from '../roster/db.ts';

/** The pass runs at most this often (its own last-run time, kept in the roster). */
export const CLEANUP_INTERVAL_MS = 60 * 60 * 1000;
/** A developer must have been stopped at least this long before its copy may go. */
export const CLEANUP_MIN_STOPPED_MS = 60 * 60 * 1000;

export interface CleanupDecision {
  project: string;
  copy: string;
  branch: string | null;
  action: 'removed' | 'kept' | 'would-remove';
  reason: string;
}

export interface CleanupReport {
  ran: boolean;
  decisions: CleanupDecision[];
  /** One line per decision, for the monitor's result notes. */
  notes: string[];
}

export interface CleanupOptions {
  now?: Date;
  /** List the decisions without removing anything (and without using up the hourly slot). */
  dryRun?: boolean;
  /** Ignore the once-an-hour throttle (tests, dry runs). */
  force?: boolean;
}

const CLEANUP_SCHEMA = `
CREATE TABLE IF NOT EXISTS cleanup_log (
  id INTEGER PRIMARY KEY,
  at TEXT NOT NULL,
  project TEXT NOT NULL,
  copy TEXT NOT NULL,
  action TEXT NOT NULL,
  reason TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS cleanup_state (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  last_run_at TEXT NOT NULL
);`;

/** Read-only git for decisions; any failure to even start git is an error the caller turns into "keep". */
function git(cwd: string, args: string[]): { code: number; out: string } {
  const result = spawnSync('git', args, { cwd, encoding: 'utf8', windowsHide: true });
  if (result.error !== undefined) throw new Error(`Could not run git: ${result.error.message}`);
  return { code: result.status ?? 1, out: `${result.stdout}`.trim() };
}

function sameFolder(a: string, b: string): boolean {
  const norm = (p: string): string => resolve(p).replace(/[\\/]+$/, '').toLowerCase();
  return norm(a) === norm(b);
}

function insideFolder(inner: string, outer: string): boolean {
  const norm = (p: string): string => resolve(p).replace(/[\\/]+$/, '').toLowerCase();
  const i = norm(inner);
  const o = norm(outer);
  return i === o || i.startsWith(`${o}\\`) || i.startsWith(`${o}/`);
}

interface SessionRow {
  id: number;
  state: string;
  folder: string | null;
  last_checkin_at: string | null;
  created_at: string;
  branch: string | null;
}

/** Why this copy must stay, or null when every check passes. Throws only for "could not run git" (the caller keeps it). */
function keepReason(db: DatabaseSync, projectFolder: string, name: string, copy: string, branch: string, now: Date): string | null {
  const sessions = many<SessionRow>(
    db
      .prepare(
        `SELECT s.id, s.state, s.folder, s.last_checkin_at, s.created_at, w.branch AS branch
         FROM sessions s LEFT JOIN workstreams w ON w.id = s.workstream_id WHERE s.name = ?`,
      )
      .all(name),
  );
  // 1. Stopped (or unknown) for 60+ minutes, and no running session sits in this copy.
  const running = many<{ id: number; name: string | null; folder: string | null }>(
    db.prepare("SELECT id, name, folder FROM sessions WHERE state = 'running'").all(),
  );
  const occupant = running.find((r) => r.name === name || (r.folder !== null && r.folder !== '' && insideFolder(r.folder, copy)));
  if (occupant !== undefined) return `session #${occupant.id} is running in it`;
  let lastSeen = 0;
  for (const s of sessions) {
    const t = Date.parse(s.last_checkin_at ?? s.created_at);
    if (Number.isNaN(t)) return `session #${s.id} has no readable last-seen time`;
    lastSeen = Math.max(lastSeen, t);
  }
  if (sessions.length > 0 && now.getTime() - lastSeen < CLEANUP_MIN_STOPPED_MS) {
    return `stopped only ${Math.max(0, Math.round((now.getTime() - lastSeen) / 60000))} min ago (needs 60)`;
  }
  // 2. The copy really is its own git copy, on its own branch, with nothing uncommitted or untracked.
  const top = git(copy, ['rev-parse', '--show-toplevel']);
  if (top.code !== 0) return 'git could not read the copy';
  let topReal: string;
  let copyReal: string;
  try {
    topReal = realpathSync(top.out);
    copyReal = realpathSync(copy);
  } catch {
    return 'could not resolve the copy folder';
  }
  if (!sameFolder(topReal, copyReal)) return 'folder is not its own git copy';
  const head = git(copy, ['rev-parse', '--abbrev-ref', 'HEAD']);
  if (head.code !== 0 || head.out !== branch) return `copy is not on ${branch} (on ${head.out || 'unknown'})`;
  const status = git(copy, ['status', '--porcelain']);
  if (status.code !== 0) return 'git status failed';
  if (status.out !== '') return 'has uncommitted or untracked changes';
  // 3. Nothing on the branch that the workstream branch lacks (copies are squash-merged, so compare trees).
  const knownBranch = sessions.map((s) => s.branch).find((b) => b !== null) ?? null;
  const base = knownBranch ?? 'main';
  const baseTree = git(projectFolder, ['rev-parse', '--verify', '--quiet', `refs/heads/${base}^{tree}`]);
  if (baseTree.code !== 0 || baseTree.out === '') return `workstream branch ${base} not found`;
  const merged = git(projectFolder, ['merge-tree', '--write-tree', base, branch]);
  if (merged.code !== 0) return `branch has work not in ${base} (merge-tree did not merge cleanly)`;
  const mergedTree = merged.out.split(/\r?\n/)[0].trim();
  if (mergedTree !== baseTree.out) return `branch has work not in ${base}`;
  return null;
}

function record(db: DatabaseSync, now: Date, d: CleanupDecision): void {
  db.prepare('INSERT INTO cleanup_log (at, project, copy, action, reason) VALUES (?, ?, ?, ?, ?)').run(iso(now), d.project, d.copy, d.action, d.reason);
}

/**
 * Removes leftover developer copies (and their branches) that are provably finished. Defaults to keep on any doubt or
 * git error. Never stops a process or closes a window, and raises no roster items.
 */
export function runCleanup(db: DatabaseSync, options: CleanupOptions = {}): CleanupReport {
  const now = options.now ?? new Date();
  db.exec(CLEANUP_SCHEMA);
  if (options.force !== true) {
    const state = one<{ last_run_at: string }>(db.prepare('SELECT last_run_at FROM cleanup_state WHERE id = 1').get());
    if (state !== undefined && now.getTime() - Date.parse(state.last_run_at) < CLEANUP_INTERVAL_MS) return { ran: false, decisions: [], notes: [] };
  }
  if (options.dryRun !== true) {
    db.prepare('INSERT INTO cleanup_state (id, last_run_at) VALUES (1, ?) ON CONFLICT (id) DO UPDATE SET last_run_at = excluded.last_run_at').run(iso(now));
  }
  const decisions: CleanupDecision[] = [];
  const projects = many<{ name: string; folder: string }>(db.prepare('SELECT name, folder FROM projects ORDER BY id').all());
  for (const project of projects) {
    const dir = join(project.folder, '.claude', 'worktrees');
    let entries: string[];
    try {
      entries = existsSync(dir) ? readdirSync(dir).filter((n) => n.startsWith('mm-')) : [];
    } catch {
      continue;
    }
    for (const name of entries) {
      const copy = devCopyFolder(project.folder, name);
      const branch = `worktree-${name}`;
      let decision: CleanupDecision;
      try {
        const why = keepReason(db, project.folder, name, copy, branch, now);
        if (why !== null) {
          decision = { project: project.name, copy, branch, action: 'kept', reason: why };
        } else if (options.dryRun === true) {
          decision = { project: project.name, copy, branch, action: 'would-remove', reason: 'every check passed' };
        } else {
          const rm = git(project.folder, ['worktree', 'remove', copy]);
          if (rm.code !== 0) {
            decision = { project: project.name, copy, branch, action: 'kept', reason: `git worktree remove refused: ${rm.out.split(/\r?\n/)[0]}` };
          } else {
            const del = git(project.folder, ['branch', '-D', branch]);
            decision = {
              project: project.name,
              copy,
              branch,
              action: 'removed',
              reason: del.code === 0 ? 'copy and branch removed' : `copy removed; branch not deleted: ${del.out.split(/\r?\n/)[0]}`,
            };
          }
        }
      } catch (error) {
        decision = { project: project.name, copy, branch, action: 'kept', reason: error instanceof Error ? error.message : String(error) };
      }
      decisions.push(decision);
      if (options.dryRun !== true) record(db, now, decision);
    }
  }
  return { ran: true, decisions, notes: decisions.map((d) => `cleanup ${d.action}: ${d.copy} (${d.reason})`) };
}
