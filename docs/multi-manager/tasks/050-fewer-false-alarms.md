# 050 — Fewer false alarms: a "parked" state, and waiting is not stuck

Goal #141. Branch: `worktree-mm-multi-manager-usage-efficiency-dev-050-false-alarms`. Return report: `docs/multi-manager/tasks/050-fewer-false-alarms.return.md` on that branch.
Task 039 (improvements workstream) is merged (be73b51); it also edits `src/monitor/activity.ts` and `src/monitor/health.ts`.

## Goal
Two kinds of false alarm keep starting expensive turns on big conversations:
- Sessions the user stopped on purpose come back in every check-in. The four Nuclear Option sessions #863-866 were stopped
  deliberately and are re-raised every tick, because a stopped session with an open monitor-death item stays in scope
  (`scope()`, `src/roster/tools-health.ts:56-61`; `unresolvedDeaths`, `src/monitor/health.ts:195-205`).
- Managers that are only waiting get "Are you stuck?" nudges and stuck alarms. Overnight the project manager #867 got about ten
  false stuck alarms while waiting on the user (#2389, #2393-2396, #2398-2404). Earlier, an architect waiting on a helper agent drew
  two nudges and an alarm. 213 such turns cost about $51 in 4.1 days. Today activity is only the roster check-in, the session status
  file and the main transcript's change time (`src/monitor/activity.ts:92-94`); helper-agent transcripts are skipped and open
  sign-offs or questions are not consulted (`hasUnfinishedWork`, `health.ts:131`).

After this task:
- A session can be parked: it drops out of every digest, `team_health`, stuck checks and `restore_all`, until it is relaunched or
  unparked. Front desk and project manager get a tool for it; the four Nuclear Option sessions get parked after merge (by the
  architect, not by this task).
- A running session counts as active while one of its helper agents is writing: newest change time of
  `~/.claude/projects/<slug>/<sessionId>/subagents/*.jsonl` (beside the main `<sessionId>.jsonl`; checked on disk 2026-11-29).
  Only for running sessions.
- A manager (architect or project manager, not a developer) with a `signoff` or `question` item it raised (`items.raised_by` =
  the session) still in state `open` (unanswered), created less than 24 hours ago, is "waiting on the user": health state `ok`,
  `recommended_action` `none`, never nudged, no stuck item, and a new additive field `waiting_on_user: true` on its `team_health`
  and digest rows. An answered item (even unread) or one older than 24 hours no longer counts, so a truly stuck manager surfaces.

How:
- Additive column `parked_at TEXT` on `sessions` via the `ALTER TABLE ADD COLUMN` loop (`src/roster/db.ts:140-143`).
  No CHECK change, no table rebuild.
- Two new roster tools `park_session` and `unpark_session` (session_id). Front desk: any session. Project manager: sessions in its
  own project, not itself. Anyone else is refused with a message. Launching or restarting a session clears `parked_at`.
- Filter parked sessions in `scope()`, `unresolvedDeaths`, `restorable_sessions` / `restore_all` (`src/roster/tools-recovery.ts:77`).
  Parking a session closes nothing; its items stay as they are.
- `readActivity` (`src/monitor/activity.ts`): add the helper-agent change time through a new reader in `ActivityReaders`. Task 039
  (merged, be73b51) already added an optional 4th argument (the last recorded action time from the `session_activity` side table,
  `src/roster/activity-log.ts`) and "last seen" in stuck bodies: keep both working.
- `sessionHealth` / `assessHealth` (`src/monitor/health.ts:79-100, 145-167`): an open, unanswered signoff/question raised by the
  session means "waiting on the user". (`pendingItemCount`, `src/monitor/lifecycle.ts:101`, is a similar query but counts items addressed *to* the session; this one
  is items raised *by* it.)

## Acceptance criteria
1. Given a stopped session with an open monitor-death item, when it is parked, then it no longer appears in `front_desk_digest`, `manager_digest`, `team_health` or `restore_all`, and the digest fingerprint no longer changes because of it.
2. Given a parked session, when it is launched or restarted, then it is unparked.
3. Given a running session whose main transcript is 30 minutes old but whose helper agent wrote 1 minute ago, when health is assessed, then its state is `ok` and `recommended_action` is `none`; given a stopped session with a recent helper file, then the helper file is ignored.
4. Given a manager with an open, unanswered sign-off it raised 2 hours ago and no other activity, when health is assessed, then state `ok`, `recommended_action` `none`, `waiting_on_user: true` on its `team_health` row, no nudge, no stuck item. Given a developer in the same position, then normal stuck handling applies.
5. Given the same manager after the sign-off is answered (read or not), or with the sign-off open for more than 24 hours, when it stays quiet past the threshold, then normal stuck handling applies.
6. Given an old roster database, when opened, then `parked_at` is added; given the new column, then queries written without it (an older server's `SELECT` list) still run (`test/db.test.ts`).
7. Given the five activity sources (roster check-in, session status file, main transcript, 039's `session_activity` time, the helper-agent file), when each in turn is the only recent one, then the session is not quiet (`test/health.test.ts`, one case per source).
8. Given a parked session with open items, then parking closed none of them; given `unpark_session`, then it is back in the digests; given a project manager parking a session in another project or itself, then it is refused.

## Tests first
- `test/health.test.ts`: criteria 3, 4, 5, 7.
- `test/front-desk-digest.test.ts`, `test/manager-digest.test.ts`, `test/recovery.test.ts`: parked sessions skipped (1).
- `test/sessions.test.ts` / `test/launcher.test.ts`: unpark on launch and restart (2).
- `test/db.test.ts`: additive column (6).
- `test/server.test.ts`: tool list (two new tools).
- `test/recovery.test.ts` or a new `test/park.test.ts`: criterion 8.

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
- `node --test test/health.test.ts test/front-desk-digest.test.ts test/manager-digest.test.ts test/recovery.test.ts test/sessions.test.ts test/db.test.ts` plus `test/launcher.test.ts`, `test/server.test.ts` and the park test, `npx eslint <changed files>`, `npm run typecheck`.
- Never the full suite. Never `test/backends.test.ts` (it opens windows). Headless only: no `claude -p`, no new windows.

## Evidence required
- Test summary lines.
- Where helper-agent transcripts actually live on disk (one real path, with names redacted).
