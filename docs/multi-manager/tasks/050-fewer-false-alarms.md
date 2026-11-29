# 050 — Fewer false alarms: a "parked" state, and waiting is not stuck

Goal #141. Branch: `<filled in at dispatch>`. Return report: `docs/multi-manager/tasks/050-fewer-false-alarms.return.md` on that branch.
Starts after task 039 (improvements workstream) is merged: both edit `src/monitor/activity.ts` and `src/monitor/health.ts`.

## Goal
Two kinds of false alarm keep starting expensive turns on big conversations:
- Sessions the user stopped on purpose come back in every check-in. The four Nuclear Option sessions #863-866 were stopped
  deliberately and are re-raised every tick, because a stopped session with an open monitor-death item stays in scope
  (`scope()`, `src/roster/tools-health.ts:53-57`; `unresolvedDeaths`, `src/monitor/health.ts:195-205`).
- Managers that are only waiting get "Are you stuck?" nudges and stuck alarms. Overnight the project manager #867 got about ten
  false stuck alarms while waiting on the user (#2389, #2393-2396, #2398-2404). Earlier, an architect waiting on a helper agent drew
  two nudges and an alarm. 213 such turns cost about $51 in 4.1 days. Today activity is only the roster check-in, the session status
  file and the main transcript's change time (`src/monitor/activity.ts:92-94`); helper-agent transcripts are skipped and open
  sign-offs or questions are not consulted (`hasUnfinishedWork`, `health.ts:131`).

After this task:
- A session can be parked: it drops out of every digest, `team_health`, stuck checks and `restore_all`, until it is relaunched or
  unparked. Front desk and project manager get a tool for it; the four Nuclear Option sessions get parked after merge (by the
  architect, not by this task).
- A session counts as active while one of its helper agents is writing (newest change time under
  `<projects>/<slug>/<sessionId>/subagents/`, or wherever Claude Code keeps helper transcripts: check on disk).
- A manager with an open, unanswered `signoff` or `question` item that it raised is "waiting on the user": never stuck, never
  nudged, shown as waiting.

How:
- Additive column `parked_at TEXT` on `sessions` via the `ALTER TABLE ADD COLUMN` loop (`src/roster/db.ts:140-143`), or a side table.
  No CHECK change, no table rebuild.
- New roster tools `park_session` / `unpark_session` (front desk and project manager), or one tool with a flag. Launching or
  restarting a session clears `parked_at`.
- Filter parked sessions in `scope()`, `unresolvedDeaths`, `restorable_sessions` / `restore_all` (`src/roster/tools-recovery.ts:77`).
  Parking a session closes nothing; its items stay as they are.
- `readActivity` (`src/monitor/activity.ts`): add the helper-agent change time through a new reader in `ActivityReaders`. Task 039
  (merged, be73b51) already added an optional 4th argument (the last recorded action time from the `session_activity` side table,
  `src/roster/activity-log.ts`) and "last seen" in stuck bodies: keep both working.
- `sessionHealth` / `assessHealth` (`src/monitor/health.ts:79-100, 145-167`): an open, unanswered signoff/question raised by the
  session means "waiting on the user". Mirror `pendingItemCount` (`src/monitor/lifecycle.ts:101`).

## Acceptance criteria
1. Given a stopped session with an open monitor-death item, when it is parked, then it no longer appears in `front_desk_digest`, `manager_digest`, `team_health` or `restore_all`, and the digest fingerprint no longer changes because of it.
2. Given a parked session, when it is launched or restarted, then it is unparked.
3. Given a running session whose main transcript is 30 minutes old but whose helper agent wrote 1 minute ago, when health is assessed, then it is not quiet and not stuck.
4. Given a manager with an open, unanswered sign-off it raised and no other activity for 2 hours, when health is assessed, then it is "waiting on the user", gets no nudge and raises no stuck item.
5. Given the same manager after the sign-off is answered, when it stays quiet past the threshold, then normal stuck handling applies.
6. Given an old roster database, when opened, then the new column or table is added and older servers keep working.
7. Given 039's activity source (`session_activity`), when both are present, then all activity sources count (latest wins).

## Tests first
- `test/health.test.ts`: criteria 3, 4, 5, 7.
- `test/front-desk-digest.test.ts`, `test/manager-digest.test.ts`, `test/recovery.test.ts`: parked sessions skipped (1).
- `test/sessions.test.ts` / `test/launcher.test.ts`: unpark on launch and restart (2).
- `test/db.test.ts`: additive column (6).
- `test/server.test.ts`: tool list, if new tools are added.

## Files expected to change
- `src/roster/db.ts`, `src/roster/sessions.ts`, `src/roster/tools-health.ts` (`scope()` only), `src/roster/tools-recovery.ts`, a tool registration file (prefer a new or recovery tools file over `src/roster/tools.ts`).
- `src/monitor/activity.ts`, `src/monitor/health.ts`.
- `briefings/front-desk.md`, `briefings/project-manager.md`: one line on parking.

## Out of scope
- Check-in turns and nudges (task 049), front desk restart (task 051).
- The nudge/restart ladder, thresholds, the 2-nudge rule.
- `restart_developer` in `tools-health.ts` (task 044 edits it).
- Parking the real sessions: the architect does it after merge.

## Live caution
The monitor and every roster server run live. A wrong "waiting" rule could hide a truly stuck session: the waiting rule only
applies while the item is open and unanswered. `claim` `src/roster/db.ts`, `src/roster/tools-health.ts`, `src/monitor/activity.ts`
and `src/monitor/health.ts` before editing; `release` when done.

## Test scope
- `node --test test/health.test.ts test/front-desk-digest.test.ts test/manager-digest.test.ts test/recovery.test.ts test/sessions.test.ts test/db.test.ts` plus `test/launcher.test.ts` and `test/server.test.ts` if touched, `npx eslint <changed files>`, `npm run typecheck`.
- Never the full suite. Never `test/backends.test.ts` (it opens windows). Headless only: no `claude -p`, no new windows.

## Evidence required
- Test summary lines.
- Where helper-agent transcripts actually live on disk (one real path, with names redacted).
