# 048 — Stop waking managers with short background sleeps

Goal #141. Branch: `worktree-mm-multi-manager-usage-efficiency-dev-048-no-sleeps`. Return report: `docs/multi-manager/tasks/048-no-sleep-wakeups.return.md` on that branch.

## Goal
When a background command finishes, Claude Code wakes the session for a new turn, and that turn re-reads the whole conversation
(often 100k+ tokens). Over 4.1 days, 585 architect turns (about $381) were woken this way. Most of the waste came from sessions
waiting by starting `sleep 290; echo tick` or `sleep N; <status check>` in the background, over and over: 275 such turns, about
85% of them doing nothing except starting the next sleep. One game-testing architect spent about $260 this way. Helper agents
finishing and `until`-loops that exit on a real condition mostly led to real work and are fine.

After this task:
- The briefings tell every role how to wait: one background command that exits only on the condition being waited for (an
  `until`/`while` loop, or a game/test run that ends on exit or an error line), or the Monitor tool with an until-condition. Never a
  series of short background sleeps. Never background a command that finishes in a few seconds. During a long run, no "N minutes in,
  all fine" messages: one summary after.
- A guard refuses a background shell command that starts with a sleep, in roster sessions only, with a one-line reason that says
  what to do instead. The refusal costs one short tool result, not a wasted turn later.

How:
- Guard: a `PreToolUse` command hook in `hooks/hooks.json` with matcher `Bash|PowerShell` and a new `scripts/` hook script, or an
  in-process tool-call handler if one can refuse a call (the `plugin-authoring` skill, via `find_skill`/`load_skill`, has the API).
  Prefer the command hook: `hooks/register.tsx` is being edited by task 038/039 now. The script must exit fast: no SQLite, no imports
  beyond reading stdin; it does nothing unless `MM_SESSION_ID` is set and `tool_input.run_in_background` is true.
- Refuse when the command's first statement is a sleep: `sleep <n>`, `Start-Sleep ...`, `timeout /t ...`, `ping -n ... 127.0.0.1`
  (followed by `;`, `&&`, a newline or nothing), also inside a leading `(`, after `nohup`, or after leading `VAR=value` assignments.
  Allow everything else, including `until ...; do sleep 5; done`, `while ...` and `bash -c '...'` (this is a nudge for the common
  pattern, not a security fence: do not chase every wrapper).
- `MM_SESSION_ID` reaches hook processes: the existing SessionStart and Stop hooks already read it (`src/hooks/common.ts`,
  `sessionIdFromEnv`); use the same helper.
- Refusal text (or close to it): "Multi-Manager: not run. Short background sleeps wake you each time and re-read your whole
  conversation. Wait with one command that ends when the thing you wait for happens (an until-loop), or the Monitor tool."
- Briefing lines: `briefings/architect.md`, `briefings/developer.md`, `briefings/project-manager.md`, `briefings/front-desk.md`,
  this exact bullet in each (in the "Always" or equivalent list):
  `- Waiting: every background command that finishes wakes you and re-reads your whole conversation. Wait with one command that ends when the thing happens (an until-loop, or a run that ends on exit or an error line) or the Monitor tool; never a series of short background sleeps. Don't background a command that takes seconds. During a long run send no progress messages; one summary after.`

## Acceptance criteria
1. Given a roster session, when it runs Bash with `run_in_background: true` and command `sleep 290; echo tick`, then the call is refused with the refusal text.
2. Given the same with `sleep 60 && node check.js` and with PowerShell `Start-Sleep -Seconds 300; Get-Process x`, then both are refused.
3. Given `until grep -q done log.txt; do sleep 10; done` in the background, then it runs.
4. Given `sleep 5` in the foreground (no `run_in_background`), then the guard does nothing (Claude Code's own rules apply).
5. Given a session without `MM_SESSION_ID`, then the guard never refuses anything.
6. Given malformed or empty hook input, then the guard allows the call and exits 0 (it can never block work by failing).
7. Given the four briefings, then each carries the exact waiting bullet above.
8. Given `(sleep 290; echo tick)`, `nohup sleep 300` and `X=1 sleep 60; echo x` in the background, then all three are refused; given `bash -c 'sleep 60'`, then it runs.

## Tests first
- `test/sleep-guard.test.ts` (new): the decision function for criteria 1-6 and 8, including a newline-separated command and leading whitespace.
- `test/hooks-config.test.ts`: the new PreToolUse entry (matcher, script path, timeout).
- `test/briefings.test.ts`: the waiting line present in each briefing (7).

## Files expected to change
- `hooks/hooks.json` (one entry), new `scripts/sleep-guard-hook.ts` (or similar), new `src/hooks/sleep-guard.ts` for the testable decision.
- `briefings/architect.md`, `briefings/developer.md`, `briefings/project-manager.md`, `briefings/front-desk.md`.

## Out of scope
- `hooks/register.tsx`, `src/monitor/*`, `src/roster/tools.ts`.
- Blocking or rate-limiting anything other than a background command that starts with a sleep.
- Changing how helper agents report back.

## Live caution
Every session runs this plugin folder; a hook that errors or hangs would hit every shell call in every tab. Keep the timeout short
(5 s; a hook that times out lets the call run), allow on any doubt, and keep the script cheap. Task 039 (improvements workstream, `docs/multi-manager/improvements/tasks/039-doing-now-line.md`, in build now) may add its own hook to `hooks/hooks.json`: `claim` it before
editing, keep your entry separate, `release` when done.

## Test scope
- `node --test test/sleep-guard.test.ts test/hooks-config.test.ts test/briefings.test.ts`, `npx eslint <changed files>`, `npm run typecheck`.
- Never the full suite. Never `test/backends.test.ts` (it opens windows). Headless only: no `claude -p`, no new windows.

## Evidence required
- Test summary lines.
- The hook script run by hand with three sample inputs on stdin (refused sleep, allowed until-loop, no `MM_SESSION_ID`) and its output.
