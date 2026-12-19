# 059 — A fresh restart never stalls

Goal #169. Branch: `worktree-mm-multi-manager-improvements-dev-059-fresh-restart`. Return report: `docs/multi-manager/improvements/tasks/059-fresh-restart-never-stalls.return.md` on that branch.

User's go, verbatim (2026-12-19, answering the front desk's offer to hand this bug over): "sure, pass it on to multi-manager"

Standing rules for this task: "I prefer larger iterations rather than reviewing tiny changes". Tests headless only, for changed code only; never the full suite, never `test/backends.test.ts`. Commit by path (`git commit -- <paths>`): this folder is shared with other architects. Never put a test question, test window or prompt on the user's screen. The front desk, project managers and every team run on this plugin live from this folder. Never touch, message or restart the running Nuclear Option sessions (939, 892) or the live roster database (`C:\dev\.multi-manager\roster.db`): tests use their own temporary roster.

## What went wrong (found by the architect from the live roster and session 939's conversation)
On 19 Dec 2026 the game-patches architect (session 939) was asked for its resume note at 15:31 because its conversation was big.
1. 15:33:06 it wrote the note and called `resume_note_written`; the reply said "Stop now: you will be restarted fresh from your notes in a minute or two."
2. 15:33:49 a developer's message woke it; the Stop hook then pushed new done reports at it ("act on them, then stop"). It merged one (956), then at 15:34:49 left two more done reports (#2709, #2710) open on purpose "for the fresh session" and went idle.
3. The monitor's restart check (`decideRefresh` in `src/monitor/lifecycle.ts`) refuses to restart while any item addressed to the manager is open (`pendingItems > 0`), even after the note is written. The session waited for the restart to handle the reports; the restart waited for the reports to be handled. Nothing moved until the front desk nudged it by hand at 15:53 (20 minutes).
The eurofighter architect (892) restarted fine later the same day: it had no open reports at the time. That is why it looks intermittent.

Pending items block a refresh on purpose (task 027) so an unread answer is not lost before the note records it. Once the note is written that reason is gone: the fresh conversation starts with `list_items`, which shows open and answered items.

## Design (decided; see improvements/decisions.md 2026-12-19 "Task 059")
1. **The restart goes ahead once the note is written.** In `decideRefresh`, when `noteReady` is true, `pendingItems` no longer blocks the restart. Still required: idle, own quiet time at least `RESTART_QUIET_MS`, not paused. Before the note is written nothing changes (pending items still block the request for the note).
2. **A manager waiting for its restart is left alone.** While a restart is pending (note written, not stale, session still running):
   - the Stop hook (`src/hooks/stop.ts`) does not push new items at it and does not mark them seen (the fresh conversation gets them: its first Stop hook and its `list_items` see them);
   - `manager_digest` reports `quiet: true` with `restart_pending: true` and no `new_items` keys, so the panel starts no check-in turn for it.
   Put the "restart pending" test in one helper in `lifecycle.ts`, `restartPending(row, session)`: `note_ready_at` set and the session running. It does NOT check staleness: `runLifecycle` already clears the row when the manager works on more than `NOTE_STALE_MS` after its note, and from then on the Stop hook and digest behave as today (the note is asked for again). Use the helper in both places.
3. **What the manager is told.** `resume_note_written`'s reply adds: "If anything wakes you before the restart (a message or a new item), do not start work on it: it waits for your fresh conversation. Say 'restart pending' and stop." The fresh-start prompt (`freshStartPrompt` in `src/launch/command.ts`): drop the out-of-date "Re-arm your timer if progress.md shows it has expired" (check-ins are automatic now) and say "then act on every open item addressed to you, done reports included (review and merge them)".
4. **A late restart is reported, with the reason.** `front_desk_digest` gains `restart_overdue`: running managers whose note was written more than 10 minutes ago (new constant `RESTART_OVERDUE_MS`) and have not been restarted. Each entry: id, name, minutes since the note, and `waiting_on`, the best reason the roster can see: `paused` (`isPaused(db, session.project_id)` is true, the same check the lifecycle uses), `working` (its last recorded doing-now action, `readAction` in `src/roster/activity-log.ts`, is not `idle` and is newer than the note), else `monitor` (the monitor could not restart it; see its log). Each entry adds one action key `o<id>-<note_ready_at>` (the same key on every call for the same note; a new note gives a new key). The front desk's tick (`commands/tick.md`, front desk section): for each `restart_overdue` entry, tell the user in one line that the manager's fresh restart is late and why; when `waiting_on` is `working`, also `SendMessage` the manager once: "Your fresh restart is waiting for you to go idle: stop work now; anything new waits for your fresh conversation."
5. **The monitor's own failure reasons stay visible.** If `replaceWithFresh` throws (process not provably its own, kill failed), its error already goes into the lifecycle report's errors. No change, but check that path still records it and say so in the return report.

