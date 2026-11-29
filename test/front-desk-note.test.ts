import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { raiseItem } from '../src/roster/items.ts';
import { addProject } from '../src/roster/projects.ts';
import { registerSession, startFrontDesk } from '../src/roster/sessions.ts';
import { FRESH_NOTE_MAX, registerFreshStartTools, type FreshState } from '../src/roster/tools-fresh-start.ts';
import { frontDeskStartText, type ToolContext } from '../src/roster/tools.ts';
import { tempRoster } from './helpers.ts';

const pluginRoot = join(import.meta.dirname, '..');
type Handler = (args: Record<string, unknown>) => { content: { text: string }[]; isError?: boolean };

function setup(t: TestContext, role: 'front-desk' | 'architect' = 'front-desk') {
  const db = tempRoster(t);
  const desk = startFrontDesk(db);
  const arch = registerSession(db, { role: 'architect', name: 'mm-arch' });
  let now = Date.parse('2026-11-29T09:00:00Z');
  const ctx: ToolContext = { db, identity: { sessionId: role === 'front-desk' ? desk.id : arch.id, role }, pluginRoot, launch: undefined as never };
  const tools = new Map<string, Handler>();
  registerFreshStartTools({ registerTool: (name: string, _c: unknown, h: Handler) => tools.set(name, h) } as unknown as McpServer, ctx, { now: () => now });
  const note = (text: string) => tools.get('front_desk_note')!({ text });
  const fresh = (action: string) => {
    const r = tools.get('front_desk_fresh_start')!({ action });
    return r.isError === true ? r.content[0].text : (JSON.parse(r.content[0].text) as FreshState);
  };
  return { db, desk, arch, note, fresh, advance: (ms: number) => (now += ms), now: () => now };
}

test('front_desk_note stores one note, overwriting the last, and refuses more than 2,000 characters', (t) => {
  const { db, note, fresh, advance, now } = setup(t);
  assert.equal(note('first').isError, undefined);
  advance(1000);
  assert.equal(note('second').isError, undefined);
  fresh('begin'); // the pane cleared: only then does the start text carry the note
  assert.equal(frontDeskStartText(db, pluginRoot, startFrontDesk(db), now()).includes('second'), true);
  const long = note('x'.repeat(FRESH_NOTE_MAX + 1));
  assert.equal(long.isError, true);
  assert.match(long.content[0].text, /limit is 2000/);
  assert.equal(note('x'.repeat(FRESH_NOTE_MAX)).isError, undefined);
});

test('both tools refuse a caller that is not the front desk', (t) => {
  const { note, fresh } = setup(t, 'architect');
  assert.equal(note('hello').isError, true);
  assert.match(note('hello').content[0].text, /front desk only/);
  assert.match(fresh('state') as string, /front desk only/);
});

test('start_front_desk text carries the note once, then marks it read', (t) => {
  const { db, desk, note, fresh, advance, now } = setup(t);
  note('User is choosing the invoice layout; I promised to ask Beta about the deadline.');
  fresh('begin');
  advance(60_000);
  const first = frontDeskStartText(db, pluginRoot, desk, now());
  assert.equal(first.split('invoice layout').length - 1, 1);
  assert.match(first, /Handover note from your previous conversation/);
  const second = frontDeskStartText(db, pluginRoot, desk, now());
  assert.equal(second.includes('invoice layout'), false);
  assert.equal(second.includes('Handover note'), false);
});

test('a note from another day is not handed over', (t) => {
  const { db, desk, note, fresh, advance, now } = setup(t);
  note('old news');
  fresh('begin');
  advance(13 * 60 * 60_000);
  assert.equal(frontDeskStartText(db, pluginRoot, desk, now()).includes('old news'), false);
});

