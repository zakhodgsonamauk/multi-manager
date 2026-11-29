import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { ensureDevCopy, prepareDevCopy } from '../src/launch/dev-copy.ts';
import { copySettingsFiles, needsInstall } from '../src/launch/dev-setup.ts';
import { tempDir } from './helpers.ts';

function git(cwd: string, ...args: string[]): string {
  return execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args], { cwd, encoding: 'utf8' }).trim();
}

/** A throwaway repo (folder name with a space and parentheses, like the real ones) with main and an area branch one commit ahead. */
function repo(t: TestContext): string {
  const folder = join(tempDir(t), 'My Project (Work)');
  mkdirSync(folder);
  git(folder, 'init', '-q', '-b', 'main');
  writeFileSync(join(folder, 'a.txt'), 'one');
  git(folder, 'add', '.');
  git(folder, 'commit', '-q', '-m', 'one');
  git(folder, 'branch', 'area');
  git(folder, 'checkout', '-q', 'area');
  writeFileSync(join(folder, 'b.txt'), 'two');
  git(folder, 'add', '.');
  git(folder, 'commit', '-q', '-m', 'area work');
  git(folder, 'checkout', '-q', 'main');
  return folder;
}

const NAME = 'mm-alpha-main-dev-login';
const input = (projectFolder: string) => ({ projectFolder, name: NAME, baseBranch: 'area' });

test('a new developer gets a copy under .claude/worktrees on worktree-<name>, started from the area branch, not main', (t) => {
  const folder = repo(t);
  const copy = ensureDevCopy(input(folder));
  assert.equal(copy, join(folder, '.claude', 'worktrees', NAME));
  assert.equal(git(copy, 'rev-parse', '--abbrev-ref', 'HEAD'), `worktree-${NAME}`);
  assert.equal(git(copy, 'rev-parse', 'HEAD'), git(folder, 'rev-parse', 'area'));
  assert.notEqual(git(copy, 'rev-parse', 'HEAD'), git(folder, 'rev-parse', 'main'));
  assert.ok(existsSync(join(copy, 'b.txt')));
});

test('a copy that exists is reused untouched and no branch is created', (t) => {
  const folder = repo(t);
  const copy = ensureDevCopy(input(folder));
  writeFileSync(join(copy, 'wip.txt'), 'unsaved work');
  const branches = git(folder, 'branch', '--list');
  assert.equal(ensureDevCopy(input(folder)), copy);
  assert.equal(readFileSync(join(copy, 'wip.txt'), 'utf8'), 'unsaved work');
  assert.equal(git(folder, 'branch', '--list'), branches);
});

test('a leftover branch with no commits of its own and no folder is reused', (t) => {
  const folder = repo(t);
  git(folder, 'branch', `worktree-${NAME}`, 'area');
  const copy = ensureDevCopy(input(folder));
  assert.equal(git(copy, 'rev-parse', '--abbrev-ref', 'HEAD'), `worktree-${NAME}`);
});

test('a leftover branch with its own commits and no folder is refused and left alone', (t) => {
  const folder = repo(t);
  git(folder, 'checkout', '-q', '-b', `worktree-${NAME}`, 'area');
  writeFileSync(join(folder, 'mine.txt'), 'x');
  git(folder, 'add', '.');
  git(folder, 'commit', '-q', '-m', 'dev work');
  git(folder, 'checkout', '-q', 'main');
  const tip = git(folder, 'rev-parse', `worktree-${NAME}`);
  assert.throws(() => ensureDevCopy(input(folder)), new RegExp(`worktree-${NAME}`));
  assert.equal(git(folder, 'rev-parse', `worktree-${NAME}`), tip);
  assert.ok(!existsSync(join(folder, '.claude', 'worktrees', NAME)));
});

test('a missing area branch is refused with its name and nothing is made', (t) => {
  const folder = repo(t);
  assert.throws(() => ensureDevCopy({ ...input(folder), baseBranch: 'nope/branch' }), /nope\/branch/);
  assert.equal(git(folder, 'branch', '--list', `worktree-${NAME}`), '');
  assert.ok(!existsSync(join(folder, '.claude', 'worktrees', NAME)));
});

test('a folder that is not a git repository gives a clear error', (t) => {
  assert.throws(() => ensureDevCopy(input(tempDir(t))), /git/i);
});

test('a leftover empty branch made from an older version is moved up to the area branch before the copy is made', (t) => {
  const folder = repo(t);
  // As on 2026-11-01: a failed launch left worktree-<name> at an old version (here: main, behind area).
  git(folder, 'branch', `worktree-${NAME}`, 'main');
  const copy = ensureDevCopy(input(folder));
  assert.equal(git(copy, 'rev-parse', '--abbrev-ref', 'HEAD'), `worktree-${NAME}`);
  assert.equal(git(copy, 'rev-parse', 'HEAD'), git(folder, 'rev-parse', 'area'));
  assert.ok(existsSync(join(copy, 'b.txt')));
});

