import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { ActivityReaders } from '../src/monitor/activity.ts';
import { detectStuck, sessionHealth, unresolvedDeaths } from '../src/monitor/health.ts';
import { writeAction } from '../src/roster/activity-log.ts';
import { createGoal, updateGoal } from '../src/roster/goals.ts';
import { answerItem, listItems, markSeen, raiseItem } from '../src/roster/items.ts';
import { addProject, requireWorkstream } from '../src/roster/projects.ts';
import { registerSession, requireSession, reviveSession, startFrontDesk } from '../src/roster/sessions.ts';
import { registerHealthTools } from '../src/roster/tools-health.ts';
import { registerRecoveryTools } from '../src/roster/tools-recovery.ts';
import type { ToolContext } from '../src/roster/tools.ts';
import { tempRoster } from './helpers.ts';

const MIN = 60_000;
const NOW = Date.parse('2026-11-29T12:00:00Z');
const OLD = NOW - 200 * MIN;

type Handler = (args: Record<string, unknown>) => Promise<{ content: { text: string }[]; isError?: boolean }>;

interface Sources {
  status?: number;
  transcript?: number;
  helper?: number;
}

/** Every activity source is 200 minutes old unless a test says otherwise. */
function fakeReaders(sources: Sources = {}): ActivityReaders {
  return {
    readSessionFile: () => ({ sessionId: 's1', status: 'idle', statusUpdatedAt: sources.status ?? OLD }),
    findTranscript: () => '/t/s1.jsonl',
    mtimeMs: () => sources.transcript ?? OLD,
    helperMtimeMs: () => sources.helper ?? null,
  };
}

function setup(t: TestContext) {
  const db = tempRoster(t);
  const desk = startFrontDesk(db, 'mm-front-desk', new Date(NOW));
  const alpha = addProject(db, { name: 'alpha', folder: 'C:\\a' });
  const beta = addProject(db, { name: 'beta', folder: 'C:\\b' });
  const main = requireWorkstream(db, alpha.id, 'main');
  const betaMain = requireWorkstream(db, beta.id, 'main');
  const goal = createGoal(db, { workstreamId: main.id, text: 'in flight' });
  updateGoal(db, goal.id, { state: 'in-progress' });
  const arch = registerSession(db, { role: 'architect', parentId: desk.id, projectId: alpha.id, workstreamId: main.id, name: 'mm-alpha-main', pid: 100 }, new Date(OLD));
  const dev = registerSession(db, { role: 'developer', parentId: arch.id, projectId: alpha.id, workstreamId: main.id, name: 'dev1', pid: 101 }, new Date(OLD));
  const pm = registerSession(db, { role: 'project-manager', parentId: desk.id, projectId: alpha.id, workstreamId: main.id, name: 'pm-alpha', pid: 102 }, new Date(OLD));
  const other = registerSession(db, { role: 'architect', parentId: desk.id, projectId: beta.id, workstreamId: betaMain.id, name: 'mm-beta-main', pid: 103 }, new Date(OLD));
  return { db, desk, arch, dev, pm, other };
}

const health = (db: ReturnType<typeof setup>['db'], id: number, readers: ActivityReaders) => sessionHealth(db, requireSession(db, id), readers, NOW);

function tools(db: ReturnType<typeof setup>['db'], callerId: number, readers: ActivityReaders = fakeReaders()) {
  const ctx = { db, identity: { sessionId: callerId, role: requireSession(db, callerId).role }, pluginRoot: '', launch: {} } as unknown as ToolContext;
  const map = new Map<string, Handler>();
  const server = { registerTool: (name: string, _c: unknown, h: Handler) => map.set(name, h) } as unknown as McpServer;
  registerHealthTools(server, ctx, { readers, now: () => NOW });
  registerRecoveryTools(server, ctx, { readers, now: () => new Date(NOW), snapshot: async () => [{ pid: 1, ppid: 0, name: 'System', created: 0, commandLine: null }] });
  return async (name: string, args: Record<string, unknown> = {}) => {
    const result = await map.get(name)!(args);
    const text = result.content.map((c) => c.text).join('\n');
    if (result.isError === true) throw new Error(text);
    return JSON.parse(text);
  };
}

