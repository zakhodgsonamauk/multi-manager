# 045 — Per-model scorecard: roster tool, pane view, digest line

Goal #140. Branch: `worktree-mm-multi-manager-improvements-dev-045-scorecard` (dev session #886, Sonnet, complexity 4, clarity 5). Return report: `docs/multi-manager/improvements/tasks/045-model-scorecard.return.md` on that branch.
Starts after tasks 044 (outcome lines) and 039 (doing-now line, the last pane change of goal #136) are merged.

## Goal
Turn the outcome lines from task 044 into a per-model scorecard the user can read in the pane, so model choices rest on evidence
(`docs/multi-manager/quality-metrics/findings.md` sections 4 and 6). The user's answers: pane only, plus a digest line only when one
model clearly differs; the scorecard suggests and never changes model tiers or the backup model by itself.

- **`model_scorecard` roster tool**: one row per builder model, per difficulty band (low / middle / high, using the same score bands
  that pick the tier in `src/roster/models.ts`). Columns: tasks, first-round merge rate with a range (Beta posterior, 90% interval),
  average rounds to merge, restarts, abandoned, cost per merged task. Under 30 tasks in a cell: the rate says "not enough data yet"
  (counts still shown).
- **Pane**: a collapsed "Models" section (one line when collapsed, e.g. "Models: 12 tasks recorded, not enough data yet"),
  expandable to the table, with the band switchable. Degrades quietly when the tool is missing (older roster server).
- **Digest line**: when two models in the same band each have 30+ tasks and their 90% ranges do not overlap, one line in the
  "Updates" digest from task 038, e.g. "Sonnet merged first time on 18 of 20 middle-band tasks, Opus 9 of 10, at 3x the cost".
  At most once a week, never repeated for the same finding. Since usage-efficiency's task 049 (merged, `f9790c3`) the front desk's
  check-in fingerprint is a hash of action item keys only (`action_keys`), so this line must not add an action key or wake the
  front desk; it is information only.

Recent changes in the same files (read them first): task 049 changed `hooks/register.tsx` (`runCheckIn` submits a one-line prompt;
the 15 s loop can start an early check-in for new `n<id>` keys) and `hooks/roster-view.ts` (`checkInText`, `decideTick`, `isPanelTick`).
Usage-efficiency's next task 051 edits `hooks/register.tsx` and `src/roster/tools-health.ts` after this task merges: keep your edits
to those files focused.

Definitions (decided by the architect):
- A task's rows are grouped by project + task. Each row counts for the model on that row (the developer session's model). Restarts
  and abandons count for the model of the session that was restarted or abandoned.
- First-round merge: the task's first row for that model is `merged` with round 1. Rounds to merge: the round on the `merged` row.
- Cost per merged task: sum of `cost_usd` over all rows of merged tasks for that model, divided by merged tasks; rows with no cost are
  left out of the sum and the cell shows "(cost missing on N)" when N > 0.
- A digest finding is keyed by model pair + band. It is "the same finding" while that pair in that band still qualifies; once shown it
  is not shown again for 7 days even if the numbers change. If several pairs qualify in one run, show only the one with the widest gap
  between the two rates; the others wait for a later run.

Two follow-ups from task 044's review, folded in here because they guard the user's two-failures rule (`src/roster/quality.ts`, `src/roster/tools-health.ts`):
- **No double counting.** `record_outcome` ignores a repeat of the same session + outcome + round (reply says `duplicate: true`), so an accidental second call cannot trigger a false "seek guidance".
- **An override is used once, for its own task.** `restart_developer`'s `override_item` must be an answered question raised by the caller whose text names the task number, and it is recorded on the `restarted` row; the same item id is refused for a second restart or another task.

## Acceptance criteria
1. Given outcome lines for several models and bands, when `model_scorecard` runs, then the counts, first-round merge rate, average rounds, restarts, abandoned and cost per merged task match a hand-computed example in the test.
2. Given 7 merged out of 10, when the range is computed, then it matches the Beta(8,4) 90% interval to 2 decimal places.
3. Given a cell under 30 tasks, when shown, then it says "not enough data yet" next to its counts.
4. Given two models with non-overlapping ranges at 30+ tasks each, when the digest builds, then exactly one line appears (the widest-gap pair if several qualify), and not again for the same pair + band within 7 days.
5. Given overlapping ranges or too little data, when the digest builds, then no line appears.
6. Given the pane, when the Models section is collapsed, then it is one line; expanded, then it shows the table for the chosen band; with the tool missing, then it shows nothing and no error.
7. Given any scorecard result, when it is computed, then nothing writes to model tiers, project default model or backup model settings (asserted).
8. Given `record_outcome` called twice with the same session, outcome and round, when the second call runs, then no second row is written and `seek_guidance` does not change.
9. Given an answered question that does not name the task, or one already used for a restart, when passed as `override_item`, then `restart_developer` refuses.

## Tests first
- New `test/model-scorecard.test.ts`: aggregates (1), interval (2), low-data label (3), digest rule (4, 5), no writes (7).
- `test/quality-events.test.ts` and `test/health.test.ts`: duplicate ignored (8), override rules (9).
- `mod-test/pane-items.test.ts` / `front-desk-pane.test.tsx`: Models section collapsed, expanded, missing tool (6).

## Files expected to change
- New `src/roster/scorecard.ts`; tool registration; `src/roster/quality.ts` (duplicate guard) and `src/roster/tools-health.ts` (`restart_developer` override rule); the digest builder used by the "Updates" line (from task 038); `hooks/roster-view.ts`, `hooks/register.tsx`, `types/index.d.ts`.

## Out of scope
- Reviewer precision and second-opinion import (phase 2). Compare mode. Any automatic tier change.

## Live caution
Same as 038: the pane talks to the front desk's running roster server; everything new degrades quietly. `claim` `hooks/register.tsx`,
`hooks/roster-view.ts`, `src/roster/tools-health.ts` and `src/roster/quality.ts` before editing.

## Test scope
- `node --test test/model-scorecard.test.ts` (plus the digest test file you touch), the two pane mod test files only (confirm no window opens), `npx eslint <changed files>`, `npm run typecheck`, `npm run typecheck:mod`. Never the full suite. Never `test/backends.test.ts`.

## Evidence required
- Test summary lines.
- A text render or screenshot of the pane's Models section, collapsed and expanded, with test data, which you looked at.
