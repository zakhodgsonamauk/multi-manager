# 043 — Launched tabs answer messages under their own name

Goal #140. Branch: `worktree-mm-multi-manager-improvements-dev-043-msg-name` (dev session #879, Sonnet, complexity 3, clarity 4). Return report: `docs/multi-manager/improvements/tasks/043-messaging-name-fix.return.md` on that branch.

## Goal
Tabs started by a project manager (and the developers those architects start) show up for cross-session messages under the
project manager's name, `mm-multi-manager-project-manager`, instead of their own. On 2026-11-29 `ListAgents` from the improvements
architect showed five sessions all called `mm-multi-manager-project-manager` (the PM, three architects, developers). So the roster's
suggested nudge ("to: mm-multi-manager-quality-metrics") fails with "No agent named ... is reachable", and nobody can tell the
sessions apart. Every team is hit. Fix it so each launched tab is reachable by its roster name.

What is known: the launcher passes `-n <name>` (`src/launch/command.ts:119`), yet the name is lost. The architect's environment
contains Claude Code session variables inherited from the project manager's process, for example `CLAUDE_JOB_DIR=...\jobs\816ad233`
(the PM's job), `CLAUDE_CODE_CHILD_SESSION=1`, `CLAUDE_CODE_SESSION_ID`, `CLAUDE_PID`, `CLAUDE_CODE_MESSAGING_SOCKET`,
`CLAUDE_CODE_MESSAGING_TOKEN`, `CLAUDE_CODE_CHILD_NOTES_DIR`. The likely cause is that the new tab inherits these from the process
that launched it and adopts the parent's identity. Confirm the real cause before fixing; if it is something else, fix that instead, inside `src/launch/`. If the fix needs a change outside `src/launch/`, stop and raise a `question` to your architect first.

## Acceptance criteria
1. Given a launch spec from a parent session whose environment has the Claude Code per-session variables, when the launch command is built, then the new tab's process gets none of the parent's per-session identity variables (a named list, decided by you after checking which ones carry identity), and still gets `MM_*` variables and the user's normal environment.
2. Given `-n <name>` and the stripped environment, when the tab starts, then it is reachable by that name. You cannot launch tabs yourself (no windows on the user's screen from tests): the architect checks this with `ListAgents` on the first real launch after the merge. Your part: show the exact command and environment the launcher would now run for a child launch.
3. Rule: every launch strips the launching session's own per-session identity variables, whoever launches (front desk, project manager or architect). Given the front desk launching an architect, when launched, then the architect still gets its own name and all its `MM_*` variables (the front desk's identity is stripped like any other parent's).
4. Given running sessions that already carry the wrong name, when this merges, then nothing changes for them (no restart forced); new launches get the right name. Say in the report how existing sessions pick it up (a relaunch).
5. Given the variables to strip, when listed in code, then each has a one-line comment saying why it is per-session.

## Tests first
- `test/command.test.ts` or `test/launcher.test.ts`: the built command/environment for a child launch drops each identity variable and keeps `MM_*`, `PATH` and an unrelated user variable (criteria 1, 3, 5).

## Files expected to change
- `src/launch/command.ts` and/or `src/launch/runner.ts` (where the tab process is spawned and its environment set). Keep your change out of `sessionEnv` if you can: task 041 (developer setup step) adds `MM_DEV_PORT` there at the same time. If you must touch `sessionEnv`, keep the edit small; the architect resolves any merge.

## Out of scope
- Renaming roster sessions, changing name formats, `ListAgents` itself.
- Restarting any running session.

## Live caution
Every launch from every manager uses this code once its roster server restarts. A mistake here can stop all launches. `claim`
`src/launch/command.ts` and `src/launch/runner.ts` before editing; `release` when done.

## Test scope
- `node --test test/command.test.ts test/launcher.test.ts`, `npx eslint <changed files>`, `npm run typecheck`. Never the full suite. Never `test/backends.test.ts` (it opens windows).

## Evidence required
- Test summary lines.
- The cause you confirmed (which variable did it, and how you know), in two or three lines.
