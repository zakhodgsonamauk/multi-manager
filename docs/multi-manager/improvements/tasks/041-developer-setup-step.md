# 041 — Developer setup step when a new temporary copy is made

Goal #136. Branch: `worktree-mm-multi-manager-improvements-dev-041-dev-setup` (dev session #874, Sonnet, complexity 3, clarity 5). Return report: `docs/multi-manager/improvements/tasks/041-developer-setup-step.return.md` on that branch.

## Goal
Developers stop losing their first turns to missing packages, missing settings files or port clashes. When `ensureDevCopy`
(`src/launch/dev-copy.ts:41`) makes a NEW copy (never when it returns an existing one, so restarts do not re-run it), a setup
step runs in the new copy before the tab opens:

1. **Project script, if present**: `<project folder>/.multi-manager/dev-setup.ps1` (the copy has it too, from the branch). Run it with
   PowerShell, working folder = the new copy, environment `MM_PROJECT_FOLDER`, `MM_DEV_COPY`, `MM_DEV_PORT`. When it exists, it replaces step 2's package install (it owns installs); steps 2's file copy and step 3 still run.
2. **Built-in defaults**:
   - Copy untracked settings files from the project folder into the copy when absent there: `.env`, `.env.*` (but not ones tracked by git), `.claude/settings.local.json`. Never overwrite a file already in the copy.
   - Install packages only when needed: a `package-lock.json` in the copy and no `node_modules` folder in the copy or any parent folder (Node finds a parent's `node_modules`, which is why copies nested inside this project need no install). Then `npm ci --no-audit --no-fund`.
3. **Free port**: pick one free local port (ask the OS, then check no running developer session holds it), pass it as `MM_DEV_PORT`
   in the developer's session environment (next to the long-paths setting in `sessionEnv`) and add one line to the developer's start
   prompt: "Your dev server port is N."

Run the whole step with a time cap (5 minutes). Output goes to `<project>/.claude/worktrees/<name>.setup.log` (beside the copy, never
inside it, so it cannot be committed). A failure or timeout never blocks the launch: the developer's start prompt gets one line,
"Setup step failed: see <log path>". All child processes are hidden (`windowsHide: true`) and killed on timeout by their own pid.

## Acceptance criteria
1. Given a fresh copy and a project with `.multi-manager/dev-setup.ps1`, when the copy is made, then the script runs once in the copy with the three environment values, and its output is in the log beside the copy.
2. Given an existing copy (restart), when `ensureDevCopy` returns it, then no setup step runs.
3. Given an untracked `.env` and `.claude/settings.local.json` in the project folder, when a new copy is made, then both appear in the copy; a file already present in the copy is left byte-for-byte unchanged; a tracked `.env.example` is not touched.
4. Given a copy nested inside a project that has `node_modules`, when setup runs, then no install runs. Given a copy with a lockfile and no `node_modules` anywhere up the tree, then `npm ci` runs.
5. Given a setup script that fails or runs past the cap, when launching, then the tab still opens, the start prompt names the log, and no child process is left running.
6. Given two developers launched one after the other, when ports are picked, then they get different free ports, and each sees its port in `MM_DEV_PORT` and in its start prompt.
7. Given setup runs, when watching the screen, then no window appears.

## Tests first
- `test/dev-copy.test.ts` (real `git init` in a temp folder, as today): new copy runs setup, existing copy does not (1, 2); file copy rules (3); install decision as a pure function with fake folder trees (4).
- New `test/dev-setup.test.ts`: script failure and timeout handling with a tiny stub script, log path beside the copy (5); port picker gives distinct free ports (6). Use stubs, not a real `npm ci`.
- `test/launcher.test.ts`: start prompt gets the port line and, on failure, the log line.

## Files expected to change
- `src/launch/dev-copy.ts` (or a new `src/launch/dev-setup.ts` called from it or from `launchTab` right after `ensureDevCopy`, `src/launch/launcher.ts:147`), `src/launch/command.ts` / session env for `MM_DEV_PORT`, the start-prompt builder.
- Tests above. A short note in `README.md` on the optional `.multi-manager/dev-setup.ps1`.

## Out of scope
- Removing copies (task 042). Package managers other than npm. Any change to the stop or restart flow.
- Adding a `.multi-manager/dev-setup.ps1` to this repo (not needed: its copies find the parent `node_modules`).

## Live caution
Launches run inside roster servers that are already running; your change applies to servers started after the merge. Keep the
setup step fully inside a try/catch so a bug here can never stop a developer from launching.

## Test scope
- `node --test test/dev-copy.test.ts test/dev-setup.test.ts test/launcher.test.ts`, `npx eslint <changed files>`, `npm run typecheck`.
- Never the full suite. Never `test/backends.test.ts`.

## Evidence required
- Test summary lines.
- A log file from one real run in a temp repo (fresh copy, a stub script that prints the three variables), pasted in the return report.

## Send-back round 1 (2026-11-29)
1. `src/launch/dev-setup.ts:185`: the shell is hard-coded to `pwsh`. Fall back to `powershell.exe` (always present on Windows) when `pwsh` cannot be spawned. Test the fallback with a stubbed spawn.
2. `src/launch/dev-setup.ts:84-112`: two launches at the same time can pick the same port, because a port is only "held" once it is in a session's settings file. Keep an in-process set of ports reserved by recent picks (released when the session's settings record it, or after a few minutes) and skip those. Test: two picks in a row with no settings file written return different ports.
3. `src/launch/dev-copy.ts:105` (`port ?? 0`): with no free port, leave `MM_DEV_PORT` unset and leave the port line out of the start prompt, instead of passing 0. Test the `port: null` path.
4. The install test asserts conditionally (`if (existsSync(marker))`), so it can pass while proving nothing. Make it deterministic: fake folder tree and a stubbed install runner, unconditional asserts.
Update the return report (new test lines) and raise done again.
