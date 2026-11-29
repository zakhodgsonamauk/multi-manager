# 054 — No "stuck" alarm while work waits on the user

Goal #147. Branch: `worktree-mm-multi-manager-improvements-dev-054-stuck-waiting`. Return report: `docs/multi-manager/improvements/tasks/054-no-stuck-alarm-while-waiting.return.md` on that branch.

User's words, verbatim (2026-11-29 ~12:55): "close all the old goals, not worried about long titles, do need to fix the false stuck alarms but shall we wait until after restart?" (Front desk: no need to wait.)

Standing rules for this task: "I prefer larger iterations rather than reviewing tiny changes". Tests headless only, for changed code only; never the full suite, never `test/backends.test.ts`. Commit by path (`git commit -- <paths>`): this folder is shared with other architects. Database changes additive only. Never close windows by title. The front desk, project manager and every team run on this plugin live from this folder.

## Goal
From ~10:27 to ~12:30 on 2026-11-29 the check-ins raised "mm-multi-manager-project-manager looks stuck: idle with goals still in planning or in progress" every 20-30 minutes (items #2439-#2442) and asked the front desk to nudge it each time. All false. The project manager (#867) was idle because its goal #144 had become a pointer to the architect's goal #145, and #145 waited on the user's sign-off #2438. That sign-off was raised by the architect (#888, a child of #867), not by the project manager.

Task 050 (`35b5ca2`) added "waiting on the user", but it only counts a manager's OWN open sign-offs and questions (`isWaitingOnUser` in `src/monitor/health.ts`). Each nudge then woke the project manager, which counted as activity and started a new stuck episode, so a new alarm item was raised each time.

## Design (decided; see decisions.md 2026-11-29 "Task 054")
1. **Waiting counts the whole team below.** Replace `isWaitingOnUser` with `waitingItems(db, session, now): number[]`: ids of open (`state = 'open'`) `signoff` or `question` items under 24 h old (keep `WAITING_MAX_MS`) raised by the session itself OR by any session below it (children, grandchildren, any state, following `parent_id`; a recursive query is fine). Sorted ascending. A non-empty list means waiting on the user: `assessHealth` already returns ok with no action for that. Developers still never wait this way (unchanged).
2. **The health row says which items.** `SessionHealth` and the team_health row (`src/roster/tools-health.ts`, `row`) gain an additive `waiting_on_items: number[]` next to the existing `waiting_on_user: true` (both only when waiting). The `reason` becomes "waiting on the user (#2438)" (ids as "#N" joined with ", ", at most 3, then "…").
3. **One alarm per idle spell.** In `detectStuck`: if the session's recorded episode item is still not `closed`, do NOT raise a new item. Update that item's body to the new text and its `updated_at`, and update the episode's `reported_at`. Leave its `seen` flag alone (no fresh alert). A new item is raised only when there is no episode or its item is closed. The nudge ladder (team_health `recommended_action`, `record_nudge`) is unchanged.
4. **Panel line.** Wherever the pane shows a project manager's or architect's state (the manager lines and the Working line), a session whose health row has `waiting_on_items` shows "waiting on you: #2438" (same id rule as design 2) instead of idle/stuck. An older roster without the field shows as today.

## Acceptance criteria
1. Given test data copying the 10:27-12:30 case (a running project manager whose workstream has an `in-progress` goal, idle and quiet past the stall limit; a running architect child whose goal has an open `signoff` it raised), when `sessionHealth` runs on the project manager, then state is `ok`, `recommended_action` is `none`, `waiting_on_items` is `[that item id]`, and the reason names it. (`test/health.test.ts`)
2. Given the same data, when `detectStuck` runs at 20, 40, 60 and 120 minutes quiet, then it raises no items at all. (`test/health.test.ts`)
3. Given the same data with the sign-off raised by a developer two levels down, or by a stopped child, then it still counts. Given the sign-off answered, closed, or over 24 h old, then it does not count and the stall alarm comes back. (`test/health.test.ts`)
4. Given a project manager stalled with nothing waiting, when `detectStuck` runs, then one item is raised. When the session becomes active (beyond the grace), goes quiet again and `detectStuck` runs again, then no second item: the first item's body and `updated_at` are updated and there is still one open stuck item for it. When that item is closed and a new stall starts, then a new item is raised. (`test/health.test.ts`)
5. Given the same 10:27-12:30 data, when `front_desk_digest` runs, then `act_on` is empty and its action keys have none for the project manager; `team_health` for the front desk shows the project manager's row with `waiting_on_user: true` and `waiting_on_items`. (`test/front-desk-digest.test.ts`)
6. Given a parked session (task 050), then behaviour is unchanged. (existing `test/park.test.ts` passes)
7. Given pane test data with a project manager row carrying `waiting_on_items: [2438]`, when the pane renders, then its line reads "waiting on you: #2438" and nothing says stuck; with four ids it shows the first three and "…". Given a row without the field, then it renders as before. (`mod-test/pane-items.test.ts` for the pure view, plus one render check in `mod-test/front-desk-pane.test.tsx`)

## Tests first
Write criteria 1-5 as failing tests in the named files before changing code, then criterion 7.

## Files expected to change
- `src/monitor/health.ts` (`waitingItems`, `sessionHealth`, `assessHealth` reason, `detectStuck`).
- `src/roster/tools-health.ts` (`row`, the `HealthRow` type; tool descriptions only if they describe waiting).
- `hooks/roster-view.ts` (and `types.ts` if the pane state type needs the new text); `hooks/register.tsx` only if the line is drawn there.
- Tests named above.
`claim` `src/monitor/health.ts`, `src/roster/tools-health.ts` and `hooks/roster-view.ts` before editing; `release` when done.

## Out of scope
- Short goal titles (the user is not worried about them).
- The nudge ladder rungs and stall minutes.
- Developers' waiting rule.
- Any non-additive database change (no new table is needed; `health_episodes` already stores the item id).

## Test scope
- `node --test test/health.test.ts test/front-desk-digest.test.ts test/park.test.ts test/manager-digest.test.ts`, plus `test/server.test.ts` and `test/plugin-manifest.test.ts` if a tool description changes.
- `npx eslint <changed files>`, `npm run typecheck`, `npm run typecheck:mod` (main has 3 older errors in `mod-test/front-desk-pane.test.tsx`; add none; leave no `console.log` in tests).
- Mod tests only through `node scripts/test-mod.ts` (headless). If it says hooks modules are turned off, say so in the report; do not try to switch them on.
- Never the full suite. Never `test/backends.test.ts`.

## Evidence required
- Test summary lines.
- The project manager's team_health row (JSON) from the criterion-5 test.
- A text render of the pane line "waiting on you: #2438" from the pane test, pasted into the return report.

## Gap check answers (2026-11-29, these settle anything vague above)
1. **Pane type file:** `PaneSessionState` lives in `types/index.d.ts` (there is no `types.ts`). Add `'waiting'` to it there.
2. **Only items for the user count.** `waitingItems` counts an open `signoff`/`question` only when its `addressed_to` is a front-desk session (role `front-desk`). A developer's question to its architect does not make anyone "waiting on you".
3. **Turning to waiting clears the old alarm.** In `detectStuck`, a running session that is now waiting and has an episode whose item is still not `closed`: close that item (state `closed`, `updated_at`) and leave the episode row. Test it in `test/health.test.ts` (stall raised, then a child raises a sign-off, then `detectStuck` closes the alarm).
4. **Old alarms:** items #2439-#2442 are already closed. Nothing to do.
5. **Pane state and colour.** `sessionState` returns `'waiting'` when the health row has a non-empty `waiting_on_items`. A waiting session is NOT on the Working line (that stays busy/stuck only). The manager line text is "waiting on you: #2438", in the same calm colour as idle, never the stuck colour. `hooks/register.tsx` may change where it draws colours by state (around the `'stuck'` checks); it is now in the expected files.
6. **Exact strings.** One id: `waiting on you: #2438`. Three: `waiting on you: #1, #2, #3`. Four or more: `waiting on you: #1, #2, #3, …` (comma, space, then the ellipsis character). Reason uses the same id list: `waiting on the user (#2438)`, `waiting on the user (#1, #2, #3, …)`.
7. **Signature.** `HealthInput.waitingOnUser?: boolean` becomes `waitingItems?: number[]`; `assessHealth` treats a non-empty list as waiting and builds the reason from it. Update callers and existing tests.

## Send-back round 1 (2026-11-29)
1. `hooks/roster-view.ts:312`: developer rows are built with `sessionState({ ...s, ...d })`. A developer row has no `waiting_on_items`, so a waiting parent's list leaks in: every developer under a waiting architect or project manager gets state `'waiting'`, and a stuck or hung developer there loses its stuck state (the waiting check runs before hung/stalled). Fix: a developer's state must never be `'waiting'`. Leave `waiting_on_items` (and `waiting_on_user`) out of that merge, or build the state from `d` alone.
2. Missing pane test (`mod-test/pane-items.test.ts`): an architect with `waiting_on_items` and two developers under it, one busy and one stalled. Then: the architect shows "waiting on you: #…" and is not on the Working line; both developers are on the Working line; the stalled one has state `'stuck'`, the busy one `'busy'`.
3. `test/health.test.ts`: tidy the junk assertions in criterion 1's test (`assert.ok(db)`, `pm.role`). Add two short tests: a `parent_id` cycle (two sessions that are each other's parent) returns without hanging, and turning to waiting closes only the episode's item, not an unrelated open `blocked` item for the same session.
Update your return report (round 2 section, new test lines) and raise done again.
