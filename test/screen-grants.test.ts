import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { LaunchDeps } from '../src/launch/runner.ts';
import { registerRosterTools, type ToolContext } from '../src/roster/tools.ts';
import { answerItem, answerItemWithScreen, listItems, raiseItem } from '../src/roster/items.ts';
import { addProject, requireWorkstream } from '../src/roster/projects.ts';
import { requestScreenAccess } from '../src/roster/screen-request.ts';
import { activeGrants, expireGrants, hasAccess, HH_MM, isGo, revokeGrant, REQUEST_HOURS } from '../src/roster/screen-grants.ts';
import { registerSession, setSessionState, startFrontDesk } from '../src/roster/sessions.ts';
import { tempRoster } from './helpers.ts';

const T0 = new Date('2026-12-18T10:00:00.000Z');
const at = (minutes: number) => new Date(T0.getTime() + minutes * 60_000);

function setup(t: TestContext) {
  const db = tempRoster(t);
  const desk = startFrontDesk(db, 'mm-front-desk', T0);
  const project = addProject(db, { name: 'alpha', folder: 'C:\\a' });
  const main = requireWorkstream(db, project.id, 'main');
  const arch = registerSession(db, { role: 'architect', parentId: desk.id, projectId: project.id, workstreamId: main.id, name: 'mm-alpha-main' }, T0);
  const other = registerSession(db, { role: 'developer', parentId: arch.id, projectId: project.id, workstreamId: main.id, name: 'mm-alpha-other' }, T0);
  return { db, desk, arch, other };
}

test('go rule: every clear go in the Go list is a go (criterion 1)', () => {
  const go = ['y', 'Y.', 'yes', 'Yes.', 'Yes!', 'YES!!', 'ok', 'okay', 'yes please', 'Yes, do it', 'Yes. Stop asking and do', 'yep', 'yeah', 'sure', 'go', 'go ahead', 'Go on.', 'do it', 'Do it now', 'do the run', 'Do the AI Vs AI run', 'approve', 'approved', 'allow', 'start it', 'please do', '👍', ' YES. ', 'yes\tgo',
    // Goal #159 (user, #2673: "If I tell you to do something, you do it"): any instruction counts.
    "Run the AI Vs AI again, I've been using the cold front mission, so should you.", 'Yes to both', 'run it', 'Play the cold front mission',
    'launch the game', 'carry on', 'crack on', 'continue', 'you can', 'feel free', 'can you run it again', 'just get on with it',
    "Why do you need me to type yes. I'm fucking telling you here", 'y es', 'thanks, do it', 'run', 'I want you to run it', 'just do it', 'go for it',
  ];
  for (const a of go) assert.equal(isGo(a), true, `"${a}" is a go`);
});

test('go rule: every refusal in the Refuse list is refused (criterion 1)', () => {
  const refuse = [
    'no', 'No.', 'not yet', 'not now', 'nope', 'yes but wait', 'yes, but not now', 'yes after lunch', 'wait', 'hold on', 'later', 'stop', "don't", 'do not start',
    'yes?', 'do it?', 'maybe', '', 'yesterday', 'yes-man', 'approval', 'go away',
    'do you want me to', 'okay but no', 'yes maybe', 'ok, once the build passes', "yes if it's quick",
    'ok, before lunch', 'ok before the build finishes', 'yes as long as it is quick', 'approved, subject to review', 'okay, on the condition my build is done', 'yes barring problems', 'allow nothing', 'yes without asking again', 'yes, you should wait',
    'ok, let me think about it', 'sure, hang on a sec', "yes, you can't", 'yes, I won\'t', "okay, I'll do it myself", 'yes, in an hour',
    'yes\uff1f', 'yes, but first', 'yes, instead', 'yes tonight', 'yes soon',
    // Goal #159: still refused under "if I tell you to do something, you do it".
    'run it later', 'play it safe', 'run something else', "you can't", 'you can do it tomorrow', 'carry on?', 'should you?', 'running late',
    'thanks', 'thank you', 'noted', 'cheers mate', 'is it safe', 'why', 'should I', 'do we need to', 'what for', 'hmm',
    "I'll do it", 'leave it', 'skip it', 'forget it', 'ignore that', "I'm playing", "I'm in a game", 'in a game right now', "I'm using the screen",
    "so I'll do it", "we're done", "I'm on it", 'hold off', "don't bother",
  ];
  for (const a of refuse) assert.equal(isGo(a), false, `"${a}" is not a go`);
});

