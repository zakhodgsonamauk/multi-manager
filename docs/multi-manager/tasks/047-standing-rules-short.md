# 047 — Standing rules printed once, in short form

Goal #141. Branch: `worktree-mm-multi-manager-usage-efficiency-dev-047-rules-short`. Return report: `docs/multi-manager/tasks/047-standing-rules-short.return.md` on that branch.

## Goal
Every architect, project manager and developer tab gets the project's standing user rules pasted into its start-up text in full
(`src/hooks/session-start.ts:27-32`). For the game project that is about 2.9k tokens, re-read on every call of every session, and it
grows with each new rule. After this task:
- Managers (architect, project manager) get a short form: one line per rule, written once by whoever sets the rules, plus a pointer
  to the full verbatim text. If no short form has been written yet, they get the full text as today (nothing is lost).
- Developers get one line saying the project has standing user rules, that their task file carries the ones that apply to the task,
  and where the full text is (no rule count: rules are free text). Developers never see the full text in start-up.
- The full verbatim text stays exactly as stored and is always one tool call away.

How:
- Add a nullable `standing_rules_summary TEXT` column to `projects` through the existing additive `ALTER TABLE ADD COLUMN` loop
  (`src/roster/db.ts:139-142`). Additive only.
- `set_project_rules` (`src/roster/tools.ts:228`) gains an optional `summary` argument. Setting rules without a summary keeps the old
  summary but marks it stale: the hook then prints the full text until a fresh summary is set (store a flag or compare timestamps;
  your choice, say which in the return report). `summary: ""` clears it. Clearing the rules (`text: ""`) clears the summary too.
  A summary longer than 1,500 characters is refused with a message (keeps the saving real).
- `list_projects` (a roster tool every role can call, developers included) returns both fields. Add a small read tool only if `list_projects` is too big a reply to point at; prefer
  `get_briefing` or an existing tool if one fits.
- Front desk and project manager briefings (`briefings/front-desk.md:18`, `briefings/project-manager.md:13,31-32`): when you add or
  change a standing rule, also pass a fresh `summary`, one line per rule, keeping the user's key words in quotes.
- Architect briefing (`briefings/architect.md:22`): copy the standing rules that apply to a task into its task file, so the developer
  has them.

## Exact start-up lines
- Manager, fresh summary: `Standing user rules for <project> (short form; full verbatim text: list_projects):` then the summary.
- Manager, no or stale summary: unchanged from today (`Standing user rules for <project> (verbatim, they apply to all your work):` then the text).
- Developer: `Standing user rules exist for <project>; your task file carries the ones that apply to this task. Full verbatim text: list_projects.`

## Acceptance criteria
1. Given a project with rules and a fresh summary, when an architect or project manager session starts, then the start-up text holds the summary and a one-line pointer to the full text, and not the full text.
2. Given a project with rules and no summary (or a stale one), when a manager starts, then the start-up text holds the full verbatim rules exactly as today.
3. Given a project with rules, when a developer session starts, then the start-up text holds one line with the rule count and the pointer, and neither the rules nor the summary.
4. Given `set_project_rules` called with new rules and no summary, when a manager next starts, then it gets the full text (the old summary is not shown against new rules).
5. Given `set_project_rules` with `summary: ""`, or with rules cleared, then the summary is cleared; given a summary over 1,500 characters, then it is refused with a message and nothing is stored.
6. Given an existing roster database without the new column, when the roster server or a hook opens it, then the column is added and old servers keep working (additive only).
7. Given the front desk, when it starts, then nothing about standing rules changes in its start-up text (its briefing edit is wording only).

## Tests first
- `test/session-start-hook.test.ts`: criteria 1, 2, 3, 7 (assert on the exact lines).
- `test/projects.test.ts`: summary set, stale after rules change, cleared (4, 5).
- `test/db.test.ts`: column added on an old schema, and a database with the column opened by code that does not know it still reads projects (6).
- `test/briefings.test.ts`: only if it pins briefing lines you change.

## Files expected to change
- `src/roster/db.ts` (one column), `src/roster/projects.ts`, `src/roster/tools.ts` (`set_project_rules`, `list_projects` reply), `src/hooks/session-start.ts`.
- `briefings/front-desk.md`, `briefings/project-manager.md`, `briefings/architect.md` (one line each).

## Out of scope
- Writing a summary for any real project. The architect sets the first one after merge and shows it to the user.
- Changing what the rules say, or the front desk's start-up.
- `raise_item`, `nudge()` and any other code in `src/roster/tools.ts` (task 038 and 044 edit it now): touch only `set_project_rules` and the `list_projects` reply.

## Live caution
Every session runs this plugin folder; the SessionStart hook runs at every tab start. A thrown error there breaks start-up for all
tabs: keep the old behaviour as the fallback on any error. `claim` `src/roster/db.ts`, `src/roster/tools.ts` and
`src/hooks/session-start.ts` before editing; `release` when done.

## Test scope
- `node --test test/session-start-hook.test.ts test/projects.test.ts test/db.test.ts` (plus `test/briefings.test.ts` if touched), `npx eslint <changed files>`, `npm run typecheck`.
- Never the full suite. Never `test/backends.test.ts` (it opens windows). Headless only: no `claude -p`, no new windows.

## Evidence required
- Test summary lines.
- The start-up text printed by the hook for a manager and a developer against a scratch roster with the game project's rules copied in (paste the lines, and the token count before and after from a character count / 4).
