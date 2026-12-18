import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { test, type TestContext } from 'node:test';
import { runGate, startsNuclearOption, NUCLEAR_OPTION_STEAM_ID } from '../src/hooks/screen-gate.ts';
import { answerItem } from '../src/roster/items.ts';
import { openRoster } from '../src/roster/db.ts';
import { addProject, requireWorkstream } from '../src/roster/projects.ts';
import { requestScreenAccess } from '../src/roster/screen-request.ts';
import { registerSession, startFrontDesk } from '../src/roster/sessions.ts';
import { tempDir, tempRoster } from './helpers.ts';

const NOW = new Date('2026-12-18T10:00:00.000Z');
const click = (extra: Record<string, unknown> = {}) => JSON.stringify({ hook_event_name: 'PreToolUse', tool_name: 'mcp__windows-mcp__Click', tool_input: {}, session_id: 'claude-1', cwd: 'C:\\dev\\x', ...extra });
const shell = (command: string, extra: Record<string, unknown> = {}) => JSON.stringify({ hook_event_name: 'PreToolUse', tool_name: 'PowerShell', tool_input: { command }, session_id: 'claude-1', cwd: 'C:\\dev\\x', ...extra });
const prompt = (p: string, extra: Record<string, unknown> = {}) => JSON.stringify({ hook_event_name: 'UserPromptSubmit', prompt: p, session_id: 'claude-1', cwd: 'C:\\dev\\x', ...extra });

function setup(t: TestContext) {
  const db = tempRoster(t);
  const env = { MM_ROSTER_DB: process.env.MM_ROSTER_DB };
  const desk = startFrontDesk(db, 'mm-front-desk', NOW);
  const project = addProject(db, { name: 'alpha', folder: 'C:\\a' });
  const main = requireWorkstream(db, project.id, 'main');
  const arch = registerSession(db, { role: 'architect', parentId: desk.id, projectId: project.id, workstreamId: main.id, name: 'mm-alpha-main' }, NOW);
  return { db, env, arch, desk };
}

const denied = (out: string | null): string => {
  assert.ok(out !== null, 'expected a deny');
  const j = JSON.parse(out) as { hookSpecificOutput: { permissionDecision: string; permissionDecisionReason: string } };
  assert.equal(j.hookSpecificOutput.permissionDecision, 'deny');
  return j.hookSpecificOutput.permissionDecisionReason;
};

test('MM session with no grant is denied, reason names request_screen_access (1)', (t) => {
  const { env, arch } = setup(t);
  const reason = denied(runGate('mcp', click(), { ...env, MM_SESSION_ID: String(arch.id) }, NOW));
  assert.match(reason, /request_screen_access/);
  assert.match(reason, /game/);
});

test('plain session with no grant is denied with the typing instruction (2)', (t) => {
  const { env } = setup(t);
  const reason = denied(runGate('mcp', click(), env, NOW));
  assert.match(reason, /Ask the user to type: allow screen control/);
});

test('bad JSON or an unopenable database denies (3)', (t) => {
  const { env, arch } = setup(t);
  denied(runGate('mcp', 'not json', { ...env, MM_SESSION_ID: String(arch.id) }, NOW));
  denied(runGate('mcp', '', env, NOW));
  const dir = tempDir(t);
  denied(runGate('mcp', click(), { MM_ROSTER_DB: join(dir, 'missing', 'nope.db') }, NOW));
  denied(runGate('mcp', click(), { MM_ROSTER_DB: dir }, NOW));
});

test('the two pre-approved folders are allowed with no grant, any case and slash (4)', (t) => {
  const { env } = setup(t);
  for (const cwd of ['c:\\users\\zak_h\\games-chat', 'C:/Users/ZAK_H/Games-Chat', 'C:\\dev\\gta-v-mods\\', 'c:/dev/GTA-V-MODS']) {
    assert.equal(runGate('mcp', click({ cwd }), env, NOW), null, cwd);
  }
  denied(runGate('mcp', click({ cwd: 'C:\\dev\\gta-v-mods-extra' }), env, NOW));
  // allowed even when the database cannot be opened
  assert.equal(runGate('mcp', click({ cwd: 'C:/dev/gta-v-mods' }), { MM_ROSTER_DB: join(tempDir(t), 'x', 'y.db') }, NOW), null);
});

