import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, openSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';

export const DEFAULT_PORT = 8766;
export const WINDOWS_MCP_VERSION = '0.9.1';
const HOOK_MARK = 'screen-gate-hook.ts';
const STARTUP_FILE = 'multi-manager-screen-control.vbs';

export interface ScreenPaths {
  claudeJson: string;
  settings: string;
  keyFile: string;
  startupDir: string;
  pidFile: string;
  port: number;
  /** The plugin folder holding scripts/. */
  pluginRoot: string;
}

/** Defaults: the user's real files. Tests always pass every path (and set MM_SCREEN_TEST=1, which then insists on it). */
export function resolvePaths(flags: Record<string, string | undefined>, pluginRoot: string, env: Record<string, string | undefined> = process.env): ScreenPaths {
  const names = ['claude-json', 'settings', 'key-file', 'startup-dir', 'pid-file'] as const;
  if (env.MM_SCREEN_TEST === '1') {
    const missing = names.filter((n) => flags[n] === undefined);
    if (missing.length > 0) throw new Error(`MM_SCREEN_TEST=1: refusing to touch real files; missing ${missing.map((m) => `--${m}`).join(', ')}`);
  }
  const home = homedir();
  const appData = env.APPDATA ?? join(home, 'AppData', 'Roaming');
  return {
    claudeJson: flags['claude-json'] ?? join(home, '.claude.json'),
    settings: flags.settings ?? join(home, '.claude', 'settings.json'),
    keyFile: flags['key-file'] ?? join(home, '.multi-manager', 'screen-control.key'),
    startupDir: flags['startup-dir'] ?? join(appData, 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup'),
    pidFile: flags['pid-file'] ?? join(home, '.multi-manager', 'screen-control.pid'),
    port: flags.port === undefined ? DEFAULT_PORT : Number(flags.port),
    pluginRoot,
  };
}

function stamp(now: Date): string {
  return now.toISOString().replace(/[-:]/g, '').replace(/\..*$/, '').replace('T', '-');
}

function readJson(path: string): Record<string, unknown> {
  if (!existsSync(path)) return {};
  const parsed: unknown = JSON.parse(readFileSync(path, 'utf8'));
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) throw new Error(`${path} is not a JSON object`);
  return parsed as Record<string, unknown>;
}

/** Writes a JSON file, backing the old one up first (dated suffix). No-op when the content is unchanged. */
function writeJsonIfChanged(path: string, value: unknown, now: Date): boolean {
  const next = `${JSON.stringify(value, null, 2)}\n`;
  const before = existsSync(path) ? readFileSync(path, 'utf8') : null;
  if (before !== null && JSON.stringify(JSON.parse(before)) === JSON.stringify(value)) return false;
  if (before !== null) copyFileSync(path, `${path}.bak-${stamp(now)}`);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, next);
  return true;
}

export function readKey(keyFile: string): string {
  return readFileSync(keyFile, 'utf8').trim();
}

function ensureKey(keyFile: string): boolean {
  if (existsSync(keyFile) && readKey(keyFile) !== '') return false;
  mkdirSync(dirname(keyFile), { recursive: true });
  writeFileSync(keyFile, `${randomBytes(32).toString('hex')}\n`, { mode: 0o600 });
  return true;
}

interface HookGroup {
  matcher?: string;
  hooks: { type: string; command: string; timeout?: number }[];
}

function ourGroups(paths: ScreenPaths): { event: string; group: HookGroup }[] {
  const script = join(paths.pluginRoot, 'scripts', HOOK_MARK);
  const cmd = (mode: string): string => `node "${script}" ${mode}`;
  return [
    { event: 'PreToolUse', group: { matcher: 'mcp__windows-mcp__.*', hooks: [{ type: 'command', command: cmd('mcp'), timeout: 5 }] } },
    { event: 'PreToolUse', group: { matcher: 'Bash|PowerShell', hooks: [{ type: 'command', command: cmd('shell'), timeout: 5 }] } },
    { event: 'UserPromptSubmit', group: { hooks: [{ type: 'command', command: cmd('prompt'), timeout: 5 }] } },
  ];
}

const isOurs = (g: HookGroup): boolean => Array.isArray(g.hooks) && g.hooks.some((h) => typeof h.command === 'string' && h.command.includes(HOOK_MARK));

function startupScript(paths: ScreenPaths): string {
  const script = join(paths.pluginRoot, 'scripts', 'screen-control.ts');
  const port = paths.port === DEFAULT_PORT ? '' : ` --port ${paths.port}`;
  return `CreateObject("Wscript.Shell").Run "node ""${script}"" start${port}", 0, False\r\n`;
}

export interface InstallResult {
  changed: string[];
}

/** Adds the shared http entry, the three hooks, the key and the start-up file. Running it twice changes nothing more. */
export function install(paths: ScreenPaths, now: Date = new Date()): InstallResult {
  const changed: string[] = [];
  if (ensureKey(paths.keyFile)) changed.push('key');
  const key = readKey(paths.keyFile);

  const claude = readJson(paths.claudeJson);
  const servers = { ...((claude.mcpServers as Record<string, unknown> | undefined) ?? {}) };
  servers['windows-mcp'] = { type: 'http', url: `http://127.0.0.1:${paths.port}/mcp`, headers: { Authorization: `Bearer ${key}` } };
  claude.mcpServers = servers;
  if (writeJsonIfChanged(paths.claudeJson, claude, now)) changed.push('claude-json');

  const settings = readJson(paths.settings);
  const hooks = { ...((settings.hooks as Record<string, HookGroup[]> | undefined) ?? {}) };
  for (const { event, group } of ourGroups(paths)) {
    const list = [...(hooks[event] ?? [])];
    const mine = list.filter((g) => isOurs(g) && g.hooks.some((h) => h.command === group.hooks[0].command));
    if (mine.length === 1 && JSON.stringify(mine[0]) === JSON.stringify(group)) continue;
    hooks[event] = [...list.filter((g) => !mine.includes(g)), group];
  }
  settings.hooks = hooks;
  if (writeJsonIfChanged(paths.settings, settings, now)) changed.push('settings');

  const startup = join(paths.startupDir, STARTUP_FILE);
  const content = startupScript(paths);
  if (!existsSync(startup) || readFileSync(startup, 'utf8') !== content) {
    mkdirSync(paths.startupDir, { recursive: true });
    writeFileSync(startup, content);
    changed.push('startup');
  }
  return { changed };
}

