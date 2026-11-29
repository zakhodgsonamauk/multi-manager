# 043 — return report (round 1)

Branch: `worktree-mm-multi-manager-improvements-dev-043-msg-name`. Last commit: see `git log -1` on the branch.

## What changed
Cause: tabs inherited `CLAUDE_JOB_DIR` (the launching session's job folder, e.g. `jobs\816ad233`) and took on the launcher's identity. The existing cleanup removed `CLAUDECODE`, `CLAUDE_PID` and all `CLAUDE_CODE_*`, but not `CLAUDE_JOB_DIR`. It is the only identity variable in a launching session's environment that was left over (checked against this session's own environment list). Not proven by a real launch (I cannot open tabs): the architect confirms with `ListAgents` on the first launch after the merge.

Fix: one shared list `SESSION_IDENTITY_VARS` plus `isSessionIdentityVar()` in `src/launch/wrapper.ts`, each variable with a one-line reason. Used by the tab wrapper script (the real strip, since Windows Terminal starts the tab from its own process), by `launchEnv` (the launcher's child process) and the front desk clear list (`INHERITED_CLAUDE_VARS`, which gains `CLAUDE_JOB_DIR`). `sessionEnv` not touched.

Command the launcher now builds for an architect (wrapper lines):
```
Get-ChildItem env: | Where-Object { $_.Name -eq 'CLAUDECODE' -or $_.Name -eq 'CLAUDE_PID' -or $_.Name -eq 'CLAUDE_JOB_DIR' -or ($_.Name -like 'CLAUDE_CODE_*' -and $_.Name -ne 'CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS') } | ForEach-Object { Remove-Item -LiteralPath "env:$($_.Name)" }
& claude '-n' 'mm-p-w' '--plugin-dir' 'p' '--append-system-prompt-file' 'b' '--settings' 's' 'hi'
```
Settings env (the `MM_*` variables, kept): `{"MM_ROLE":"architect","MM_SESSION_ID":"5","MM_ROSTER_DB":"...","MM_VOICE":"off","MM_PARENT_ID":"1","CLAUDE_CODE_AUTO_COMPACT_WINDOW":"400000"}`

## Tests run
- `node --test test/command.test.ts test/launcher.test.ts test/runner.test.ts test/wrapper.test.ts test/front-desk-launch.test.ts` → `ℹ tests 100` / `ℹ pass 100` / `ℹ fail 0`
- `npx eslint src/launch test/runner.test.ts test/wrapper.test.ts test/front-desk-launch.test.ts` → no output (clean)
- `npm run typecheck` → clean (no errors)
Before the fix the two new checks failed (2 fail), as intended.

## Acceptance criteria
1. Met: `runner.test.ts` "launchEnv also drops the launching session job folder…" (identity gone; `MM_*`, `PATH`, `MY_TOOL` kept); real-pwsh `wrapper.test.ts` strips `CLAUDE_JOB_DIR` and keeps `MM_KEEP`.
2. Command shown above; live check by architect via `ListAgents`.
3. Met: same strip for every launcher; front desk list updated and its test (`front-desk-launch.test.ts`) pins `CLAUDE_JOB_DIR`; `MM_*` come from the settings file so never stripped.
4. Met: nothing restarts anything. Existing sessions get the right name on relaunch (restart / set-model relaunch).
5. Met: each variable in `SESSION_IDENTITY_VARS` has a comment.

## Screenshots (opened and judged)
None (no UI).

## Decisions made
Logged in `docs/multi-manager/improvements/decisions.md` (2026-11-29, task 043).

## Gaps
Root cause is the best-supported one, not proven live. If the next launch still shows the wrong name, another per-session variable or Windows Terminal re-hosting is involved. Also left untouched: `CLAUDE_PROJECT_DIR`, `CLAUDE_PLUGIN_*`, `CLAUDE_EFFORT` (not identity).
