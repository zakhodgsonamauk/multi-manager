# Status

Live handover for workstream `improvements`. A fresh architect resumes from this file and `progress.md`.
Updated: 2026-11-29 08:25

## Current goal
Roster goal #136: build five approved suggestions from `docs/multi-manager/research/findings.md` section 2 (#1, #2, #3, #4, #6). State: in-progress.
Plan and testing approach signed off: 2026-11-29, item #2385 ("yep go").

Second goal: roster goal #140 (messaging-name fix, outcome lines + two-failures pause, scorecard, fast outside reviewer). State: in-progress (signed off 2026-11-29, item #2410, "approve").

## In flight
- 039 Doing-now line: dev session #878, branch `worktree-mm-multi-manager-improvements-dev-039-doing-now`, round 2 (send-back: no sleeping hook process, no temp-file throttle).
- 044 Outcome lines + two-failures pause: dev session #882, branch `worktree-mm-multi-manager-improvements-dev-044-outcomes`, round 1.
- 046 Fast outside reviewer: dev session #883, branch `worktree-mm-multi-manager-improvements-dev-046-outside-review`, round 1.

## Merged
- 043 Launched tabs answer messages under their own name: `4b5a01f` (2026-11-29). Live check still owed: ListAgents on the first launch made by a roster connection started after this merge (running connections still hold the old code).
- 038 Needs-you lanes + Updates digest line: `3a5ba59` + type fix `886b2fe` (2026-11-29). The live pane shows In review only after the front desk's roster connection restarts.
- 041 Developer setup step: `7070936` (2026-11-29), after send-back round 1.
- 042 Cleanup of merged temporary copies: `f3f6e04` (2026-11-29).
- 040 Acceptance criteria + gap check: `ffdda1b` (2026-11-29).

## Queued (in order)
- 045 (goal #140) Per-model scorecard (tool, pane, digest line): waits for 044 and 039.

## Paused / parked
- none

## Findings (record-only; numbers from `allocate_number` kind `finding`)
- none

## Next
Review returns as they come. Goal #140 sign-off pending (#2410). After 039 merges: tell usage-efficiency #877 (its pane/stuck changes go next), then 045 after theirs.
