import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { ActivityReaders } from '../src/monitor/activity.ts';
import { createGoal, updateGoal } from '../src/roster/goals.ts';
import { writeAction } from '../src/roster/activity-log.ts';
import { startPause } from '../src/roster/pause.ts';
import { markSeen, raiseItem } from '../src/roster/items.ts';
import { addProject, addWorkstream, requireWorkstream } from '../src/roster/projects.ts';
import { registerSession, startFrontDesk } from '../src/roster/sessions.ts';
import { registerHealthTools } from '../src/roster/tools-health.ts';
import type { ToolContext } from '../src/roster/tools.ts';
import { tempRoster } from './helpers.ts';

const MIN = 60_000;
const NOW = Date.parse('2026-11-10T12:00:00Z');

type Handler = (args: Record<string, unknown>) => Promise<{ content: { text: string }[]; isError?: boolean }>;
interface Digest {
  quiet: boolean;
  paused: boolean;
  act_on: { id: number; action: string }[];
  idle_past_limit: { id: number; idle_minutes: number }[];
  new_items: { id: number; kind: string; category: string; body: string; wakes?: true }[];
  action_keys: string[];
  restart_overdue?: { id: number; name: string; minutes: number; waiting_on: string }[];
  fingerprint: string;
}

function setup(t: TestContext) {
  const db = tempRoster(t);
  const desk = startFrontDesk(db, 'mm-front-desk', new Date(NOW));
  const project = addProject(db, { name: 'alpha', folder: 'C:\\a', idleStopMinutes: 30 });
  const main = requireWorkstream(db, project.id, 'main');
  // Checked in 200 minutes ago, so a quiet architect has been quiet for a long time.
  const arch = registerSession(db, { role: 'architect', parentId: desk.id, projectId: project.id, workstreamId: main.id, name: 'mm-alpha-main', pid: 100 }, new Date(NOW - 200 * MIN));
  const files = new Map<number, { sessionId: string; status: string; statusUpdatedAt: number }>();
  const readers: ActivityReaders = { readSessionFile: (pid) => files.get(pid) ?? null, findTranscript: () => null, mtimeMs: () => null };
  const ctx = { db, identity: { sessionId: desk.id, role: 'front-desk' }, pluginRoot: '', launch: {} } as unknown as ToolContext;
  const tools = new Map<string, Handler>();
  registerHealthTools({ registerTool: (name: string, _c: unknown, h: Handler) => tools.set(name, h) } as unknown as McpServer, ctx, { readers, now: () => NOW });
  const call = async (args: Record<string, unknown> = {}) => {
    const result = await tools.get('front_desk_digest')!(args);
    const text = result.content.map((c) => c.text).join('\n');
    if (result.isError === true) throw new Error(text);
    return { text, digest: JSON.parse(text) as Digest };
  };
  const setStatus = (status: 'busy' | 'idle', minutesAgo: number) => files.set(100, { sessionId: 's100', status, statusUpdatedAt: NOW - minutesAgo * MIN });
  return { db, desk, main, arch, ctx, call, setStatus, tools, project };
}

test('a quiet answer says quiet and is under 200 characters', async (t) => {
  const { call } = setup(t);
  const { text, digest } = await call();
  assert.equal(digest.quiet, true);
  assert.equal(digest.paused, false);
  console.log(`quiet front_desk_digest length: ${text.length}`);
  assert.equal(text.length < 200, true);
});

test('a stuck architect appears in act_on', async (t) => {
  const { db, main, arch, call, setStatus } = setup(t);
  createGoal(db, { workstreamId: main.id, text: 'in flight' });
  setStatus('busy', 90);
  const { digest } = await call();
  assert.deepEqual(digest.act_on.map((a) => [a.id, a.action]), [[arch.id, 'nudge']]);
  assert.equal(digest.quiet, false);
});

