/* eslint-disable @typescript-eslint/no-explicit-any -- loose reads of parsed JSON fixtures */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { install, isSharedCopy, resolvePaths, stop, uninstall, type ScreenPaths } from '../src/screen/control.ts';
import { tempDir } from './helpers.ts';

const root = join(import.meta.dirname, '..');

function fixture(t: TestContext) {
  const dir = tempDir(t);
  const claudeJson = join(dir, 'claude.json');
  const settings = join(dir, 'settings.json');
  const projects = {
    'C:/Users/zak_h/games-chat': { mcpServers: { 'windows-mcp': { type: 'stdio', command: 'uvx', args: ['windows-mcp@0.9.1', 'serve'] } }, allowedTools: [] },
    'C:/dev/gta-v-mods': { mcpServers: { 'windows-mcp': { type: 'stdio', command: 'uvx', args: ['windows-mcp@0.9.1', 'serve'] } } },
  };
  const claudeObj = { numStartups: 3, projects };
  const settingsObj = {
    env: { A: '1' },
    hooks: {
      PreToolUse: [{ matcher: 'ExitPlanMode', hooks: [{ type: 'command', command: 'node plan-gate.mjs', timeout: 15 }] }],
      Stop: [{ hooks: [{ type: 'command', command: 'node stop-gate.mjs' }] }],
    },
  };
  writeFileSync(claudeJson, `${JSON.stringify(claudeObj, null, 2)}\n`);
  writeFileSync(settings, `${JSON.stringify(settingsObj, null, 2)}\n`);
  const paths: ScreenPaths = {
    claudeJson,
    settings,
    keyFile: join(dir, 'keys', 'screen.key'),
    startupDir: join(dir, 'startup'),
    pidFile: join(dir, 'screen.pid'),
    port: 8766,
    pluginRoot: root,
  };
  return { dir, paths, claudeObj, settingsObj, projects };
}

const read = (p: string): Record<string, any> => JSON.parse(readFileSync(p, 'utf8'));
const backups = (dir: string) => readdirSync(dir).filter((f) => f.includes('.bak-')).sort();
const count = (hooks: any[] | undefined, mode: string) => (hooks ?? []).filter((g) => g.hooks.some((h: any) => h.command.endsWith(`screen-gate-hook.ts" ${mode}`))).length;

test('install twice changes nothing the second time; uninstall restores the originals (10)', (t) => {
  const { dir, paths, claudeObj, settingsObj, projects } = fixture(t);
  const before = readFileSync(paths.claudeJson, 'utf8');
  const first = install(paths, new Date('2026-12-18T10:00:00Z'));
  assert.deepEqual(first.changed.sort(), ['claude-json', 'key', 'settings', 'startup']);
  const afterFirst = { claude: readFileSync(paths.claudeJson, 'utf8'), settings: readFileSync(paths.settings, 'utf8'), key: readFileSync(paths.keyFile, 'utf8') };
  const bk = backups(dir);
  assert.equal(bk.length, 2);
  assert.equal(readFileSync(join(dir, bk.find((b) => b.startsWith('claude.json'))!), 'utf8'), before);

  const second = install(paths, new Date('2026-12-18T11:00:00Z'));
  assert.deepEqual(second.changed, []);
  assert.equal(readFileSync(paths.claudeJson, 'utf8'), afterFirst.claude);
  assert.equal(readFileSync(paths.settings, 'utf8'), afterFirst.settings);
  assert.equal(readFileSync(paths.keyFile, 'utf8'), afterFirst.key, 'key kept');
  assert.deepEqual(backups(dir), bk, 'no new backups');

  const c = read(paths.claudeJson);
  assert.equal(JSON.stringify(c.projects), JSON.stringify(projects), 'projects untouched');
  assert.equal(c.mcpServers['windows-mcp'].type, 'http');
  assert.equal(c.mcpServers['windows-mcp'].url, 'http://127.0.0.1:8766/mcp');
  assert.equal(c.mcpServers['windows-mcp'].headers.Authorization, `Bearer ${afterFirst.key.trim()}`);

  const s = read(paths.settings);
  assert.equal(s.hooks.PreToolUse.filter((g: any) => g.hooks[0].command === 'node plan-gate.mjs').length, 1);
  assert.equal(s.hooks.Stop.length, 1);
  assert.equal(count(s.hooks.PreToolUse, 'mcp'), 1);
  assert.equal(count(s.hooks.PreToolUse, 'shell'), 1);
  assert.equal(count(s.hooks.UserPromptSubmit, 'prompt'), 1);
  assert.equal(s.hooks.PreToolUse.find((g: any) => g.matcher === 'mcp__windows-mcp__.*') !== undefined, true);
  assert.equal(s.hooks.PreToolUse.find((g: any) => g.matcher === 'Bash|PowerShell') !== undefined, true);
  assert.equal(existsSync(join(paths.startupDir, 'multi-manager-screen-control.vbs')), true);

  const un = uninstall(paths, new Date('2026-12-18T12:00:00Z'));
  assert.deepEqual(un.changed.sort(), ['claude-json', 'settings', 'startup']);
  assert.deepEqual(read(paths.claudeJson), claudeObj);
  assert.deepEqual(read(paths.settings), settingsObj);
  assert.equal(existsSync(join(paths.startupDir, 'multi-manager-screen-control.vbs')), false);
  assert.equal(existsSync(paths.keyFile), true, 'uninstall leaves the key');
  assert.deepEqual(uninstall(paths).changed, []);
});