test('a tracked file whose path in the copy passes the Windows 260-character limit still gets copied', (t) => {
  const folder = repo(t);
  // As in tell-me-a-story-2 (2026-11-01): a ~200-character file name under templates/ broke the copy with "Filename too long".
  const long = join(folder, 'templates', 'llm-prompt', 'user', `${'x'.repeat(190)}.jinja2`);
  git(folder, '-c', 'core.longpaths=true', 'checkout', '-q', 'area');
  mkdirSync(join(folder, 'templates', 'llm-prompt', 'user'), { recursive: true });
  writeFileSync(long, 'prompt');
  git(folder, '-c', 'core.longpaths=true', 'add', '.');
  git(folder, '-c', 'core.longpaths=true', 'commit', '-q', '-m', 'long name');
  git(folder, '-c', 'core.longpaths=true', 'checkout', '-q', 'main');
  const copy = ensureDevCopy(input(folder));
  assert.ok(join(copy, 'templates', 'llm-prompt', 'user', `${'x'.repeat(190)}.jinja2`).length > 260);
  assert.equal(readFileSync(join(copy, 'templates', 'llm-prompt', 'user', `${'x'.repeat(190)}.jinja2`), 'utf8'), 'prompt');
});

test('setup runs once for a new copy, with the three variables, and not for an existing copy', async (t) => {
  const folder = repo(t);
  mkdirSync(join(folder, '.multi-manager'));
  writeFileSync(join(folder, '.multi-manager', 'dev-setup.ps1'), 'Write-Output "P=$env:MM_PROJECT_FOLDER C=$env:MM_DEV_COPY PORT=$env:MM_DEV_PORT"');
  git(folder, 'add', '.');
  git(folder, 'commit', '-q', '-m', 'setup script');
  git(folder, 'branch', '-f', 'area', 'main');
  const first = await prepareDevCopy(input(folder));
  assert.equal(first.setupFailedLog, null);
  assert.ok(first.port !== null && first.port > 0);
  const log = readFileSync(join(folder, '.claude', 'worktrees', `${NAME}.setup.log`), 'utf8');
  assert.ok(log.includes(`P=${folder} C=${first.folder} PORT=${first.port}`), log);
  assert.ok(!existsSync(join(first.folder, `${NAME}.setup.log`)), 'log is beside the copy, not inside');
  let ran = 0;
  const again = await prepareDevCopy(input(folder), {
    setup: async () => {
      ran += 1;
      return { ok: true, logPath: '' };
    },
  });
  assert.equal(again.folder, first.folder);
  assert.equal(ran, 0, 'restart does not run setup');
});

test('settings files are copied when absent, never overwritten, tracked ones left alone', (t) => {
  const folder = repo(t);
  writeFileSync(join(folder, '.env.example'), 'tracked');
  git(folder, 'add', '.env.example');
  git(folder, 'commit', '-q', '-m', 'example');
  writeFileSync(join(folder, '.env'), 'secret=1');
  writeFileSync(join(folder, '.env.local'), 'local=1');
  mkdirSync(join(folder, '.claude'), { recursive: true });
  writeFileSync(join(folder, '.claude', 'settings.local.json'), '{"a":1}');
  const copy = join(tempDir(t), 'copy');
  mkdirSync(join(copy, '.claude'), { recursive: true });
  writeFileSync(join(copy, '.env.local'), 'mine');
  writeFileSync(join(copy, '.env.example'), 'branch version');
  const copied = copySettingsFiles(folder, copy).sort();
  assert.deepEqual(copied, ['.claude/settings.local.json', '.env']);
  assert.equal(readFileSync(join(copy, '.env'), 'utf8'), 'secret=1');
  assert.equal(readFileSync(join(copy, '.claude', 'settings.local.json'), 'utf8'), '{"a":1}');
  assert.equal(readFileSync(join(copy, '.env.local'), 'utf8'), 'mine');
  assert.equal(readFileSync(join(copy, '.env.example'), 'utf8'), 'branch version');
});

test('install is needed only with a lockfile and no node_modules in the copy or any parent', () => {
  const fake = (paths: string[]) => (p: string) => paths.map((x) => join(x)).includes(p);
  const copy = join('C:', 'proj', '.claude', 'worktrees', 'x');
  assert.equal(needsInstall(copy, fake([join(copy, 'package-lock.json')])), true);
  assert.equal(needsInstall(copy, fake([join(copy, 'package-lock.json'), join(copy, 'node_modules')])), false);
  assert.equal(needsInstall(copy, fake([join(copy, 'package-lock.json'), join('C:', 'proj', 'node_modules')])), false);
  assert.equal(needsInstall(copy, fake([])), false);
});

test('with no free port the copy is still made, setup still runs, and the port is null', async (t) => {
  const folder = repo(t);
  const seen: (number | null)[] = [];
  const result = await prepareDevCopy(input(folder), {
    pickPort: async () => null,
    setup: async (i) => {
      seen.push(i.port);
      return { ok: true, logPath: '' };
    },
  });
  assert.equal(result.port, null);
  assert.deepEqual(seen, [null]);
  assert.ok(existsSync(result.folder));
});
