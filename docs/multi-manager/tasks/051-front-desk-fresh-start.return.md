# 051 — return report (round 1)

Branch: `worktree-mm-multi-manager-usage-efficiency-dev-051-fd-fresh-start`. Last commit: see `git log -1` on the branch.

## What changed
A big, idle front desk now gets a fresh start. On the 15 s loop the pane checks: conversation over the limit, no human prompt for 30 minutes, no turn running, no unseen open sign-off/question for the desk, no expiry in the last 2 hours. Then it submits one line ("The Multi-Manager check-in is due: fresh start. Write your handover note with front_desk_note, then stop."). When the note is stored and the desk is idle it runs `clear`, then `multi-manager:front-desk`. No note in 30 minutes: expiry stored, nothing cleared. User typed meanwhile: cancelled.

- `hooks/roster-view.ts`: pure `decideFreshStart`, constants, `readFreshState`, `isHumanPrompt`.
- `hooks/register.tsx`: `maybeFreshStart` (called from `loopTick`, front desk only), human-prompt tracking in `prompt.submit`, `turn.start`/`turn.complete` tracking, pane buttons count as user activity.
- `src/roster/tools-fresh-start.ts` (new): side table `front_desk_fresh` (`CREATE TABLE IF NOT EXISTS`), tools `front_desk_note(text)` and `front_desk_fresh_start(action)`, both front-desk only. The second one is how the pane reads the limit and the marks and keeps the pending mark; the task named only the first, but the pane needs somewhere to store marks that survive a clear.
- `src/roster/tools.ts`: tool registered; `start_front_desk` text carries the note once (unread, under 12 h old) and marks it read.
- `briefings/front-desk.md`: two lines (note step; the one restart line to show the user).
- Not touched: `src/monitor/lifecycle.ts`, `src/launch/*`, managers' fresh start, 045/049/050 code.

## Tests run
- `npm run test:mod` → ` 126 pass`, ` 0 fail`, `Ran 126 tests across 3 files. [28.86s]` (19 new fresh-start tests in `mod-test/front-desk-pane.test.tsx`)
- `node --test test/front-desk-start.test.ts test/front-desk-note.test.ts test/server.test.ts test/briefings.test.ts` → `ℹ tests 31`, `ℹ pass 30`, `ℹ fail 1`. The one failure, "the whole start_front_desk text stays under 25,000 characters with large data", is not caused by this task: on untouched main it prints 26394 characters (limit 25,000). My briefing lines add about 570 characters to it (26966 here). The other three files pass.
- `npx eslint hooks/register.tsx hooks/roster-view.ts src/roster/tools-fresh-start.ts src/roster/tools.ts test/front-desk-note.test.ts test/briefings.test.ts test/server.test.ts mod-test/front-desk-pane.test.tsx` → no output (clean).
- `npm run typecheck` → clean.
- `npm run typecheck:mod` (types copied from main) → only the 3 known errors in `mod-test/front-desk-pane.test.tsx` (AbovePrompt `isCollapsed`).

## Acceptance criteria
1. Met: "a big conversation, idle for 30 minutes, with nothing unseen: the note line is submitted once".
2. Met: "the note stored and the desk idle: clear runs, then the start command once, and the pending mark is cleared" (and "a running turn holds the clear back until it ends").
3. Met: "under the limit: nothing happens", "typed to 20 minutes in", "mid-turn", "an unseen sign-off or question ... blocks the note line", "prompts another session sent are not the user typing", "an unknown conversation size never starts".
4. Met: "no note within 30 minutes: no clear, the expiry is stored, and no new request for 2 hours"; "the user types after the request: the fresh start is cancelled, even if the note arrives".
5. Met: "a pane reloaded after the clear with the pending mark set sends the start command exactly once" (plus: stale mark dropped unsent; refused clear leaves no mark).
6. Met: `test/front-desk-note.test.ts` "start_front_desk text carries the note once, then marks it read"; `test/briefings.test.ts` restart-line test.
7. Met: "an old roster without front_desk_fresh_start: no note, no clear, no crash".
8. Met: "an architect never runs the fresh start", "a plain session that never became the front desk ...", tools refused for non-front-desk callers (`front-desk-note.test.ts`); no manager code touched.

## Screenshots (opened and judged)
None: no on-screen change (pane layout untouched); tests ran headless on the simulated clock only. No real conversation cleared, no window opened.

