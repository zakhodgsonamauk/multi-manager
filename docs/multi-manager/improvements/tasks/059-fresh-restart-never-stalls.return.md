# 059 return — A fresh restart never stalls

## What changed
- `src/monitor/lifecycle.ts`: `decideRefresh` no longer lets open items block a restart once the note is written (still needs idle, 60 s own quiet, not paused). Before the note, pending items still block. New `restartPending(row, session)` (note written + session running; no staleness check) and `RESTART_OVERDUE_MS` (10 min).
- `src/hooks/stop.ts`: a manager with a restart pending gets no block and its items stay unseen.
- `src/roster/tools-health.ts`: `manager_digest` answers `{quiet:true, restart_pending:true, paused}` (no `new_items`, no `action_keys`) while a restart is pending. `front_desk_digest` gains `restart_overdue` (id, name, minutes, `waiting_on` = paused / working / monitor) plus key `o<id>-<note_ready_at>`; it also makes the digest non-quiet. `resume_note_written` reply adds the "restart pending" instruction. Tool descriptions updated.
- `src/launch/command.ts`: fresh-start prompt drops the timer line, says to act on every open item incl. done reports (review and merge).
- `commands/tick.md`: front desk section handles `restart_overdue` (one line to user; nudge when `working`).
- Tests: lifecycle, stop-hook, manager-digest, front-desk-digest, command, briefings (`waiting_on` added to the non-tool-name list).

## Criteria
1. lifecycle.test.ts: `restart` with note + 3 pending; `none` without note + 1 pending; `none` when paused. Old line-55 assertion replaced.
2. lifecycle.test.ts "replay of session 939": two open done reports, idle 2 min, restarted, both stay open, no errors.
3. stop-hook.test.ts: no block and item unseen while pending; blocks after row cleared.
4. manager-digest.test.ts: quiet + restart_pending, no keys; after clearing, item shows as before.
5. `resume_note_written` reply matched in lifecycle test; `freshStartPrompt` in command.test.ts.
6. front-desk-digest.test.ts: monitor / working / paused (one test each, plus older-than-note and idle cases), 8 min not listed, key stable, key changes with new note.
7. briefings.test.ts reads tick.md for `restart_overdue`, the "late ... waiting_on" line and the exact nudge text; existing length checks pass.
8. Replay on a copy of the live roster (deleted after; 939 note at 2026-12-19T15:33:06Z, items 2709/2710 set open on the copy; copy had 6 pending items for 939; idle, quiet 2 min):
   - `new code: restart`
   - `old code: none`
   Nothing launched or killed; live roster untouched.

## Test commands
- `node --test test/lifecycle.test.ts test/stop-hook.test.ts test/manager-digest.test.ts test/front-desk-digest.test.ts test/lifecycle-tick.test.ts test/command.test.ts test/briefings.test.ts test/server.test.ts`
  -> `ℹ tests 113` / `ℹ pass 113` / `ℹ fail 0`
- `npm run typecheck` -> no errors (tsc exit clean)
- `npx eslint src test/lifecycle.test.ts test/stop-hook.test.ts test/manager-digest.test.ts test/front-desk-digest.test.ts test/command.test.ts test/briefings.test.ts` -> no output (clean)

## Design point 5 (monitor failures)
`replaceWithFresh` errors (process not provably its own, kill failed) are thrown inside the `runLifecycle` per-session try/catch, which pushes them into `report.errors`. Unchanged, still recorded. Not separately tested here.

## Decisions / gaps
- The front desk digest's `quiet` now also requires no `restart_overdue`.
- `manager_digest` pending reply keeps `paused` so the tick's pause check still works.
- Gap: `restart_overdue` entry is listed only while the session is running; a stopped session is not.
- Gap: no live click-through; headless tests only, as instructed.

## Send-back round 1
1. `src/hooks/stop.ts`: a waiting manager now records `idle` (best effort) before returning null, so its doing-now no longer stays newer than the note. Test in `test/stop-hook.test.ts`: non-idle action after the note, hook returns null, `readAction` then says `idle`. The "digest says `monitor`" half is covered by the existing `test/front-desk-digest.test.ts` case (idle action at 12 min after note gives `monitor`); I did not wire a digest harness into the stop-hook test.
2. `restartPending(row, session, nowMs)` now needs the note to be at most `REFRESH_REQUEST_TTL_MS` (30 min) old. Tests: false at 31 minutes (`test/lifecycle.test.ts`); Stop hook blocks again for a 31-minute-old note (`test/stop-hook.test.ts`). `restart_overdue` does not use the cap: it lists any running manager with an old note.
3. New `test/lifecycle.test.ts` case: note written, process not provably its own: one error `<session name>: could not prove ...` in `report.errors`, session still running, note still in place.

Evidence: scoped run (same 8 files) `ℹ tests 116 / ℹ pass 116 / ℹ fail 0`; `npm run typecheck` clean; eslint on `src` and the two changed tests clean.