test('an idle architect with no live goal is idle_past_limit; one with a live goal is not', async (t) => {
  const { db, main, arch, call, setStatus } = setup(t);
  setStatus('idle', 90);
  const none = await call();
  assert.deepEqual(none.digest.idle_past_limit.map((a) => [a.id, a.idle_minutes]), [[arch.id, 90]]);
  assert.deepEqual(none.digest.act_on, []);
  const goal = createGoal(db, { workstreamId: main.id, text: 'planned' });
  assert.deepEqual((await call()).digest.idle_past_limit, []);
  updateGoal(db, goal.id, { state: 'done' });
  assert.equal((await call()).digest.idle_past_limit.length, 1);
  setStatus('idle', 10);
  assert.deepEqual((await call()).digest.idle_past_limit, [], 'idle under the limit');
});

test('since filters new_items; the fingerprint is stable and changes when an item is added', async (t) => {
  const { db, desk, call } = setup(t);
  raiseItem(db, { kind: 'signoff', body: 'x'.repeat(500), addressedTo: desk.id }, new Date(NOW - 60 * MIN));
  const first = (await call()).digest;
  assert.equal(first.new_items.length, 1);
  assert.deepEqual([first.new_items[0].kind, first.new_items[0].category], ['signoff', 'action']);
  assert.equal(first.new_items[0].body.length <= 200, true);
  assert.equal((await call({ since: new Date(NOW - 30 * MIN).toISOString() })).digest.new_items.length, 0);
  assert.equal((await call()).digest.fingerprint, first.fingerprint);
  // A note is not action: it shows in new_items (and the pane's Updates line) but the fingerprint stays.
  raiseItem(db, { kind: 'info', body: 'fyi', addressedTo: desk.id }, new Date(NOW - 5 * MIN));
  const second = (await call()).digest;
  assert.equal(second.fingerprint, first.fingerprint);
  raiseItem(db, { kind: 'blocked', body: 'stuck', addressedTo: desk.id }, new Date(NOW - 4 * MIN));
  assert.notEqual((await call()).digest.fingerprint, first.fingerprint);
  assert.equal((await call({ since: new Date(NOW - 30 * MIN).toISOString() })).digest.new_items.length, 2);
});

test('a caller that is not the front desk is refused', async (t) => {
  const { arch, ctx, call } = setup(t);
  ctx.identity = { sessionId: arch.id, role: 'architect' };
  await assert.rejects(call(), /Only the front desk/);
});

test('an item the front desk has marked seen is left out of new_items, with or without since', async (t) => {
  const { db, desk, call } = setup(t);
  const item = raiseItem(db, { kind: 'signoff', body: 'approve?', addressedTo: desk.id }, new Date(NOW - 60 * MIN));
  assert.equal((await call()).digest.new_items.length, 1);
  markSeen(db, [item.id]);
  assert.deepEqual((await call()).digest.new_items, []);
  assert.deepEqual((await call({ since: new Date(NOW - 120 * MIN).toISOString() })).digest.new_items, []);
});

test('quiet is true when the only open item for the front desk is seen', async (t) => {
  const { db, desk, call } = setup(t);
  const item = raiseItem(db, { kind: 'info', body: 'fyi', addressedTo: desk.id }, new Date(NOW - 60 * MIN));
  assert.equal((await call()).digest.quiet, false);
  markSeen(db, [item.id]);
  assert.equal((await call()).digest.quiet, true);
});

test('an open item that becomes unseen again shows in new_items', async (t) => {
  const { db, desk, call } = setup(t);
  const item = raiseItem(db, { kind: 'question', body: 'which?', addressedTo: desk.id }, new Date(NOW - 60 * MIN));
  markSeen(db, [item.id]);
  assert.deepEqual((await call()).digest.new_items, []);
  // An item handed back to the front desk comes back unseen (what rerouting does to the flag).
  db.prepare('UPDATE items SET seen = 0 WHERE id = ?').run(item.id);
  assert.deepEqual((await call()).digest.new_items.map((i) => i.id), [item.id]);
  assert.equal((await call()).digest.quiet, false);
});

