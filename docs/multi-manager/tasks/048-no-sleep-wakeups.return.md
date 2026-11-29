# 048 — return report (round 1)

Branch: `worktree-mm-multi-manager-usage-efficiency-dev-048-no-sleeps`.

## What changed
- New guard: a background Bash/PowerShell command that starts with a sleep is refused with a one-line reason, in roster sessions only. `src/hooks/sleep-guard.ts` (decision), `scripts/sleep-guard-hook.ts` (hook, reads stdin only, no database), one `PreToolUse` entry in `hooks/hooks.json` (matcher `Bash|PowerShell`, timeout 5).
- The exact waiting bullet added to `briefings/architect.md`, `developer.md`, `project-manager.md`, `front-desk.md`.
- Architect briefing size cap in `test/briefings.test.ts` raised 8000 to 8500 (the bullet pushed it to 8071).

## Tests run
- `node --test test/sleep-guard.test.ts test/hooks-config.test.ts test/briefings.test.ts` → `ℹ tests 29` `ℹ pass 29` `ℹ fail 0`
- `npx eslint src/hooks/sleep-guard.ts scripts/sleep-guard-hook.ts test/sleep-guard.test.ts test/hooks-config.test.ts test/briefings.test.ts` → no output, exit 0
- `npm run typecheck` → `tsc --noEmit -p tsconfig.json`, no errors

Hook script run by hand (stdin JSON):
- Refused sleep, `MM_SESSION_ID=5`, `sleep 290; echo tick` background → `{"hookSpecificOutput":{"hookEventName":"PreToolUse","permissionDecision":"deny","permissionDecisionReason":"Multi-Manager: not run. Short background sleeps wake you each time and re-read your whole conversation. Wait with one command that ends when the thing you wait for happens (an until-loop), or the Monitor tool."}}` exit 0
- Until-loop, `MM_SESSION_ID=5` → no output, exit 0 (allowed)
- Same sleep, no `MM_SESSION_ID` → no output, exit 0 (allowed)

## Acceptance criteria
1-6, 8: met, `test/sleep-guard.test.ts` (decision function plus the script run as a child process). 7: met, `test/briefings.test.ts` "every role briefing carries the exact waiting bullet". Hooks entry: `test/hooks-config.test.ts`.

## Screenshots (opened and judged)
None (no screen output).

## Decisions made
Logged in `docs/multi-manager/decisions.md` (2026-11-29, task 048). Front-desk bullet placed in "How the user works" (it has no "Always" list).

## Gaps
- Not tried inside a live Claude Code session (headless-only rule); the deny JSON shape follows Claude Code's PreToolUse hook output format. Worth one real background `sleep 5; echo x` check after merge.
- `hooks/hooks.json` claimed and released; task 039 may add its own entry, no conflict seen.
