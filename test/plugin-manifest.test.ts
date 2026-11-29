import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

const root = join(import.meta.dirname, '..');
const json = (path: string) => JSON.parse(readFileSync(join(root, path), 'utf8')) as Record<string, unknown>;

test('plugin.json names the multi-manager plugin', () => {
  const manifest = json('.claude-plugin/plugin.json');
  assert.equal(manifest.name, 'multi-manager');
  assert.match(String(manifest.version), /^\d+\.\d+\.\d+$/);
  assert.ok(String(manifest.description).length > 20);
});

test('plugin.json starts the roster server with node from the plugin root', () => {
  const servers = json('.claude-plugin/plugin.json').mcpServers as Record<string, { command: string; args: string[] }>;
  assert.deepEqual(servers.roster, { command: 'node', args: ['${CLAUDE_PLUGIN_ROOT}/src/roster/server.ts'] });
});

test('no .mcp.json at the repo root: it would load as a project MCP config in any session opened here', () => {
  assert.ok(!existsSync(join(root, '.mcp.json')));
});

test('plugin.json names the pane mod\'s state contract', () => {
  const manifest = json('.claude-plugin/plugin.json');
  assert.equal(manifest.types, './types/index.d.ts');
  assert.ok(existsSync(join(root, 'types', 'index.d.ts')));
});

test('every user command exists, has a description and names its roster tool', () => {
  const commands: Record<string, string> = {
    'front-desk': 'start_front_desk',
    'add-project': 'add_project',
    status: 'status',
    'start-architect': 'launch_architect',
    'stop-architect': 'stop_architect',
    // The mod answers /multi-manager:pane itself; the markdown is the fallback where mods are off.
    pane: 'status',
    clear: 'clear_items',
  };
  for (const [name, tool] of Object.entries(commands)) {
    const path = join(root, 'commands', `${name}.md`);
    assert.ok(existsSync(path), `missing commands/${name}.md`);
    const text = readFileSync(path, 'utf8').replace(/\r\n/g, '\n');
    assert.match(text, /^---\ndescription: .+\n/, `${name}.md needs a description`);
    assert.ok(text.includes(`\`${tool}\``), `${name}.md should name \`${tool}\``);
  }
  assert.match(readFileSync(join(root, 'commands', 'front-desk.md'), 'utf8'), /--dangerously-skip-permissions/);
});

test('the architect workflow commands exist, with frontmatter, and name their key steps', () => {
  const commands: Record<string, string[]> = {
    'plan-goal': ['`allocate_number` kind `task`', 'templates/architect/', 'helper agents', 'kind `signoff`', 'testing approach', 'docs/multi-manager/'],
    dispatch: ['`launch_developer`', 'task file', 'One task = one branch = one worktree = one developer tab', '`paused`'],
    'review-return': ['helper agent', 'git merge --squash', 'untracked file', 'focused tests', 'Send-back round N', '`restart_developer`', '`stop_developer`'],
    'pm-intake': ['`add_workstream`', '`create_goal`', '`launch_architect`', 'New goal', 'overlap', 'front desk'],
    'wrap-goal': ['`status.md`', 'kind `done`', 'evidence', '`update_goal`', '`report_spend`'],
  };
  for (const [name, words] of Object.entries(commands)) {
    const path = join(root, 'commands', `${name}.md`);
    assert.ok(existsSync(path), `missing commands/${name}.md`);
    const text = readFileSync(path, 'utf8').replace(/\r\n/g, '\n');
    assert.match(text, /^---\ndescription: .+\nargument-hint: .+\n---\n/, `${name}.md needs description and argument-hint frontmatter`);
    assert.ok(text.includes('$ARGUMENTS'), `${name}.md should pass $ARGUMENTS`);
    for (const word of words) assert.ok(text.includes(word), `${name}.md should mention ${word}`);
  }
});