test('request raises one question to the front desk and a pending grant; the gate still denies (5)', (t) => {
  const { db, desk, arch } = setup(t);
  const r = requestScreenAccess(db, arch, { reason: 'Click through the settings page', game: false }, T0);
  assert.equal(r.existing, false);
  assert.equal(r.item.kind, 'question');
  assert.equal(r.item.addressed_to, desk.id);
  assert.match(r.item.body, /^mm-alpha-main \(architect, alpha\/main\) asks to use screen control \(mouse, keyboard, screenshots\) for 2 hours from your yes\. /);
  assert.match(r.item.body, /Reason: Click through the settings page\. Answer by \d\d:\d\d (today|tomorrow) \(24 hours\)\. A clear yes or go allows; no, wait, a condition or a question refuses\.$/);
  assert.equal(r.grant.state, 'pending');
  assert.equal(r.grant.item_id, r.item.id);
  assert.equal(hasAccess(db, { rosterSessionId: arch.id }, at(1)), false);
  assert.equal(listItems(db, { states: ['open'] }).filter((i) => i.kind === 'question').length, 1);
});

test('criterion 7: the body names the 24-hour answer deadline and drops the old line', (t) => {
  const { db, arch } = setup(t);
  const r = requestScreenAccess(db, arch, { reason: 'Click through the settings page', game: false }, T0);
  assert.ok(r.item.body.includes('for 2 hours from your yes. Reason: Click through the settings page.'), r.item.body);
  const deadline = new Date(T0.getTime() + REQUEST_HOURS * 3_600_000);
  const day = deadline.toDateString() === T0.toDateString() ? 'today' : 'tomorrow';
  assert.ok(r.item.body.includes(`Answer by ${HH_MM(deadline)} ${day} (24 hours).`), r.item.body);
  assert.ok(!r.item.body.includes('Answer yes to allow, anything else refuses.'));
});

test('a game request says so in the question', (t) => {
  const { db, arch } = setup(t);
  const r = requestScreenAccess(db, arch, { reason: 'Test the mod in game', game: true }, T0);
  assert.match(r.item.body, /This includes starting or playing a game\./);
  assert.equal(r.grant.game, 1);
});

test('a second request while one is pending returns the same item and raises nothing new', (t) => {
  const { db, arch } = setup(t);
  const a = requestScreenAccess(db, arch, { reason: 'x', game: false }, T0);
  const b = requestScreenAccess(db, arch, { reason: 'y', game: false }, at(5));
  assert.equal(b.existing, true);
  assert.equal(b.item.id, a.item.id);
  assert.equal(listItems(db).length, 1);
});

test('answered "yes please" allows; "no" and "not now" refuse (5)', (t) => {
  const { db, desk, arch, other } = setup(t);
  const a = requestScreenAccess(db, arch, { reason: 'x', game: false }, T0);
  answerItem(db, a.item.id, 'yes please', at(2), desk);
  assert.equal(hasAccess(db, { rosterSessionId: arch.id }, at(3)), true);
  const b = requestScreenAccess(db, other, { reason: 'x', game: false }, T0);
  answerItem(db, b.item.id, 'not now', at(2), desk);
  assert.equal(hasAccess(db, { rosterSessionId: other.id }, at(3)), false);
  const states = db.prepare('SELECT roster_session_id, state FROM screen_grants ORDER BY id').all().map((r) => `${r.roster_session_id}:${r.state}`);
  assert.deepEqual(states, [`${arch.id}:active`, `${other.id}:refused`]);
  const c = requestScreenAccess(db, other, { reason: 'again', game: false }, at(4));
  answerItem(db, c.item.id, 'no', at(5), desk);
  assert.equal(hasAccess(db, { rosterSessionId: other.id }, at(6)), false);
});

