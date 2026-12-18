import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export type Env = Record<string, string | undefined>;

const SESSIONS_TABLE = `
CREATE TABLE IF NOT EXISTS sessions (
  id INTEGER PRIMARY KEY,
  role TEXT NOT NULL CHECK (role IN ('front-desk', 'architect', 'project-manager', 'developer')),
  parent_id INTEGER REFERENCES sessions(id),
  project_id INTEGER REFERENCES projects(id),
  workstream_id INTEGER REFERENCES workstreams(id),
  name TEXT,
  pid INTEGER,
  wrapper_pid INTEGER,
  claude_session_id TEXT,
  model TEXT,
  complexity INTEGER,
  clarity INTEGER,
  folder TEXT,
  parked_at TEXT,
  state TEXT NOT NULL CHECK (state IN ('running', 'stopped')),
  last_checkin_at TEXT,
  created_at TEXT NOT NULL
);
`;

const SESSIONS_INDEXES = `
CREATE UNIQUE INDEX IF NOT EXISTS one_running_architect_per_workstream
  ON sessions (workstream_id) WHERE role = 'architect' AND state = 'running';
CREATE UNIQUE INDEX IF NOT EXISTS one_running_project_manager_per_project
  ON sessions (project_id) WHERE role = 'project-manager' AND state = 'running';
`;

export const SCHEMA = `
CREATE TABLE IF NOT EXISTS projects (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL UNIQUE COLLATE NOCASE,
  folder TEXT NOT NULL,
  permission_mode TEXT NOT NULL,
  approval_rules TEXT NOT NULL,
  idle_stop_minutes INTEGER NOT NULL,
  daily_budget_usd REAL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS workstreams (
  id INTEGER PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(id),
  name TEXT NOT NULL COLLATE NOCASE,
  branch TEXT NOT NULL,
  UNIQUE (project_id, name)
);
${SESSIONS_TABLE}
${SESSIONS_INDEXES}
CREATE TABLE IF NOT EXISTS goals (
  id INTEGER PRIMARY KEY,
  workstream_id INTEGER NOT NULL REFERENCES workstreams(id),
  text TEXT NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('new', 'planning', 'awaiting-signoff', 'in-progress', 'done', 'cancelled')),
  budget_usd REAL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS items (
  id INTEGER PRIMARY KEY,
  goal_id INTEGER REFERENCES goals(id),
  raised_by INTEGER REFERENCES sessions(id),
  kind TEXT NOT NULL CHECK (kind IN ('signoff', 'question', 'blocked', 'done', 'info')),
  body TEXT NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('open', 'answered', 'closed')),
  answer TEXT,
  addressed_to INTEGER NOT NULL REFERENCES sessions(id),
  seen INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  answered_at TEXT
);
CREATE TABLE IF NOT EXISTS claims (
  id INTEGER PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(id),
  path TEXT NOT NULL COLLATE NOCASE,
  session_id INTEGER NOT NULL REFERENCES sessions(id),
  claimed_at TEXT NOT NULL,
  UNIQUE (project_id, path)
);
CREATE TABLE IF NOT EXISTS spend (
  id INTEGER PRIMARY KEY,
  session_id INTEGER REFERENCES sessions(id),
  goal_id INTEGER REFERENCES goals(id),
  project_id INTEGER NOT NULL REFERENCES projects(id),
  usd REAL NOT NULL,
  at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS model_ledger (
  id INTEGER PRIMARY KEY,
  session_id INTEGER REFERENCES sessions(id),
  from_model TEXT,
  to_model TEXT,
  reason TEXT,
  at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS screen_grants (
  id INTEGER PRIMARY KEY,
  roster_session_id INTEGER REFERENCES sessions(id),
  claude_session_id TEXT,
  item_id INTEGER REFERENCES items(id),
  state TEXT NOT NULL CHECK (state IN ('pending', 'active', 'refused', 'revoked', 'expired')),
  reason TEXT,
  game INTEGER NOT NULL DEFAULT 0,
  granted_at TEXT,
  expires_at TEXT,
  revoked_at TEXT,
  created_at TEXT NOT NULL
);
`;

export function resolveDbPath(env: Env = process.env): string {
  const override = env.MM_ROSTER_DB;
  if (override !== undefined && override !== '') return override;
  return join(homedir(), '.claude', 'multi-manager', 'roster.db');
}

export function openRoster(path: string = resolveDbPath()): DatabaseSync {
  mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec('PRAGMA busy_timeout = 5000');
  db.exec('PRAGMA journal_mode = WAL');
  db.exec('PRAGMA foreign_keys = ON');
  db.exec(SCHEMA);
  migrate(db);
  return db;
}

