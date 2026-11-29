# 039 — return report (round 2, after send-back round 1)

Branch: `worktree-mm-multi-manager-improvements-dev-039-doing-now`. Last commit: see `git log -1` on the branch.

## What changed
Every roster session's tool calls now record a short plain-words action ("editing src/a.ts", "running tests") in a new side table `session_activity`. The pane's Working lane shows it with its age. The monitor counts it as activity, and stuck reports say what the session was last doing.

- New `src/roster/activity-log.ts`: action-text builder, table (lazy `CREATE TABLE IF NOT EXISTS`), UPSERT writer, reader, throttled recorder.
- New `scripts/activity-hook.ts` + `PreToolUse` async hook in `hooks/hooks.json`.
- `src/hooks/stop.ts`: writes "idle" when the session stops with nothing new for it.
- `src/monitor/activity.ts` (extra optional activity time), `src/monitor/health.ts` (reads it, `doing_now`, "last seen" in the stuck body), `src/roster/tools-health.ts` (additive `doing_now` on rows and `developer_sessions`).
- `hooks/roster-view.ts` + `types/index.d.ts`: Working line `<session> (<role>) — <action>, <age>`. `hooks/register.tsx` is unchanged (it already calls `workLine`).

Why a command hook, not the mod: the mod has no Node, so it cannot open SQLite. See decisions.md 2026-11-29.

## Tests run
- `node --test test/session-activity.test.ts test/health.test.ts test/monitor.test.ts test/hooks-config.test.ts` → `ℹ tests 34`, `ℹ pass 34`, `ℹ fail 0`
- `npm run test:mod` (stages the mod alone, headless, opens no window; runs all three mod test files, not just the two) → ` 97 pass`, ` 0 fail`, `Ran 97 tests across 3 files.`
- `npx eslint <changed files>` → no output (clean).
- `npm run typecheck` → no errors.
- `npm run typecheck:mod` → 328 errors, all from missing `claude-code` types in this temporary copy ("Cannot find module 'claude-code'", implicit any on `$`/`on`, JSX `h`). None in `hooks/roster-view.ts`. Not caused by this task; unverified against main.

## Acceptance criteria
1. Met — `criterion 1` test: Edit on `src/a.ts` stores "editing src/a.ts" with the current time (fake clock; real run below).
2. Met — `criterion 2`: no `MM_SESSION_ID` → the database opener (the only place `node:sqlite` is imported) is never called.
3. Met — `criterion 3`: two calls in a window → 2 writes, last text stored; 20 changing calls with a waiter → 0 extra writes, last text pending.
4. Met — `criterion 4`: missing/broken database never throws; real path returns in under 100 ms and does not create the file. The hook is `async`, so it never delays the tool at all.
5. Met — action-text test: `node --test test/x.test.ts` → "running tests", no arguments.
6. Met — `criterion 6` (table made lazily on an old database, reads safe without it) and pane test "no action recorded reads as the state"; the existing old-roster pane tests pass unchanged.
7. Met — health test "recorded action time counts as activity".
8. Met — same test: body ends "last seen: editing src/a.ts, 25 min ago"; without a record the body is the old text.
9. Met — `pane-items` and `front-desk-pane` tests; format checked against the age rules ("just now", "N min ago", "N h ago").

## Timing note (measured)
- Hook path (real process, real SQLite, 3 runs): 113, 103, 118 ms wall total, of which bare `node` start is 57 ms. This runs as an `async` hook, so it adds zero blocking to the tool call; it is background work. No `MM_SESSION_ID`: 107 ms, nothing imported.
- In-process recorder (fake DB) is about 1 ms; real UPSERT about 40 ms including opening a temp database in the tests.
- Not measured: how Claude Code itself schedules an async hook under heavy tool use.

## Screenshots (opened and judged)
Text render of the Working lane from the real `buildView`/`workLine`, which I read:
```
Working (4)
  mm-shop-main (architect) — waiting on a helper agent, 5 min ago
  mm-shop-main-dev-001-cart (developer) — editing hooks/register.tsx, just now
  mm-shop-main-dev-002-pay (developer) — running tests, 3 min ago
  mm-shop-main-dev-003-new (developer) — busy
```
Looks right. The drawn pane is checked by a test with the mod test kit; I did not take a real screenshot.

## Decisions made
All in `docs/multi-manager/improvements/decisions.md`, 2026-11-29 "Task 039". Main ones: command hook over mod handler; temp-file throttle with trailing write; unchanged text refreshed after 60 s; the Working line shows the action instead of the state.

## Gaps
- The new hook is live for every session of this plugin folder only after the architect merges; the `async: true` flag on a command hook is used as the task describes but I did not see Claude Code run it end to end in a live session (only the script by hand).
- Two hook runs at the very same instant can both write; harmless (same row).
- Architect and project-manager rows get `doing_now` too; the front desk itself is not listed in the Working lane, so its action is recorded but not shown.
- Claims on `hooks/register.tsx`, `hooks/hooks.json`, `src/monitor/health.ts` are held; I release them now.

## Send-back round 1 (what changed)
1. Removed the sleep, the waiter and the 5 s window. Each hook call opens the database, reads the session's row, and writes only if the text differs or the stored time is 60+ s old; then exits. Nothing waits. Criterion 1 is now "immediately"; criterion 3 is "20 same-text calls inside 60 s → one write, a changed text always writes" (test `criterion 3`, plus "no hook call waits").
2. Removed the temp-file state (`mm-activity-<id>.json`) and its race; the database row is the only state. A test checks no such file is made.
3. `relPath`: a path outside the session's folder shows only its file name (test "a path outside the session folder shows only its file name", Windows and POSIX forms).
4. New tests: Stop hook writes "idle" and does not when it blocks (`the Stop hook writes "idle"...`); `test/hooks-config.test.ts` asserts the exact `PreToolUse` entry (`node`, `${CLAUDE_PLUGIN_ROOT}/scripts/activity-hook.ts`, timeout 10, `async: true`); the stuck body without a recorded action (`without any recorded action the stuck body is the old text`, already in health.test.ts).
5. Cost per tool call for a session WITHOUT `MM_SESSION_ID` (8 runs each, wall time of the whole process, Windows):
   - hook script, no id: 90–121 ms (average about 104 ms)
   - bare `node -e 0`: 64–88 ms (average about 76 ms)
   - so the guard and script load add about 28 ms on top of node start. It is an `async` hook: the tool call does not wait, but a node process is started per tool call in every session.
   - With an id (read plus write, piped input): 119–129 ms.

Round 2 tests: `node --test test/session-activity.test.ts test/hooks-config.test.ts test/health.test.ts test/monitor.test.ts` → `ℹ tests 37`, `ℹ pass 37`, `ℹ fail 0`. ESLint on changed files: no output. `npm run typecheck`: no errors. Mod tests were not rerun (no pane files changed this round).

The "Gaps" and "timing" notes above about trailing write and temp state no longer apply; the decision entry in decisions.md is updated.
