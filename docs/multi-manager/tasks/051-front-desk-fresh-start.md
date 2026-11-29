# 051 — Fresh start for a big, idle front desk

Goal #141. Branch: `<filled in at dispatch>`. Return report: `docs/multi-manager/tasks/051-front-desk-fresh-start.return.md` on that branch.
Starts after task 049 is merged (both edit `hooks/register.tsx`).

## Goal
Task 027 gave architects and project managers a fresh start when their conversation grows big while idle: they write a resume note,
then restart and read it. The front desk was left out (`src/monitor/lifecycle.ts:225-227` selects only architects and project
managers; `restartArchitect` refuses other roles, `src/launch/launcher.ts:435`). It is now the biggest single session: one front desk
tab ran 89.9 hours, cost about $688 (17% of everything), with a median conversation of 487k tokens and up to 968k, re-read on every
turn. The front desk keeps almost no state of its own: the roster is the record, and its start command (`start_front_desk`,
`src/roster/tools.ts:166-178`) already re-reads it.

After this task, when the front desk's conversation is over the limit and the user has not typed to it for a while, it starts fresh
in the same tab, the same way the managers do: a short handover note, then a fresh conversation that reads the roster and the note.
The user's tab, window and pane stay where they are.

How:
- Prefer doing it inside the tab: the pane mod asks the front desk for a handover note (what the user is in the middle of, anything
  promised but not yet in the roster), then clears the conversation and re-runs `/multi-manager:front-desk` with a pointer to the note.
  Check with the `plugin-authoring` skill (via `find_skill`/`load_skill`) whether the mod can run the built-in clear command or
  otherwise start a fresh conversation in the same tab. If it cannot, fall back to kill and relaunch through the front desk launch
  script (`src/launch/front-desk-launch.ts:73-100`); the front desk's roster row has no pid (`list_sessions` shows `pid: null` for
  session #1), so find it from `~/.claude/sessions/<pid>.json`. Say which route you took and why in the return report.
- Trigger: conversation size over a limit (the largest `context_limit_tokens` among active projects, or 200k if none), and no typed
  user prompt and no turn for at least 30 minutes, and no open sign-off or question being relayed in the last turn. Never while the
  user is typing or a turn is running.
- Note: `docs/multi-manager/front-desk-note.md` in the front desk's folder (or the roster, if a field fits better), overwritten
  each time; the fresh front desk reads it once and says in one line that it restarted.
- The front desk briefing gets the note step, short.

## Acceptance criteria
1. Given a front desk over the size limit, idle for 30+ minutes, when the lifecycle check runs, then it is asked for a handover note, and after the note it starts a fresh conversation in the same tab (or, on the fallback route, a new front desk tab replaces it and the old process is gone).
2. Given a front desk under the limit, or one the user typed to in the last 30 minutes, or one mid-turn, then nothing happens.
3. Given a fresh front desk, then its first turn reads the roster status and the note, and shows the user one line saying it restarted.
4. Given the note step does not finish within the same time limits as for managers, then the fresh start is skipped and retried later, never forced.
5. Given architects and project managers, then their fresh start is unchanged.
6. Given an old roster server, then nothing new runs and nothing breaks.

## Tests first
- `test/lifecycle.test.ts` / `test/lifecycle-tick.test.ts`: front desk decisions for criteria 1, 2, 4, 5 on a simulated clock.
- `mod-test/front-desk-pane.test.tsx`: the in-tab route (note request, clear, start command), if taken.
- `test/front-desk-launch.test.ts`: the relaunch, if the fallback route is taken.

## Files expected to change
- `src/monitor/lifecycle.ts`, `src/roster/tools-health.ts` (`refresh_due`, `resume_note_written` accept the front desk), `hooks/register.tsx` (in-tab route), or `src/launch/front-desk-launch.ts` / `src/launch/launcher.ts` (fallback route).
- `briefings/front-desk.md`, `commands/front-desk.md`.

## Out of scope
- Check-in turns and nudges (task 049), parked sessions and stuck (task 050).
- Changing the managers' fresh start.
- `restart_developer` (task 044).

## Live caution
This restarts the user's own front desk. A wrong trigger interrupts the user mid-conversation; a broken relaunch leaves them without
a front desk. Err on the side of not restarting. Test on the simulated clock only; never restart a real front desk, never open a
window. `claim` `hooks/register.tsx`, `src/monitor/lifecycle.ts` and `src/roster/tools-health.ts` before editing; `release` when done.

## Test scope
- `node --test test/lifecycle.test.ts test/lifecycle-tick.test.ts` plus `test/front-desk-launch.test.ts` if touched, `npm run test:mod` if the mod changes, `npx eslint <changed files>`, `npm run typecheck`, `npm run typecheck:mod`.
- Never the full suite. Never `test/backends.test.ts` (it opens windows). Headless only: no `claude -p`, no new windows.

## Evidence required
- Test summary lines.
- The route taken and why, with the API or docs line that decided it.
