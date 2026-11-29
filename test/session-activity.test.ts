import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import type { DatabaseSync } from 'node:sqlite';
import { actionText, readAction, realRecorderDeps, recordToolCall, writeAction, type RecorderDeps } from '../src/roster/activity-log.ts';
import { tempDir, tempRoster } from './helpers.ts';

/** A recorder with a fake clock and a real (temp) database; counts the writes the recorder makes. */
function fakeDeps(db: DatabaseSync | null) {
  let clock = 1_000_000;
  const writes: string[] = [];
  let opens = 0;
  const deps: RecorderDeps = {
    openDb: async () => {
      opens++;
      if (db === null) return null;
      return {
        prepare: (sql: string) => {
          const st = db.prepare(sql);
          return {
            get: (...args: unknown[]) => st.get(...(args as never[])),
            run: (...args: unknown[]) => {
              writes.push(String(args[1]));
              return st.run(...(args as never[]));
            },
          } as never;
        },
        exec: (sql: string) => db.exec(sql),
        close: () => undefined,
      };
    },
    now: () => clock,
  };
  return { deps, writes, opens: () => opens, advance: (ms: number) => void (clock += ms) };
}

test('action text: plain words per tool, no arguments, no secrets, at most 80 characters', () => {
  assert.equal(actionText('Edit', { file_path: 'C:\\p\\src\\a.ts', old_string: 'SECRET' }, 'C:\\p'), 'editing src/a.ts');
  assert.equal(actionText('Write', { file_path: 'src/b.ts', content: 'SECRET' }), 'editing src/b.ts');
  for (const t of ['Read', 'Grep', 'Glob']) assert.equal(actionText(t, { pattern: 'password' }), 'reading code');
  assert.equal(actionText('Bash', { command: 'node --test test/x.test.ts' }), 'running tests');
  assert.equal(actionText('PowerShell', { command: 'npm run test -- --token=abc' }), 'running tests');
  for (const c of ['npx vitest run', 'jest', 'pytest -k x', 'dotnet test', 'npm test']) assert.equal(actionText('Bash', { command: c }), 'running tests');
  assert.equal(actionText('Bash', { command: 'git status --token=abc' }), 'running a command');
  assert.equal(actionText('Agent', { prompt: 'SECRET' }), 'waiting on a helper agent');
  assert.equal(actionText('SendMessage', { to: 'architect', message: 'SECRET' }), 'messaging architect');
  assert.equal(actionText('mcp__plugin_multi-manager_roster__check_in', {}), 'updating the roster');
  assert.equal(actionText('AskUserQuestion', { questions: [] }), 'waiting for an answer');
  assert.ok(actionText('Edit', { file_path: `src/${'x'.repeat(200)}.ts` }).length <= 80);
});

test('UPSERT keeps one row per session; readAction reads it', (t) => {
  const db = tempRoster(t);
  assert.equal(readAction(db, 5), undefined);
  writeAction(db, 5, 'editing a', new Date('2026-11-29T10:00:00Z'));
  writeAction(db, 5, 'running tests', new Date('2026-11-29T10:01:00Z'));
  assert.equal((db.prepare('SELECT COUNT(*) AS n FROM session_activity').get() as { n: number }).n, 1);
  assert.deepEqual(readAction(db, 5), { action: 'running tests', atMs: Date.parse('2026-11-29T10:01:00Z') });
});

test('criterion 1: an Edit by a roster session is stored with the current time', async (t) => {
  const db = tempRoster(t);
  const f = fakeDeps(db);
  await recordToolCall({ MM_SESSION_ID: '7' }, { tool_name: 'Edit', tool_input: { file_path: 'src/a.ts' } }, f.deps);
  const got = readAction(db, 7);
  assert.equal(got?.action, 'editing src/a.ts');
  assert.equal(got?.atMs, 1_000_000);
});

test('criterion 2: without MM_SESSION_ID nothing is written and sqlite is never loaded', async () => {
  const f = fakeDeps(null);
  await recordToolCall({}, { tool_name: 'Edit', tool_input: { file_path: 'a' } }, f.deps);
  await recordToolCall({ MM_SESSION_ID: '' }, { tool_name: 'Edit', tool_input: {} }, f.deps);
  assert.equal(f.opens(), 0, 'openDb (the only place node:sqlite is imported) must not be called');
});

