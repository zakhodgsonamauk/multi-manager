import { spawn, spawnSync } from 'node:child_process';
import { closeSync, constants, copyFileSync, existsSync, mkdirSync, openSync, readdirSync, readFileSync, writeSync } from 'node:fs';
import { createServer } from 'node:net';
import { dirname, join, parse } from 'node:path';

/** The whole setup step may take this long; past it every child process is killed and the launch goes on. */
export const SETUP_CAP_MS = 5 * 60 * 1000;

export interface SetupInput {
  projectFolder: string;
  copy: string;
  name: string;
  /** Null when no free port was found: MM_DEV_PORT is then left unset. */
  port: number | null;
  /** Test hooks: shorter cap, other shell, other install command. */
  capMs?: number;
  shell?: string;
  installCommand?: { file: string; args: string[] };
  needsInstallFn?: (copy: string) => boolean;
  spawnFn?: typeof spawn;
}

export interface SetupResult {
  ok: boolean;
  logPath: string;
}

/** The log sits beside the copy (never inside it, so it cannot be committed). */
export function setupLogPath(projectFolder: string, name: string): string {
  return join(projectFolder, '.claude', 'worktrees', `${name}.setup.log`);
}

/**
 * Install only when the copy has a package-lock.json and no node_modules folder in it or in any parent folder
 * (Node finds a parent's node_modules, which is why copies nested inside a project that has one need no install).
 */
export function needsInstall(copy: string, exists: (path: string) => boolean = existsSync): boolean {
  if (!exists(join(copy, 'package-lock.json'))) return false;
  let dir = copy;
  for (;;) {
    if (exists(join(dir, 'node_modules'))) return false;
    const up = dirname(dir);
    if (up === dir || dir === parse(dir).root) return true;
    dir = up;
  }
}

/** Untracked settings files in the project folder that the copy should have too. */
export function settingsFilesToCopy(projectFolder: string): string[] {
  const names = readdirSync(projectFolder).filter((f) => f === '.env' || f.startsWith('.env.'));
  if (existsSync(join(projectFolder, '.claude', 'settings.local.json'))) names.push('.claude/settings.local.json');
  if (names.length === 0) return [];
  const tracked = spawnSync('git', ['ls-files', '-z', '--', ...names], { cwd: projectFolder, encoding: 'utf8', windowsHide: true });
  const trackedSet = new Set((tracked.stdout ?? '').split('\0').filter(Boolean));
  return names.filter((n) => !trackedSet.has(n));
}

/** Copies the files into the copy when absent there. Never overwrites. Returns the ones copied. */
export function copySettingsFiles(projectFolder: string, copy: string): string[] {
  const copied: string[] = [];
  for (const rel of settingsFilesToCopy(projectFolder)) {
    const to = join(copy, rel);
    try {
      mkdirSync(dirname(to), { recursive: true });
      copyFileSync(join(projectFolder, rel), to, constants.COPYFILE_EXCL);
      copied.push(rel);
    } catch {
      // already there (left as it is) or unreadable: skip
    }
  }
  return copied;
}

function tryListen(port: number): Promise<number | null> {
  return new Promise((resolve) => {
    const server = createServer();
    server.once('error', () => resolve(null));
    server.listen(port, '127.0.0.1', () => {
      const address = server.address();
      const got = typeof address === 'object' && address !== null ? address.port : null;
      server.close(() => resolve(got));
    });
  });
}

const RESERVE_MS = 5 * 60 * 1000;
const reservedPorts = new Map<number, number>();

/** Asks the OS for a free local port, skipping any in `taken` (ports held by other developer sessions). */
export async function pickFreePort(taken: Iterable<number> = [], now: () => number = Date.now): Promise<number | null> {
  const held = new Set(taken);
  // A port picked a moment ago is not in any settings file yet: skip it for a few minutes, or until a settings file records it.
  for (const [port, until] of reservedPorts) {
    if (until <= now() || held.has(port)) reservedPorts.delete(port);
  }
  for (let i = 0; i < 50; i += 1) {
    const port = await tryListen(0);
    if (port !== null && !held.has(port) && !reservedPorts.has(port)) {
      reservedPorts.set(port, now() + RESERVE_MS);
      return port;
    }
  }
  return null;
}

/** MM_DEV_PORT values found in the session settings files of other developers (stale files only rule out a few ports). */
export function heldPorts(stateDir: string): number[] {
  const ports: number[] = [];
  let files: string[];
  try {
    files = readdirSync(stateDir).filter((f) => f.endsWith('.settings.json'));
  } catch {
    return ports;
  }
  for (const f of files) {
    try {
      const env = (JSON.parse(readFileSync(join(stateDir, f), 'utf8')) as { env?: Record<string, string> }).env;
      const port = Number(env?.MM_DEV_PORT);
      if (Number.isInteger(port) && port > 0) ports.push(port);
    } catch {
      // unreadable settings file: ignore
    }
  }
  return ports;
}

