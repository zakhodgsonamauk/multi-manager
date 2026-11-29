# 052 — Pane: Collapse/Show, a way back from Hide, and less clutter

Goal #143. Branch: `worktree-mm-multi-manager-improvements-dev-052-pane-collapse`. Return report: `docs/multi-manager/improvements/tasks/052-pane-collapse-show-tidy.return.md` on that branch.

User's words, verbatim (2026-11-29 ~09:07): "can you see the current sidepanel for this front-desk window? have we addressed the clutter with our UI improvement sweep? Can we have a Collapse/Show - i just hid the nuclear option project and now i can't bring it back - but you can (please do)"

Standing rules for this task: "I prefer larger iterations rather than reviewing tiny changes". Tests headless only, for changed code only; never the full suite, never `test/backends.test.ts`. Commit by path (`git commit -- <paths>`): this folder is shared with other architects. Database changes additive only. Never close windows by title. The front desk, project manager and every team run on this plugin live from this folder.

## Goal
The front desk's side pane is still cluttered, and "Hide" is one-way: the user hid a project and had no way to bring it back. After this task the pane is short and calm when little is happening, every project can be folded to one line and opened again, and anything hidden can be shown again from the pane.

What the live pane showed at 09:07 (front desk screenshot):
1. A warning at the top: "Some roster details did not load: developer lines (restart the roster to show In review and developers in Working)".
2. Every idle workstream on its own line: "<name> (branch main): no architect running [ Hide ]" (5 lines for Multi-Manager, 1 for multi-model-ai).
3. Old goals listed with [ Close ], each wrapping over 2 lines.
4. The project manager listed twice (under Working and under Projects).
5. Long lines wrap badly ("...idle, quiet [ Stop ]" then "2 min, 26 processes" alone on the next line).

## Design (decided; see decisions.md 2026-11-29 "Task 052")
- **Collapse/Show per project.** Each project heading is a toggle (`▾`/`▸`). Folded, the project is one line: name, spend today, and a short count ("2 running, 1 goal"). Default: open when anything in it runs (project manager or architect), folded when idle. The user's choice is remembered in a pane setting (per viewer), like the existing Updates/Models toggles.
- **Hidden (N) with Show.** The roster's `status` answer gains an additive `hidden` field: `{ projects: [{ name }], workstreams: [{ project, name }] }`, listing archived projects and archived workstreams (of shown projects) that are not running anything. The pane ends the Projects section with a folded "▸ Hidden (N)" line; opened, each entry has a [ Show ] button that calls `archive_project` / `archive_workstream` with `archived: false`. Hide stays (with its confirm), now reversible. No line at all when nothing is hidden.
- **Idle workstreams folded.** Per project, all workstreams with no architect become one line: "▸ Idle (5): research, quality-metrics, pane-status, …" (cut to fit). Opened, it shows today's per-workstream lines with their Hide buttons.
- **Goals folded.** A goal whose workstream has a running architect shows as today, on one line (cut to fit, never wrapping). Every other open goal folds into "▸ Other open goals (N)"; opened, each has its [ Close ] (Done / Cancelled / Keep) as today.
- **No duplicate manager lines.** The Working lane lists developers, plus a manager (project manager or architect) only when it has a doing-now line that is not idle. Idle managers appear only under Projects, where their state and Stop button already are.
- **No bad wraps.** Every line with a button keeps text and button on one row: the text is cut with `…` to fit (`wrap="truncate-end"` or `oneLine` with the right budget), the button never drops to its own line, and no text fragment wraps under it. Architect lines put the most useful part first ("<workstream>: <architect> — idle, quiet 2 min") and move the process count to the end, where it is the first thing cut.
- **The "did not load" warning.** It appears only because the front desk's roster connection started before task 038/039 merged. Keep the check, but make it one short line that says what to do: "Front desk's roster connection is older than the pane: restart the front desk to see developers and In review." Check with a test that a current roster answer gives no note.

