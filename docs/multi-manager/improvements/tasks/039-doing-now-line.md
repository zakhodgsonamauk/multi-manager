# 039 — Live "doing now" line for each session, and sharper stuck detection

Goal #136. Branch: `worktree-mm-multi-manager-improvements-dev-039-doing-now` (dev session #878, Sonnet, complexity 4, clarity 5). Return report: `docs/multi-manager/improvements/tasks/039-doing-now-line.return.md` on that branch.
Starts after task 038 is merged (both touch the pane and the roster replies).

## Goal
The user named this one: the pane should show what each session is actually doing right now ("editing hooks/register.tsx",
"running tests", "waiting for an answer"), with how long ago. Stuck reports should say what the session was last doing,
and "no action recorded for N minutes" should feed stuck detection alongside today's signals.

How:
- Every tool call in a roster session (front desk, project manager, architect, developer: any session with `MM_SESSION_ID`)
  records a short action text and time into a new side table `session_activity(session_id PRIMARY KEY, action TEXT, at TEXT)`,
  created lazily with `CREATE TABLE IF NOT EXISTS` like `health_nudges` (`src/monitor/health.ts:29`). Never alter `sessions`.
- Recording must cost the session almost nothing. Preferred: an in-process tool-call handler in the mod (`hooks/register.tsx`;
  see the `plugin-authoring` skill via `find_skill`/`load_skill` for the mod tool-call hook API) that sends at most one write per
  few seconds per session, and only when the text changed. Fallback if the mod cannot see tool calls: an `async` command hook
  (`PreToolUse`) that opens SQLite bare (`DatabaseSync`, one UPSERT, no schema/migrate run) and never blocks or fails the tool.
  Decide which, and record the reason in the return report.
- Action text is plain words built from tool name and target: Edit/Write → "editing <relative path>", Read/Grep/Glob → "reading code",
  Bash/PowerShell running a test command → "running tests", other shell → "running a command", Agent → "waiting on a helper agent",
  SendMessage → "messaging <name>", roster tools → "updating the roster". `Stop` → "idle". Max 80 characters. Never include
  command arguments, file contents, secrets or prompts.
- The Working lane from task 038 shows `<session> — <action> (<age>)`. Task 038 (merged) left a `doingNow: null` slot on each Working line (`hooks/roster-view.ts`, `workLine`) and feeds developers through `team_health`'s new `developer_sessions`; add the action and its time to those rows (additive).
- Numbers (decided by the architect): throttle window 5 seconds per session; a change inside the window is deferred and written at the
  window's end (trailing write), never dropped, so the stored time is at most 5 seconds stale. Normal-path cost budget: at most 20 ms
  added to a tool call (in-process), or zero blocking (async hook). Stall threshold: the existing per-project `stall_minutes`
  (default 20, `src/roster/limits.ts:16`); no new threshold. Age format in the pane: "just now" under 1 minute, then "N min ago",
  then "N h ago". "Running tests" = a shell command containing `node --test`, `npm test`, `npm run test`, `npx vitest`, `jest`,
  `pytest` or `dotnet test`. `AskUserQuestion` → "waiting for an answer".
- Stuck: `readActivity` (`src/monitor/activity.ts:92`) adds `session_activity.at` to its activity times. The `blocked` item the
  monitor raises for a stuck session (`detectStuck`, `src/monitor/health.ts`) adds "last seen: <action>, <N> min ago".