test('the front desk fingerprint changes after a nudge, so a stuck architect is not stalled at the first one', async (t) => {
  const { db, main, arch, desk, ctx, call, setStatus } = setup(t);
  createGoal(db, { workstreamId: main.id, text: 'in flight' });
  setStatus('busy', 90);
  const first = (await call()).digest;
  assert.equal(first.act_on[0].action, 'nudge');
  const tools = new Map<string, Handler>();
  registerHealthTools({ registerTool: (name: string, _c: unknown, h: Handler) => tools.set(name, h) } as unknown as McpServer, ctx, { readers: { readSessionFile: () => ({ sessionId: 's100', status: 'busy', statusUpdatedAt: NOW - 90 * MIN }), findTranscript: () => null, mtimeMs: () => null }, now: () => NOW });
  ctx.identity = { sessionId: desk.id, role: 'front-desk' };
  await tools.get('record_nudge')!({ session_id: arch.id });
  assert.notEqual((await call()).digest.fingerprint, first.fingerprint);
});

test('the pane lane data (team_health developer_sessions) does not change the fingerprint of the same items', async (t) => {
  const { db, desk, main, arch, call, setStatus, tools, project } = setup(t);
  setStatus('busy', 1);
  const dev = registerSession(db, { role: 'developer', parentId: arch.id, projectId: project.id, workstreamId: main.id, name: 'mm-alpha-main-dev-001-x', pid: 101 }, new Date(NOW - 5 * MIN));
  raiseItem(db, { kind: 'signoff', body: 'plan', addressedTo: desk.id }, new Date(NOW - 10 * MIN));
  const done = raiseItem(db, { kind: 'done', body: 'built', raisedBy: dev.id, addressedTo: arch.id }, new Date(NOW - 8 * MIN));
  const before = (await call()).digest.fingerprint;
  // The front desk's team_health now lists each developer and the open done item it waits on.
  const health = JSON.parse((await tools.get('team_health')!({})).content[0]!.text) as {
    sessions: { developer_sessions: { name: string; review: { item_id: number; minutes_waiting: number } | null }[] }[];
  };
  const lines = health.sessions[0]!.developer_sessions;
  assert.deepEqual(lines.map((d) => [d.name, d.review?.item_id, d.review?.minutes_waiting]), [['mm-alpha-main-dev-001-x', done.id, 8]]);
  assert.equal((await call()).digest.fingerprint, before);
});

test('two digests that differ only in progress notes share a fingerprint and action_keys (task 049, 057)', async (t) => {
  const { db, desk, main, arch, call, setStatus, ctx } = setup(t);
  createGoal(db, { workstreamId: main.id, text: 'in flight' });
  // Dead architect: a report row, which never clears by itself.
  setStatus('busy', 90);
  const a = (await call()).digest;
  assert.deepEqual(a.action_keys, [`a${arch.id}:nudge:0`]);
  raiseItem(db, { kind: 'info', body: 'fyi', addressedTo: desk.id }, new Date(NOW - 5 * MIN));
  raiseItem(db, { kind: 'info', body: 'Cause found, fix under way', addressedTo: desk.id }, new Date(NOW - 4 * MIN));
  const b = (await call()).digest;
  assert.equal(b.new_items.length, 2);
  assert.deepEqual(b.action_keys, a.action_keys);
  assert.equal(b.fingerprint, a.fingerprint);
  assert.equal(b.quiet, false);
  void ctx;
});

test('the keys name a new sign-off, question or blocker, a refresh and each nudge rung, and nothing else', async (t) => {
  const { db, desk, call } = setup(t);
  const signoff = raiseItem(db, { kind: 'signoff', body: 'plan', addressedTo: desk.id }, new Date(NOW - 5 * MIN));
  const question = raiseItem(db, { kind: 'question', body: 'q', addressedTo: desk.id }, new Date(NOW - 4 * MIN));
  raiseItem(db, { kind: 'info', body: 'Plan for goal #157', addressedTo: desk.id }, new Date(NOW - 3 * MIN));
  const digest = (await call()).digest;
  assert.deepEqual(digest.action_keys, [`n${signoff.id}`, `n${question.id}`]);
});