test('with MM_SCREEN_TEST=1 the installer refuses unless every path flag is given (gap 2)', () => {
  assert.throws(() => resolvePaths({ 'claude-json': 'a' }, root, { MM_SCREEN_TEST: '1' }), /refusing to touch real files/);
  const all = { 'claude-json': 'a', settings: 'b', 'key-file': 'c', 'startup-dir': 'd', 'pid-file': 'e' };
  assert.equal(resolvePaths(all, root, { MM_SCREEN_TEST: '1' }).keyFile, 'c');
  const run = spawnSync(process.execPath, [join(root, 'scripts', 'screen-control.ts'), 'install'], { encoding: 'utf8', env: { ...process.env, MM_SCREEN_TEST: '1' } });
  assert.notEqual(run.status, 0);
  assert.match(run.stderr, /refusing to touch real files/);
});

test('the script installs and uninstalls through its flags', (t) => {
  const { dir, paths } = fixture(t);
  mkdirSync(paths.startupDir, { recursive: true });
  const args = ['--claude-json', paths.claudeJson, '--settings', paths.settings, '--key-file', paths.keyFile, '--startup-dir', paths.startupDir, '--pid-file', paths.pidFile];
  const env = { ...process.env, MM_SCREEN_TEST: '1' };
  const run = (cmd: string) => spawnSync(process.execPath, [join(root, 'scripts', 'screen-control.ts'), cmd, ...args], { encoding: 'utf8', env });
  const a = run('install');
  assert.equal(a.status, 0, a.stderr);
  assert.equal(read(paths.claudeJson).mcpServers['windows-mcp'].type, 'http');
  assert.doesNotMatch(a.stdout + a.stderr, new RegExp(readFileSync(paths.keyFile, 'utf8').trim()), 'key never printed');
  const st = run('status');
  assert.match(st.stdout, /"running":false/);
  assert.equal(run('uninstall').status, 0);
  assert.equal(read(paths.claudeJson).mcpServers, undefined);
  void dir;
});

test('stop kills only a process that is our shared copy (send-back 4)', (t) => {
  assert.equal(isSharedCopy('"C:\\Users\\x\\uvx.exe" windows-mcp@0.9.1 serve --transport streamable-http'), true);
  assert.equal(isSharedCopy('C:\\Windows\\notepad.exe'), false);
  assert.equal(isSharedCopy(null), false);
  const { paths } = fixture(t);
  // a live pid (this test process) whose command line is not ours: nothing is killed, the stale pid file goes
  writeFileSync(paths.pidFile, JSON.stringify({ pid: process.pid, port: 8766 }));
  const r = stop(paths, () => 'C:\\Windows\\notepad.exe');
  assert.equal(r.stopped, false);
  assert.match(r.note ?? '', /another program/);
  assert.equal(existsSync(paths.pidFile), false);
  writeFileSync(paths.pidFile, JSON.stringify({ pid: 2_147_000_000, port: 8766 }));
  assert.match(stop(paths, () => 'windows-mcp').note ?? '', /already gone/);
});
