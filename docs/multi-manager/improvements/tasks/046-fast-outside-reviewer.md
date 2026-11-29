# 046 — Fast outside reviewer on returned tasks, with a hard time limit

Goal #140. Branch: `worktree-mm-multi-manager-improvements-dev-046-outside-review` (dev session #883, Sonnet, complexity 2, clarity 4). Return report: `docs/multi-manager/improvements/tasks/046-fast-outside-reviewer.return.md` on that branch.

## Goal
Give every returned task a second, non-Claude look, so blind spots shared by Claude models get caught
(`docs/multi-manager/multi-model-ai/findings.md`, option C). The user said yes, with limits, verbatim: "C - yes but it really must be
FAST if we're enforcing this on every task. I prefer larger iterations rather than reviewing tiny changes."

1. **Measure first.** Run the second-opinion fast review (`start_featherweight_review`, glm-5.3-flash) on three real, already merged
   diffs from this repo's history (small, medium, large), from the project folder, and record wall-clock time from start to result
   for each (and the panel, `start_panel_review` preset `fast`, once on the medium one). These are Ollama cloud calls: no windows,
   nothing on screen. Put the timings in `docs/multi-manager/improvements/decisions.md` as a dated entry.
2. **Set the hard time limit** from the measurements (a little above the slowest single fast review; state the number). How the
   architect keeps to it: note the start time; when the Sonnet reviewer returns, check the job once (`check_investigation` or
   `check_panel`); if it is not finished and the limit has passed, cancel it (`cancel_investigation`, where the job type supports it,
   otherwise just ignore the job) and merge or send back without it. Check the second-opinion tools' own descriptions for which
   check and cancel calls fit each job type, and write the exact names into the skill.
3. **Skill wording** in `commands/review-return.md` step 2: start the fast review at the same moment as the Sonnet reviewer, run from
   the architect's own project folder (job folders inside a developer's temporary copy vanish when it is stopped), never block on it;
   for dispatch complexity 4-5, or tasks touching shared files, a panel (preset `fast`) instead. Outside findings are advice: the
   architect judges each. If the second-opinion tools are missing or fail, carry on without them and say so in `progress.md`.
4. **Bigger pieces.** `commands/plan-goal.md` step 5: plan tasks in larger pieces rather than many tiny ones (each still one sitting
   for one developer), quoting the user's words above.

## Acceptance criteria
1. Given three merged diffs of different sizes, when reviewed by the fast reviewer, then the decisions entry lists each diff, its size (lines changed) and the measured time, plus the panel time.
2. Given the measurements, when the limit is set, then `commands/review-return.md` states it as a number of minutes and says to skip and carry on past it.
3. Given `commands/review-return.md`, when read, then it says: complexity 1-3 → one fast review started in parallel with the Sonnet reviewer; complexity 4-5 or shared files → a `fast` panel instead (wording check only; the architect's first real use shows the behaviour).
4. Given `commands/review-return.md`, when read, then it says to go ahead without the outside review, and note that in `progress.md`, when the tools are missing or a review errors (wording check only).
5. Given `commands/plan-goal.md`, when read, then step 5 asks for larger pieces and quotes the user verbatim.
6. Given the slowest fast review exceeds 5 minutes, when you write the skill, then the outside review applies to complexity 4-5 tasks only (not every task), and the return report says so plainly; the architect raises it with the user. Under 5 minutes, it applies to every task as in criterion 3.

## Tests first
- `test/plugin-manifest.test.ts`: review-return names the fast review, a time limit in minutes, and the skip rule; plan-goal asks for larger pieces (criteria 2, 3, 5).

## Files expected to change
- `commands/review-return.md` (step 2 only), `commands/plan-goal.md` (step 5 only), `docs/multi-manager/improvements/decisions.md` (one dated entry), `test/plugin-manifest.test.ts`.

## Out of scope
- Any change to the multi-model-ai code or its folder (it stays in Dropbox), or to `C:\Users\zak_h\.claude.json`.
- Recording reviewer findings in the roster (phase 2). Roster code of any kind.

## Live caution
Task 044 edits other steps of `commands/review-return.md` at the same time. Change step 2 only; the architect merges both.
`claim` `commands/review-return.md` before editing (if refused, wait and retry, or write your text in the return report).

## Test scope
- `node --test test/plugin-manifest.test.ts`, `npx eslint test/plugin-manifest.test.ts`. Never the full suite. Never `test/backends.test.ts`.

## Evidence required
- Test summary lines.
- The measured times (and job ids) in the return report and the decisions entry.