test('057: an unseen done item for the front desk adds an n key and wakes: true; its category stays info', async (t) => {
  const { db, desk, call } = setup(t);
  const done = raiseItem(db, { kind: 'done', body: 'built', addressedTo: desk.id }, new Date(NOW - 3 * MIN));
  const digest = (await call()).digest;
  assert.deepEqual(digest.action_keys, [`n${done.id}`]);
  assert.equal(digest.new_items[0]!.wakes, true);
  assert.equal(digest.new_items[0]!.category, 'info');
});

test('057: an info item that reports finished work wakes; a progress note does not, but is still listed', async (t) => {
  const { db, desk, call } = setup(t);
  const fin = raiseItem(db, { kind: 'info', body: 'Done and installed: X', addressedTo: desk.id }, new Date(NOW - 3 * MIN));
  const prog = raiseItem(db, { kind: 'info', body: 'Cause found, fix under way', addressedTo: desk.id }, new Date(NOW - 2 * MIN));
  const digest = (await call()).digest;
  assert.deepEqual(digest.action_keys, [`n${fin.id}`]);
  const byId = new Map(digest.new_items.map((i) => [i.id, i]));
  assert.equal(byId.get(fin.id)!.wakes, true);
  assert.equal('wakes' in byId.get(prog.id)!, false);
  assert.equal(digest.quiet, false);
  const only = setup(t);
  raiseItem(only.db, { kind: 'info', body: 'Cause found, fix under way', addressedTo: only.desk.id }, new Date(NOW - 2 * MIN));
  const d2 = (await only.call()).digest;
  assert.deepEqual(d2.action_keys, []);
  assert.equal(d2.quiet, false);
  assert.equal(d2.new_items.length, 1);
});

test('057: a done item that is marked seen, or addressed to a project manager, adds no key', async (t) => {
  const { db, desk, project, call } = setup(t);
  const pmWs = addWorkstream(db, 'alpha', { name: 'pm', branch: 'pm' });
  const pm = registerSession(db, { role: 'project-manager', parentId: desk.id, projectId: project.id, workstreamId: pmWs.id, name: 'mm-alpha-pm', pid: 300 }, new Date(NOW));
  const seen = raiseItem(db, { kind: 'done', body: 'built', addressedTo: desk.id }, new Date(NOW - 3 * MIN));
  markSeen(db, [seen.id]);
  raiseItem(db, { kind: 'done', body: 'built too', addressedTo: pm.id }, new Date(NOW - 2 * MIN));
  const digest = (await call()).digest;
  assert.deepEqual(digest.action_keys, []);
  assert.equal(digest.new_items.length, 0);
});

test('054: a project manager whose architect waits on a sign-off is not in act_on and shows waiting_on_items in team_health', async (t) => {
  const { db, desk, project, tools, call } = setup(t);
  const pmWs = addWorkstream(db, 'alpha', { name: 'pm', branch: 'pm' });
  const uiWs = addWorkstream(db, 'alpha', { name: 'ui', branch: 'ui' });
  const pm = registerSession(db, { role: 'project-manager', parentId: desk.id, projectId: project.id, workstreamId: pmWs.id, name: 'mm-alpha-pm', pid: 200 }, new Date(NOW - 150 * MIN));
  const child = registerSession(db, { role: 'architect', parentId: pm.id, projectId: project.id, workstreamId: uiWs.id, name: 'mm-alpha-ui', pid: 201 }, new Date(NOW - 150 * MIN));
  const goal = createGoal(db, { workstreamId: pmWs.id, text: 'pointer goal' });
  updateGoal(db, goal.id, { state: 'in-progress' });
  const signoff = raiseItem(db, { kind: 'signoff', body: 'plan?', raisedBy: child.id, addressedTo: desk.id }, new Date(NOW - 140 * MIN));
  markSeen(db, [signoff.id]);
  const { digest } = await call();
  assert.deepEqual(digest.act_on.filter((a) => a.id === pm.id), []);
  assert.equal(digest.action_keys.some((k) => k.startsWith(`a${pm.id}:`)), false);
  const result = await tools.get('team_health')!({});
  const view = JSON.parse(result.content.map((c) => c.text).join(''));
  const pmRow = view.sessions.find((s: { session_id: number }) => s.session_id === pm.id);
  assert.deepEqual([pmRow.state, pmRow.recommended_action, pmRow.waiting_on_user, pmRow.waiting_on_items], ['ok', 'none', true, [signoff.id]]);
});