test('an active MM grant lets the hook allow (5)', (t) => {
  const { db, env, arch, desk } = setup(t);
  const r = requestScreenAccess(db, arch, { reason: 'x', game: false }, NOW);
  const e = { ...env, MM_SESSION_ID: String(arch.id) };
  denied(runGate('mcp', click(), e, new Date(NOW.getTime() + 60_000)));
  answerItem(db, r.item.id, 'yes please', new Date(NOW.getTime() + 120_000), desk);
  assert.equal(runGate('mcp', click(), e, new Date(NOW.getTime() + 180_000)), null);
  denied(runGate('mcp', click(), e, new Date(NOW.getTime() + 3 * 3_600_000)));
});

test('phrase grants, stop revokes, longer sentences grant nothing (8)', (t) => {
  const { env } = setup(t);
  const later = (m: number) => new Date(NOW.getTime() + m * 60_000);
  assert.equal(runGate('prompt', prompt('  Allow Screen Control '), env, later(0)), null);
  assert.equal(runGate('mcp', click(), env, later(1)), null);
  denied(runGate('mcp', click({ session_id: 'claude-2' }), env, later(1)));
  runGate('prompt', prompt('stop screen control'), env, later(2));
  denied(runGate('mcp', click(), env, later(3)));
  runGate('prompt', prompt('please allow screen control for this tab'), env, later(4));
  runGate('prompt', prompt('Do not allow screen control'), env, later(4));
  denied(runGate('mcp', click(), env, later(5)));
});

test('phrase "allow screen control and game" gives a game grant; plain phrase does not (gap 9)', (t) => {
  const { env } = setup(t);
  const cmd = shell('Start-Process "D:\\g\\NuclearOption.exe"');
  runGate('prompt', prompt('allow screen control'), env, NOW);
  denied(runGate('shell', cmd, env, NOW));
  runGate('prompt', prompt('allow screen control and game'), env, NOW);
  assert.equal(runGate('shell', cmd, env, NOW), null);
  assert.equal(runGate('mcp', click(), env, NOW), null);
});

test('the prompt path never blocks and records nothing on error (gap 13)', (t) => {
  const { env } = setup(t);
  assert.equal(runGate('prompt', 'garbage', env, NOW), null);
  assert.equal(runGate('prompt', prompt('allow screen control'), { MM_ROSTER_DB: join(tempDir(t), 'a', 'b', 'c.db', 'x') }, NOW), null);
  denied(runGate('mcp', click(), env, NOW));
});

const STARTS = [
  'Start-Process "D:\\Steam\\steamapps\\common\\Nuclear Option\\NuclearOption.exe"',
  "Start-Process -FilePath 'D:\\Steam\\NuclearOption.exe' -ArgumentList '-x'",
  "& 'D:\\Steam\\steamapps\\common\\Nuclear Option\\NuclearOption.exe'",
  'start "" "D:\\Steam\\NuclearOption.exe"',
  'cmd /c start "" D:\\Steam\\NuclearOption.exe',
  'Invoke-Item "D:\\Steam\\NuclearOption.exe"',
  'D:\\Steam\\steamapps\\common\\Nuclear Option\\NuclearOption.exe',
  '"D:\\Steam\\NuclearOption.exe"',
  'explorer.exe "D:\\Steam\\NuclearOption.exe"',
  `Start-Process steam://rungameid/${NUCLEAR_OPTION_STEAM_ID}`,
  `start steam://run/${NUCLEAR_OPTION_STEAM_ID}`,
  `"C:\\Program Files (x86)\\Steam\\steam.exe" -applaunch ${NUCLEAR_OPTION_STEAM_ID}`,
  'cd D:\\Steam; ./NuclearOption.exe',
  'echo hi && start D:\\Steam\\NuclearOption.exe',
];
const NOT_STARTS = [
  'grep NuclearOption.exe log.txt',
  'Get-Process NuclearOption',
  'Stop-Process -Name NuclearOption',
  'Get-Content C:\\logs\\NuclearOption.exe.log',
  'ls "D:\\Steam\\steamapps\\common\\Nuclear Option"',
  'start steam://rungameid/12345',
  'git status',
];

test('game-start forms are recognised, mentions are not (9)', () => {
  for (const c of STARTS) assert.equal(startsNuclearOption(c), true, c);
  for (const c of NOT_STARTS) assert.equal(startsNuclearOption(c), false, c);
});

test('a game start without a game grant is refused with a reason; mentions pass (9)', (t) => {
  const { env, arch } = setup(t);
  for (const c of STARTS) assert.match(denied(runGate('shell', shell(c), env, NOW)), /game/i, c);
  denied(runGate('shell', shell(STARTS[0]), { ...env, MM_SESSION_ID: String(arch.id) }, NOW));
  for (const c of NOT_STARTS) assert.equal(runGate('shell', shell(c), env, NOW), null, c);
});

