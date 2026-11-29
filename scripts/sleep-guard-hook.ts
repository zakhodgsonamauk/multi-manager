// Plugin PreToolUse hook (Bash|PowerShell). Refuses a background command that starts with a sleep.
// Cheap on purpose: reads stdin only; allows (exit 0, no output) on any error.
import { decideSleepGuard, SLEEP_REFUSAL } from '../src/hooks/sleep-guard.ts';

try {
  if (process.env.MM_SESSION_ID) {
    let raw = '';
    for await (const chunk of process.stdin) raw += String(chunk);
    const input: unknown = JSON.parse(raw);
    if (decideSleepGuard(input, process.env).refuse) {
      process.stdout.write(
        JSON.stringify({
          hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: SLEEP_REFUSAL },
        }),
      );
    }
  }
} catch {
  // allow
}
