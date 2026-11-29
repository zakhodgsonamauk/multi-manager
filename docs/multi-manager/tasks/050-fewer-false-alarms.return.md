# 050 — return report (round 1)

Branch: `worktree-mm-multi-manager-usage-efficiency-dev-050-false-alarms`.

## What changed
- Parked sessions: new `sessions.parked_at` column (in the CREATE TABLE and the ALTER loop). New tools `park_session` / `unpark_session` in `src/roster/tools-recovery.ts` (front desk: any session; project manager: own project, not itself; anyone else refused). Parked sessions are skipped by `scope()` (digests, `team_health`), `unresolvedDeaths` (so `restorable_sessions` and `restore_all`) and `detectStuck`. `reviveSession` clears it, so launch/restart unpark. Parking closes no items.
- Helper agents: new optional reader `helperMtimeMs` (newest `<sessionId>/subagents/*.jsonl` change time) counted in `readActivity` only for running sessions (5th arg). Task 039's `session_activity` time and "last seen" are untouched.
- Waiting on the user: an architect or project manager with its own `signoff`/`question` item still `open` and under 24 h old is `ok` / `none`, no nudge, no stuck item, and gets `waiting_on_user: true` on `team_health` rows. Developers excluded. Answered or older items no longer count. A dead session stays dead.
- Briefings: one line each in `briefings/front-desk.md` and `briefings/project-manager.md`.
- Found while testing: the role-CHECK table rebuild drops any column missing from the CREATE TABLE, so `parked_at` is in the CREATE too.
- Task 049's files: I touched only `scope()` in `tools-health.ts` plus `row()`/type for the new field; the digest fingerprint code is unchanged.

## Tests run
`node --test test/park.test.ts test/health.test.ts test/front-desk-digest.test.ts test/manager-digest.test.ts test/recovery.test.ts test/sessions.test.ts test/db.test.ts test/launcher.test.ts test/server.test.ts test/briefings.test.ts`
```
ℹ tests 114
ℹ pass 114
ℹ fail 0
```
`npm run typecheck` — no errors. `npx eslint` on changed src and test files — no output (clean).

## Acceptance criteria
1. Met — `park.test.ts` "criteria 1 and 8": parked dead architect leaves `front_desk_digest` act_on, `team_health`, `restorable_sessions`, `restore_all`; fingerprint changes from before.
2. Met — "criterion 2" (`reviveSession`, the path launch and restart both use).
3. Met — "criterion 3": helper 1 min old, transcript 30 min old → `ok`/`none`; stopped session ignores helper file.
4. Met — "criteria 4 and 5": manager waiting → `ok`, `none`, `waiting_on_user: true`; developer → `stalled`/`nudge`.
5. Met — same test: answered, and open >24 h, both back to `stalled`/`nudge`.
6. Met — `db.test.ts` "gains sessions.parked_at"; explicit-column SELECT runs.
7. Met — "criterion 7": check-in, status file, transcript, `session_activity`, helper file, each alone.
8. Met — "criterion 8" and "a parked running session…": items stay open; unpark returns it; PM refused for other project and itself; architect refused.
Also `server.test.ts` tool list has both tools.

## Screenshots (opened and judged)
None; no UI changed.

## Evidence: where helper-agent transcripts live
`~/.claude/projects/C--Users-<user>/<sessionId>/subagents/agent-<name>-<hash>.jsonl` (plus `.meta.json`), beside `<sessionId>.jsonl`.

## Decisions made
Logged in `docs/multi-manager/decisions.md` (2026-11-29, task 050).

## Gaps
- Digest rows: `waiting_on_user` shows on `team_health` rows; `act_on` rows never include a waiting manager (action is `none`), so the field is not added there.
- Criterion 1 "fingerprint": proven by the dead session leaving `act_on` (the fingerprint's input), not by a byte-equal fingerprint against a clean roster.
- Real sessions #863-866 not parked (architect does it after merge).