/** A stopped session with the monitor's death item still open. */
function kill(db: ReturnType<typeof setup>['db'], id: number, desk: number) {
  db.exec('CREATE TABLE IF NOT EXISTS monitor_deaths (session_id INTEGER NOT NULL, pid INTEGER NOT NULL, item_id INTEGER, at TEXT NOT NULL, UNIQUE (session_id, pid))');
  db.prepare("UPDATE sessions SET state = 'stopped' WHERE id = ?").run(id);
  const item = raiseItem(db, { kind: 'blocked', body: 'it died', raisedBy: id, addressedTo: desk }, new Date(NOW));
  markSeen(db, [item.id]);
  db.prepare('INSERT INTO monitor_deaths (session_id, pid, item_id, at) VALUES (?, 1, ?, ?)').run(id, item.id, new Date(NOW).toISOString());
  return item;
}

test('criterion 3: a helper agent writing keeps a running session ok; a stopped session ignores the helper file', (t) => {
  const { db, arch, dev } = setup(t);
  const quiet = health(db, dev.id, fakeReaders());
  assert.equal(quiet.state, 'stalled');
  const busy = health(db, dev.id, fakeReaders({ transcript: NOW - 30 * MIN, helper: NOW - MIN }));
  assert.deepEqual([busy.state, busy.recommended_action], ['ok', 'none']);
  // Stopped (death detection): the helper file does not count, so minutes_quiet stays long.
  db.prepare("UPDATE sessions SET state = 'stopped' WHERE id = ?").run(arch.id);
  const stopped = health(db, arch.id, fakeReaders({ helper: NOW - MIN }));
  assert.equal(stopped.state, 'dead');
  assert.ok(stopped.minutes_quiet >= 199);
});

test('criterion 7: each of the five activity sources alone keeps the session from being quiet', (t) => {
  const { db, dev } = setup(t);
  const recent = NOW - MIN;
  assert.equal(health(db, dev.id, fakeReaders()).state, 'stalled', 'baseline: everything old is quiet');
  db.prepare('UPDATE sessions SET last_checkin_at = ? WHERE id = ?').run(new Date(recent).toISOString(), dev.id);
  assert.equal(health(db, dev.id, fakeReaders()).state, 'ok', 'roster check-in');
  db.prepare('UPDATE sessions SET last_checkin_at = ? WHERE id = ?').run(new Date(OLD).toISOString(), dev.id);
  assert.equal(health(db, dev.id, fakeReaders({ status: recent })).state, 'ok', 'session status file');
  assert.equal(health(db, dev.id, fakeReaders({ transcript: recent })).state, 'ok', 'main transcript');
  writeAction(db, dev.id, 'editing a.ts', new Date(recent));
  assert.equal(health(db, dev.id, fakeReaders()).state, 'ok', 'session_activity time');
  db.prepare('DELETE FROM session_activity').run();
  assert.equal(health(db, dev.id, fakeReaders()).state, 'stalled');
  assert.equal(health(db, dev.id, fakeReaders({ helper: recent })).state, 'ok', 'helper-agent file');
});

test('criteria 4 and 5: a manager with an open unanswered sign-off is waiting, not stuck; a developer is not', async (t) => {
  const { db, desk, arch, dev } = setup(t);
  const signoff = raiseItem(db, { kind: 'signoff', body: 'plan?', raisedBy: arch.id, addressedTo: desk.id }, new Date(NOW - 120 * MIN));
  raiseItem(db, { kind: 'signoff', body: 'plan?', raisedBy: dev.id, addressedTo: arch.id }, new Date(NOW - 120 * MIN));
  const waiting = health(db, arch.id, fakeReaders());
  assert.deepEqual([waiting.state, waiting.recommended_action, waiting.waiting_on_user], ['ok', 'none', true]);
  const developer = health(db, dev.id, fakeReaders());
  assert.deepEqual([developer.state, developer.recommended_action, developer.waiting_on_user], ['stalled', 'nudge', undefined]);
  const call = tools(db, desk.id);
  const view = await call('team_health');
  assert.equal(view.sessions.find((s: { session_id: number }) => s.session_id === arch.id).waiting_on_user, true);
  // Answered (read or not) -> normal stuck handling again.
  answerItem(db, signoff.id, 'go', new Date(NOW - 60 * MIN));
  const answered = health(db, arch.id, fakeReaders());
  assert.deepEqual([answered.state, answered.recommended_action, answered.waiting_on_user], ['stalled', 'nudge', undefined]);
  // Open for more than 24 hours -> normal stuck handling.
  raiseItem(db, { kind: 'question', body: 'old', raisedBy: arch.id, addressedTo: desk.id }, new Date(NOW - 25 * 60 * MIN));
  db.prepare("UPDATE items SET state = 'open' WHERE id = ?").run(signoff.id);
  db.prepare("UPDATE items SET created_at = ? WHERE id = ?").run(new Date(NOW - 25 * 60 * MIN).toISOString(), signoff.id);
  assert.equal(health(db, arch.id, fakeReaders()).state, 'stalled');
});

