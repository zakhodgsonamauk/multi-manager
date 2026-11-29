# 042 — return report (round 1)

Branch: `worktree-mm-multi-manager-improvements-dev-042-cleanup`.

## What changed
- New `src/monitor/cleanup.ts`: once an hour, for every roster project, looks at `.claude/worktrees/mm-*` copies and removes the copy (`git worktree remove`, never `--force`) and its branch (`git branch -D`) only when all three checks pass (stopped 60+ min or unknown; clean with no untracked files; `git merge-tree --write-tree <workstream branch> <branch>` gives the workstream branch's own tree). Any doubt or git error keeps it. Every decision goes to the result notes and to a lazily created `cleanup_log` table; hourly slot in `cleanup_state`. No items raised; no process or window code.
- `src/monitor/monitor.ts`: optional `cleanup` dependency, called last in `runTick` (after `runLifecycle`) in its own try/catch; notes added to `TickResult.cleanup` and logged. `realMonitorDeps` sets it.
- `commands/review-return.md` step 5: manual removal kept, plus the monitor fallback note.
- Tests: new `test/cleanup-copies.test.ts` (real `git init` repo); wiring test added to `test/monitor.test.ts`.

## Tests run
- `node --test test/cleanup-copies.test.ts test/monitor.test.ts` -> `ℹ tests 18`, `ℹ pass 18`, `ℹ fail 0`
- `npx eslint src/monitor/cleanup.ts src/monitor/monitor.ts test/cleanup-copies.test.ts test/monitor.test.ts` -> no output (clean)
- `npm run typecheck` -> `tsc --noEmit -p tsconfig.json`, exit 0

## Acceptance criteria
1. Met: "a squash-merged clean copy ... is removed with its branch, and logged".
2. Met: "uncommitted edit or an untracked file is kept".
3. Met: "a branch with a commit the workstream branch lacks is kept".
4. Met: "a running session, or one stopped under 60 minutes ago, keeps its copy".
5. Met: "a folder not starting with mm- ... never touched".
6. Met: "does not run again within an hour".
7. Met: git failure test (workstream branch missing -> kept) and a throwing pass leaves the tick's other work and error list intact (monitor.test.ts too).
8. Met: stub `kill` that fails the test if called, never called; the module imports no process-stopping or window code.

## Dry run (copy of the live roster database, project folder pointed at `C:\dev\multi-manager`; nothing removed)
```
kept ...\mm-multi-manager-backup-models-dev-033-start-on-backup | branch has work not in main (merge-tree did not merge cleanly)
kept ...\mm-multi-manager-improvements-dev-038-needs-you-lanes | has uncommitted or untracked changes
kept ...\mm-multi-manager-improvements-dev-041-dev-setup | branch has work not in main
kept ...\mm-multi-manager-improvements-dev-042-cleanup | has uncommitted or untracked changes
```
`agent-ae098a58b56a1a937` and `agent-a054ec974b1471b0c` do not appear: never listed or touched. The same dry run over the other projects kept all 62 other copies (e.g. copies on branches not named `worktree-<name>`, or missing `main`).

## Screenshots
None (no UI).

## Decisions made
Logged in `docs/multi-manager/improvements/decisions.md` (2026-11-29): last check-in as stop time, own-git-copy and branch-name checks, optional `cleanup` dependency, `cleanup_state` table.

## Gaps
- The roster has this project's folder as the old Dropbox path, not `C:\dev\multi-manager`, so on the live roster the pass would not see these copies until that record is updated (I repointed only a scratch copy of the database for the dry run).
- Squash-merged work that the workstream branch later edited on the same lines gives a merge conflict and is kept (safe, but stays until removed by hand).
- Only servers started after the merge run the pass.
