# Return: 054 — No "stuck" alarm while work waits on the user

Branch: `worktree-mm-multi-manager-improvements-dev-054-stuck-waiting`

## What changed
- `src/monitor/health.ts`: `isWaitingOnUser` replaced by exported `waitingItems(db, session, now): number[]`. It counts open `signoff`/`question` items under 24 h old, addressed to a front-desk session, raised by the session or anyone below it (recursive over `parent_id`, any state). Developers never wait. `HealthInput.waitingOnUser` became `waitingItems?: number[]`; reason is `waiting on the user (#2438)`, at most 3 ids then `, …` (`waitingIdsText`). `SessionHealth` gains `waiting_on_items`.
- `detectStuck`: if the episode's item is still not closed, it updates that item's body and `updated_at` and the episode's `reported_at` (seen flag untouched) instead of raising a new item. A running session that is now waiting has its open alarm item closed. A new item is raised only when there is no episode or its item is closed.
- `src/roster/tools-health.ts`: team_health row carries `waiting_on_items` next to `waiting_on_user`.
- `hooks/roster-view.ts`, `types/index.d.ts`, `hooks/register.tsx`: `PaneSessionState` gains `'waiting'`; project manager and architect get optional `waitingText` ("waiting on you: #…"); waiting sessions are not on the Working line; the manager line shows the text in the calm (idle) colour.
- Tests: `test/health.test.ts` (criteria 1-4 + clear-on-waiting), `test/front-desk-digest.test.ts` (5), `mod-test/pane-items.test.ts` and `mod-test/front-desk-pane.test.tsx` (7). One older watcher test was updated: its second stall now updates the open item, and only a closed item gets a new one (the new design).

## Test commands and output
- `node --test test/health.test.ts test/front-desk-digest.test.ts test/park.test.ts test/manager-digest.test.ts` → `ℹ tests 52 / ℹ pass 52 / ℹ fail 0` (park.test.ts passes unchanged: criterion 6).
- `node scripts/test-mod.ts mod-test/front-desk-pane.test.tsx` → `152 pass / 0 fail` (it ran the whole mod suite headless, including both new pane tests).
- `npx eslint` on all changed files → clean.
- `npm run typecheck` → clean.
- `npm run typecheck:mod` → 458 errors, all from the missing `claude-code` module types in this temporary copy (implicit any, "Cannot find module 'claude-code/testing'"); none point at my lines. Not fixed here.
- `test/server.test.ts` and `test/plugin-manifest.test.ts` not run: no tool description changed.

## Evidence
Project manager's team_health row (front desk view, criterion-5 test):
```json
{"session_id":3,"name":"mm-alpha-pm","role":"project-manager","state":"ok","status":"unknown","minutes_quiet":150,"nudges":0,"recommended_action":"none","reason":"waiting on the user (#1)","waiting_on_user":true,"waiting_on_items":[1]}
```
`act_on` for that case has no entry for the project manager and no `a<id>:` action key.

Pane text render (front-desk-pane test, desktop):
```
  mm-shop-pm (project manager) — waiting on you: #2438, model opus
```
Four ids: `waiting on you: #1, #2, #3, …`. A row without `waiting_on_items` renders as before (`idle`).

## Decisions
- The pane carries the text in an optional `waitingText` field (omitted when not waiting), so existing view equality checks stay valid.
- A stalled session that becomes active, with its old alarm still open: the alarm is refreshed, not duplicated; a quick reply inside the grace still changes nothing.

## Gaps
- `typecheck:mod` baseline noise as above.
- No click-through screenshot taken (headless tests only, per the task).

## Round 2 (send-back round 1)
- `hooks/roster-view.ts`: developer rows are now built with `waiting_on_items: undefined`, so a waiting parent's list no longer leaks in; a developer is never `'waiting'` and a stalled one stays `'stuck'`.
- `test/health.test.ts`: removed the junk assertions (`assert.ok(db)`, `pm.role`); added "a parent_id cycle does not hang waitingItems" and "turning to waiting closes only the episode item, not another open blocked item".
- `mod-test/pane-items.test.ts`: added "developers under a waiting architect keep their own state and stay on the Working line" (architect shows `waiting on you: #2438`; Working = busy dev `busy`, stalled dev `stuck`).
- `node --test test/health.test.ts test/front-desk-digest.test.ts test/park.test.ts test/manager-digest.test.ts` → `ℹ tests 54 / ℹ pass 54 / ℹ fail 0`. eslint on changed files clean; `npm run typecheck` clean.
- **Not run this round:** `node scripts/test-mod.ts` now says "hooks modules are turned off in this process: the rollout switch was saved off by an earlier session". I did not try to switch it on. The new pane test (and the round-1 mod tests after this edit) are therefore unverified; they passed in round 1 (152/152) before this change.