function noteWritten(db: ReturnType<typeof setup>['db'], id: number, at: number): void {
  db.exec('CREATE TABLE IF NOT EXISTS manager_lifecycle (session_id INTEGER PRIMARY KEY REFERENCES sessions(id), refresh_requested_at INTEGER, note_ready_at INTEGER, idle_stopped_at INTEGER, idle_stopped_pid INTEGER, refresh_expired_at INTEGER)');
  db.prepare('INSERT OR REPLACE INTO manager_lifecycle (session_id, refresh_requested_at, note_ready_at) VALUES (?, ?, ?)').run(id, at - 5 * MIN, at);
}

test('restart_overdue: a note written 12 minutes ago, still running, is listed with why (monitor)', async (t) => {
  const { db, arch, call, setStatus } = setup(t);
  setStatus('idle', 12);
  noteWritten(db, arch.id, NOW - 12 * MIN);
  const { digest } = await call();
  assert.deepEqual(digest.restart_overdue, [{ id: arch.id, name: 'mm-alpha-main', minutes: 12, waiting_on: 'monitor' }]);
  assert.ok(digest.action_keys.includes(`o${arch.id}-${NOW - 12 * MIN}`));
  assert.equal(digest.quiet, false);
});

test('restart_overdue: waiting_on is working when its doing-now is not idle and newer than the note', async (t) => {
  const { db, arch, call, setStatus } = setup(t);
  setStatus('busy', 1);
  noteWritten(db, arch.id, NOW - 12 * MIN);
  writeAction(db, arch.id, 'editing src/a.ts', new Date(NOW - 2 * MIN));
  assert.equal((await call()).digest.restart_overdue?.[0].waiting_on, 'working');
  writeAction(db, arch.id, 'idle', new Date(NOW - 2 * MIN));
  assert.equal((await call()).digest.restart_overdue?.[0].waiting_on, 'monitor');
  writeAction(db, arch.id, 'editing src/a.ts', new Date(NOW - 20 * MIN));
  assert.equal((await call()).digest.restart_overdue?.[0].waiting_on, 'monitor', 'older than the note');
});

test('restart_overdue: waiting_on is paused when its project is paused', async (t) => {
  const { db, arch, project, call, setStatus } = setup(t);
  setStatus('idle', 12);
  noteWritten(db, arch.id, NOW - 12 * MIN);
  startPause(db, { projectId: project.id }, new Date(NOW - 11 * MIN));
  assert.equal((await call()).digest.restart_overdue?.[0].waiting_on, 'paused');
});

test('restart_overdue: not listed at 8 minutes; key repeats for one note and changes for a new one', async (t) => {
  const { db, arch, call, setStatus } = setup(t);
  setStatus('idle', 12);
  noteWritten(db, arch.id, NOW - 8 * MIN);
  assert.equal((await call()).digest.restart_overdue, undefined);
  noteWritten(db, arch.id, NOW - 12 * MIN);
  const a = (await call()).digest;
  assert.deepEqual((await call()).digest.action_keys, a.action_keys);
  noteWritten(db, arch.id, NOW - 15 * MIN);
  const c = (await call()).digest;
  assert.notDeepEqual(c.action_keys, a.action_keys);
  assert.notEqual(c.fingerprint, a.fingerprint);
});