## Acceptance criteria
1. Given `decideRefresh` with `noteReady: true`, idle, quiet 90 s, not paused and `pendingItems: 3`, then `restart`; with `noteReady: false` and `pendingItems: 1`, then `none` as today; with `noteReady: true`, `pendingItems: 1`, `paused: true`, then `none`. (`test/lifecycle.test.ts`; replace the old line-55 assertion, which encodes the bug.)
2. Given an architect (temporary roster) whose note is written and who has two open done reports addressed to it, idle for 2 minutes, when `runLifecycle` runs, then it is restarted with a fresh conversation and both reports stay open. (`test/lifecycle.test.ts`, the replay of 939's case.)
3. Given a restart pending and a new unseen item for that manager, when the Stop hook runs, then it returns no block and the item is still unseen; when no restart is pending, the hook blocks as today. (`test/stop-hook.test.ts`)
4. Given a restart pending, when `manager_digest` runs for that manager with a new item for it, then `quiet` is true, `restart_pending` is true and `action_keys` holds no key for the item; after the restart (lifecycle row cleared) the same item shows as today. (`test/manager-digest.test.ts`)
5. Given `resume_note_written`, then its reply holds the "restart pending" instruction; given `freshStartPrompt`, then it no longer mentions re-arming a timer and does mention acting on open done reports. (`resume_note_written` reply: `test/lifecycle.test.ts`, which already calls it; `freshStartPrompt`: `test/command.test.ts`)
6. Given a manager whose note was written 12 minutes ago and still running, then `front_desk_digest` lists it in `restart_overdue` with `waiting_on` `working` (doing-now not idle and newer than the note), `paused` (its project paused) or `monitor` (neither: three cases, one test each) and the key `o<id>-<note_ready_at>`; at 8 minutes it is not listed; the key is the same on a second call; after a new note time the key changes. (`test/front-desk-digest.test.ts`)
7. Given `commands/tick.md`, then its front desk section contains the word `restart_overdue` and the one-line tell-and-nudge step from design 4 (a test that reads the file and matches `restart_overdue`, in `test/briefings.test.ts`); the existing briefing length checks still pass.
8. A replay on a COPY of the live roster (copy `C:\dev\.multi-manager\roster.db` to your scratch folder, point `MM_ROSTER_DB` at the copy, delete it after): set session 939's lifecycle row on the copy to note written at 15:33:06 on 19 Dec and set items #2709 and #2710 on the copy back to open (they are closed on the live roster now), then call `decideRefresh` with the copy's numbers (pending item count from the copy, idle, quiet 2 min): `restart` with the new code, `none` with the old. Do not launch or kill anything; call the pure decision only. Report both lines.

## Tests first
Write criteria 1-6 as failing tests first, then the code, then 7 and 8.

## Files expected to change
`src/monitor/lifecycle.ts`, `src/hooks/stop.ts`, `src/roster/tools-health.ts` (manager_digest, front_desk_digest, resume_note_written reply, tool descriptions), `src/launch/command.ts` (fresh-start prompt), `commands/tick.md`, and the tests named above. `claim` `src/roster/tools-health.ts` and `commands/tick.md` before editing; `release` when done.

## Out of scope
- The 30-minute expiry and 2-hour cool-down of an unanswered note request.
- Holding a restart while the user's game runs (architects already hold their note while it runs).
- The front desk's own fresh start (`front_desk_fresh_start`, `hooks/register.tsx`).
- The live roster, the running sessions 939 and 892, and any database schema change (the new fields are computed, not stored).

## Test scope
`node --test test/lifecycle.test.ts test/stop-hook.test.ts test/manager-digest.test.ts test/front-desk-digest.test.ts test/lifecycle-tick.test.ts test/command.test.ts test/briefings.test.ts test/server.test.ts` (use the project's usual test runner flags from package.json), `npm run typecheck`, eslint on the changed files. Never the full suite.

## Evidence required
Test summary lines for each command, typecheck and lint output, and the two replay lines from criterion 8.

## Send-back round 1 (2026-12-19)
1. `src/hooks/stop.ts:19-21`: the early return for a pending restart comes before `writeAction(db, sessionId, 'idle', now)`, so a manager that is idle while it waits keeps a non-idle doing-now newer than its note. `front_desk_digest` then reports `waiting_on: working` and the front desk sends "stop work now" to a session that is already idle. Fix: record `idle` before returning (best effort, as today). Test in `test/stop-hook.test.ts`: with a restart pending and a non-idle action recorded after the note, the Stop hook returns null AND `readAction` then says `idle`; then `front_desk_digest` 12 minutes after the note says `monitor`, not `working`.
2. `src/monitor/lifecycle.ts` `restartPending`: no time cap. If the restart keeps failing (process not provably its own, kill failed), an idle manager is silenced by the Stop hook and `manager_digest` for ever. Fix: a note older than `REFRESH_REQUEST_TTL_MS` (30 min) no longer counts as pending, so the Stop hook and digest behave as before and the manager goes back to work; `restart_overdue` keeps listing it while it is running with that note (the front desk still sees it). Tests: `restartPending` false at 31 minutes (`test/lifecycle.test.ts`); Stop hook blocks again for a 31-minute-old note (`test/stop-hook.test.ts`).
3. Design point 5: add one test in `test/lifecycle.test.ts` that a restart whose process cannot be proven its own puts an error naming the session in `report.errors` and leaves the session running and its note in place.
Update your return report (add a round 1 section), then raise done again.