test('criteria 1 and 8: parking removes a stopped session from digest, team_health and restore_all; closes nothing; unpark brings it back', async (t) => {
  const { db, desk, arch } = setup(t);
  const item = kill(db, arch.id, desk.id);
  const call = tools(db, desk.id);
  const before = await call('front_desk_digest');
  assert.ok(before.act_on.some((a: { id: number }) => a.id === arch.id));
  assert.equal(unresolvedDeaths(db).length, 1);
  const parked = await call('park_session', { session_id: arch.id });
  assert.equal(parked.parked, true);
  assert.equal(unresolvedDeaths(db).length, 0);
  const after = await call('front_desk_digest');
  assert.equal(after.act_on.some((a: { id: number }) => a.id === arch.id), false);
  assert.notEqual(after.fingerprint, before.fingerprint);
  const team = await call('team_health');
  assert.equal(JSON.stringify(team).includes('mm-alpha-main'), false);
  const list = await call('restorable_sessions');
  assert.equal(list.architects.some((a: { session_id: number }) => a.session_id === arch.id), false);
  assert.equal((await call('restore_all')).restored.some((r: { session_id: number }) => r.session_id === arch.id), false);
  assert.equal(listItems(db, { states: ['open'] }).some((i) => i.id === item.id), true, 'parking closed no item');
  await call('unpark_session', { session_id: arch.id });
  assert.ok(unresolvedDeaths(db).some((s) => s.id === arch.id));
  assert.ok((await call('front_desk_digest')).act_on.some((a: { id: number }) => a.id === arch.id));
});

test('a parked running session is skipped by the stuck check and digest', async (t) => {
  const { db, desk, arch } = setup(t);
  const call = tools(db, desk.id);
  assert.ok((await call('front_desk_digest')).act_on.some((a: { id: number }) => a.id === arch.id));
  await call('park_session', { session_id: arch.id });
  assert.equal((await call('front_desk_digest')).act_on.some((a: { id: number }) => a.id === arch.id), false);
});

test('criterion 2: launching or restarting (reviveSession) unparks', async (t) => {
  const { db, desk, arch } = setup(t);
  const call = tools(db, desk.id);
  await call('park_session', { session_id: arch.id });
  assert.ok(requireSession(db, arch.id).parked_at !== null);
  reviveSession(db, arch.id);
  assert.equal(requireSession(db, arch.id).parked_at, null);
});

test('criterion 8: project manager parks in its own project only; others are refused', async (t) => {
  const { db, arch, dev, pm, other } = setup(t);
  const asPm = tools(db, pm.id);
  assert.equal((await asPm('park_session', { session_id: arch.id })).parked, true);
  await assert.rejects(asPm('park_session', { session_id: other.id }), /not in your project/);
  await assert.rejects(asPm('park_session', { session_id: pm.id }), /cannot park itself/);
  assert.equal((await asPm('unpark_session', { session_id: arch.id })).parked, false);
  await assert.rejects(tools(db, arch.id)('park_session', { session_id: dev.id }), /Only the front desk or a project manager/);
});

test('detectStuck raises nothing for a parked running session', (t) => {
  const { db, dev } = setup(t);
  const readers = fakeReaders();
  assert.equal(detectStuck(db, readers, new Date(NOW)).some((r) => r.session_id === dev.id), true);
  db.prepare('DELETE FROM health_episodes').run();
  db.prepare('UPDATE sessions SET parked_at = ? WHERE id = ?').run(new Date(NOW).toISOString(), dev.id);
  assert.equal(detectStuck(db, readers, new Date(NOW)).some((r) => r.session_id === dev.id), false);
});
