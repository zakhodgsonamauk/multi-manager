import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { test } from 'node:test';
import { decideSleepGuard, SLEEP_REFUSAL } from '../src/hooks/sleep-guard.ts';

const bg = (command: string, tool_name = 'Bash') => ({ tool_name, tool_input: { command, run_in_background: true } });
const env = { MM_SESSION_ID: '5' };

test('refuses a background sleep-first command (1)', () => {
  assert.equal(decideSleepGuard(bg('sleep 290; echo tick'), env).refuse, true);
  assert.match(SLEEP_REFUSAL, /^Multi-Manager: not run\./);
});

test('refuses sleep && node, PowerShell Start-Sleep, timeout, ping (2)', () => {
  assert.equal(decideSleepGuard(bg('sleep 60 && node check.js'), env).refuse, true);
  assert.equal(decideSleepGuard(bg('Start-Sleep -Seconds 300; Get-Process x', 'PowerShell'), env).refuse, true);
  assert.equal(decideSleepGuard(bg('timeout /t 30 /nobreak'), env).refuse, true);
  assert.equal(decideSleepGuard(bg('ping -n 60 127.0.0.1 > nul'), env).refuse, true);
  assert.equal(decideSleepGuard(bg('sleep 5'), env).refuse, true);
});

test('allows until/while loops, bash -c, later sleeps (3, 8)', () => {
  assert.equal(decideSleepGuard(bg('until grep -q done log.txt; do sleep 10; done'), env).refuse, false);
  assert.equal(decideSleepGuard(bg('while true; do sleep 1; done'), env).refuse, false);
  assert.equal(decideSleepGuard(bg("bash -c 'sleep 60'"), env).refuse, false);
  assert.equal(decideSleepGuard(bg('echo hi; sleep 5'), env).refuse, false);
  assert.equal(decideSleepGuard(bg('sleeper.sh'), env).refuse, false);
});

test('does nothing in the foreground (4)', () => {
  assert.equal(decideSleepGuard({ tool_name: 'Bash', tool_input: { command: 'sleep 5' } }, env).refuse, false);
  assert.equal(decideSleepGuard({ tool_name: 'Bash', tool_input: { command: 'sleep 5', run_in_background: false } }, env).refuse, false);
});

test('never refuses without MM_SESSION_ID (5)', () => {
  assert.equal(decideSleepGuard(bg('sleep 290; echo tick'), {}).refuse, false);
  assert.equal(decideSleepGuard(bg('sleep 290; echo tick'), { MM_SESSION_ID: '' }).refuse, false);
});

test('malformed input allows (6)', () => {
  for (const bad of [null, undefined, 42, 'x', {}, { tool_input: null }, { tool_input: { run_in_background: true } }, { tool_input: { command: 5, run_in_background: true } }]) {
    assert.equal(decideSleepGuard(bad, env).refuse, false);
  }
});

test('wrappers, leading whitespace, newlines (8)', () => {
  assert.equal(decideSleepGuard(bg('(sleep 290; echo tick)'), env).refuse, true);
  assert.equal(decideSleepGuard(bg('nohup sleep 300'), env).refuse, true);
  assert.equal(decideSleepGuard(bg('X=1 sleep 60; echo x'), env).refuse, true);
  assert.equal(decideSleepGuard(bg('  \n  sleep 30\necho done'), env).refuse, true);
  assert.equal(decideSleepGuard(bg('sleep 30\r\necho done'), env).refuse, true);
  assert.equal(decideSleepGuard(bg('echo a\nsleep 30'), env).refuse, false);
});

const script = join(import.meta.dirname, '..', 'scripts', 'sleep-guard-hook.ts');
const run = (input: string, e: Record<string, string>) =>
  spawnSync(process.execPath, [script], { input, encoding: 'utf8', env: { PATH: process.env.PATH ?? '', ...e } });

test('hook script: refusal output, allow output, no env, bad input all exit 0', () => {
  const refused = run(JSON.stringify(bg('sleep 290; echo tick')), { MM_SESSION_ID: '5' });
  assert.equal(refused.status, 0);
  const out = JSON.parse(refused.stdout);
  assert.equal(out.hookSpecificOutput.hookEventName, 'PreToolUse');
  assert.equal(out.hookSpecificOutput.permissionDecision, 'deny');
  assert.equal(out.hookSpecificOutput.permissionDecisionReason, SLEEP_REFUSAL);
  assert.equal(run(JSON.stringify(bg('until grep -q d l; do sleep 10; done')), { MM_SESSION_ID: '5' }).stdout, '');
  assert.equal(run(JSON.stringify(bg('sleep 290; echo tick')), {}).stdout, '');
  const bad = run('not json', { MM_SESSION_ID: '5' });
  assert.equal(bad.status, 0);
  assert.equal(bad.stdout, '');
  assert.equal(run('', { MM_SESSION_ID: '5' }).status, 0);
});
