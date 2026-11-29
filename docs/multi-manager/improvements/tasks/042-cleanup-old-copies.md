# 042 — Clean up old temporary copies and merged branches

Goal #136. Branch: `worktree-mm-multi-manager-improvements-dev-042-cleanup` (dev session #875, Sonnet, complexity 3, clarity 5). Return report: `docs/multi-manager/improvements/tasks/042-cleanup-old-copies.return.md` on that branch.

## Goal
Keep the PC lean and the repo tidy (a standing user preference). Stopped developers leave their temporary copy
(`<project>/.claude/worktrees/mm-*`) and branch (`worktree-mm-*`) behind; `stop_developer` never removes them and the manual step in
`commands/review-return.md` step 5 is easy to miss. Add a cleanup pass to the monitor (`runTick`, `src/monitor/monitor.ts:300`), run
at most once an hour (its own last-run time), after `runLifecycle`, in its own try/catch.

For each roster project folder, for each folder in `.claude/worktrees/` whose name starts with `mm-`, remove the copy and its branch
ONLY when every one of these holds:
1. The roster session with that name is `stopped` (or no session has that name), and has been for at least 60 minutes, and no running session's folder is that copy.
2. The copy has no uncommitted or untracked changes (`git status --porcelain` in the copy is empty; ignored files do not count).
3. The branch holds nothing that is not already in the workstream branch it started from: `git merge-tree --write-tree <workstream branch> <copy branch>` succeeds and its tree equals the workstream branch's tree. (Copies are squash-merged, so `git branch --merged` is not enough.) If the workstream is unknown, fall back to `main`. Any doubt, any git error: keep.

Then `git worktree remove <copy>` (never `--force`) and `git branch -D <branch>`. If the folder is locked, leave it and try again next
pass. Folders not starting with `mm-` (for example Claude Code's own `agent-*` helper copies) are never touched.

The pass never stops, kills or closes any process or window. Each removal and each "kept because …" decision is logged (monitor
result notes, and one line in a small `cleanup_log` side table created lazily). No roster items are raised.

## Acceptance criteria
1. Given a stopped developer 2 hours ago whose branch was squash-merged and whose copy is clean, when the pass runs, then the copy folder and branch are gone and the log says removed.
2. Given a copy with an uncommitted edit, or an untracked file, when the pass runs, then it is kept and the log says why.
3. Given a branch with a commit not in the workstream branch, when the pass runs, then it is kept.
4. Given a session that is running, or stopped under 60 minutes ago, when the pass runs, then its copy is kept.
5. Given an `agent-*` folder, when the pass runs, then it is untouched.
6. Given the pass ran under an hour ago, when the next tick comes, then it does not run again.
7. Given git fails on any command, when the pass runs, then that copy is kept and the tick's other passes still run.
8. Given the pass runs, then it starts no visible window and calls no process-stopping or window-closing code (asserted by stub deps that fail the test if called).

## Tests first
- New `test/cleanup-copies.test.ts` with a real `git init` temp repo (pattern of `test/dev-copy.test.ts`): squash-merged clean copy removed (1); dirty and untracked kept (2); unmerged commit kept (3); running and recent-stop kept (4); `agent-*` untouched (5); throttle (6); git failure kept (7); stub process/window deps never called (8).
- `test/monitor.test.ts`: the pass is wired into `runTick` after `runLifecycle` and its error does not stop the tick.

## Files expected to change
- New `src/monitor/cleanup.ts`; `src/monitor/monitor.ts` (`runTick` wiring only); reuse `devCopyFolder` and the `git` helper pattern from `src/launch/dev-copy.ts`.
- `commands/review-return.md` step 5: keep the manual removal, add "the monitor removes leftovers within the hour if missed".

## Out of scope
- Changing `stop_developer`, `restart_developer` or `ensureDevCopy`. Remote branches. Any process or window handling.
- The `detectStuck` pass (task 039 changes it).

## Live caution
The monitor runs inside the roster servers already running; only servers started after the merge get the pass. Deleting work is
the one irreversible risk here: every check above must default to keep. `claim` `src/monitor/monitor.ts` before editing.

## Test scope
- `node --test test/cleanup-copies.test.ts test/monitor.test.ts`, `npx eslint <changed files>`, `npm run typecheck`.
- Never the full suite. Never `test/backends.test.ts`.

## Evidence required
- Test summary lines.
- Output of a dry run against this repo (a read-only mode or a test call that lists decisions without removing), showing the two current leftovers (`agent-ae098a58b56a1a937` untouched; `mm-multi-manager-backup-models-dev-033-start-on-backup` kept, with the reason).
