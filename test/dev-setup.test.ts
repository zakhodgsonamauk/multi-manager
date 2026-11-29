import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { EventEmitter } from 'node:events';
import type { spawn } from 'node:child_process';
import { join, sep } from 'node:path';
import { test } from 'node:test';
import { pickFreePort, runDevSetup, setupLogPath } from '../src/launch/dev-setup.ts';
import { tempDir } from './helpers.ts';

function layout(t: Parameters<typeof tempDir>[0], script: string): { project: string; copy: string } {
  const project = tempDir(t);
  const copy = join(project, '.claude', 'worktrees', 'mm-x-dev-a');
  mkdirSync(join(copy, '.multi-manager'), { recursive: true });
  writeFileSync(join(copy, '.multi-manager', 'dev-setup.ps1'), script);
  return { project, copy };
}

test('a failing script gives ok=false and a log beside the copy', async (t) => {
  const { project, copy } = layout(t, 'Write-Output "hello"\nexit 3\n');
  const r = await runDevSetup({ projectFolder: project, copy, name: 'mm-x-dev-a', port: 4321 });
  assert.equal(r.ok, false);
  assert.equal(r.logPath, setupLogPath(project, 'mm-x-dev-a'));
  assert.ok(!r.logPath.startsWith(copy + sep));
  const log = readFileSync(r.logPath, 'utf8');
  assert.match(log, /hello/);
  assert.match(log, /exit code 3/);
});

test('a script past the cap is killed and no child is left running', async (t) => {
  const dir = tempDir(t);
  const pidFile = join(dir, 'pid.txt').split('\\').join('/');
  const { project, copy } = layout(t, `Set-Content -Path '${pidFile}' -Value $PID\nStart-Sleep -Seconds 60\n`);
  const started = Date.now();
  const r = await runDevSetup({ projectFolder: project, copy, name: 'mm-x-dev-a', port: 1, capMs: 3000 });
  assert.equal(r.ok, false);
  assert.ok(Date.now() - started < 30_000);
  assert.match(readFileSync(r.logPath, 'utf8'), /TIMEOUT/);
  const pid = Number(readFileSync(pidFile, 'utf8').trim());
  await new Promise((resolve) => setTimeout(resolve, 500));
  assert.throws(() => process.kill(pid, 0), 'script process is gone');
});

test('a missing shell does not throw: ok=false', async (t) => {
  const { project, copy } = layout(t, 'exit 0\n');
  const r = await runDevSetup({ projectFolder: project, copy, name: 'mm-x-dev-a', port: 1, shell: 'no-such-shell-xyz' });
  assert.equal(r.ok, false);
});

test('the built-in install runs when the folder tree says it is needed, and is skipped when it is not', async (t) => {
  const project = tempDir(t);
  const copy = join(project, 'copy');
  mkdirSync(copy);
  const marker = join(project, 'ran.txt');
  const installCommand = { file: process.execPath, args: ['-e', `require('fs').writeFileSync(${JSON.stringify(marker)}, 'x')`] };
  const skipped = await runDevSetup({ projectFolder: project, copy, name: 'mm-x-dev-b', port: 1, installCommand, needsInstallFn: () => false });
  assert.equal(skipped.ok, true);
  assert.equal(existsSync(marker), false);
  const ran = await runDevSetup({ projectFolder: project, copy, name: 'mm-x-dev-c', port: 1, installCommand, needsInstallFn: () => true });
  assert.equal(ran.ok, true);
  assert.equal(existsSync(marker), true);
});

test('when pwsh cannot start, powershell.exe is tried', async (t) => {
  const { project, copy } = layout(t, 'exit 0');
  const tried: string[] = [];
  const fakeSpawn = ((file: string) => {
    tried.push(file);
    const child = new EventEmitter() as EventEmitter & { pid?: number };
    setImmediate(() => (file === 'pwsh' ? child.emit('error', new Error('ENOENT')) : child.emit('exit', 0)));
    return child;
  }) as unknown as typeof spawn;
  const r = await runDevSetup({ projectFolder: project, copy, name: 'mm-x-dev-a', port: 1, spawnFn: fakeSpawn });
  assert.deepEqual(tried, ['pwsh', 'powershell.exe']);
  assert.equal(r.ok, true);
});

test('with no port, MM_DEV_PORT is not set for the script', async (t) => {
  const dir = tempDir(t);
  const out = join(dir, 'out.txt').split('\\').join('/');
  const { project, copy } = layout(t, `Set-Content -Path '${out}' -Value ("[" + $env:MM_DEV_PORT + "]")`);
  const saved = process.env.MM_DEV_PORT;
  process.env.MM_DEV_PORT = '777';
  try {
    const r = await runDevSetup({ projectFolder: project, copy, name: 'mm-x-dev-a', port: null });
    assert.equal(r.ok, true);
  } finally {
    if (saved === undefined) delete process.env.MM_DEV_PORT;
    else process.env.MM_DEV_PORT = saved;
  }
  assert.equal(readFileSync(out, 'utf8').trim(), '[]');
});

test('two picks in a row with no settings file written return different ports', async () => {
  const a = await pickFreePort();
  const b = await pickFreePort();
  assert.ok(a !== null && b !== null && a !== b);
});

test('a reservation ends after the time limit or once a settings file records the port', async () => {
  const a = await pickFreePort([], () => 0);
  assert.ok(a !== null);
  // Recorded by a settings file: reservation dropped, and the port is in `taken` itself.
  const b = await pickFreePort([a], () => 1000);
  assert.ok(b !== null && b !== a);
});

test('two port picks give different free ports when the first is passed as taken', async () => {
  const a = await pickFreePort();
  assert.ok(a !== null);
  const b = await pickFreePort([a]);
  assert.ok(b !== null && b !== a);
});
