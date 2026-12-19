# 057 return — wake the front desk on finished work

Branch: `worktree-mm-multi-manager-improvements-dev-057-wake-done`

## What changed
- `src/roster/items.ts`: new pure `reportsFinishedWork(body)` (first line, 160 chars, clause rule from the gap-check answers) and `wakesFrontDesk(kind, body)` (done, or info that reports finished work).
- `src/roster/tools-health.ts`: `front_desk_digest` adds an `n<id>` key and `wakes: true` (only when true) for those items; `category` unchanged (info). Tool description and comment updated.
- `src/roster/tools.ts`: `raise_item` of an info item to the front desk that reports finished work replies `note: 'Finished work: the front desk is woken and tells the user.'`. Other info items keep the old note. Stale comment kept accurate.
- `hooks/roster-view.ts`: new exported `earlyPeekDecision`; `readDigest` keeps `wakes`; `checkInText` reads a woken info item as "#N report" (done items read "done report"); `KIND_WORDS` unchanged; decideTick comment updated.
- `hooks/register.tsx`: `runCheckIn` calls `earlyPeekDecision` (same behaviour, now testable).
- `briefings/architect.md`, `briefings/project-manager.md`: the one line from gap-check answer 5. Length checks pass (architect 8880, PM 6564 chars).
- Tests: new `test/finished-work.test.ts` (criteria 1 and 5), digest tests (criteria 2-4) in `test/front-desk-digest.test.ts`, raise note (criterion 6) in `test/raise-info-nudge.test.ts`, briefing line (criterion 7) in `test/briefings.test.ts`. Old "done never wakes" tests changed to plain progress notes (digest test and `mod-test/front-desk-pane.test.tsx`, renamed "progress notes...").

## Tests run
Command: `node --test test/finished-work.test.ts test/front-desk-digest.test.ts test/items.test.ts test/briefings.test.ts test/raise-info-nudge.test.ts test/server.test.ts`
Output lines: `ℹ tests 65` / `ℹ pass 65` / `ℹ fail 0`
Tests were written first; `finished-work.test.ts` failed before the code.
`npx eslint` on all changed source and test files: exit 0.
`npm run typecheck`: reports errors in `hooks/roster-view.ts` (TS2834 on the import at line 4, and 8 implicit-any TS7006 that follow from it). Line 4 is untouched by me, so these look pre-existing; I did not confirm on a clean main.

## Gaps
- Criterion 5 ran as a node test calling `decideTick`, `earlyPeekDecision` and `checkInText` directly. `mod-test/front-desk-pane.test.tsx` was edited (renamed, progress-note items) but NOT run (pane tests may open windows; not run headless here). Architect: run it if you want it proven.
- No new done-wakes pane test was added to `mod-test/`.
- Claims on `src/roster/items.ts` and `src/roster/tools.ts` released after commit.
