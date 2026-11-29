# 051 — Fresh start for a big, idle front desk

Goal #141. Branch: `worktree-mm-multi-manager-usage-efficiency-dev-051-fd-fresh-start`. Return report: `docs/multi-manager/tasks/051-front-desk-fresh-start.return.md` on that branch.
Task 045 (improvements workstream) is merged (df36fa2 + 35a91fb). It changed `hooks/register.tsx`: a quiet `model_scorecard` call
every 5 minutes, new atoms `isModelsOpen`/`modelsBand` (declared in `types/index.d.ts`) and a Models section in the pane; and
`src/roster/tools-health.ts`: the `restart_developer` override (names the task, single-use). New files `src/roster/tools-scorecard.ts`
and `src/roster/scorecard.ts`. Build on top; leave those parts alone. Task 049 (merged, f9790c3) rewrote `runCheckIn` there: build on it.

## Goal
Task 027 gave architects and project managers a fresh start when their conversation grows big while idle: they write a resume note,
then restart and read it. The front desk was left out (`src/monitor/lifecycle.ts:226` selects only architects and project managers;
`restartArchitect` refuses other roles, `src/launch/launcher.ts:458-459`). It is now the biggest single session: one front desk
tab ran 89.9 hours, cost about $688 (17% of everything), with a median conversation of 487k tokens and up to 968k, re-read on every
turn. The front desk keeps almost no state of its own: the roster is the record, and its start command (`start_front_desk`,
`src/roster/tools.ts:167`) already re-reads it.

After this task, when the front desk's conversation is over the limit and the user has not typed to it for a while, the pane clears
the conversation in the same tab and starts the front desk again, after it has written a short handover note into the roster. The
tab, window and pane stay where they are. Nothing is killed or relaunched.

## How
All decisions live in the pane mod (`hooks/register.tsx`), which has the signals; the roster only stores the note.
1. Spike first: confirm the mod can clear the conversation with `$.command.run({ command: 'clear' })`
   (`.claude-plugin/types/claude-code/index.d.ts:4060-4082`; `session.end` has exit reason `clear`, line ~6814). Use the test kit and
   the `plugin-authoring` skill (via `find_skill`/`load_skill`). If it cannot be confirmed, build everything behind that one call and
   say so in the return report; if the kit shows it is refused, stop and raise `blocked` with what you found. There is no
   kill-and-relaunch fallback: restarting the user's front desk process is out of scope.
2. Trigger, checked on the existing 15 s loop, front desk only. All must hold:
   - conversation size over the limit: the largest `context_limit_tokens` among non-archived projects, or 200,000 if none. Size from
     the engine if the API offers it, else the front desk's transcript through the existing reader (`readTranscriptInfo`,
     `src/monitor/transcript.ts`);
   - no prompt typed by the user for 30 minutes (track the last human-origin prompt in the mod) and no turn running;
   - no open `signoff` or `question` item addressed to the front desk that is still unseen (it may be about to relay one);
   - no fresh start asked in the last 2 hours after one that expired (mirror `refresh_expired_at`).
3. Note step: submit one line that `isPanelTick` and the transcript check-in matcher recognise (so it is not counted as user
   activity), e.g. "The Multi-Manager check-in is due: fresh start. Write your handover note with front_desk_note, then stop."
   New roster tool `front_desk_note(text)` (front desk only) stores the note in a side table (`CREATE TABLE IF NOT EXISTS`, additive),
   overwriting the last one, max 2,000 characters. The note says what the user is in the middle of and anything promised but not yet
   in the roster.
4. If no note arrives within 30 minutes (`REFRESH_REQUEST_TTL_MS`), skip and remember the expiry. If the user types meanwhile, cancel.
5. When the note is stored and the front desk is idle: run `clear`, then `$.command.run({ command: 'multi-manager:front-desk' })`
   (a prompt starting with "/" is refused by `prompt.submit`). The mod's own state may reset on clear (`session.end`): keep a
   "fresh start pending" mark in the roster side table so the reloaded pane still sends the start command, once.
6. `start_front_desk` returns the stored note in its text (then marks it read) and the briefing tells the fresh front desk to show
   the user exactly one line: "Fresh start: my conversation had grown large, so I started over from the roster and my handover note."
7. Front desk briefing (`briefings/front-desk.md`): the note step, two short lines.

## Acceptance criteria
1. Given a front desk over the limit, idle 30+ minutes, with no unseen open sign-off or question, when the loop runs (simulated clock), then the note line is submitted once.
2. Given the note is stored and the front desk idle, then `clear` runs, then the start command runs once, and the "fresh start pending" mark is cleared.
3. Given a front desk under the limit, or typed to in the last 30 minutes, or mid-turn, or with an unseen open sign-off addressed to it, then nothing happens.
4. Given no note within 30 minutes, then no clear happens, the expiry is stored, and no new request is made for 2 hours; given the user types after the request, then the fresh start is cancelled.
5. Given the pane reloads after `clear` with the pending mark set, then the start command is sent exactly once.
6. Given `start_front_desk` with a stored note, then its text includes the note once and the note is marked read; the briefing carries the one-line restart message.
7. Given an old roster server without `front_desk_note` (the tool call fails), then the pane never clears: no note, no fresh start, no crash.
8. Given architects and project managers, then their fresh start is unchanged; given any non-front-desk session, the pane never runs this.

