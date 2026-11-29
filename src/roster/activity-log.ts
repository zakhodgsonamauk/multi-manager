import { existsSync } from 'node:fs';
import { basename, isAbsolute, relative } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { one, resolveDbPath, type Env } from './db.ts';

/**
 * "Doing now" line: the latest action of each roster session, one row per session in a side table
 * (`sessions` is never altered). Written by an async PreToolUse hook, read by the monitor and the pane.
 */
/** An unchanged action is rewritten after this long, so its time keeps meaning "still active". */
export const REFRESH_MS = 60_000;
export const MAX_ACTION_CHARS = 80;

const SCHEMA = `CREATE TABLE IF NOT EXISTS session_activity (
  session_id INTEGER PRIMARY KEY,
  action TEXT NOT NULL,
  at TEXT NOT NULL
);`;

const TEST_COMMAND = /node\s+--test|npm\s+test|npm\s+run\s+test|npx\s+vitest|\bjest\b|\bpytest\b|dotnet\s+test/;

function clip(text: string): string {
  return text.length <= MAX_ACTION_CHARS ? text : `${text.slice(0, MAX_ACTION_CHARS - 1)}…`;
}

function relPath(path: string, cwd: string | undefined): string {
  if (cwd !== undefined && cwd !== '' && isAbsolute(path)) {
    const rel = relative(cwd, path);
    if (rel !== '' && !rel.startsWith('..') && !isAbsolute(rel)) return rel.replaceAll('\\', '/');
  }
  const slashed = path.replaceAll('\\', '/');
  // Absolute but outside the session's folder: the base name only (an absolute path can carry a user name).
  return /^([A-Za-z]:)?\//.test(slashed) ? basename(slashed) : slashed;
}

/** Plain words from tool name and target. Never command arguments, file contents, secrets or prompts. */
export function actionText(toolName: string, toolInput: unknown, cwd?: string): string {
  const input = typeof toolInput === 'object' && toolInput !== null ? (toolInput as Record<string, unknown>) : {};
  const str = (key: string): string | null => (typeof input[key] === 'string' ? (input[key] as string) : null);
  switch (toolName) {
    case 'Edit':
    case 'Write':
    case 'MultiEdit':
    case 'NotebookEdit': {
      const path = str('file_path') ?? str('notebook_path');
      return clip(path === null ? 'editing a file' : `editing ${relPath(path, cwd)}`);
    }
    case 'Read':
    case 'Grep':
    case 'Glob':
      return 'reading code';
    case 'Bash':
    case 'PowerShell':
      return TEST_COMMAND.test(str('command') ?? '') ? 'running tests' : 'running a command';
    case 'Agent':
    case 'Task':
      return 'waiting on a helper agent';
    case 'SendMessage': {
      const to = (str('to') ?? '').replace(/[^\w .#-]/g, '').slice(0, 40);
      return clip(to === '' ? 'messaging a session' : `messaging ${to}`);
    }
    case 'AskUserQuestion':
      return 'waiting for an answer';
    default:
      if (toolName.startsWith('mcp__plugin_multi-manager_roster__')) return 'updating the roster';
      return 'using a tool';
  }
}

export function ensureActivityTable(db: DatabaseSync): void {
  db.exec(SCHEMA);
}

export function writeAction(db: DatabaseSync, sessionId: number, action: string, now: Date): void {
  ensureActivityTable(db);
  db.prepare(
    'INSERT INTO session_activity (session_id, action, at) VALUES (?, ?, ?) ON CONFLICT (session_id) DO UPDATE SET action = excluded.action, at = excluded.at',
  ).run(sessionId, clip(action), now.toISOString());
}

export interface SessionAction {
  action: string;
  atMs: number;
}

/** The latest recorded action, or undefined when the table or the row is missing (an older roster). Read-only. */
export function readAction(db: DatabaseSync, sessionId: number): SessionAction | undefined {
  const has = one(db.prepare("SELECT 1 AS x FROM sqlite_master WHERE type = 'table' AND name = 'session_activity'").get());
  if (has === undefined) return undefined;
  const row = one<{ action: string; at: string }>(db.prepare('SELECT action, at FROM session_activity WHERE session_id = ?').get(sessionId));
  if (row === undefined) return undefined;
  const atMs = Date.parse(row.at);
  return Number.isFinite(atMs) ? { action: row.action, atMs } : undefined;
}

/** "last seen: editing src/a.ts, 3 min ago" text for a stuck report. */
export function lastSeenText(action: SessionAction | undefined, now: number): string | null {
  if (action === undefined) return null;
  return `last seen: ${action.action}, ${Math.max(0, Math.floor((now - action.atMs) / 60_000))} min ago`;
}

export interface RecorderDeps {
  /** Loads node:sqlite lazily and opens the roster bare (no schema or migrate run); null when there is no database file. */
  openDb: (path: string) => Promise<Pick<DatabaseSync, 'prepare' | 'exec' | 'close'> | null>;
  now: () => number;
}

export const realRecorderDeps: RecorderDeps = {
  openDb: async (path) => {
    if (!existsSync(path)) return null;
    const { DatabaseSync } = await import('node:sqlite');
    const db = new DatabaseSync(path);
    db.exec('PRAGMA busy_timeout = 100');
    return db;
  },
  now: () => Date.now(),
};

/**
 * Records one tool call: one read of the session's row, then one write only when the text differs from the
 * stored one or the stored time is REFRESH_MS old. The database row is the only state; nothing waits.
 * Never throws. Without MM_SESSION_ID nothing is read, written or imported.
 */
export async function recordToolCall(
  env: Env,
  payload: { tool_name?: unknown; tool_input?: unknown; cwd?: unknown },
  deps: RecorderDeps = realRecorderDeps,
): Promise<void> {
  try {
    const raw = env.MM_SESSION_ID;
    const id = raw === undefined || raw === '' ? NaN : Number(raw);
    if (!Number.isInteger(id) || id <= 0) return;
    if (typeof payload.tool_name !== 'string') return;
    const text = clip(actionText(payload.tool_name, payload.tool_input, typeof payload.cwd === 'string' ? payload.cwd : undefined));
    const db = await deps.openDb(resolveDbPath(env));
    if (db === null) return;
    try {
      db.exec(SCHEMA);
      const now = deps.now();
      const row = one<{ action: string; at: string }>(db.prepare('SELECT action, at FROM session_activity WHERE session_id = ?').get(id));
      const storedAt = row === undefined ? NaN : Date.parse(row.at);
      if (row !== undefined && row.action === text && Number.isFinite(storedAt) && now - storedAt < REFRESH_MS) return;
      db.prepare(
        'INSERT INTO session_activity (session_id, action, at) VALUES (?, ?, ?) ON CONFLICT (session_id) DO UPDATE SET action = excluded.action, at = excluded.at',
      ).run(id, text, new Date(now).toISOString());
    } finally {
      db.close();
    }
  } catch {
    /* the tool call must never be affected */
  }
}
