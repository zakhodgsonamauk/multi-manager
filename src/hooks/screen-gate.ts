import { DatabaseSync } from 'node:sqlite';
import { openRoster, resolveDbPath, type Env } from '../roster/db.ts';
import { grantByPhrase, hasAccess, revokeByClaudeSession } from '../roster/screen-grants.ts';
import { sessionIdFromEnv } from './common.ts';

/** Nuclear Option's Steam app id, read 2026-12-18 from I:\SteamLibrary\steamapps\appmanifest_2168680.acf (name "Nuclear Option"). */
export const NUCLEAR_OPTION_STEAM_ID = '2168680';

/** Working folders that keep screen control with no grant, as before this gate existed. */
const PRE_APPROVED_FOLDERS = ['c:/users/zak_h/games-chat', 'c:/dev/gta-v-mods'];

export const DENY_REASON_MM =
  "Screen control needs the user's yes. Ask with the roster tool request_screen_access (say what you will do on screen and whether you will start or play a game), then wait for the answer. Never start a game without that yes.";
export const DENY_REASON_PLAIN = "Screen control needs the user's yes. Ask the user to type: allow screen control";
export const GAME_REASON_MM =
  "Starting Nuclear Option needs the user's yes for a game. Ask with request_screen_access with game: true, say what you will do, then wait for the answer. Do not start the game without it.";
export const GAME_REASON_PLAIN =
  "Starting Nuclear Option needs the user's yes for a game. Ask the user to type: allow screen control and game";

export type GateMode = 'mcp' | 'shell' | 'prompt';

function normFolder(p: string): string {
  return p.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
}

export function isPreApprovedFolder(cwd: unknown): boolean {
  return typeof cwd === 'string' && PRE_APPROVED_FOLDERS.includes(normFolder(cwd));
}

const LAUNCHERS = new Set(['start-process', 'start', 'saps', 'cmd', 'cmd.exe', 'invoke-item', 'ii', 'explorer', 'explorer.exe', 'powershell', 'powershell.exe', 'pwsh', 'pwsh.exe', 'iex', 'invoke-expression']);
const EXE = /nuclearoption\.exe/i;

function firstWord(statement: string): string {
  const m = /^\s*(?:["']([^"']*)["']|(\S+))/.exec(statement);
  return (m?.[1] ?? m?.[2] ?? '').toLowerCase();
}

/** True when the command starts Nuclear Option (by program or by Steam link). A bare mention (grep, Get-Process) is not a start. */
export function startsNuclearOption(command: string): boolean {
  const id = NUCLEAR_OPTION_STEAM_ID;
  if (new RegExp(`steam://(?:rungameid|run)/${id}(?!\\d)`, 'i').test(command)) return true;
  if (new RegExp(`-applaunch\\s+${id}(?!\\d)`, 'i').test(command)) return true;
  for (const raw of command.split(/;|&&|\|\||\||\r?\n/)) {
    const statement = raw.trim();
    if (!EXE.test(statement)) continue;
    const first = firstWord(statement);
    if (statement.startsWith('&') || statement.startsWith('.')) return true; // call operator
    if (EXE.test(first)) return true; // the path itself is the command
    if (/^(?:["'][^"']*["']|\S+)$/.test(statement) && EXE.test(statement)) return true;
    // An unquoted path with spaces used as the command: its text up to the exe is a path, not words.
    if (/^[a-z]:[\\/]/i.test(statement) && EXE.test(statement.split(/\s+-/)[0]) && !LAUNCHERS.has(first)) return true;
    if (LAUNCHERS.has(first)) return true;
  }
  return false;
}

type Output = string | null;

function deny(reason: string): string {
  return JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: reason } });
}

function parse(raw: string): Record<string, unknown> {
  const input: unknown = JSON.parse(raw);
  if (typeof input !== 'object' || input === null || Array.isArray(input)) throw new Error('not an object');
  return input as Record<string, unknown>;
}

function openReadOnly(env: Env): DatabaseSync {
  const db = new DatabaseSync(resolveDbPath(env), { readOnly: true });
  db.exec('PRAGMA busy_timeout = 2000');
  return db;
}

/**
 * The gate. `mcp` (windows-mcp calls) fails closed: any error denies. `shell` (a game start in Bash/PowerShell) fails
 * open: any error allows. `prompt` (UserPromptSubmit) never blocks: it records or revokes a grant for the exact phrases
 * and records nothing on error. Returns the hook's stdout (a deny), or null to say nothing (allow).
 */
export function runGate(mode: GateMode, raw: string, env: Env, now: Date = new Date()): Output {
  if (mode === 'prompt') {
    try {
      // A Multi-Manager session gets prompts the user did not type (panel check-ins, peer messages): it asks through request_screen_access.
      if (sessionIdFromEnv(env) !== null) return null;
      const input = parse(raw);
      const phrase = typeof input.prompt === 'string' ? input.prompt.trim().toLowerCase() : '';
      const claudeId = input.session_id;
      if (typeof claudeId !== 'string' || claudeId === '') return null;
      if (phrase === 'allow screen control' || phrase === 'allow screen control and game') {
        const db = openRoster(resolveDbPath(env));
        try {
          grantByPhrase(db, claudeId, phrase.endsWith('and game'), now);
        } finally {
          db.close();
        }
      } else if (phrase === 'stop screen control') {
        const db = openRoster(resolveDbPath(env));
        try {
          revokeByClaudeSession(db, claudeId, now);
        } finally {
          db.close();
        }
      }
    } catch {
      /* record nothing */
    }
    return null;
  }
  const rosterId = sessionIdFromEnv(env);
  if (mode === 'mcp') {
    try {
      const input = parse(raw);
      if (isPreApprovedFolder(input.cwd)) return null;
      const claudeId = typeof input.session_id === 'string' ? input.session_id : null;
      const db = openReadOnly(env);
      try {
        if (hasAccess(db, { rosterSessionId: rosterId, claudeSessionId: claudeId }, now)) return null;
      } finally {
        db.close();
      }
      return deny(rosterId === null ? DENY_REASON_PLAIN : DENY_REASON_MM);
    } catch {
      return deny(rosterId === null ? DENY_REASON_PLAIN : DENY_REASON_MM);
    }
  }
  try {
    const input = parse(raw);
    const toolInput = input.tool_input;
    const command = typeof toolInput === 'object' && toolInput !== null ? (toolInput as { command?: unknown }).command : undefined;
    if (typeof command !== 'string' || !startsNuclearOption(command)) return null;
    const claudeId = typeof input.session_id === 'string' ? input.session_id : null;
    const db = openReadOnly(env);
    try {
      if (hasAccess(db, { rosterSessionId: rosterId, claudeSessionId: claudeId, game: true }, now)) return null;
    } finally {
      db.close();
    }
    return deny(rosterId === null ? GAME_REASON_PLAIN : GAME_REASON_MM);
  } catch {
    return null;
  }
}