## Acceptance criteria
1. Given a project with nothing running, when the pane renders with no saved choice, then the project shows as one folded line with its name, spend today and counts; given a project with a running architect, then it shows open. (pane test)
2. Given a project, when its heading toggle is pressed, then it flips between folded and open and the choice survives the next refresh. (pane test)
3. Given an archived idle project and an archived idle workstream, when `status` runs, then both appear under `hidden` and the project still does not appear under `projects`; given an archived workstream whose architect is running, then it is not under `hidden` (it is still shown). (`test/status.test.ts`)
4. Given a `hidden` list with 2 entries, when the pane renders, then one folded line "▸ Hidden (2)" ends the Projects section; when opened and Show is pressed on the project, then the pane calls `archive_project` with `archived: false` for that name and refreshes. Same for a workstream with `archive_workstream`. (pane test)
5. Given an older roster answer with no `hidden` field, when the pane renders, then no Hidden line and no warning note appear. (pane test)
6. Given a project with 5 idle workstreams and 1 running, when the pane renders, then the running one has its own line and the 5 idle ones are a single folded "Idle (5)" line; opened, the 5 lines with Hide buttons appear. (pane test)
7. Given 3 open goals of which 1 belongs to a workstream with a running architect, when the pane renders, then that goal shows on one line and the other 2 are one folded "Other open goals (2)" line with Close available when opened. (pane test)
8. Given an idle project manager and an idle architect and one working developer, when the pane renders, then Working lists only the developer, and the manager and architect appear once each, under Projects. Given an architect with a non-idle doing-now line, then it appears in Working too. (`roster-view` unit test)
9. Given the test data from the 09:07 screenshot (warning, 6 idle workstreams, 3 old goals, a project manager, an architect with "idle, quiet 2 min, 26 processes"), when rendered as text at 48 and at 70 columns, then no line with a button wraps onto a second row and no row holds only a wrapped fragment. (pane text-render test at both widths; the render attached to the return report)
10. Given a roster answer that has developer health without developer detail, when the pane renders, then the single new one-line note appears; given a current roster answer, then no note appears. (pane test)
11. Given the same 09:07 test data, when rendered at 48 columns, then the whole pane is shorter than today's render of the same data (count rows, report both numbers).

## Tests first
- `test/status.test.ts`: "status lists archived idle projects and workstreams under hidden" and "an archived workstream with a running architect is not hidden" (criterion 3).
- `mod-test/front-desk-pane.test.tsx` (or a new `mod-test/pane-collapse.test.tsx`): one test per criterion 1, 2, 4, 5, 6, 7, 9, 10, 11, using test data built from the 09:07 screenshot described above.
- `mod-test/pane-items.test.ts` (pure `roster-view` helpers): criterion 8, and the fold/cut helpers you add (e.g. `idleLine`, `projectLine`).

## Files expected to change
- `src/roster/status.ts` (additive `hidden` field), its tool description if it lists the answer's fields.
- `hooks/roster-view.ts` (view model: hidden list, folding helpers, Working lane rule, note text), `hooks/register.tsx` (render, toggles, Show buttons, pane settings).
- The pane's state contract, `types/index.d.ts`: declare every new pane setting (atom) there, as task 045 did for `isModelsOpen`/`modelsBand` (commit `35a91fb`). Pane settings live beside `isDigestOpen` in `hooks/register.tsx` (around line 85).
- Note: usage-efficiency task 051 (`277a5e5`) just added fresh-start code to `register.tsx` (`maybeFreshStart`, prompt/turn tracking) and `roster-view.ts` (`decideFreshStart`, `readFreshState`, `isHumanPrompt`). Leave it untouched.
- Tests named above.
`claim` `hooks/register.tsx`, `hooks/roster-view.ts` and `src/roster/status.ts` before editing; `release` when done.

## Out of scope
- Any change to how items (Needs you, Ready to merge, Updates, Recently answered) look or behave.
- The Models section, the check-in logic, the doing-now hook, `manager_digest`.
- Deleting projects or workstreams; any non-additive database change.
- Restarting the front desk or any live session.

