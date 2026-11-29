import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  DEFAULT_APPROVAL_RULES,
  DEFAULT_IDLE_STOP_MINUTES,
  addProject,
  addWorkstream,
  getCodeGraph,
  setCodeGraph,
  getProject,
  listProjects,
  listWorkstreams,
  setProjectRules,
  freshRulesSummary,
} from '../src/roster/projects.ts';
import { tempRoster } from './helpers.ts';

test('a new project gets the spec defaults and a main workstream', (t) => {
  const db = tempRoster(t);
  const project = addProject(db, { name: 'alpha', folder: 'C:\\work\\alpha' });
  assert.equal(project.name, 'alpha');
  assert.equal(project.folder, 'C:\\work\\alpha');
  assert.equal(project.permission_mode, 'dangerously-skip-permissions');
  assert.equal(
    project.approval_rules,
    "User signs off on the high-level plan and the high-level testing approach: unit tests, end-to-end tests, and the architect's own browser click-through of every user-facing change to judge UI design and flow",
  );
  assert.equal(project.approval_rules, DEFAULT_APPROVAL_RULES);
  assert.equal(project.idle_stop_minutes, DEFAULT_IDLE_STOP_MINUTES);
  assert.equal(project.daily_budget_usd, null);
  assert.deepEqual(listWorkstreams(db, 'alpha').map((w) => [w.name, w.branch]), [['main', 'main']]);
});

test('settings and extra workstreams are stored; main may use another branch', (t) => {
  const db = tempRoster(t);
  addProject(db, {
    name: 'beta',
    folder: 'C:\\work\\beta',
    permissionMode: 'default',
    approvalRules: 'Sign off on everything',
    idleStopMinutes: 30,
    dailyBudgetUsd: 25,
    workstreams: [{ name: 'main', branch: 'master' }, { name: 'ui', branch: 'feature/ui' }],
  });
  const project = getProject(db, 'beta');
  assert.equal(project?.permission_mode, 'default');
  assert.equal(project?.approval_rules, 'Sign off on everything');
  assert.equal(project?.idle_stop_minutes, 30);
  assert.equal(project?.daily_budget_usd, 25);
  assert.deepEqual(listWorkstreams(db, 'beta').map((w) => [w.name, w.branch]), [['main', 'master'], ['ui', 'feature/ui']]);
});

test('project names are unique', (t) => {
  const db = tempRoster(t);
  addProject(db, { name: 'alpha', folder: 'C:\\a' });
  assert.throws(() => addProject(db, { name: 'alpha', folder: 'C:\\b' }), /Project "alpha" already exists/);
  assert.equal(listProjects(db).length, 1);
});

test('workstreams can be added later, once per name', (t) => {
  const db = tempRoster(t);
  addProject(db, { name: 'alpha', folder: 'C:\\a' });
  assert.equal(addWorkstream(db, 'alpha', { name: 'api', branch: 'feature/api' }).branch, 'feature/api');
  assert.throws(() => addWorkstream(db, 'alpha', { name: 'api', branch: 'x' }), /Workstream "api" already exists in alpha/);
  assert.throws(() => addWorkstream(db, 'nope', { name: 'api', branch: 'x' }), /Unknown project "nope"/);
});

test('standing rules: add_project stores them, set_project_rules replaces them byte for byte, empty clears', (t) => {
  const db = tempRoster(t);
  const first = addProject(db, { name: 'alpha', folder: 'C:\\a', standingRules: 'No deploy.' });
  assert.equal(first.standing_rules, 'No deploy.');
  assert.equal(addProject(db, { name: 'beta', folder: 'C:\\b' }).standing_rules, null);
  const words = '\n  Push after each merge.\r\n  Close tabs by pid only.  \n';
  assert.equal(setProjectRules(db, 'alpha', words).standing_rules, words);
  assert.equal(listProjects(db).find((p) => p.name === 'alpha')?.standing_rules, words);
  assert.equal(setProjectRules(db, 'alpha', '').standing_rules, null);
});

test('rules summary: set, stale after a rules change, cleared by "" or by clearing the rules, refused over 1500 chars', (t) => {
  const db = tempRoster(t);
  addProject(db, { name: 'alpha', folder: 'C:\\a' });
  const set = setProjectRules(db, 'alpha', 'Rule one.\nRule two.', '- one\n- two');
  assert.equal(set.standing_rules_summary, '- one\n- two');
  assert.equal(freshRulesSummary(set), '- one\n- two');
  assert.equal(listProjects(db)[0]?.standing_rules_summary, '- one\n- two');
  // Same rules, no summary: summary kept and still fresh.
  assert.equal(freshRulesSummary(setProjectRules(db, 'alpha', 'Rule one.\nRule two.')), '- one\n- two');
  // New rules, no summary: old summary kept but stale.
  const stale = setProjectRules(db, 'alpha', 'Rule one changed.');
  assert.equal(stale.standing_rules_summary, '- one\n- two');
  assert.equal(freshRulesSummary(stale), null);
  // A fresh summary with the new rules is fresh again.
  assert.equal(freshRulesSummary(setProjectRules(db, 'alpha', 'Rule A.', '- A')), '- A');
  // "" clears the summary, rules stay.
  const cleared = setProjectRules(db, 'alpha', 'Rule A.', '');
  assert.equal(cleared.standing_rules_summary, null);
  assert.equal(cleared.standing_rules, 'Rule A.');
  // Clearing rules clears the summary.
  setProjectRules(db, 'alpha', 'Rule B.', '- B');
  assert.equal(setProjectRules(db, 'alpha', '').standing_rules_summary, null);
  // Over the limit: refused, nothing stored.
  setProjectRules(db, 'alpha', 'Rule C.', '- C');
  assert.throws(() => setProjectRules(db, 'alpha', 'Rule D.', 'x'.repeat(1501)), /1501 characters; the limit is 1500/);
  const after = listProjects(db)[0];
  assert.equal(after?.standing_rules, 'Rule C.');
  assert.equal(after?.standing_rules_summary, '- C');
  assert.equal(setProjectRules(db, 'alpha', 'Rule E.', 'x'.repeat(1500)).standing_rules_summary?.length, 1500);
});

test('list_workstreams accepts the project name or its numeric id', (t) => {
  const db = tempRoster(t);
  const project = addProject(db, { name: 'alpha', folder: 'C:\\a' });
  assert.deepEqual(listWorkstreams(db, project.id).map((w) => w.name), ['main']);
  assert.deepEqual(listWorkstreams(db, String(project.id)).map((w) => w.name), ['main']);
  assert.deepEqual(listWorkstreams(db, 'alpha').map((w) => w.name), ['main']);
});

test('code_graph defaults to off and round-trips', (t) => {
  const db = tempRoster(t);
  addProject(db, { name: 'alpha', folder: 'C:\\a' });
  assert.equal(getCodeGraph(db, 'alpha'), false);
  assert.equal(getProject(db, 'alpha')?.code_graph, 0);
  setCodeGraph(db, 'alpha', true);
  assert.equal(getCodeGraph(db, 'alpha'), true);
  assert.equal(listProjects(db)[0]?.code_graph, 1);
  setCodeGraph(db, 'alpha', false);
  assert.equal(getCodeGraph(db, 'alpha'), false);
});

test('a project has a context limit of 200000 tokens unless set', (t) => {
  const db = tempRoster(t);
  assert.equal(addProject(db, { name: 'a', folder: '/work/a' }).context_limit_tokens, 200_000);
  assert.equal(addProject(db, { name: 'b', folder: '/work/b', contextLimitTokens: 40_000 }).context_limit_tokens, 40_000);
});