/** Removes exactly what install added (the key file stays). */
export function uninstall(paths: ScreenPaths, now: Date = new Date()): InstallResult {
  const changed: string[] = [];
  if (existsSync(paths.claudeJson)) {
    const claude = readJson(paths.claudeJson);
    const servers = claude.mcpServers as Record<string, { url?: string }> | undefined;
    if (servers?.['windows-mcp']?.url?.startsWith('http://127.0.0.1:') === true) {
      const rest = { ...servers };
      delete rest['windows-mcp'];
      if (Object.keys(rest).length === 0) delete claude.mcpServers;
      else claude.mcpServers = rest;
      if (writeJsonIfChanged(paths.claudeJson, claude, now)) changed.push('claude-json');
    }
  }
  if (existsSync(paths.settings)) {
    const settings = readJson(paths.settings);
    const hooks = { ...((settings.hooks as Record<string, HookGroup[]> | undefined) ?? {}) };
    for (const event of Object.keys(hooks)) {
      const kept = hooks[event].filter((g) => !isOurs(g));
      if (kept.length === hooks[event].length) continue;
      if (kept.length === 0) delete hooks[event];
      else hooks[event] = kept;
    }
    if (Object.keys(hooks).length === 0) delete settings.hooks;
    else settings.hooks = hooks;
    if (writeJsonIfChanged(paths.settings, settings, now)) changed.push('settings');
  }
  const startup = join(paths.startupDir, STARTUP_FILE);
  if (existsSync(startup)) {
    rmSync(startup);
    changed.push('startup');
  }
  return { changed };
}

interface PidInfo {
  pid: number;
  port: number;
}

function readPid(pidFile: string): PidInfo | null {
  try {
    const v = JSON.parse(readFileSync(pidFile, 'utf8')) as PidInfo;
    return Number.isInteger(v.pid) ? v : null;
  } catch {
    return null;
  }
}

export function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

/** Starts the one shared copy, hidden. The key goes in through the environment, never the command line or a log. */
export function start(paths: ScreenPaths): { pid: number; port: number; already: boolean } {
  const existing = readPid(paths.pidFile);
  if (existing !== null && isAlive(existing.pid)) return { ...existing, already: true };
  const key = readKey(paths.keyFile);
  mkdirSync(dirname(paths.pidFile), { recursive: true });
  const log = openSync(`${paths.pidFile}.log`, 'w');
  const child = spawn(
    'uvx',
    [`windows-mcp@${WINDOWS_MCP_VERSION}`, 'serve', '--transport', 'streamable-http', '--host', '127.0.0.1', '--port', String(paths.port)],
    { detached: true, windowsHide: true, stdio: ['ignore', log, log], env: { ...process.env, WINDOWS_MCP_AUTH_KEY: key } },
  );
  child.unref();
  if (child.pid === undefined) throw new Error('Could not start uvx (is it installed and on PATH?)');
  writeFileSync(paths.pidFile, JSON.stringify({ pid: child.pid, port: paths.port }));
  return { pid: child.pid, port: paths.port, already: false };
}

/** True only when the process at the recorded id really is our shared copy (its command line names windows-mcp). */
export function isSharedCopy(commandLine: string | null): boolean {
  return commandLine !== null && /windows-mcp/i.test(commandLine);
}

function commandLineOf(pid: number): string | null {
  const r = spawnSync('powershell', ['-NoProfile', '-Command', `(Get-CimInstance Win32_Process -Filter "ProcessId=${pid}").CommandLine`], { encoding: 'utf8', windowsHide: true });
  const text = r.stdout.trim();
  return r.status === 0 && text !== '' ? text : null;
}

/** Ends the shared copy and everything it started, by process id (never by name or title), and only if that id is still our copy. */
export function stop(paths: ScreenPaths, readCommandLine: (pid: number) => string | null = commandLineOf): { stopped: boolean; pid: number | null; note?: string } {
  const info = readPid(paths.pidFile);
  if (info === null) return { stopped: false, pid: null };
  rmSync(paths.pidFile, { force: true });
  if (!isAlive(info.pid)) return { stopped: false, pid: info.pid, note: 'The recorded process was already gone; removed the stale pid file.' };
  if (!isSharedCopy(readCommandLine(info.pid))) {
    return { stopped: false, pid: info.pid, note: 'The recorded pid now belongs to another program; killed nothing and removed the stale pid file.' };
  }
  spawnSync('taskkill', ['/PID', String(info.pid), '/T', '/F'], { windowsHide: true });
  return { stopped: true, pid: info.pid };
}

export function status(paths: ScreenPaths): { running: boolean; pid: number | null; port: number } {
  const info = readPid(paths.pidFile);
  return { running: info !== null && isAlive(info.pid), pid: info?.pid ?? null, port: info?.port ?? paths.port };
}
