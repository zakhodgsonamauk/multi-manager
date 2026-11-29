# Return: 041 developer setup step

Branch: worktree-mm-multi-manager-improvements-dev-041-dev-setup

## What changed
- New `src/launch/dev-setup.ts`: settings-file copy (never overwrites, skips git-tracked), `needsInstall` (pure; lockfile and no node_modules in copy or any parent), `pickFreePort` (OS-assigned, skips ports held by other developer sessions' settings files), `runDevSetup` (project script else `npm ci`; 5-minute cap; hidden; killed by pid with `taskkill /T`; log beside the copy; never throws).
- `src/launch/dev-copy.ts`: `ensureDevCopyDetailed` (says if created), `prepareDevCopy` (copy, port, setup only when NEW; setup inside try/catch). `ensureDevCopy` unchanged for callers.
- `src/launch/launcher.ts`: uses `prepareDevCopy` dep when set; adds "Your dev server port is N." and, on failure, "Setup step failed: see <log>" to the start prompt; passes `devPort` to the session env.
- `src/launch/command.ts`: `MM_DEV_PORT` in developer `sessionEnv`. `src/launch/runner.ts`: wires the real deps.
- README note on `.multi-manager/dev-setup.ps1`.

## Tests (run from the branch)
`node --test test/dev-copy.test.ts test/dev-setup.test.ts test/launcher.test.ts`
```
ℹ tests 48
ℹ pass 48
ℹ fail 0
```
`npx eslint <changed files>`: clean. `npm run typecheck`: clean.
Covered: new copy runs script once with the three variables and restart does not (AC1,2); copy rules and tracked `.env.example` untouched (3); install decision with fake trees (4); failing script, timeout kill with pid gone, missing shell (5); distinct ports in launcher and picker (6); prompt lines (launcher). Hidden windows: all spawns use `windowsHide: true` (7), by code, not by watching the screen.

## Real run (temp repo, fresh copy, stub script)
```
{"folder":"...\proj\.claude\worktrees\mm-demo-dev-a","port":65347,"setupFailedLog":null}
[setup] 2026-11-29T08:12:53.014Z mm-demo-dev-a in ...\proj\.claude\worktrees\mm-demo-dev-a
[setup] settings files copied: .env
[setup] running .multi-manager/dev-setup.ps1
MM_PROJECT_FOLDER=...\proj
MM_DEV_COPY=...\proj\.claude\worktrees\mm-demo-dev-a
MM_DEV_PORT=65347
[setup] done
```

## Decisions
- 2026-11-29: port is picked on every developer launch (including restarts), setup only for new copies. Held-port check reads `MM_DEV_PORT` from the session settings files (no schema change); stale files only exclude a few ports.
- 2026-11-29: `npm ci` run via `cmd.exe /c` (Node refuses `.cmd` files without a shell).

## Gaps
- Real `npm ci` not run (stubs only, as the task says).
- No screen watching for AC7; relies on `windowsHide`.
- Roster servers already running need a restart to pick this up.

## Send-back round 1 (2026-11-29)
1. Shell fallback: `runDevSetup` tries `pwsh`, and if it cannot start tries `powershell.exe`. Test "when pwsh cannot start, powershell.exe is tried" (stubbed spawn, asserts `['pwsh','powershell.exe']`).
2. Port reservation: `pickFreePort` keeps an in-process set of recent picks (5 minutes, dropped once a settings file records the port). Tests: "two picks in a row with no settings file written return different ports", "a reservation ends after the time limit or once a settings file records the port".
3. No free port: `MM_DEV_PORT` is unset (also removed from the inherited environment) and no port line is added. Tests: "with no port, MM_DEV_PORT is not set for the script", "with no free port the copy is still made, setup still runs, and the port is null" (dev-copy), "with no free port the developer has no MM_DEV_PORT and no port line in its start prompt" (launcher).
4. Install test is now unconditional: "the built-in install runs when the folder tree says it is needed, and is skipped when it is not" (stubbed need check and install command, asserts marker absent then present).

Re-run: `node --test test/dev-copy.test.ts test/dev-setup.test.ts test/launcher.test.ts` gives `ℹ tests 48 / ℹ pass 48 / ℹ fail 0`. eslint on changed files and `npm run typecheck`: clean.