test('the architect templates exist', () => {
  for (const name of ['status', 'task', 'return', 'decisions', 'progress']) {
    const path = join(root, 'templates', 'architect', `${name}.md`);
    assert.ok(existsSync(path), `missing templates/architect/${name}.md`);
    assert.match(readFileSync(path, 'utf8').replace(/\r\n/g, '\n'), /^# /, `templates/architect/${name}.md needs a heading`);
  }
  const task = readFileSync(join(root, 'templates', 'architect', 'task.md'), 'utf8');
  for (const section of ['## Goal', '## Tests first', '## Files expected to change', '## Out of scope', '## Test scope', 'Send-back round']) {
    assert.ok(task.includes(section), `task.md template should have ${section}`);
  }
  assert.match(readFileSync(join(root, 'templates', 'architect', 'progress.md'), 'utf8'), /Tick job id/);
});

test('acceptance criteria run through the task template, return template and workflow', () => {
  const read = (...p: string[]) => readFileSync(join(root, ...p), 'utf8').replace(/\r\n/g, '\n');
  const task = read('templates', 'architect', 'task.md');
  assert.ok(task.indexOf('## Goal') < task.indexOf('## Acceptance criteria'), 'Acceptance criteria follows Goal');
  assert.ok(task.indexOf('## Acceptance criteria') < task.indexOf('## Tests first'), 'Acceptance criteria precedes Tests first');
  assert.match(read('templates', 'architect', 'return.md'), /acceptance criteri/i);
  assert.match(read('commands', 'plan-goal.md'), /acceptance criteria/i);
  const dispatch = read('commands', 'dispatch.md');
  assert.ok(dispatch.includes('no gaps') && dispatch.includes('`question`'), 'dispatch runs the gap check');
  assert.match(read('commands', 'review-return.md'), /acceptance criterion/i);
  assert.match(read('briefings', 'developer.md'), /acceptance criteria .*definition of done/i);
});

test('review-return and tick call record_outcome and obey the two-failures rule', () => {
  const read = (...p: string[]) => readFileSync(join(root, ...p), 'utf8').replace(/\r\n/g, '\n');
  const review = read('commands', 'review-return.md');
  assert.ok((review.match(/`record_outcome`/g) ?? []).length >= 2, 'merge and send-back both record');
  assert.match(review, /outcome `merged`/);
  assert.match(review, /outcome `sent_back`/);
  assert.match(review, /`seek_guidance: true`/);
  assert.match(review, /`override_item`/);
  assert.match(review, /older roster server/);
  assert.doesNotMatch(review, /After round 3/);
  assert.match(review, /Two failures/);
  assert.match(read('commands', 'tick.md'), /already failed twice/);
});

test('review-return starts a fast outside review with a time limit; plan-goal asks for larger pieces', () => {
  const read = (...p: string[]) => readFileSync(join(root, ...p), 'utf8').replace(/\r\n/g, '\n');
  const rr = read('commands', 'review-return.md');
  assert.ok(rr.includes('start_featherweight_review'), 'names the fast review');
  assert.ok(rr.includes('start_panel_review') && rr.includes('`fast`'), 'names the fast panel for complexity 4-5 or shared files');
  assert.match(rr, /\b\d+ minutes?\b/, 'states a time limit in minutes');
  assert.match(rr, /cancel_investigation/, 'names the cancel call');
  assert.match(rr, /without (it|the outside review)/i, 'says to carry on without it');
  assert.match(rr, /progress\.md/, 'notes a skipped outside review in progress.md');
  const pg = read('commands', 'plan-goal.md');
  assert.match(pg, /larger pieces/i, 'asks for larger pieces');
  assert.ok(pg.includes('I prefer larger iterations rather than reviewing tiny changes'), 'quotes the user');
});

test('commands/tick.md is the role-aware check-in tick', () => {
  const path = join(root, 'commands', 'tick.md');
  assert.ok(existsSync(path), 'missing commands/tick.md');
  const text = readFileSync(path, 'utf8').replace(/\r\n/g, '\n');
  assert.match(text, /^---\ndescription: .+\n(argument-hint: .+\n)?---\n/);
  for (const word of ['`team_health`', '`paused`', 'paused — tick skipped', '`record_nudge`', '`restart_developer`', '`check_in`', '`raise_item`', '`stop_architect`', 'all quiet', 'MM_ROLE']) {
    assert.ok(text.includes(word), `tick.md should mention ${word}`);
  }
  assert.ok(text.indexOf('`team_health`') < text.indexOf('`check_in`'), 'team_health must come first');
});