test('criterion 3: 20 calls with the same text inside 60 seconds make one write; a changed text always writes', async (t) => {
  const db = tempRoster(t);
  const f = fakeDeps(db);
  const call = (file: string) => recordToolCall({ MM_SESSION_ID: '3' }, { tool_name: 'Edit', tool_input: { file_path: file } }, f.deps);
  for (let i = 0; i < 20; i++) {
    await call('same.ts');
    f.advance(1_000);
  }
  assert.equal(f.writes.length, 1);
  await call('other.ts');
  assert.equal(f.writes.length, 2, 'a changed text writes at once, even inside the minute');
  assert.equal(readAction(db, 3)?.action, 'editing other.ts');
  f.advance(60_000);
  await call('other.ts');
  assert.equal(f.writes.length, 3, 'the same text is rewritten once its time is 60 s old');
});

test('no hook call waits: a call returns without any sleep and there is no temp state file', async (t) => {
  const db = tempRoster(t);
  const f = fakeDeps(db);
  const before = Date.now();
  await recordToolCall({ MM_SESSION_ID: '6' }, { tool_name: 'Read', tool_input: {} }, f.deps);
  await recordToolCall({ MM_SESSION_ID: '6' }, { tool_name: 'Grep', tool_input: {} }, f.deps);
  assert.ok(Date.now() - before < 1000);
  assert.equal(existsSync(join(tmpdir(), 'mm-activity-6.json')), false);
});

test('a path outside the session folder shows only its file name', () => {
  assert.equal(actionText('Edit', { file_path: 'C:\\Users\\someone\\secret\\x.ts' }, 'C:\\p'), 'editing x.ts');
  assert.equal(actionText('Write', { file_path: '/home/someone/x.ts' }, '/p'), 'editing x.ts');
  assert.equal(actionText('Edit', { file_path: 'C:\\p\\..\\q\\y.ts' }, 'C:\\p'), 'editing y.ts');
});

test('the Stop hook writes "idle" when nothing new is waiting, and not when it blocks', async (t) => {
  const { runStopHook } = await import('../src/hooks/stop.ts');
  const { registerSession } = await import('../src/roster/sessions.ts');
  const { raiseItem } = await import('../src/roster/items.ts');
  const db = tempRoster(t);
  const session = registerSession(db, { role: 'architect', name: 'a' } as never);
  const env = { MM_SESSION_ID: String(session.id), MM_ROSTER_DB: process.env.MM_ROSTER_DB };
  assert.equal(runStopHook(env), null);
  assert.equal(readAction(db, session.id)?.action, 'idle');
  writeAction(db, session.id, 'editing a.ts', new Date());
  raiseItem(db, { kind: 'info', body: 'hello', raisedBy: session.id, addressedTo: session.id });
  assert.notEqual(runStopHook(env), null);
  assert.equal(readAction(db, session.id)?.action, 'editing a.ts');
});

test('criterion 4: a missing or broken database never throws', async () => {
  const missing = fakeDeps(null);
  await recordToolCall({ MM_SESSION_ID: '1' }, { tool_name: 'Edit', tool_input: {} }, missing.deps);
  const broken = fakeDeps(null);
  broken.deps.openDb = async () => {
    throw new Error('database is locked');
  };
  await recordToolCall({ MM_SESSION_ID: '1' }, { tool_name: 'Edit', tool_input: {} }, broken.deps);
  await recordToolCall({ MM_SESSION_ID: '1' }, { tool_name: 5 as never }, broken.deps);
});

test('criterion 4 (real path): a missing database file is not created and the call returns well under 100 ms', async (t) => {
  const path = join(tempDir(t), 'nope.db');
  const started = Date.now();
  await recordToolCall({ MM_SESSION_ID: '1', MM_ROSTER_DB: path }, { tool_name: 'Edit', tool_input: {} }, realRecorderDeps);
  assert.ok(Date.now() - started < 100);
  assert.equal(existsSync(path), false);
});

test('criterion 6: an older roster database gets the table lazily and old paths keep working', (t) => {
  const db = tempRoster(t);
  assert.equal(db.prepare("SELECT 1 AS x FROM sqlite_master WHERE name = 'session_activity'").get(), undefined);
  assert.equal(readAction(db, 1), undefined, 'reading without the table is safe');
  writeAction(db, 1, 'idle', new Date());
  assert.equal(readAction(db, 1)?.action, 'idle');
  assert.ok(db.prepare('SELECT COUNT(*) AS n FROM sessions').get());
});
