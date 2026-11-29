import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { runSessionStartHook } from '../src/hooks/session-start.ts';
import { getItem, raiseItem } from '../src/roster/items.ts';
import { addProject, addWorkstream, requireWorkstream, setProjectRules } from '../src/roster/projects.ts';
import { getSession, registerSession, startFrontDesk } from '../src/roster/sessions.ts';
import { tempDir, tempRoster } from './helpers.ts';

test('SessionStart checks in and puts open items for this session into context', (t) => {
  const db = tempRoster(t);
  const desk = startFrontDesk(db);
  const project = addProject(db, { name: 'alpha', folder: 'C:\\a' });
  const main = requireWorkstream(db, project.id, 'main');
  const arch = registerSession(db, { role: 'architect', parentId: desk.id, projectId: project.id, workstreamId: main.id, name: 'mm-alpha-main' }, new Date('2026-10-21T08:00:00.000Z'));
  const item = raiseItem(db, { kind: 'question', body: 'Use Postgres?', addressedTo: arch.id, raisedBy: desk.id });
  const env = { MM_SESSION_ID: String(arch.id), MM_ROLE: 'architect', MM_ROSTER_DB: process.env.MM_ROSTER_DB };
  const now = new Date('2026-10-21T09:00:00.000Z');
  const output = runSessionStartHook(env, now);
  assert.equal(output?.hookSpecificOutput.hookEventName, 'SessionStart');
  assert.match(output?.hookSpecificOutput.additionalContext ?? '', new RegExp(`roster session #${arch.id} \\(architect\\)`));
  assert.match(output?.hookSpecificOutput.additionalContext ?? '', new RegExp(`#${item.id} \\[question, open\\] Use Postgres\\?`));
  assert.equal(getSession(db, arch.id)?.last_checkin_at, now.toISOString());
  assert.equal(getItem(db, item.id)?.seen, 1);
});

test('SessionStart does nothing without MM_SESSION_ID and creates no database', (t) => {
  const path = join(tempDir(t), 'never.db');
  assert.equal(runSessionStartHook({ MM_ROSTER_DB: path }), null);
  assert.equal(existsSync(path), false);
});

test('the SessionStart entry script is silent outside Multi-Manager sessions', () => {
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('MM_')));
  const result = spawnSync(process.execPath, [join(import.meta.dirname, '..', 'scripts', 'session-start-hook.ts')], { env, input: '{}', encoding: 'utf8' });
  assert.equal(result.status, 0);
  assert.equal(result.stdout, '');
});

test('SessionStart shows a project\'s standing rules verbatim to its sessions, and nothing to the front desk', (t) => {
  const db = tempRoster(t);
  const desk = startFrontDesk(db);
  const rules = '  No production deploy without my go.\n\nPush after each merge.  ';
  const project = addProject(db, { name: 'alpha', folder: 'C:\\a', standingRules: rules });
  const plain = addProject(db, { name: 'beta', folder: 'C:\\b' });
  const main = requireWorkstream(db, project.id, 'main');
  const pmStream = addWorkstream(db, 'alpha', { name: 'pm', branch: 'main' });
  const pm = registerSession(db, { role: 'project-manager', parentId: desk.id, projectId: project.id, workstreamId: pmStream.id, name: 'pm' });
  const arch = registerSession(db, { role: 'architect', parentId: pm.id, projectId: project.id, workstreamId: main.id, name: 'arch' });
  const dev = registerSession(db, { role: 'developer', parentId: arch.id, projectId: project.id, workstreamId: main.id, name: 'dev' });
  const other = registerSession(db, { role: 'architect', parentId: desk.id, projectId: plain.id, workstreamId: requireWorkstream(db, plain.id, 'main').id, name: 'b' });
  const header = 'Standing user rules for alpha (verbatim, they apply to all your work):\n' + rules;
  const start = (s: { id: number }, role?: string) =>
    runSessionStartHook({ MM_SESSION_ID: String(s.id), MM_ROLE: role, MM_ROSTER_DB: process.env.MM_ROSTER_DB })?.hookSpecificOutput.additionalContext ?? '';
  // No summary: managers get the full text exactly as before (criterion 2).
  for (const [s, role] of [[pm, 'project-manager'], [arch, 'architect']] as const) {
    assert.ok(start(s, role).endsWith(header), `${role}`);
  }
  // Developers get one pointer line, never the rules (criterion 3).
  const devLine = 'Standing user rules exist for alpha; your task file carries the ones that apply to this task. Full verbatim text: list_projects.';
  const devText = start(dev, 'developer');
  assert.ok(devText.endsWith(devLine), devText);
  assert.ok(!devText.includes('No production deploy'));
  for (const s of [desk, other]) {
    assert.doesNotMatch(start(s), /Standing user rules/);
  }

  // Fresh summary: managers get the short form and not the full text (criterion 1); developers unchanged.
  setProjectRules(db, 'alpha', rules, '- "No production deploy" without go\n- push after merge');
  const short = 'Standing user rules for alpha (short form; full verbatim text: list_projects):\n- "No production deploy" without go\n- push after merge';
  for (const [s, role] of [[pm, 'project-manager'], [arch, 'architect']] as const) {
    const text = start(s, role);
    assert.ok(text.endsWith(short), text);
    assert.ok(!text.includes('Push after each merge.'));
  }
  assert.ok(start(dev, 'developer').endsWith(devLine));
  assert.ok(!start(dev, 'developer').includes('short form'));

  // Rules change without a new summary: stale, so the full new text shows (criterion 4).
  setProjectRules(db, 'alpha', 'New rule.');
  assert.ok(start(arch, 'architect').endsWith('Standing user rules for alpha (verbatim, they apply to all your work):\nNew rule.'));
});
