import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { LaunchDeps } from '../src/launch/runner.ts';
import { addProject, addWorkstream, requireWorkstream } from '../src/roster/projects.ts';
import { registerSession, startFrontDesk } from '../src/roster/sessions.ts';
import { registerRosterTools, type ToolContext } from '../src/roster/tools.ts';
import { tempRoster } from './helpers.ts';

type Role = 'front-desk' | 'project-manager' | 'architect';
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;

async function world(t: TestContext) {
  const db = tempRoster(t);
  const desk = startFrontDesk(db);
  const alpha = addProject(db, { name: 'alpha', folder: 'C:\\a' });
  addProject(db, { name: 'beta', folder: 'C:\\b' });
  const main = requireWorkstream(db, alpha.id, 'main');
  const pmStream = addWorkstream(db, 'alpha', { name: 'pm', branch: 'main' });
  const pm = registerSession(db, { role: 'project-manager', parentId: desk.id, projectId: alpha.id, workstreamId: pmStream.id, name: 'pm-alpha' });
  const arch = registerSession(db, { role: 'architect', parentId: pm.id, projectId: alpha.id, workstreamId: main.id, name: 'arch-alpha' });
  const betaId = (db.prepare("SELECT id FROM projects WHERE name = 'beta'").get() as { id: number }).id;
  const betaStream = addWorkstream(db, 'beta', { name: 'pm', branch: 'main' });
  const betaPm = registerSession(db, { role: 'project-manager', parentId: desk.id, projectId: betaId, workstreamId: betaStream.id, name: 'pm-beta' });
  const as = async (sessionId: number, role: Role) => {
    const ctx: ToolContext = { db, identity: { sessionId, role }, pluginRoot: '.', launch: { db, deps: {} as LaunchDeps, pluginRoot: '.', env: {} } };
    const server = new McpServer({ name: 'test', version: '0.0.0' });
    registerRosterTools(server, ctx);
    const [a, b] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: 'c', version: '0.0.0' });
    await Promise.all([server.connect(a), client.connect(b)]);
    t.after(() => client.close());
    return async (name: string, args: Record<string, unknown> = {}) => {
      const r = (await client.callTool({ name, arguments: args })) as { content: { text: string }[]; isError?: boolean };
      const text = r.content.map((c) => c.text).join('\n');
      return { error: r.isError === true, text, json: (): Json => JSON.parse(text) };
    };
  };
  return { db, desk, alpha, pm, arch, betaPm, as };
}

test('raise_item of kind info returns no nudge (collected in the digest); other kinds still nudge', async (t) => {
  const { desk, pm, arch, as } = await world(t);
  const call = await as(arch.id, 'architect');
  const info = (await call('raise_item', { kind: 'info', body: 'fyi' })).json();
  assert.equal(info.item.addressed_to, pm.id);
  assert.equal(info.nudge, null);
  assert.equal(info.nudge_skipped, 'collected_in_digest');
  assert.equal(info.watcher_nudge, undefined);
  const signoff = (await call('raise_item', { kind: 'signoff', body: 'Plan' })).json();
  // Addressed to the front desk: no message, its pane finds the item (task 049).
  assert.equal(signoff.item.addressed_to, desk.id);
  assert.equal(signoff.nudge, null);
  assert.equal(signoff.nudge_skipped, 'front_desk_pane');
  assert.match(signoff.note, /no message needed/);
  const done = (await call('raise_item', { kind: 'done', body: 'x' })).json();
  assert.deepEqual(done.nudge, { to: pm.name, message: `check roster item #${done.item.id}` });
});

test('status items carry the raiser role, so the pane can file done reports by it', async (t) => {
  const { desk, arch, as } = await world(t);
  await (await as(arch.id, 'architect'))('raise_item', { kind: 'done', body: 'x', addressed_to: desk.id });
  const status = (await (await as(desk.id, 'front-desk'))('status')).json();
  const roles = [...status.needs_action, ...status.for_information].map((i: Json) => [i.kind, i.raised_by_role]);
  assert.deepEqual(roles, [['done', 'architect']]);
});