## Spike: `$.command.run({ command: 'clear' })`
Typings: `.claude-plugin/types/claude-code/index.d.ts:4060-4082` (`$.command.run` "runs a slash command as if the person typed `/command args` ... queued and run once the session is idle"; rejects an unknown name) and `SessionEndInput` (~15536: "`clear` is how a hook sees a `/clear`"; no `session.start` fires after it). The test kit ("spike: the pane can run the built-in clear command through $.command.run") shows the call is accepted and reaches the engine as `command: 'clear'`. The kit has no real engine, so it cannot show that the real engine runs `/clear` from a plugin; NOT confirmed live (I may not clear a real conversation). Everything sits behind the one `runCommand($, 'clear')` call; if the engine refuses it, the call fails, the pending mark is cleared and nothing starts (test "a clear that is refused starts nothing"). No kill-and-relaunch fallback.

## Decisions made
Logged in `docs/multi-manager/decisions.md` (2026-11-29, task 051). Main ones: size from `$.session.usage().context.tokens` (a hooks module has no Node, so no transcript reader); second tool `front_desk_fresh_start` for marks; all ages on the roster's clock; human prompt = composer/bridge/channel/auto-continuation/sdk; failed start command keeps the mark (retry, dropped after 10 min); briefing cap 8500 to 9000.

## Gaps
- Real engine behaviour of `clear` from a plugin, and whether the pane module and its `isFrontDesk` flag survive it, are unverified (see spike). If the flag is lost and `MM_ROLE` is not `front-desk`, the reloaded pane will not send the start; the pending mark then expires after 10 minutes and the user sees a blank conversation. Worth one supervised live check before relying on it.
- Quiet time restarts at each pane load, so a reload delays a fresh start by 30 minutes (deliberate: errs on not clearing).
- The pre-existing size-test failure above.

---

# Round 2 (send-back round 1, points 1-7)

## What changed
1. Refused clear no longer loops: after a refused `clear` the pane runs `finish` then `expire`, so the expiry is stored and no new note line comes for 2 hours. Test: "a clear that is refused starts nothing and leaves no pending mark" (now also checks the expiry and 100 more minutes of ticks).
2. Lost front desk flag: `maybeFreshStart` no longer needs `isFrontDesk`. A pane without the flag looks once per load at `front_desk_fresh_start` (only the front desk's roster answers) and, if the pending mark is set, sends the start command once; it never requests a note or clears without the flag. The inline start failing is retried on the next tick. Tests: "the front desk flag lost after the clear (pending mark set): the start command is sent once", "the inline start command failing is retried on the next tick, once". Side effect: a plain session now makes one `front_desk_fresh_start` call at load (the old test "a plain session polls nothing" now expects exactly that one call).
3. `test/front-desk-start.test.ts` cap raised 25,000 to 27,500 with a comment naming task 051 and the architect decision. Test passes.
4. Busy re-check right before `begin` and again after it, before `clear` (`isBusyNow`: a turn running, or a check-in line asked and not yet gone in). If busy after `begin`, the new roster action `abort` removes only the pending mark, and the request and note stay, so the clear is tried again when idle. `begin` no longer clears the request for this reason; `finish` ends both marks. Test: "a check-in or turn starting between the idle look and the clear: no clear, then it happens once the desk is idle". Note: I did not count `checkInStartedAt` alone as busy: it is also set by the quiet 15 s peek at the digest, which runs beside this loop on every tick and would block the clear for good. The check-in that matters sets `commandAskedAt`. The test starts a turn between the idle look and the clear; a real check-in racing that window is not simulated.
5. Start command sent once: module flag `isStartSent` is set when the command succeeded; later ticks only retry `finish`. Test: "the start command went in but the roster blipped on finish: only the finish is retried, the command never".
6. Cool-down after a size cancel: `decideFreshStart` returns `expire` (2-hour cool-down) when the size dips under the limit or is unknown mid-request; only a user prompt gives `cancel`. Tests: "a size that dips under the limit cancels the request with a cool-down", "an unknown size mid-request cancels it with the cool-down too".
7. Stale note: `cancel` and `expire` delete the note; `start_front_desk` shows the note only while the pending mark is set (the clear happened). Test in `test/front-desk-note.test.ts`: "a note without a clear is never shown: cancel and expire delete it, and a manual start shows none"; other note tests now `begin` first.

## Tests run
- `npm run test:mod` → ` 132 pass`, ` 0 fail`
- `node --test test/front-desk-start.test.ts test/front-desk-note.test.ts test/server.test.ts test/briefings.test.ts` → `ℹ tests 32`, `ℹ pass 32`, `ℹ fail 0`
- `npx eslint hooks mod-test src/roster test/front-desk-note.test.ts test/front-desk-start.test.ts` → no output (clean)
- `npm run typecheck` → clean. `npm run typecheck:mod` → only the 3 known AbovePrompt errors.

## Gaps
- Not done: "git merge main". My developer rules forbid merging or rebasing; the architect merges. No file I changed overlaps newer main work that I know of.
- Real-engine `clear` behaviour still unverified (see round 1 spike).