test('the grant lasts 2 hours from the yes (6)', (t) => {
  const { db, desk, arch } = setup(t);
  const a = requestScreenAccess(db, arch, { reason: 'x', game: false }, T0);
  answerItem(db, a.item.id, 'yes', at(10), desk);
  assert.equal(hasAccess(db, { rosterSessionId: arch.id }, at(10 + 119)), true);
  assert.equal(hasAccess(db, { rosterSessionId: arch.id }, at(10 + 121)), false);
});

test('stopped session loses access (6)', (t) => {
  const { db, desk, arch } = setup(t);
  const a = requestScreenAccess(db, arch, { reason: 'x', game: false }, T0);
  answerItem(db, a.item.id, 'yes', at(1), desk);
  assert.equal(hasAccess(db, { rosterSessionId: arch.id }, at(2)), true);
  setSessionState(db, arch.id, 'stopped');
  assert.equal(hasAccess(db, { rosterSessionId: arch.id }, at(3)), false);
});

test('revoke ends access at once; only the front desk or the owner may revoke (6, gap 12)', (t) => {
  const { db, desk, arch, other } = setup(t);
  const a = requestScreenAccess(db, arch, { reason: 'x', game: false }, T0);
  answerItem(db, a.item.id, 'yes', at(1), desk);
  assert.throws(() => revokeGrant(db, a.grant.id, other, at(2)), /Only the front desk/);
  assert.equal(hasAccess(db, { rosterSessionId: arch.id }, at(2)), true);
  revokeGrant(db, a.grant.id, desk, at(3));
  assert.equal(hasAccess(db, { rosterSessionId: arch.id }, at(3)), false);
  const b = requestScreenAccess(db, arch, { reason: 'x', game: false }, at(4));
  answerItem(db, b.item.id, 'ok', at(5), desk);
  revokeGrant(db, b.grant.id, arch, at(6));
  assert.equal(hasAccess(db, { rosterSessionId: arch.id }, at(7)), false);
});

test("a grant for session A leaves session B denied (7)", (t) => {
  const { db, desk, arch, other } = setup(t);
  const a = requestScreenAccess(db, arch, { reason: 'x', game: false }, T0);
  answerItem(db, a.item.id, 'yes', at(1), desk);
  assert.equal(hasAccess(db, { rosterSessionId: other.id }, at(2)), false);
  assert.equal(hasAccess(db, { rosterSessionId: other.id, claudeSessionId: 'zzz' }, at(2)), false);
});

test('a game check needs a game grant', (t) => {
  const { db, desk, arch } = setup(t);
  const a = requestScreenAccess(db, arch, { reason: 'x', game: false }, T0);
  answerItem(db, a.item.id, 'yes', at(1), desk);
  assert.equal(hasAccess(db, { rosterSessionId: arch.id, game: true }, at(2)), false);
});

test('a request unanswered for 24 hours is refused; a late yes does not grant', (t) => {
  const { db, desk, arch } = setup(t);
  const a = requestScreenAccess(db, arch, { reason: 'x', game: false }, T0);
  assert.equal(a.grant.expires_at, new Date(T0.getTime() + REQUEST_HOURS * 3_600_000).toISOString());
  assert.equal(hasAccess(db, { rosterSessionId: arch.id }, at(23 * 60 + 59)), false);
  const late = answerItemWithScreen(db, a.item.id, 'yes', at(25 * 60), desk);
  assert.equal(hasAccess(db, { rosterSessionId: arch.id }, at(25 * 60 + 1)), false);
  assert.equal(late.screen?.state, 'refused');
  assert.equal(late.screen?.why, `the request ran out at ${HH_MM(at(24 * 60))}`);
  const b = requestScreenAccess(db, arch, { reason: 'again', game: false }, at(25 * 60 + 10));
  assert.notEqual(b.item.id, a.item.id);
});