test('an item for the front desk gets no nudge, any kind; one for an architect or project manager keeps its nudge (task 049)', async (t) => {
  const { desk, pm, arch, as } = await world(t);
  const fromArch = await as(arch.id, 'architect');
  for (const kind of ['signoff', 'question', 'blocked', 'done']) {
    const r = (await fromArch('raise_item', { kind, body: 'x', addressed_to: desk.id })).json();
    assert.equal(r.nudge, null, kind);
    assert.equal(r.nudge_skipped, 'front_desk_pane', kind);
  }
  // Addressed to the project manager: the nudge stays.
  const toPm = (await fromArch('raise_item', { kind: 'question', body: 'x', addressed_to: pm.id })).json();
  assert.deepEqual(toPm.nudge, { to: pm.name, message: `check roster item #${toPm.item.id}` });
  // A project manager raising to an architect keeps the nudge too.
  const fromPm = await as(pm.id, 'project-manager');
  const toArch = (await fromPm('raise_item', { kind: 'question', body: 'x', addressed_to: arch.id })).json();
  assert.deepEqual(toArch.nudge, { to: arch.name, message: `check roster item #${toArch.item.id}` });
});

test('front desk raising its own question or signoff: no nudge, lands in needs_action; answering closes it with no nudge (task 053)', async (t) => {
  const { desk, as } = await world(t);
  const call = await as(desk.id, 'front-desk');
  for (const kind of ['question', 'signoff']) {
    const raised = (await call('raise_item', { kind, body: 'Deploy now?' })).json();
    assert.equal(raised.item.addressed_to, desk.id);
    assert.equal(raised.nudge, null);
    assert.equal(raised.nudge_skipped, 'front_desk_pane');
    assert.match(raised.note, /Shown in your panel's Needs you\. When the user answers in chat, call answer_item with their words verbatim\./);
    const status = (await call('status')).json();
    assert.ok(status.needs_action.some((i: Json) => i.id === raised.item.id), `${kind} is in needs_action`);
    const answered = (await call('answer_item', { item_id: raised.item.id, answer: '  yes, go  ' })).json();
    assert.equal(answered.item.answer, '  yes, go  ');
    assert.equal(answered.item.state, 'closed');
    assert.equal(answered.nudge, null);
    assert.equal(answered.nudge_skipped, 'own_question');
  }
});

test("an architect's answered question still nudges the architect (task 053)", async (t) => {
  const { desk, arch, as } = await world(t);
  const raised = (await (await as(arch.id, 'architect'))('raise_item', { kind: 'question', body: 'x' })).json();
  const answered = (await (await as(desk.id, 'front-desk'))('answer_item', { item_id: raised.item.id, answer: 'yes' })).json();
  assert.equal(answered.item.state, 'answered');
  assert.deepEqual(answered.nudge, { to: arch.name, message: `check roster item #${raised.item.id}` });
});

test('raise_item info that asks the user to decide is saved with a warning; a plain report has none (task 053)', async (t) => {
  const { arch, as } = await world(t);
  const call = await as(arch.id, 'architect');
  const ask = (await call('raise_item', { kind: 'info', body: 'Please show the user this draft of the standing rules and set them only if they agree.' })).json();
  assert.equal(ask.item.kind, 'info');
  assert.match(ask.warning, /seems to ask the user to decide/);
  const plain = (await call('raise_item', { kind: 'info', body: 'Task 052 merged, tests pass.' })).json();
  assert.equal(plain.warning, undefined);
});

test('057: an info item that reports finished work, for the front desk, says the front desk is woken; a progress note keeps the old note', async (t) => {
  const { desk, arch, as } = await world(t);
  const call = await as(arch.id, 'architect');
  const finished = (await call('raise_item', { kind: 'info', body: 'Done and installed: X', addressed_to: desk.id })).json();
  assert.equal(finished.nudge, null);
  assert.equal(finished.note, 'Finished work: the front desk is woken and tells the user.');
  const progress = (await call('raise_item', { kind: 'info', body: 'Cause found, fix under way', addressed_to: desk.id })).json();
  assert.equal(progress.note, 'Collected in the front desk digest; no message needed.');
  // Finished work addressed to the project manager keeps the old note: it is not the front desk.
  const toPm = (await call('raise_item', { kind: 'info', body: 'Done and installed: X' })).json();
  assert.equal(toPm.note, 'Collected in the front desk digest; no message needed.');
});
