import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import type { DatabaseSync } from 'node:sqlite';
import { openRoster } from '../src/roster/db.ts';
import { recordModelChange } from '../src/roster/model-ledger.ts';
import { addProject, requireWorkstream } from '../src/roster/projects.ts';
import {
  countFailures,
  ensureQualityTable,
  listQualityEvents,
  modelForSession,
  namesTask,
  readTranscriptCost,
  recordOutcome,
  sumTranscriptCost,
  taskKeyFor,
  type TranscriptCost,
} from '../src/roster/quality.ts';
import { registerSession, requireSession, setSessionModel, setSessionScores, startFrontDesk } from '../src/roster/sessions.ts';
import { tempDir, tempRoster } from './helpers.ts';

const COST: TranscriptCost = { tokens_in: 100, tokens_out: 10, cost_usd: 0.25, calls: 1 };

function setup(t: TestContext) {
  const db = tempRoster(t);
  const desk = startFrontDesk(db);
  const project = addProject(db, { name: 'alpha', folder: 'C:\\a' });
  const ws = requireWorkstream(db, project.id, 'main');
  const arch = registerSession(db, { role: 'architect', parentId: desk.id, projectId: project.id, workstreamId: ws.id, name: 'arch', pid: 10 });
  const dev = () => registerSession(db, { role: 'developer', parentId: arch.id, projectId: project.id, workstreamId: ws.id, name: 'dev', pid: 20 });
  return { db, arch, dev };
}