test('criterion 2: "Yes. Stop asking and do" at 4 h 15 min opens access until 2 hours after the answer', (t) => {
  const { db, desk, arch } = setup(t);
  const a = requestScreenAccess(db, arch, { reason: 'x', game: false }, T0);
  const answered = answerItemWithScreen(db, a.item.id, 'Yes. Stop asking and do', at(255), desk);
  assert.deepEqual(answered.screen, { state: 'active', until: HH_MM(at(255 + 120)) });
  assert.equal(hasAccess(db, { rosterSessionId: arch.id }, at(255 + 119)), true);
  assert.equal(hasAccess(db, { rosterSessionId: arch.id }, at(255 + 121)), false);
});

test('criterion 3: "yes" at 25 h is refused and the reply says the request ran out', (t) => {
  const { db, desk, arch } = setup(t);
  const a = requestScreenAccess(db, arch, { reason: 'x', game: false }, T0);
  const r = answerItemWithScreen(db, a.item.id, 'yes', at(25 * 60), desk);
  assert.equal(r.screen?.state, 'refused');
  assert.equal(r.screen?.why, `the request ran out at ${HH_MM(at(24 * 60))}`);
  assert.equal(hasAccess(db, { rosterSessionId: arch.id }, at(25 * 60)), false);
});

test('criterion 4: a request whose session has stopped, answered "yes", is refused with that reason', (t) => {
  const { db, desk, arch } = setup(t);
  const a = requestScreenAccess(db, arch, { reason: 'x', game: false }, T0);
  setSessionState(db, arch.id, 'stopped');
  const r = answerItemWithScreen(db, a.item.id, 'yes', at(5), desk);
  assert.deepEqual(r.screen, { state: 'refused', why: 'the asking session has stopped' });
  assert.equal(db.prepare('SELECT state FROM screen_grants WHERE id = ?').get(a.grant.id)?.state, 'refused');
});

test('criterion 5: "yes but wait" is refused with "not a clear go"', (t) => {
  const { db, desk, arch } = setup(t);
  const a = requestScreenAccess(db, arch, { reason: 'x', game: false }, T0);
  const r = answerItemWithScreen(db, a.item.id, 'yes but wait', at(5), desk);
  assert.deepEqual(r.screen, { state: 'refused', why: 'not a clear go' });
  assert.equal(hasAccess(db, { rosterSessionId: arch.id }, at(6)), false);
});

test('a plain answer to a non-screen item has no screen field', (t) => {
  const { db, desk } = setup(t);
  const note = raiseItem(db, { kind: 'question', body: 'Pick one', raisedBy: desk.id, addressedTo: desk.id }, T0);
  assert.equal(answerItemWithScreen(db, note.id, 'yes', at(1), desk).screen, undefined);
});

test('a request whose session stopped is refused by expireGrants at once (send-back 1)', (t) => {
  const { db, arch } = setup(t);
  const a = requestScreenAccess(db, arch, { reason: 'x', game: false }, T0);
  setSessionState(db, arch.id, 'stopped');
  expireGrants(db, at(1));
  assert.equal(db.prepare('SELECT state FROM screen_grants WHERE id = ?').get(a.grant.id)?.state, 'refused');
});

test('a request already closed gives no access: a "yes" after refusal says already closed (send-back 2)', (t) => {
  const { db, desk, arch } = setup(t);
  const a = requestScreenAccess(db, arch, { reason: 'x', game: false }, T0);
  db.prepare("UPDATE screen_grants SET state = 'refused' WHERE id = ?").run(a.grant.id);
  const r = answerItemWithScreen(db, a.item.id, 'yes', at(5), desk);
  assert.deepEqual(r.screen, { state: 'refused', why: 'the request was already closed' });
  assert.equal(hasAccess(db, { rosterSessionId: arch.id }, at(6)), false);
});

