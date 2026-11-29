# 046 — Fast outside reviewer on returned tasks, with a hard time limit

Goal #140. Branch: `<filled in at dispatch>`. Return report: `docs/multi-manager/improvements/tasks/046-fast-outside-reviewer.return.md` on that branch.

## Goal
Give every returned task a second, non-Claude look, so blind spots shared by Claude models get caught
(`docs/multi-manager/multi-model-ai/findings.md`, option C). The user said yes, with limits, verbatim: "C - yes but it really must be
FAST if we're enforcing this on every task. I prefer larger iterations rather than reviewing tiny changes."

1. **Measure first.** Run the second-opinion fast review (`start_featherweight_review`, glm-5.3-flash) on three real, already merged
   diffs from this repo's history (small, medium, large), from the project folder, and record wall-clock time from start to result
   for each (and the panel, `start_panel_review` preset `fast`, once on the medium one). These are Ollama cloud calls: no windows,
   nothing on screen. Put the timings in `docs/multi-manager/improvements/decisions.md` as a dated entry.
2. **Set the hard time limit** from the measurements (a little above the slowest single fast review; state the number). Past the
   limit the architect cancels the job (`cancel_investigation` if it applies) and merges or sends back without it.
3. **Skill wording** in `commands/review-return.md` step 2: start the fast review at the same moment as the Sonnet reviewer, run from
   the architect's own project folder (job folders inside a developer's temporary copy vanish when it is stopped), never block on it;
   for dispatch complexity 4-5, or tasks touching shared files, a panel (preset `fast`) instead. Outside findings are advice: the
   architect judges each. If the second-opinion tools are missing or fail, carry on without them and say so in `progress.md`.
4. **Bigger pieces.** `commands/plan-goal.md` step 5: plan tasks in larger pieces rather than many tiny ones (each still one sitting
   for one developer), quoting the user's words above.

## Acceptance criteria
1. Given three merged diffs of different sizes, when reviewed by the fast reviewer, then the decisions entry lists each diff, its size (lines changed) and the measured time, plus the panel time.
2. Given the measurements, when the limit is set, then `commands/review-return.md` states it as a number of minutes and says to skip and carry on past it.
3. Given a returned task of complexity 1-3, when the skill is followed, then one fast review starts in parallel with the Sonnet reviewer; given complexity 4-5 or shared files, then a `fast` panel starts instead.
4. Given the second-opinion tools are missing or a review errors, when the skill is followed, then the review step goes ahead without it and notes that in `progress.md`.
5. Given `commands/plan-goal.md`, when read, then step 5 asks for larger pieces and quotes the user verbatim.
6. Given the slowest fast review exceeds 5 minutes, when you report, then say so plainly in the return report: the architect will raise it with the user rather than enforce a slow step on every task.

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
