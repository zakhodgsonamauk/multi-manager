# 040 — Testable acceptance criteria in task files, and a gap check before dispatch

Goal #136. Branch: helper agent worktree (session #876, Sonnet), branch named in its reply. Return report: `docs/multi-manager/improvements/tasks/040-acceptance-criteria.return.md` on that branch.

## Goal
Fewer send-back rounds, and product questions reach the user once, batched, before a developer starts instead of halfway through.
Every task file gets an "Acceptance criteria" section of numbered, testable given/when/then lines. Before `dispatch` launches a
developer, a cheap helper agent reads the task file and flags gaps: vague or untestable criteria, criteria that conflict with each
other or with "Out of scope", missing sections, and open product questions. The architect fixes the file, or batches the product
questions into one `question` item with a recommended default each, before launching.

## Acceptance criteria
1. Given `templates/architect/task.md`, when read, then it has a `## Acceptance criteria` section between `## Goal` and `## Tests first`, with a one-line instruction: numbered given/when/then lines, each one checked by a named test or a named piece of evidence.
2. Given `commands/plan-goal.md` step 5, when read, then the list of task-file parts includes acceptance criteria.
3. Given `commands/dispatch.md` step 2, when read, then it runs the gap check: a helper agent on Haiku or Sonnet (passing `model`), read-only, given only the task file path, returning a list of gaps or "no gaps"; the architect fixes the file or raises one batched `question` before `launch_developer`.
4. Given `commands/review-return.md` step 2, when read, then the reviewer checks each acceptance criterion against the diff and the return report, and an unmet criterion is a send-back defect.
5. Given `templates/architect/return.md`, when read, then it asks the developer to list each acceptance criterion as met / not met with the test name or evidence that shows it.
6. Given `briefings/developer.md`, when read, then it tells the developer the acceptance criteria are the definition of done.
7. Given the existing tests that read briefings, commands or templates, when run, then they pass.

## Tests first
- If a test already checks template or command content (look in `test/briefings.test.ts`, `test/command.test.ts`, `test/plugin-manifest.test.ts`), add an assertion that `templates/architect/task.md` contains `## Acceptance criteria` and `templates/architect/return.md` mentions acceptance criteria. If none fits, add a small `test/templates.test.ts` with those two checks.

## Files expected to change
- `templates/architect/task.md`, `templates/architect/return.md`
- `commands/plan-goal.md`, `commands/dispatch.md`, `commands/review-return.md`
- `briefings/developer.md`
- one test file as above

## Out of scope
- Any code change to the roster, launcher or pane.
- Rewriting the skills beyond the steps named. Keep the existing wording style: short numbered steps.
- Retro-fitting old task files.

## Live caution
Skill and briefing text is read live by every session on its next use. Keep each change small and self-contained.

## Test scope
- `node --test <the test file(s) touched>`, `npx eslint <changed test file>`. Never the full suite.

## Evidence required
- Test summary lines.
- The diff of each changed markdown file in the return report (short).
