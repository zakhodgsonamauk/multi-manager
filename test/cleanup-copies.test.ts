import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { ensureDevCopy } from '../src/launch/dev-copy.ts';
import { runCleanup } from '../src/monitor/cleanup.ts';
import { runTick, type MonitorDeps } from '../src/monitor/monitor.ts';
import { addProject, requireWorkstream } from '../src/roster/projects.ts';
import { registerSession, startFrontDesk } from '../src/roster/sessions.ts';
import { tempDir, tempRoster } from './helpers.ts';

function git(cwd: string, ...args: string[]): string {
  return execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args], { cwd, encoding: 'utf8' }).trim();
}

const HOUR = 3_600_000;

function setup(t: TestContext) {
  const folder = join(tempDir(t), 'proj');
  mkdirSync(folder);
  git(folder, 'init', '-q', '-b', 'main');
  writeFileSync(join(folder, 'a.txt'), 'one');
  git(folder, 'add', '.');
  git(folder, 'commit', '-q', '-m', 'one');
  const db = tempRoster(t);
  const desk = startFrontDesk(db);
  const project = addProject(db, { name: 'alpha', folder });
  const ws = requireWorkstream(db, project.id, 'main');
  const later = (hours: number): Date => new Date(Date.now() + hours * HOUR);
  /** A stopped developer with a copy that has one commit of its own. */
  const dev = (name: string, state: 'running' | 'stopped' = 'stopped') => {
    registerSession(db, { role: 'developer', parentId: desk.id, projectId: project.id, workstreamId: ws.id, name, state });
    const copy = ensureDevCopy({ projectFolder: folder, name, baseBranch: 'main' });
    writeFileSync(join(copy, `${name}.txt`), 'work');
    git(copy, 'add', '.');
    git(copy, 'commit', '-q', '-m', 'dev work');
    return copy;
  };
  const squashMerge = (name: string): void => {
    git(folder, 'merge', '--squash', `worktree-${name}`);
    git(folder, 'commit', '-q', '-m', `squash ${name}`);
  };
  return { db, folder, dev, squashMerge, later };
}

const branchExists = (folder: string, name: string): boolean => git(folder, 'branch', '--list', `worktree-${name}`) !== '';
const decisionFor = (report: ReturnType<typeof runCleanup>, name: string) => report.decisions.find((d) => d.copy.endsWith(name));

test('a squash-merged clean copy of a developer stopped 2 hours ago is removed with its branch, and logged', (t) => {
  const { db, folder, dev, squashMerge, later } = setup(t);
  const copy = dev('mm-a-dev-one');
  squashMerge('mm-a-dev-one');
  const report = runCleanup(db, { now: later(2) });
  assert.equal(decisionFor(report, 'mm-a-dev-one')?.action, 'removed');
  assert.ok(!existsSync(copy));
  assert.ok(!branchExists(folder, 'mm-a-dev-one'));
  const row = db.prepare('SELECT action FROM cleanup_log').all() as { action: string }[];
  assert.deepEqual(row.map((r) => r.action), ['removed']);
});

test('a copy with an uncommitted edit or an untracked file is kept, and the reason says so', (t) => {
  const { db, folder, dev, squashMerge, later } = setup(t);
  const edited = dev('mm-a-dev-edit');
  const untracked = dev('mm-a-dev-new');
  squashMerge('mm-a-dev-edit');
  squashMerge('mm-a-dev-new');
  writeFileSync(join(edited, 'a.txt'), 'changed');
  writeFileSync(join(untracked, 'scratch.txt'), 'x');
  const report = runCleanup(db, { now: later(2) });
  for (const [name, copy] of [['mm-a-dev-edit', edited], ['mm-a-dev-new', untracked]] as const) {
    const d = decisionFor(report, name);
    assert.equal(d?.action, 'kept');
    assert.match(d?.reason ?? '', /uncommitted or untracked/);
    assert.ok(existsSync(copy));
    assert.ok(branchExists(folder, name));
  }
});

test('a branch with a commit the workstream branch lacks is kept', (t) => {
  const { db, folder, dev, later } = setup(t);
  const copy = dev('mm-a-dev-unmerged');
  const report = runCleanup(db, { now: later(2) });
  assert.equal(decisionFor(report, 'mm-a-dev-unmerged')?.action, 'kept');
  assert.match(decisionFor(report, 'mm-a-dev-unmerged')?.reason ?? '', /work not in main/);
  assert.ok(existsSync(copy));
  assert.ok(branchExists(folder, 'mm-a-dev-unmerged'));
});