## Test scope
- `node --test test/status.test.ts` (plus any other node test file you touch), `npx eslint <changed files>`, `npm run typecheck`, `npm run typecheck:mod`.
- Mod tests: only the pane test files you touched, through `scripts/test-mod.ts` (see its header for single files). Confirm first it opens no window on the screen; if it would, stop and say so in the return report.
- Never the full suite. Never `test/backends.test.ts`.

## Evidence required
- Test summary lines.
- Text renders of the pane from the 09:07 test data at 48 and 70 columns, before and after, with row counts, which you looked at. If you can render an image of the pane headlessly, attach it and say you opened it.

## Details settled before dispatch (gap check, 2026-11-29)
These override any looser wording above.
1. **Pane settings.** Two new atoms beside `isDigestOpen` in `hooks/register.tsx`, declared in `types/index.d.ts` like `isModelsOpen`:
   - `projectFold`: `Record<string, boolean>` keyed by project name; `true` = folded, `false` = open; a missing key means "use the default" (folded when idle, open when anything runs). Pressing the heading writes the opposite of what is shown now. Criterion 1 tests the missing-key default; criterion 2 tests that a saved value wins over the default on the next refresh.
   - `openFolds`: `string[]` of open sub-folds, keys `idle:<project>`, `goals:<project>`, and `hidden`. All are folded by default.
2. **"Idle" and "running".** A workstream is idle when it has no architect (`architect === null`). A project is idle when it has no project manager and no architect. "Running" counts project manager plus architects.
3. **Working lane rule.** Working lists every developer (as today), plus a project manager or architect only when its state is `busy` or `stuck`. A manager whose state is `idle` or `no news` is left out of Working and appears only under Projects. A busy manager is in both places on purpose: Working is "what is happening now", Projects is the map. Criterion 8 reads that way: an idle project manager and an idle architect appear once each.
4. **Folded project line text.** `▸ <name> · today <money(spendTodayUsd)>[ of <budget>] · <R> running, <G> goal(s)`. Both numbers come from the view: R = project manager + architects, G = `project.goals.length`. A zero part is left out, and when both are zero the line says "idle". Open projects keep today's heading with `▾` in front.
5. **Idle line text.** `▸ Idle (<N>): <names joined by ", ">`, cut with `oneLine` to the width budget below. Opened (`▾`), it shows today's per-workstream lines with Hide.
6. **Width budgets.** Test widths are 48 and 70 columns, rendered through the mod test runner's text render (the same way the existing pane tests render, e.g. in `mod-test/front-desk-pane.test.tsx`). If the runner cannot set a width, render as it does and cut each line with a fixed budget of `width − 2 (indent) − button label length − 4`, computed by a pure helper in `roster-view.ts` so the 48/70 checks run against that helper. A line with a button uses `wrap="truncate-end"` on its text.
7. **Notes.** Only the developer-detail case changes text: `Front desk's roster connection is older than the pane: restart the front desk to see developers and In review.` Every other "Some roster details did not load: …" note stays exactly as it is, along with its existing tests in `mod-test/pane-odd-answers.test.tsx`. When the developer-detail note is the only missing part, it replaces the "Some roster details…" line instead of joining it.
8. **Test files.** Put the new pane tests in one new file, `mod-test/pane-collapse.test.tsx`. Criteria 5 and 10 (older or odd roster answers) go in `mod-test/pane-odd-answers.test.tsx` beside the existing ones. Pure helpers are tested in `mod-test/pane-items.test.ts`.
9. **Status tool description.** The `status` tool is registered in `src/roster/tools.ts` (around line 516). Add one clause about `hidden` to its description if that description lists the answer's fields; otherwise leave it.
10. **Hidden scope.** `hidden.projects` lists archived projects with nothing running. `hidden.workstreams` lists archived, idle workstreams of projects that are not themselves hidden. An archived project's workstreams are not listed separately: Show on the project brings it back, with its workstreams as they were. Add one test line for this in `test/status.test.ts`.
11. **Base.** Build on `main` at or after `277a5e5`, which already has 045's state-contract change (`35a91fb`) and 051.