## Tests first
- `mod-test/front-desk-pane.test.tsx`: criteria 1, 2, 3, 4, 5, 7, 8 on the simulated clock.
- `test/front-desk-start.test.ts` and a new `test/front-desk-note.test.ts`: tool, side table, note in start text, marked read (6), refused for non-front-desk callers.
- `test/server.test.ts`: tool list. `test/briefings.test.ts`: the restart line.

## Files expected to change
- `hooks/register.tsx`, `hooks/roster-view.ts` (decision helper, kept pure for tests).
- A roster tools file for `front_desk_note` (prefer `src/roster/tools-health.ts` or a new file over `src/roster/tools.ts`), `src/roster/tools.ts` (`start_front_desk` text only).
- `briefings/front-desk.md`, `commands/front-desk.md` if needed.

## Out of scope
- Killing or relaunching any process; `src/monitor/lifecycle.ts` and `src/launch/*`.
- Changing the managers' fresh start, check-in decisions (049) or parked sessions (050), `restart_developer` and the scorecard (045).

## Live caution
This clears the user's own front desk conversation. A wrong trigger interrupts the user mid-conversation. Err on the side of not
clearing: any error, missing signal or old server means no fresh start. Test on the simulated clock only; never clear a real
conversation, never open a window. `claim` `hooks/register.tsx`, `hooks/roster-view.ts` and the tools file you edit; `release`
when done.

## Test scope
- `npm run test:mod`, `node --test test/front-desk-start.test.ts test/front-desk-note.test.ts test/server.test.ts test/briefings.test.ts`, `npx eslint <changed files>`, `npm run typecheck`, `npm run typecheck:mod` (copy the generated `.claude-plugin/types` folder into your copy first; main has 3 known errors in `mod-test/front-desk-pane.test.tsx`).
- Never the full suite. Never `test/backends.test.ts` (it opens windows). Headless only: no `claude -p`, no new windows.

## Evidence required
- Test summary lines.
- The spike result: what the test kit showed for `$.command.run({ command: 'clear' })`, with the typings line.

## Send-back round 1 (2026-11-29)
1. Refused clear loops. `hooks/register.tsx` ~595-598: when `runCommand($, 'clear')` fails, `finish` runs, `requested_at` is already NULL and no expiry is stored, so on the next 15 s tick `decideFreshStart` asks for a note again: note, refused clear, note, refused clear, forever. Fix: a refused clear stores the expiry (the `expire` action), so no new request for 2 hours. Test: refused clear, then later ticks, then no second note line within 2 hours.
2. Blank front desk if the flag is lost. The real front desk has no `MM_ROLE`; `isFrontDesk` is a `$.state` atom set by `activate`. If that atom is reset by the clear, or the inline start command fails, `maybeFreshStart` returns early (~565) and nothing ever sends the start command; the desk stays blank until the user types. Fix: the pending-mark path must not depend on `isFrontDesk`. When the pane finds no front-desk flag, it asks `front_desk_fresh_start` (the roster answers only the front desk) and, if a pending mark is set, sends the start command once. Also send the start command again on the next tick if the inline one failed (the mark already allows a retry for 10 minutes). Tests: atom reset after clear with the pending mark set, then the start command is sent once; inline start fails, then it is retried on the next tick, once.
3. Start-text size test (`test/front-desk-start.test.ts`, 25,000 characters). Main is already over (26,394) from other work. Architect's decision: raise the cap to 27,500 in that test, with a comment naming task 051 and this decision; keep your briefing lines as short as they can be. The test must pass.
Update the return report and raise done again.
Added to round 1 (outside review, same date):
4. Clear can run under a turn that just started. `hooks/register.tsx:570-571` and `594`: idle is read once, then two awaits run before the clear; `loopTick` runs `maybeCheckIn` alongside, so a check-in can start in between. Fix: re-check turn running and `checkInStartedAt` immediately before `begin` and before `clear`. Test: a check-in starts between the idle read and the clear, then no clear.
5. Start command sent more than once. `hooks/register.tsx:577-579, 602`: if the start command succeeds but `finish` fails (roster blip), `pending_at` stays and every tick re-sends `multi-manager:front-desk` for 10 minutes. Fix: once the start command has succeeded, remember it in the module and only retry `finish`, never the command. Test for it.
6. No cool-down after a cancel. `hooks/roster-view.ts:722, 728`: if the size dips or `usage()` fails now and then, `cancel` then `request` alternate and each request is a billed turn. Fix: after a cancel caused by size or unknown size, wait at least 30 minutes before a new request (a cancel because the user typed already resets the 30-minute quiet time).
7. Stale note shows a false restart line. `src/roster/tools-fresh-start.ts:47-54`, `src/roster/tools.ts:154-169`: a note from a cancelled or expired request stays unread for 12 h, and a manual front desk start would show "Fresh start: ..." though nothing was cleared. Fix: `cancel` and `expire` delete the note; `start_front_desk` shows the note only when a clear actually happened (pending mark set by the clear).
