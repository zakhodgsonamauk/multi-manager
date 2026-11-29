import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

const root = join(import.meta.dirname, '..');

interface HookConfig {
  hooks: Record<string, { hooks: { type: string; command: string; args: string[]; timeout: number }[] }[]>;
  modules?: string[];
}

test('hooks.json also names the front desk pane mod (one hooks.json may hold both hooks and modules)', () => {
  const config = JSON.parse(readFileSync(join(root, 'hooks', 'hooks.json'), 'utf8')) as HookConfig;
  assert.deepEqual(config.modules, ['./register.tsx']);
  assert.ok(existsSync(join(root, 'hooks', 'register.tsx')));
});

test('SessionStart and Stop run our node scripts through CLAUDE_PLUGIN_ROOT', () => {
  const config = JSON.parse(readFileSync(join(root, 'hooks', 'hooks.json'), 'utf8')) as HookConfig;
  assert.deepEqual(Object.keys(config.hooks).sort(), ['PreToolUse', 'SessionStart', 'Stop']);
  for (const [event, script] of [['SessionStart', 'session-start-hook.ts'], ['Stop', 'stop-hook.ts']]) {
    const hook = config.hooks[event][0].hooks[0];
    assert.equal(hook.type, 'command');
    assert.equal(hook.command, 'node');
    assert.deepEqual(hook.args, [`\${CLAUDE_PLUGIN_ROOT}/scripts/${script}`]);
    assert.ok(existsSync(join(root, 'scripts', script)));
  }
});

test('PreToolUse runs the sleep guard on Bash and PowerShell with a short timeout', () => {
  const config = JSON.parse(readFileSync(join(root, 'hooks', 'hooks.json'), 'utf8')) as HookConfig & {
    hooks: Record<string, { matcher?: string }[]>;
  };
  const entry = config.hooks.PreToolUse[0] as { matcher?: string; hooks: { type: string; command: string; args: string[]; timeout: number }[] };
  assert.equal(entry.matcher, 'Bash|PowerShell');
  assert.equal(entry.hooks[0].command, 'node');
  assert.deepEqual(entry.hooks[0].args, ['${CLAUDE_PLUGIN_ROOT}/scripts/sleep-guard-hook.ts']);
  assert.ok(entry.hooks[0].timeout <= 5);
  assert.ok(existsSync(join(root, 'scripts', 'sleep-guard-hook.ts')));
});

test('PreToolUse runs the activity script as an async node command with a short timeout', () => {
  const config = JSON.parse(readFileSync(join(root, 'hooks', 'hooks.json'), 'utf8')) as {
    hooks: Record<string, { hooks: Record<string, unknown>[] }[]>;
  };
  const activity = config.hooks.PreToolUse.find((e) => JSON.stringify(e.hooks).includes('activity-hook.ts'));
  assert.ok(activity !== undefined, 'activity hook entry present');
  assert.equal((activity as { matcher?: string }).matcher, undefined, 'runs for every tool');
  assert.deepEqual(activity.hooks, [
    { type: 'command', command: 'node', args: ['${CLAUDE_PLUGIN_ROOT}/scripts/activity-hook.ts'], timeout: 10, async: true },
  ]);
  assert.ok(existsSync(join(root, 'scripts', 'activity-hook.ts')));
});