function killTree(pid: number | undefined): void {
  if (pid === undefined) return;
  if (process.platform === 'win32') spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], { windowsHide: true });
  else {
    try {
      process.kill(pid, 'SIGKILL');
    } catch {
      // already gone
    }
  }
}

/** Runs one hidden child with its output in the log. Resolves when it exits or the deadline passes (then it is killed by pid). */
function runLogged(
  file: string,
  args: string[],
  opts: { cwd: string; env: NodeJS.ProcessEnv; log: number; deadline: number; spawnFn?: typeof spawn },
): Promise<{ code: number | null; timedOut: boolean; spawnFailed: boolean }> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (code: number | null, timedOut: boolean, spawnFailed = false): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ code, timedOut, spawnFailed });
    };
    let child: ReturnType<typeof spawn>;
    try {
      child = (opts.spawnFn ?? spawn)(file, args, { cwd: opts.cwd, env: opts.env, windowsHide: true, stdio: ['ignore', opts.log, opts.log] });
    } catch {
      resolve({ code: null, timedOut: false, spawnFailed: true });
      return;
    }
    const timer = setTimeout(() => {
      killTree(child.pid);
      finish(null, true);
    }, Math.max(0, opts.deadline - Date.now()));
    child.once('error', () => finish(null, false, true));
    child.once('exit', (code) => finish(code, false));
  });
}

/**
 * The setup step for a brand-new developer copy: the project's own script if it has one, else the built-in package
 * install, plus the settings-file copy, all under one time cap with output in the log. Never throws: a failure or
 * timeout comes back as ok = false.
 */
export async function runDevSetup(input: SetupInput): Promise<SetupResult> {
  const logPath = setupLogPath(input.projectFolder, input.name);
  let log = -1;
  try {
    mkdirSync(dirname(logPath), { recursive: true });
    log = openSync(logPath, 'a');
    const say = (text: string): void => {
      writeSync(log, `${text}\n`);
    };
    const deadline = Date.now() + (input.capMs ?? SETUP_CAP_MS);
    const env: NodeJS.ProcessEnv = {
      ...process.env,
      MM_PROJECT_FOLDER: input.projectFolder,
      MM_DEV_COPY: input.copy,
    };
    if (input.port !== null) env.MM_DEV_PORT = String(input.port);
    else delete env.MM_DEV_PORT;
    say(`[setup] ${new Date().toISOString()} ${input.name} in ${input.copy}`);
    const copied = copySettingsFiles(input.projectFolder, input.copy);
    say(`[setup] settings files copied: ${copied.length === 0 ? 'none' : copied.join(', ')}`);
    let ok = true;
    const script = join(input.copy, '.multi-manager', 'dev-setup.ps1');
    if (existsSync(script)) {
      say('[setup] running .multi-manager/dev-setup.ps1');
      const shellArgs = ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', script];
      const run = { cwd: input.copy, env, log, deadline, ...(input.spawnFn !== undefined ? { spawnFn: input.spawnFn } : {}) };
      let r = await runLogged(input.shell ?? 'pwsh', shellArgs, run);
      if (r.spawnFailed && input.shell === undefined) {
        say('[setup] pwsh could not start, trying powershell.exe');
        r = await runLogged('powershell.exe', shellArgs, run);
      }
      if (r.timedOut) say(`[setup] TIMEOUT: script killed after the ${(input.capMs ?? SETUP_CAP_MS) / 1000}s cap`);
      else if (r.code !== 0) say(`[setup] FAILED: script exit code ${r.code}`);
      ok = !r.timedOut && r.code === 0;
    } else if ((input.needsInstallFn ?? needsInstall)(input.copy)) {
      say('[setup] installing packages: npm ci');
      const cmd = input.installCommand ?? { file: 'cmd.exe', args: ['/d', '/s', '/c', 'npm ci --no-audit --no-fund'] };
      const r = await runLogged(cmd.file, cmd.args, { cwd: input.copy, env, log, deadline, ...(input.spawnFn !== undefined ? { spawnFn: input.spawnFn } : {}) });
      if (r.timedOut) say('[setup] TIMEOUT: install killed at the cap');
      else if (r.code !== 0) say(`[setup] FAILED: install exit code ${r.code}`);
      ok = !r.timedOut && r.code === 0;
    } else {
      say('[setup] no install needed');
    }
    say(`[setup] ${ok ? 'done' : 'failed'}`);
    return { ok, logPath };
  } catch (error) {
    try {
      if (log >= 0) writeSync(log, `[setup] FAILED: ${error instanceof Error ? error.message : String(error)}\n`);
    } catch {
      // the log itself is unwritable: nothing more to do
    }
    return { ok: false, logPath };
  } finally {
    if (log >= 0) closeSync(log);
  }
}