const tables = (db: DatabaseSync) => (db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name").all() as { name: string }[]).map((r) => r.name);

test('quality_events is made lazily and is the only change to an older file', (t) => {
  const { db } = setup(t);
  assert.ok(!tables(db).includes('quality_events'), 'opening a roster does not create it');
  const before = tables(db);
  const sessionsSql = db.prepare("SELECT sql FROM sqlite_master WHERE name = 'sessions'").get()?.sql;
  ensureQualityTable(db);
  assert.deepEqual(
    tables(db).filter((n) => !before.includes(n)),
    ['quality_events'],
  );
  assert.equal(db.prepare("SELECT sql FROM sqlite_master WHERE name = 'sessions'").get()?.sql, sessionsSql);
  // Opening the file again (as another server would) changes nothing.
  const path = (db.prepare('PRAGMA database_list').all() as { file: string }[])[0].file;
  const again = openRoster(path);
  assert.deepEqual(tables(again), tables(db));
  again.close();
});

test('a merged outcome holds the developer model, scores, round, reviewer, tokens and cost', (t) => {
  const { db, arch, dev } = setup(t);
  const d = dev();
  setSessionModel(db, d.id, 'sonnet');
  setSessionScores(db, d.id, 4, 2);
  const out = recordOutcome(db, { project: 'alpha', task: '44', outcome: 'merged', round: 1, testsPassed: 12, testsFailed: 0, reviewedBy: arch.id, session: requireSession(db, d.id), cost: COST });
  assert.equal(out.seek_guidance, false);
  assert.equal(out.cost_note, undefined);
  const [row] = listQualityEvents(db, 'alpha', '044');
  assert.deepEqual(
    [row.session_id, row.role, row.model, row.complexity, row.clarity, row.round, row.outcome, row.reviewed_by, row.tests_passed, row.tests_failed, row.tokens_in, row.tokens_out, row.cost_usd, row.source],
    [d.id, 'builder', 'sonnet', 4, 2, 1, 'merged', arch.id, 12, 0, 100, 10, 0.25, 'review-return'],
  );
});

test('a developer switched mid-task is counted under the model that ran longest (ties: the later one)', (t) => {
  const { db, dev } = setup(t);
  const d = dev();
  const start = Date.parse(d.created_at);
  const min = (m: number) => start + m * 60_000;
  setSessionModel(db, d.id, 'opus'); // the stored value after the switch
  db.prepare('INSERT INTO model_ledger (session_id, from_model, to_model, reason, at) VALUES (?, ?, ?, ?, ?)').run(d.id, 'sonnet', 'opus', 'step up', new Date(min(10)).toISOString());
  const row = requireSession(db, d.id);
  assert.equal(modelForSession(db, row, min(60)), 'opus', '10 min sonnet then 50 min opus');
  assert.equal(modelForSession(db, row, min(15)), 'sonnet', '10 min sonnet then 5 min opus');
  assert.equal(modelForSession(db, row, min(20)), 'opus', 'a tie goes to the later model');
  recordModelChange(db, { sessionId: d.id, fromModel: 'opus', toModel: 'haiku', reason: null }, new Date(min(20)));
  assert.equal(modelForSession(db, row, min(20)), 'opus');
  assert.equal(modelForSession(db, row, min(25)), 'opus', 'sonnet 10, opus 10, haiku 5');
});

test('transcript cost sums every call once, skips synthetic ones, and a missing file gives null', (t) => {
  const line = (id: string, model: string, usage: object) => JSON.stringify({ type: 'assistant', message: { id, model, usage } });
  const text = [
    line('a', 'claude-sonnet-5-5', { input_tokens: 100, cache_creation_input_tokens: 1000, cache_read_input_tokens: 10000, output_tokens: 10 }),
    line('a', 'claude-sonnet-5-5', { input_tokens: 100, cache_creation_input_tokens: 1000, cache_read_input_tokens: 10000, output_tokens: 200 }), // same call, final figures
    line('b', 'claude-opus-5-5', { input_tokens: 0, output_tokens: 1000000 }),
    line('c', '<synthetic>', { input_tokens: 999, output_tokens: 999 }),
    '{"type":"user","message":{}}',
    'not json "type":"assistant"',
  ].join('\n');
  const cost = sumTranscriptCost(text);
  assert.deepEqual([cost.calls, cost.tokens_in, cost.tokens_out], [2, 11100, 1000200]);
  // sonnet 3 * (100 + 1250 + 1000 + 5*200) / 1e6 = 0.01005; opus 5 * 5 * 1e6 / 1e6 = 25
  assert.equal(cost.cost_usd, 25.01005);
  const dir = tempDir(t);
  writeFileSync(join(dir, 't.jsonl'), text);
  assert.equal(readTranscriptCost(join(dir, 't.jsonl'))?.cost_usd, 25.01005);
  assert.equal(readTranscriptCost(join(dir, 'missing.jsonl')), null);
});

test('a missing transcript still writes the row, empty, and says so', (t) => {
  const { db, arch, dev } = setup(t);
  const d = dev();
  const out = recordOutcome(db, { project: 'alpha', task: '45', outcome: 'merged', reviewedBy: arch.id, session: d, cost: null });
  assert.match(out.cost_note ?? '', /missing or unreadable/);
  const [row] = listQualityEvents(db, 'alpha', '045');
  assert.deepEqual([row.tokens_in, row.tokens_out, row.cost_usd], [null, null, null]);
});

test('the second failure, in any mix, asks for guidance; the first, or a merge, does not', (t) => {
  const { db, arch, dev } = setup(t);
  const a = dev();
  const b = dev();
  const rec = (task: string, outcome: 'merged' | 'sent_back' | 'abandoned' | 'restarted', session = a) =>
    recordOutcome(db, { project: 'alpha', task, outcome, reviewedBy: arch.id, session, cost: null });
  assert.equal(rec('46', 'sent_back').seek_guidance, false);
  assert.equal(rec('46', 'merged').seek_guidance, false, 'a merge never asks, whatever came before');
  const second = rec('46', 'restarted', b);
  assert.equal(second.seek_guidance, true);
  assert.match(second.instruction ?? '', /no third round, no further restart/);
  assert.equal(countFailures(db, 'alpha', '046'), 2);
  assert.equal(countFailures(db, 'alpha', '47'), 0, 'another task is separate');
  assert.equal(rec('47', 'abandoned').seek_guidance, false);
  assert.equal(rec('47', 'sent_back').seek_guidance, true);
});

test('task numbers come from the label or the task file path', () => {
  assert.equal(taskKeyFor('044-outcomes', 'x'), '044');
  assert.equal(taskKeyFor('outcomes', 'Read docs/multi-manager/improvements/tasks/044-outcome-lines.md first'), '044');
  assert.equal(taskKeyFor('login', 'build the login form'), 'login');
});

test('a repeat of the same session, outcome and round writes no second row and does not raise seek_guidance', (t) => {
  const { db, arch, dev } = setup(t);
  const d = dev();
  const rec = (round: number) => recordOutcome(db, { project: 'alpha', task: '48', outcome: 'sent_back', round, reviewedBy: arch.id, session: d, cost: null });
  const first = rec(1);
  const again = rec(1);
  assert.equal(again.duplicate, true);
  assert.equal(again.event_id, first.event_id);
  assert.deepEqual([first.seek_guidance, again.seek_guidance, again.failures], [false, false, 1]);
  assert.equal(listQualityEvents(db, 'alpha', '048').length, 1);
  // A different round is a real second send-back.
  const second = rec(2);
  assert.equal(second.duplicate, undefined);
  assert.equal(second.seek_guidance, true);
  assert.equal(listQualityEvents(db, 'alpha', '048').length, 2);
});

test('namesTask matches the task number or label as a whole word', () => {
  assert.equal(namesTask('Task 044 failed twice', '044'), true);
  assert.equal(namesTask('task 44 failed twice', '044'), true);
  assert.equal(namesTask('task 0440 failed twice', '044'), false);
  assert.equal(namesTask('the login form failed twice', 'login'), true);
  assert.equal(namesTask('something failed twice', '044'), false);
});
