import type { Env } from '../roster/db.ts';
import { sessionIdFromEnv } from './common.ts';

export const SLEEP_REFUSAL =
  'Multi-Manager: not run. Short background sleeps wake you each time and re-read your whole conversation. Wait with one command that ends when the thing you wait for happens (an until-loop), or the Monitor tool.';

// The first statement is a sleep: sleep N, Start-Sleep, timeout /t, ping -n ... 127.0.0.1.
const SLEEP_STATEMENT = /^(?:sleep(?=\s|$)|start-sleep(?=\s|$)|timeout\s+\/t(?=\s|$)|ping\s+-n\s.*127\.0\.0\.1)/i;

/** Drop leading whitespace, `(`, `nohup` and `VAR=value` assignments. */
function stripLeading(command: string): string {
  let s = command;
  for (;;) {
    const before = s;
    s = s.replace(/^[\s(]+/, '').replace(/^nohup\s+/i, '').replace(/^[A-Za-z_][A-Za-z0-9_]*=\S*\s+/, '');
    if (s === before) return s;
  }
}

/** Decide whether to refuse a call. Allows on any doubt. */
export function decideSleepGuard(input: unknown, env: Env): { refuse: boolean } {
  try {
    if (sessionIdFromEnv(env) === null) return { refuse: false };
    if (typeof input !== 'object' || input === null) return { refuse: false };
    const toolInput = (input as { tool_input?: unknown }).tool_input;
    if (typeof toolInput !== 'object' || toolInput === null) return { refuse: false };
    const { command, run_in_background } = toolInput as { command?: unknown; run_in_background?: unknown };
    if (run_in_background !== true || typeof command !== 'string') return { refuse: false };
    const first = stripLeading(command).split(/;|&&|\r?\n/)[0];
    return { refuse: SLEEP_STATEMENT.test(first) };
  } catch {
    return { refuse: false };
  }
}