## Acceptance criteria
1. Given a session with `MM_SESSION_ID`, when it runs an Edit on `src/a.ts`, then within 5 seconds `session_activity` holds "editing src/a.ts" with the current time.
2. Given a session without `MM_SESSION_ID` (any ordinary Claude Code session), when it runs tools, then nothing is written and the SQLite module is never imported (test: the writer's import function is a stub that fails the test if called).
3. Given 20 tool calls inside one 5-second window (same or changing text), when recording, then at most two writes happen (first and trailing), and the last action text is what is stored.
4. Given the roster database is locked or missing, when recording fails, then the tool call is unaffected (no error shown, no delay over 100 ms on the hook path).
5. Given a Bash command `node --test test/x.test.ts`, when recorded, then the text is "running tests" and contains no arguments.
6. Given an old roster server or an old pane, when the new table exists, then both keep working (additive only): tested by opening a database that has the table with the existing roster code paths, and by the pane test with a team_health reply that lacks the new fields.
7. Given a busy session whose last recorded action is older than the stall threshold, when the monitor assesses it, then it counts as quiet; given a recent recorded action, then it is not quiet even if the transcript file is old.
8. Given a stuck report, when raised, then its body contains "last seen: <action>, <N> min ago".
9. Given the pane's Working lane, when sessions have actions, then each line reads `<session> (<role>) — <action>, <age>` with the age format above; with no action yet it reads as today (`<session> (<role>) — <state>`).

## Tests first
- `test/session-activity.test.ts` (new): action-text builder for each tool kind (criterion 5, no arguments/secrets), UPSERT and throttle (1, 3), no-op without `MM_SESSION_ID` (2), failure swallowed (4), table created lazily alongside an older schema (6).
- `test/health.test.ts` / `test/monitor.test.ts`: activity time from the table counts (7); stuck body has "last seen" (8).
- `mod-test/pane-items.test.ts` / `front-desk-pane.test.tsx`: Working line with action and age, and without (9).
- `test/hooks-config.test.ts:25`: update only if a new command hook event is added.

## Files expected to change
- New `src/roster/activity-log.ts` (or similar) for the table, writer and action-text builder.
- `hooks/register.tsx` (tool-call handler, Working line) and/or `hooks/hooks.json` + a new `scripts/` hook script.
- `src/monitor/activity.ts`, `src/monitor/health.ts`; the roster reply that feeds the pane (additive field).

## Out of scope
- An activity history/timeline (suggestion #10, not approved). Only the latest action per session is kept.
- Changing the nudge/restart ladder, thresholds or the 2-nudge rule. (A recorded action is one more activity time feeding the existing quiet timer; the ladder's rules stay as they are.)
- Any non-additive schema change.

## Live caution
Every running session, including the user's front desk, runs this plugin folder. A broken hook or mod handler would hit all of
them at once, on every tool call. Keep the handler wrapped so it can never throw into the tool path, and keep it cheap.
`claim` `hooks/register.tsx`, `hooks/hooks.json`, `src/monitor/health.ts` and `src/roster/db.ts` (if touched) before editing.

## Test scope
- `node --test test/session-activity.test.ts test/health.test.ts test/monitor.test.ts test/hooks-config.test.ts`, `npx eslint <changed files>`, `npm run typecheck`, `npm run typecheck:mod`.
- The two pane mod test files only, through the mod test runner; confirm first it opens no window.
- Never the full suite. Never `test/backends.test.ts`.

## Evidence required
- Test summary lines.
- A short timing note: the cost added to one tool call on the recording path (measured, not guessed).
- A text render or screenshot of the pane's Working lane with action lines, which you looked at.

## Send-back round 1 (2026-11-29)
The brief's "trailing write" asked for something a short-lived hook process can only do by sleeping. That was the architect's mistake; it is withdrawn. New rule replacing the 5-second throttle and trailing write (criteria 1 and 3 change accordingly):
1. `src/roster/activity-log.ts:~178` (`await deps.sleep(...)`): remove the sleep and the waiter entirely. No hook process may wait. Each hook call does one read of the session's `session_activity` row and writes only when the action text differs from the stored text, or the stored time is 60+ seconds old. Then exits. Criterion 1 becomes "immediately"; criterion 3 becomes "20 calls with the same text inside 60 seconds → one write; a changed text always writes".
2. Remove the temp-file throttle state (`mm-activity-<id>.json` in the temp folder) and its read-modify-write race (old lines ~165-185). The database row is the only state.
3. `relPath` for a path outside the session's folder: use the file's base name, never an absolute path (it can carry a user name).
4. Missing tests: the Stop hook writing "idle" (`src/hooks/stop.ts`); a `test/hooks-config.test.ts` assertion of the `PreToolUse` entry's exact shape (`command` node, script path, `async: true`, timeout); the stuck body without any recorded action.
5. In the return report, state the measured cost per tool call for a session WITHOUT `MM_SESSION_ID` (node start plus the guard), since every session with this plugin runs the hook.
Update the return report and raise done again.