test('a running session, or one stopped under 60 minutes ago, keeps its copy', (t) => {
  const { db, dev, squashMerge, later } = setup(t);
  const running = dev('mm-a-dev-running', 'running');
  const recent = dev('mm-a-dev-recent');
  squashMerge('mm-a-dev-running');
  squashMerge('mm-a-dev-recent');
  const report = runCleanup(db, { now: later(0.5) });
  assert.match(decisionFor(report, 'mm-a-dev-running')?.reason ?? '', /running/);
  assert.match(decisionFor(report, 'mm-a-dev-recent')?.reason ?? '', /stopped only/);
  assert.ok(existsSync(running));
  assert.ok(existsSync(recent));
  assert.ok(report.decisions.every((d) => d.action === 'kept'));
});

test('a folder not starting with mm- (an agent-* helper copy) is never touched or even listed', (t) => {
  const { db, folder, later } = setup(t);
  const agent = join(folder, '.claude', 'worktrees', 'agent-abc');
  git(folder, 'worktree', 'add', '-q', '-b', 'worktree-agent-abc', agent, 'main');
  const report = runCleanup(db, { now: later(5) });
  assert.deepEqual(report.decisions, []);
  assert.ok(existsSync(agent));
  assert.ok(branchExists(folder, 'agent-abc'));
});

test('the pass does not run again within an hour of the last run, but does after', (t) => {
  const { db, dev, squashMerge, later } = setup(t);
  dev('mm-a-dev-one');
  assert.equal(runCleanup(db, { now: later(2) }).ran, true);
  squashMerge('mm-a-dev-one');
  assert.equal(runCleanup(db, { now: later(2.5) }).ran, false);
  assert.equal(runCleanup(db, { now: later(3.1) }).ran, true);
});

test('a dry run lists what it would remove and removes nothing, and does not use up the hour', (t) => {
  const { db, dev, squashMerge, later } = setup(t);
  const copy = dev('mm-a-dev-one');
  squashMerge('mm-a-dev-one');
  const dry = runCleanup(db, { now: later(2), dryRun: true });
  assert.equal(decisionFor(dry, 'mm-a-dev-one')?.action, 'would-remove');
  assert.ok(existsSync(copy));
  assert.equal(runCleanup(db, { now: later(2) }).ran, true);
});

test('a git failure keeps the copy, and the tick\'s other work still runs', async (t) => {
  const { db, folder, dev, squashMerge, later } = setup(t);
  const copy = dev('mm-a-dev-one');
  squashMerge('mm-a-dev-one');
  // The workstream branch is gone: git cannot compare, so doubt means keep.
  db.prepare("UPDATE workstreams SET branch = 'no-such-branch'").run();
  const report = runCleanup(db, { now: later(2) });
  assert.equal(decisionFor(report, 'mm-a-dev-one')?.action, 'kept');
  assert.ok(existsSync(copy));
  assert.ok(branchExists(folder, 'mm-a-dev-one'));
  // A pass that throws is noted as an error, and the rest of the tick still completes.
  const deps: MonitorDeps = {
    snapshot: () => Promise.resolve([{ pid: 1, ppid: 0, name: 'node.exe', created: 0, commandLine: null }]),
    kill: () => Promise.reject(new Error('must not be called')),
    selfPid: 1,
    cleanup: () => {
      throw new Error('git exploded');
    },
  };
  const result = await runTick(db, deps);
  assert.equal(result.autoClosed, 0);
  assert.deepEqual(result.errors, ['git exploded']);
});

test('the pass starts no window and stops no process: stub deps that fail if called are never touched', async (t) => {
  const { db, dev, squashMerge } = setup(t);
  dev('mm-a-dev-one');
  squashMerge('mm-a-dev-one');
  const deps: MonitorDeps = {
    snapshot: () => Promise.resolve([{ pid: 1, ppid: 0, name: 'node.exe', created: 0, commandLine: null }]),
    kill: () => {
      assert.fail('cleanup must not kill anything');
    },
    selfPid: 1,
    cleanup: (d, now) => runCleanup(d, { now: new Date(now.getTime() + 2 * HOUR) }),
  };
  const result = await runTick(db, deps);
  assert.deepEqual(result.errors, []);
  assert.match(result.cleanup?.[0] ?? '', /cleanup removed/);
});