test('the marks: request, note ready, expire, begin, finish', (t) => {
  const { note, fresh, advance } = setup(t);
  let s = fresh('state') as FreshState;
  assert.deepEqual([s.limit_tokens, s.requested_at, s.note_ready, s.pending_at, s.unseen_open], [200_000, null, false, null, 0]);
  s = fresh('request') as FreshState;
  assert.equal(s.requested_at, s.now);
  assert.equal(s.note_ready, false);
  advance(5000);
  note('handover');
  assert.equal((fresh('state') as FreshState).note_ready, true);
  s = fresh('begin') as FreshState;
  assert.notEqual(s.requested_at, null); // begin keeps the request: an abort before the clear can try again
  assert.equal(s.pending_at, s.now);
  s = fresh('abort') as FreshState;
  assert.deepEqual([s.pending_at, s.note_ready], [null, true]);
  fresh('begin');
  s = fresh('finish') as FreshState;
  assert.deepEqual([s.pending_at, s.requested_at], [null, null]);
  fresh('request');
  s = fresh('expire') as FreshState;
  assert.equal(s.requested_at, null);
  assert.equal(s.expired_at, s.now);
  s = fresh('request') as FreshState;
  assert.equal(s.expired_at, null); // a new request clears the expiry
  assert.equal((fresh('cancel') as FreshState).requested_at, null);
});

test('state: the limit is the largest among live projects; unseen sign-offs and questions to the desk are counted', (t) => {
  const { db, desk, arch, fresh } = setup(t);
  addProject(db, { name: 'a', folder: 'C:/a' });
  assert.equal((fresh('state') as FreshState).limit_tokens, 200_000);
  db.prepare("UPDATE projects SET context_limit_tokens = 350000 WHERE name = 'a'").run();
  assert.equal((fresh('state') as FreshState).limit_tokens, 350_000);
  db.prepare("UPDATE projects SET archived_at = '2026-11-01T00:00:00Z' WHERE name = 'a'").run();
  assert.equal((fresh('state') as FreshState).limit_tokens, 200_000);
  const so = raiseItem(db, { kind: 'signoff', body: 's', raisedBy: arch.id, addressedTo: desk.id });
  raiseItem(db, { kind: 'question', body: 'q', raisedBy: arch.id, addressedTo: desk.id });
  raiseItem(db, { kind: 'info', body: 'i', raisedBy: arch.id, addressedTo: desk.id });
  assert.equal((fresh('state') as FreshState).unseen_open, 2);
  db.prepare('UPDATE items SET seen = 1 WHERE id = ?').run(so.id);
  assert.equal((fresh('state') as FreshState).unseen_open, 1);
});

test('a note without a clear is never shown: cancel and expire delete it, and a manual start shows none', (t) => {
  const { db, desk, note, fresh, advance, now } = setup(t);
  fresh('request');
  advance(1000);
  note('left over from a request that came to nothing');
  // No clear happened (no pending mark): a manual start does not show the note or the restart line.
  assert.equal(frontDeskStartText(db, pluginRoot, desk, now()).includes('left over'), false);
  fresh('cancel');
  fresh('begin'); // even a later pending mark finds no note: cancel deleted it
  assert.equal(frontDeskStartText(db, pluginRoot, desk, now()).includes('left over'), false);
  fresh('finish');
  fresh('request');
  advance(1000);
  note('second leftover');
  fresh('expire');
  fresh('begin');
  assert.equal(frontDeskStartText(db, pluginRoot, desk, now()).includes('second leftover'), false);
});

test('the note survives finish: the pane ends the pending mark before the fresh front desk reads its start text', (t) => {
  const { db, desk, note, fresh, advance, now } = setup(t);
  fresh('request');
  advance(1000);
  note('User is halfway through the invoice layout.');
  fresh('begin');
  fresh('finish'); // the real order: clear, start command queued, finish, then the start command runs start_front_desk
  advance(5000);
  assert.equal(frontDeskStartText(db, pluginRoot, desk, now()).includes('invoice layout'), true);
  assert.equal(frontDeskStartText(db, pluginRoot, desk, now()).includes('invoice layout'), false);
});

test('an aborted clear hands no note to a manual start', (t) => {
  const { db, desk, note, fresh, advance, now } = setup(t);
  fresh('request');
  advance(1000);
  note('User is halfway through the invoice layout.');
  fresh('begin');
  fresh('abort');
  assert.equal(frontDeskStartText(db, pluginRoot, desk, now()).includes('invoice layout'), false);
});
