# 052 — return report (round 1)

Branch: `worktree-mm-multi-manager-improvements-dev-052-pane-collapse`.

## What changed
The side pane is short and calm when little runs, and Hide can be undone.
- Each project heading is a toggle (`▾`/`▸`). Folded: one line with name, spend today and "2 running, 1 goal" (or "idle"). Default: open when a project manager or architect runs, folded when idle. The choice is kept in a new pane setting `projectFold`.
- The roster's `status` answer has a new additive `hidden` field: archived projects and archived workstreams with nothing running (an archived project's own workstreams are not listed separately). The pane ends Projects with a folded "▸ Hidden (N)"; opened, each entry has [ Show ], which calls `archive_project` / `archive_workstream` with `archived: false` and refreshes. No line when nothing is hidden or the roster is older.
- Idle workstreams fold into one "▸ Idle (N): a, b, …" line per project; opened, it shows today's per-workstream lines with Hide. Goals of workstreams with a running architect show on one line; the rest fold into "▸ Other open goals (N)" with Close inside. Both folds are kept in a second pane setting `openFolds`.
- Working lists every developer plus a manager only when its state is busy or stuck; idle managers show once, under Projects.
- Every line with a button is cut with "…" to a width budget (`lineBudget`, from the pane's `bodyColumns`) and uses `wrap="truncate-end"`. Architect lines read "<workstream>: <architect> — idle, quiet 2 min, 26 processes" (process count last, cut first; the branch shows only when it differs from the workstream name or main). The "Hide project" button now sits on its own row under an opened project heading.
- The warning for missing developer detail is now one line: "Front desk's roster connection is older than the pane: restart the front desk to see developers and In review." Other "Some roster details did not load: …" notes are unchanged; when developer detail is the only missing part it replaces that line.
- Files: `src/roster/status.ts`, `src/roster/tools.ts` (status description clause), `hooks/roster-view.ts`, `hooks/register.tsx`, `types/index.d.ts` (declares `projectFold`, `openFolds`, `PaneHidden`, `PaneView.hidden`). The task 051 fresh-start code is untouched.
- Eight older pane tests were updated for the new shape (idle projects folded, new line wording, new note).

## Tests run
- `node --test test/status.test.ts` → `ℹ tests 10` / `ℹ pass 10` / `ℹ fail 0` (includes the two new tests plus the archived-project line). Also `node --test test/archive.test.ts test/server.test.ts test/plugin-manifest.test.ts` → `ℹ tests 17` / `ℹ pass 17` / `ℹ fail 0`.
- `node scripts/test-mod.ts` (the mod-test files only; headless, it opened no window) → `149 pass` / `0 fail` / `Ran 149 tests across 4 files.`
- `npx eslint hooks test/status.test.ts mod-test src/roster` → no output (clean).
- `npm run typecheck` → clean. `npm run typecheck:mod` → only the existing `AbovePrompt` / `isCollapsed` errors in `mod-test/front-desk-pane.test.tsx`; none from the files I changed. (I copied the gitignored `.claude-plugin/types` from the main folder so it could run.)
- Not run: the full suite, `test/backends.test.ts`.

## Acceptance criteria
1. Met — `mod-test/pane-collapse.test.tsx`: "a project with nothing running is one folded line; one with a running architect is open" and "…says idle…".
2. Met — "the heading toggle flips a project and a saved choice beats the default on the next refresh".
3. Met — `test/status.test.ts`: "status lists archived idle projects and workstreams under hidden" and "an archived workstream with a running architect is not hidden".
4. Met — "Hidden (2) ends the Projects section folded; opened, Show calls the archive tools with archived false".
5. Met — `pane-odd-answers.test.tsx`: "a roster answer with no hidden field draws no Hidden line and no note".
6. Met — "five idle workstreams are one folded Idle (5) line; opened, five lines with Hide buttons".
7. Met — "a goal on a running architect is one line; the other open goals fold, with Close when opened".
8. Met — `pane-items.test.ts`: "lanes: an idle project manager and an idle architect are left out of Working…" (a busy one is in both).
9. Met — "the 09:07 pane at 48 / 70 columns…": every row except the one note paragraph fits the width; no fragment rows. Renders below.
10. Met — `pane-odd-answers.test.tsx`: "developer health without developer detail gives the one new note; a current roster gives none" (and `pane-items.test.ts` "notes: …").
11. Met — text rows / screen rows (after wrapping): at 48 columns **22 / 40 before → 12 / 15 after**; at 70 columns **22 / 27 before → 12 / 14 after**. The test asserts after is shorter than before.

## Renders from the 09:07 test data (read through)
Test data: warning (developer health, no detail), a project manager and one architect both idle ("quiet 2 min, 26 processes"), 5 + 1 idle workstreams, 3 open goals. "Rows" counts a button on its text's row as one row; "screen rows" adds wrapping of any row longer than the pane. A lone button is shown as [label]. The before renders are the same data through the code at `508a915`.

Before, 48 columns:
```
(22 rows, 40 screen rows)
Some roster details did not load: developer lines (restart the roster to show In review and developers in Working).
Working (2)
  mm-multi-manager-pm (project-manager) — idle
  mm-multi-manager-improvements (architect) — idle
Nothing waiting.
Projects
Multi-Manager · spent today $41.27
  mm-multi-manager-pm (project manager) — idle, model opus
    improvements (branch main): mm-multi-manager-improvements — idle, quiet 2 min, 26 processes [Stop]
      1 developer (1 fine)
  research (branch main): no architect running [Hide]
  quality-metrics (branch main): no architect running [Hide]
  pane-status (branch main): no architect running [Hide]
  usage-efficiency (branch main): no architect running [Hide]
  main (branch main): no architect running [Hide]
  Goal #143 (improvements): Pane: collapse and show, a way back from Hide, and less clutter in the side pane · $0.50 [Close]
  Goal #101 (research): Old research goal about backup models and the comparison of their cost · $0.50 [Close]
  Goal #77 (quality-metrics): Old goal about measuring how often a first try gets merged · $0.50 [Close]
multi-model-ai · spent today $0.00
[Hide project]
  main (branch main): no architect running [Hide]
[Pause all]
```
After, 48 columns:
```
(12 rows, 15 screen rows)
Front desk's roster connection is older than the pane: restart the front desk to see developers and In review.
Nothing waiting.
Projects
[▾ Multi-Manager · spent today $41.27]
  mm-multi-manager-pm (project manager) — idle,…
    improvements: mm-multi-manager-impr… [Stop]
      1 developer (1 fine)
[  ▸ Idle (5): research, quality-metrics, pane-s…]
  Goal #143 (improvements): Pane: coll… [Close]
[  ▸ Other open goals (2)]
[▸ multi-model-ai · today $0.00 · idle]
[Pause all]
```
Before, 70 columns:
```
(22 rows, 27 screen rows)
Some roster details did not load: developer lines (restart the roster to show In review and developers in Working).
Working (2)
  mm-multi-manager-pm (project-manager) — idle
  mm-multi-manager-improvements (architect) — idle
Nothing waiting.
Projects
Multi-Manager · spent today $41.27
  mm-multi-manager-pm (project manager) — idle, model opus
    improvements (branch main): mm-multi-manager-improvements — idle, quiet 2 min, 26 processes [Stop]
      1 developer (1 fine)
  research (branch main): no architect running [Hide]
  quality-metrics (branch main): no architect running [Hide]
  pane-status (branch main): no architect running [Hide]
  usage-efficiency (branch main): no architect running [Hide]
  main (branch main): no architect running [Hide]
  Goal #143 (improvements): Pane: collapse and show, a way back from Hide, and less clutter in the side pane · $0.50 [Close]
  Goal #101 (research): Old research goal about backup models and the comparison of their cost · $0.50 [Close]
  Goal #77 (quality-metrics): Old goal about measuring how often a first try gets merged · $0.50 [Close]
multi-model-ai · spent today $0.00
[Hide project]
  main (branch main): no architect running [Hide]
[Pause all]
```
After, 70 columns:
```
(12 rows, 14 screen rows)
Front desk's roster connection is older than the pane: restart the front desk to see developers and In review.
Nothing waiting.
Projects
[▾ Multi-Manager · spent today $41.27]
  mm-multi-manager-pm (project manager) — idle, model opus
    improvements: mm-multi-manager-improvements — idle, quiet… [Stop]
      1 developer (1 fine)
[  ▸ Idle (5): research, quality-metrics, pane-status, usage-efficienc…]
  Goal #143 (improvements): Pane: collapse and show,… · $0.50 [Close]
[  ▸ Other open goals (2)]
[▸ multi-model-ai · today $0.00 · idle]
[Pause all]
```

## Decisions made
Logged in `docs/multi-manager/improvements/decisions.md` (2026-11-29, task 052 implementation): "Hide project" moved to its own row inside an opened project; branch dropped from architect lines when it equals main or the workstream name; a goal line too narrow for its spend is cut as one piece; the developer-detail note sits beside (not inside) the "Some roster details…" line when other parts are also missing; an archived project with a running project manager is not listed as hidden.

## Gaps
- Not clicked through in a live pane: no screenshot. Everything above comes from the mod test kit's text render, which lists each line and button but does not draw pixels, so "no wrap" is shown by the cut-to-budget lengths, not by a drawn image.
- The one note line (no button) can wrap as a plain paragraph at 48 columns (3 screen rows); it is a single note, not a button line.
- At 48 columns an architect name is cut ("mm-multi-manager-impr… [Stop]") to keep Stop on the row.
- `status` now also runs a per-project check for the hidden list; it is cheap, but not measured.