/** Columns added after a table first shipped; CREATE TABLE IF NOT EXISTS does not add them to an old file. */
const ADDED_COLUMNS: { table: string; column: string; type: string }[] = [
  { table: 'sessions', column: 'wrapper_pid', type: 'INTEGER' },
  { table: 'sessions', column: 'claude_session_id', type: 'TEXT' },
  { table: 'sessions', column: 'model', type: 'TEXT' },
  { table: 'sessions', column: 'parked_at', type: 'TEXT' },
  { table: 'sessions', column: 'complexity', type: 'INTEGER' },
  { table: 'sessions', column: 'clarity', type: 'INTEGER' },
  { table: 'projects', column: 'default_model', type: 'TEXT' },
  { table: 'projects', column: 'archived_at', type: 'TEXT' },
  { table: 'workstreams', column: 'archived_at', type: 'TEXT' },
  { table: 'items', column: 'watched_by', type: 'INTEGER REFERENCES sessions(id)' },
  { table: 'projects', column: 'standing_rules', type: 'TEXT' },
  { table: 'projects', column: 'standing_rules_summary', type: 'TEXT' },
  { table: 'projects', column: 'standing_rules_summary_for', type: 'TEXT' },
  { table: 'projects', column: 'code_graph', type: 'INTEGER NOT NULL DEFAULT 0' },
  { table: 'projects', column: 'context_limit_tokens', type: 'INTEGER NOT NULL DEFAULT 200000' },
];

export function migrate(db: DatabaseSync): void {
  for (const { table, column, type } of ADDED_COLUMNS) {
    const columns = db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[];
    if (!columns.some((c) => c.name === column)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`);
  }
  widenSessionRoles(db);
}

function sessionsSql(db: DatabaseSync): string {
  return String(db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'sessions'").get()?.sql ?? '');
}

/**
 * SQLite cannot widen a CHECK in place. A roster file made before the project-manager role has the old role list,
 * so the sessions table is rebuilt (new table, rows copied with their ids, old one dropped, renamed, indexes made
 * again) in one transaction. Foreign keys are off for the swap, as SQLite's own recipe says, then checked.
 * A table that already allows project-manager is left alone, so running this twice does nothing.
 */
function widenSessionRoles(db: DatabaseSync): void {
  if (sessionsSql(db).includes("'project-manager'")) return;
  db.exec('PRAGMA foreign_keys = OFF');
  try {
    tx(db, () => {
      // Another process may have rebuilt it while this one waited for the lock.
      if (sessionsSql(db).includes("'project-manager'")) return;
      db.exec(SESSIONS_TABLE.replace('CREATE TABLE IF NOT EXISTS sessions', 'CREATE TABLE sessions_rebuilt'));
      const names = (table: string) => (db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).map((c) => c.name);
      // Only columns both tables have: a stray column in an old file must not stop the copy.
      const kept = names('sessions_rebuilt');
      const columns = names('sessions').filter((c) => kept.includes(c)).join(', ');
      db.exec(`INSERT INTO sessions_rebuilt (${columns}) SELECT ${columns} FROM sessions`);
      db.exec('DROP TABLE sessions');
      db.exec('ALTER TABLE sessions_rebuilt RENAME TO sessions');
      db.exec(SESSIONS_INDEXES);
      // Only references to sessions: an unrelated dangling reference elsewhere must not make every open throw.
      const tables = (db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").all() as { name: string }[]).map((t) => t.name);
      let broken = 0;
      for (const table of tables) {
        const refs = db.prepare(`PRAGMA foreign_key_list("${table}")`).all() as { table: string }[];
        if (!refs.some((r) => r.table === 'sessions')) continue;
        broken += (db.prepare(`PRAGMA foreign_key_check("${table}")`).all() as { parent: string }[]).filter((r) => r.parent === 'sessions').length;
      }
      if (broken > 0) throw new Error(`Rebuilding the sessions table broke ${broken} reference(s) to sessions; nothing was changed.`);
    });
  } finally {
    db.exec('PRAGMA foreign_keys = ON');
  }
}

/** Runs fn inside BEGIN IMMEDIATE … COMMIT. Do not nest. */
export function tx<T>(db: DatabaseSync, fn: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

export function iso(now: Date): string {
  return now.toISOString();
}

/** node:sqlite rows have a null prototype; copy them into plain objects. */
export function one<T>(row: unknown): T | undefined {
  return row === undefined ? undefined : ({ ...(row as object) } as T);
}

export function many<T>(rows: readonly unknown[]): T[] {
  return rows.map((row) => ({ ...(row as object) }) as T);
}
