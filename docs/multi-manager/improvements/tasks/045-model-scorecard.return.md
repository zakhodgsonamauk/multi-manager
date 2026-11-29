# Return: 045 model scorecard

Branch: `worktree-mm-multi-manager-improvements-dev-045-scorecard`. Developer session #886.

## What changed
- `src/roster/scorecard.ts` (new): bands (same demand cut-offs as `resolveModelTier`), per model + band aggregation, Beta posterior 90% range, digest finding rule and the "shown in the last 7 days" note (small table `scorecard_findings`, made lazily).
- `src/roster/tools-scorecard.ts` (new), registered in `tools.ts`: the `model_scorecard` tool (optional `band`). Reads only. Its one side effect: when the front desk calls it and a finding is due, it raises one **info** item ("Model scorecard: ...") so it appears in the pane's "Updates" count. An info item adds no action key, so the front desk is not woken.
- `src/roster/quality.ts`: duplicate guard (same session + project + task + outcome + round writes no second row; reply has `duplicate: true`); `isOverrideUsed`, `namesTask`; the override item id is stored on the `restarted` row in the existing `input_ref` column (`override:<id>`), so no schema change.
- `src/roster/tools-health.ts`: `restart_developer` override must be an answered question raised by the caller, naming the task, and not used before.
- Pane: `hooks/roster-view.ts` (`readModels`, `modelsLine`, `modelRow`, `buildView` takes `scorecard`), `hooks/register.tsx` (asks `model_scorecard` every 5 min, quietly: a missing or failing tool adds no note and no reconnect; collapsed "Models" line, band buttons, rows), `types/index.d.ts`.

## Definitions as built
- Tasks per cell = distinct project + task for that model; band from the task's first row for that model. Rows with no scores are left out and counted in `unscored_tasks`.
- First-round merge = first row of the task for that model is `merged`, round 1. Rate shown only from 30 tasks; below that "not enough data yet" with counts.
- Cost per merged task: sum of `cost_usd` over all rows of merged tasks / merged tasks; "(cost missing on N)".
- Digest line: only a pair with 30+ tasks each and non-overlapping ranges; widest gap wins; at most one line per 7 days (any pair), which also covers "same pair not again within 7 days".

## Tests (verbatim summary lines)
- `node --test test/model-scorecard.test.ts test/quality-events.test.ts test/health.test.ts test/server.test.ts test/front-desk-digest.test.ts test/manager-digest.test.ts` → `ℹ tests 58 / ℹ pass 58 / ℹ fail 0`
- `node --test test/model-scorecard.test.ts` (after lint fix) → `ℹ tests 10 / ℹ pass 10 / ℹ fail 0`
- `npm run test:mod` (all three mod test files, headless, no window) → ` 108 pass / 0 fail / Ran 108 tests across 3 files.`
- `npx eslint <all changed files>` → no output (clean) after fixing two number-precision errors.
- `npm run typecheck` → clean.
- `npm run typecheck:mod` → **does not pass in this temporary copy, before or after my change**: the `claude-code` types are not installed, giving 338 errors on the unchanged code and 347 with mine; I compared the error lists by kind and file: same classes only (missing `claude-code` module, JSX `h`, implicit any). Not a real signal; unverified by the type checker.

Acceptance: 1 aggregates (hand-computed example test); 2 Beta(8,4) = 0.44 to 0.86, checked against an independent exact calculation (0.4356, 0.8649); 3 low-data label test; 4 and 5 digest tests (one line, widest gap, not again in 7 days, back after 8; overlapping or thin data none); 6 pane tests (collapsed one line, expanded band table, missing tool shows nothing); 7 no-writes test (sessions, projects, workstreams, goals, model ledger, quality lines unchanged; the tool never touches model settings); 8 duplicate test; 9 override tests (not naming the task refused, reuse refused).

## Pane render (text, from the real functions with test data)
```
COLLAPSED:
▸ Models: 76 tasks recorded, 1 of 3 model and band groups have enough data
EXPANDED (middle band chosen):
▾ Models: 76 tasks recorded, 1 of 3 model and band groups have enough data
  ● middle ○ low ○ high
  Sonnet: 40 tasks · first time 90% (79%-96%) · 1.2 rounds to merge · 1 restarted · 0 abandoned · $0.73 per merged task
  Opus: 12 tasks · first time not enough data yet · 1.1 rounds to merge · 0 restarted · 0 abandoned · $2.10 per merged task (cost missing on 2)
```
With fewer than 30 tasks everywhere it reads "Models: 12 tasks recorded, not enough data yet" (pane test). I did not take a real-screen screenshot; the mod test kit rendered the buttons and rows.

## Decisions
- Digest line delivered as an info item raised by the scorecard tool when the front desk's pane calls it, rather than a new digest field: reuses the existing "Updates" lane and cannot become an action key.
- Existing test `restart_developer writes a restarted line...` had a question body "failed twice"; changed to "task login failed twice" to meet the new naming rule. Existing pane test expected exact tool-call list; added `model_scorecard`.
- `namesTask` matches whole words, number or label ("44" = "044").

## Gaps
- Typecheck of the pane code unverified (see above).
- Weekly limit is global (any finding), slightly stricter than per pair.
- Real-screen click-through not done.