test('active grants list for the panel, expired ones drop out and the next write marks them expired', (t) => {
  const { db, desk, arch, other } = setup(t);
  const a = requestScreenAccess(db, arch, { reason: 'x', game: false }, T0);
  answerItem(db, a.item.id, 'yes', at(1), desk);
  const list = activeGrants(db, at(2));
  assert.equal(list.length, 1);
  assert.equal(list[0].session_name, 'mm-alpha-main');
  assert.equal(activeGrants(db, at(200)).length, 0);
  requestScreenAccess(db, other, { reason: 'x', game: false }, at(200));
  assert.equal(db.prepare('SELECT state FROM screen_grants WHERE id = ?').get(a.grant.id)?.state, 'expired');
});

// Through the tool layer (send-back 1): who may answer a screen-control request.
type Json = any; // eslint-disable-line @typescript-eslint/no-explicit-any
async function viaTools(t: TestContext) {
  const { db, desk, arch, other } = setup(t);
  const as = async (sessionId: number, role: 'front-desk' | 'architect' | 'developer') => {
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
  return { db, desk, arch, other, as };
}

test('through the tools: a session answering its own request "yes" is refused and the gate still denies', async (t) => {
  const { db, desk, arch, other, as } = await viaTools(t);
  const archCall = await as(arch.id, 'architect');
  const req = (await archCall('request_screen_access', { reason: 'click around' })).json();
  assert.equal(typeof req.item_id, 'number');
  const self = await archCall('answer_item', { item_id: req.item_id, answer: 'yes' });
  assert.equal(self.error, true);
  assert.match(self.text, /Only the front desk answers a screen-control request/);
  const devCall = await as(other.id, 'developer');
  const dev = await devCall('answer_item', { item_id: req.item_id, answer: 'yes' });
  assert.equal(dev.error, true);
  assert.match(dev.text, /Only the front desk answers a screen-control request/);
  assert.equal(hasAccess(db, { rosterSessionId: arch.id }, new Date()), false);
  assert.equal(db.prepare('SELECT state FROM screen_grants WHERE id = ?').get(req.grant_id)?.state, 'pending');
  const deskCall = await as(desk.id, 'front-desk');
  const ok = await deskCall('answer_item', { item_id: req.item_id, answer: 'yes please' });
  assert.equal(ok.error, false, ok.text);
  assert.equal(hasAccess(db, { rosterSessionId: arch.id }, new Date()), true);
});

test('through the tools: the front desk answering "no" refuses; plain answerItem without an answerer activates nothing', async (t) => {
  const { db, desk, arch, as } = await viaTools(t);
  const req = (await (await as(arch.id, 'architect'))('request_screen_access', { reason: 'x' })).json();
  await (await as(desk.id, 'front-desk'))('answer_item', { item_id: req.item_id, answer: 'not now' });
  assert.equal(db.prepare('SELECT state FROM screen_grants WHERE id = ?').get(req.grant_id)?.state, 'refused');
  const again = requestScreenAccess(db, arch, { reason: 'y', game: false }, new Date());
  answerItem(db, again.item.id, 'yes');
  assert.equal(hasAccess(db, { rosterSessionId: arch.id }, new Date()), false);
});

test('through the tools: answer_item reply says whether screen control opened (criterion 6; gap 5 real clock)', async (t) => {
  const { db, desk, arch, as } = await viaTools(t);
  const archCall = await as(arch.id, 'architect');
  const deskCall = await as(desk.id, 'front-desk');
  const yes = (await archCall('request_screen_access', { reason: 'click around' })).json();
  const okReply = (await deskCall('answer_item', { item_id: yes.item_id, answer: 'yes' })).json();
  assert.match(okReply.screen.until, /^\d\d:\d\d$/);
  assert.deepEqual(okReply.screen, { state: 'active', until: okReply.screen.until });
  assert.equal(hasAccess(db, { rosterSessionId: arch.id }, new Date()), true);
  const no = (await archCall('request_screen_access', { reason: 'again' })).json();
  const noReply = (await deskCall('answer_item', { item_id: no.item_id, answer: 'no' })).json();
  assert.deepEqual(noReply.screen, { state: 'refused', why: 'not a clear go' });
});
