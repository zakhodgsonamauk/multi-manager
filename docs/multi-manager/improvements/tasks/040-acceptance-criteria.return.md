# 040 — return report (round 1)

Branch: `worktree-agent-a054ec974b1471b0c`. Last commit: `a6ac278` (code and markdown; this report is committed right after it).

## What changed
- `templates/architect/task.md`: new `## Acceptance criteria` section between Goal and Tests first, one-line instruction (numbered given/when/then, each checked by a named test or evidence).
- `templates/architect/return.md`: new `## Acceptance criteria` section: each criterion met / not met with test name or evidence.
- `commands/plan-goal.md` step 5: task-file parts now include acceptance criteria.
- `commands/dispatch.md` step 2: gap check by a read-only Haiku/Sonnet helper (`model` passed), given only the task file path, returning gaps or "no gaps"; the architect fixes the file or raises one batched `question` with a default each, before `launch_developer`.
- `commands/review-return.md` step 2: reviewer checks each criterion against the diff and return report; unmet = send-back defect.
- `briefings/developer.md`: acceptance criteria are the definition of done; listed in the brief's parts.
- `test/plugin-manifest.test.ts`: new test covering all of the above (written first, failed, then passed).

## Tests run
- `node --test test/plugin-manifest.test.ts` -> `ℹ tests 9` / `ℹ pass 9` / `ℹ fail 0`
- `node --test test/briefings.test.ts test/command.test.ts test/plugin-manifest.test.ts` -> `ℹ tests 48` / `ℹ pass 48` / `ℹ fail 0`
- `npx eslint test/plugin-manifest.test.ts` -> no output (clean)

## Acceptance criteria
1. met: test 'acceptance criteria run through the task template, return template and workflow' (section order in task.md).
2. met: same test (plan-goal.md).
3. met: same test (dispatch.md has "no gaps" and `question`); wording in diff.
4. met: same test (review-return.md).
5. met: same test (return.md).
6. met: same test (developer.md).
7. met: the 48 tests above pass.

## Decisions made
- Extended the existing `test/plugin-manifest.test.ts` instead of adding a new file. Nothing needing a decisions.md entry.

## Gaps
None. Diffs of each markdown file: `git diff main...HEAD` on the branch (each is a one- or two-line addition).