test('the game-start path fails open (9)', (t) => {
  const { env } = setup(t);
  assert.equal(runGate('shell', 'not json', env, NOW), null);
  assert.equal(runGate('shell', shell(STARTS[0]), { MM_ROSTER_DB: join(tempDir(t), 'q', 'r.db') }, NOW), null);
  assert.equal(runGate('shell', JSON.stringify({ tool_name: 'Bash' }), env, NOW), null);
});

test('the hook script prints a deny on stdout and exits 0', (t) => {
  const { env } = setup(t);
  const run = spawnSync(process.execPath, [join(import.meta.dirname, '..', 'scripts', 'screen-gate-hook.ts'), 'mcp'], {
    input: click(),
    encoding: 'utf8',
    env: { ...process.env, MM_ROSTER_DB: env.MM_ROSTER_DB, MM_SESSION_ID: '' },
  });
  assert.equal(run.status, 0);
  assert.match(denied(run.stdout), /Ask the user to type: allow screen control/);
  const bad = spawnSync(process.execPath, [join(import.meta.dirname, '..', 'scripts', 'screen-gate-hook.ts'), 'mcp'], { input: '{{', encoding: 'utf8', env: { ...process.env, MM_ROSTER_DB: env.MM_ROSTER_DB } });
  denied(bad.stdout);
  void openRoster;
});

test('the hook script still denies in mcp mode when stdin is garbage, the database folder is missing, or the gate cannot be loaded (send-back 2)', (t) => {
  const script = join(import.meta.dirname, '..', 'scripts', 'screen-gate-hook.ts');
  const base = { ...process.env, MM_SESSION_ID: '' };
  const run = (input: string, env: Record<string, string | undefined>) => spawnSync(process.execPath, [script, 'mcp'], { input, encoding: 'utf8', env: { ...base, ...env } });
  const a = run('\u0000garbage', { MM_ROSTER_DB: join(tempDir(t), 'nope', 'r.db') });
  assert.equal(a.status, 0);
  denied(a.stdout);
  const b = run(click(), { MM_ROSTER_DB: join(tempDir(t), 'missing-folder', 'deeper', 'r.db') });
  denied(b.stdout);
  const c = run(click(), { MM_SCREEN_GATE_IMPORT: pathToFileURL(join(tempDir(t), 'does-not-exist.ts')).href });
  assert.equal(c.status, 0);
  assert.match(denied(c.stdout), /needs the user's yes/);
  // the other modes fail open on a failed import
  const d = spawnSync(process.execPath, [script, 'shell'], { input: shell(STARTS[0]), encoding: 'utf8', env: { ...base, MM_SCREEN_GATE_IMPORT: pathToFileURL(join(tempDir(t), 'x.ts')).href } });
  assert.equal(d.stdout, '');
});

test('an mcp call with no or odd tool_input and no session ids is denied (send-back 5)', (t) => {
  const { env } = setup(t);
  denied(runGate('mcp', JSON.stringify({ hook_event_name: 'PreToolUse', tool_name: 'mcp__windows-mcp__Click' }), env, NOW));
  denied(runGate('mcp', JSON.stringify({ tool_name: 'mcp__windows-mcp__Click', tool_input: 'x' }), env, NOW));
  denied(runGate('mcp', '[]', env, NOW));
  denied(runGate('mcp', 'null', env, NOW));
});

test('a subfolder of a pre-approved folder is denied (send-back 5)', (t) => {
  const { env } = setup(t);
  denied(runGate('mcp', click({ cwd: 'C:/Users/zak_h/games-chat/sub' }), env, NOW));
  denied(runGate('mcp', click({ cwd: 'C:\\dev\\gta-v-mods\\tools' }), env, NOW));
});

test('a phrase grant for Claude id A does not allow Claude id B (send-back 5)', (t) => {
  const { env } = setup(t);
  runGate('prompt', prompt('allow screen control', { session_id: 'claude-A' }), env, NOW);
  assert.equal(runGate('mcp', click({ session_id: 'claude-A' }), env, NOW), null);
  denied(runGate('mcp', click({ session_id: 'claude-B' }), env, NOW));
});

test('a Multi-Manager session ignores the typed phrases: nothing is recorded (send-back 3)', (t) => {
  const { env, arch } = setup(t);
  const mm = { ...env, MM_SESSION_ID: String(arch.id) };
  assert.equal(runGate('prompt', prompt('allow screen control'), mm, NOW), null);
  assert.equal(runGate('prompt', prompt('allow screen control and game'), mm, NOW), null);
  denied(runGate('mcp', click(), mm, NOW));
  denied(runGate('mcp', click(), env, NOW));
});
