# Status

Live handover for workstream `improvements`. A fresh architect resumes from this file and `progress.md`.
Updated: 2026-11-29 08:25

## Current goal
Roster goal #136: build five approved suggestions from `docs/multi-manager/research/findings.md` section 2 (#1, #2, #3, #4, #6). State: done (2026-11-29).
Plan and testing approach signed off: 2026-11-29, item #2385 ("yep go").

Second goal: roster goal #140 (messaging-name fix, outcome lines + two-failures pause, scorecard, fast outside reviewer). State: in-progress (signed off 2026-11-29, item #2410, "approve").

## In flight
- 045 Model scorecard + 044 follow-ups: dev session #886, branch `worktree-mm-multi-manager-improvements-dev-045-scorecard`, round 1. Usage-efficiency's 051 waits for its merge (register.tsx, tools-health.ts).

## Merged
- 046 Fast outside reviewer (3-minute limit, every task) + plan in larger pieces: `06df191` (2026-11-29). Needs the local Ollama program running; it is set to start with Windows but was not running on 2026-11-29.
- 044 Outcome record, real cost, two-failures pause: landed inside usage-efficiency's commit `eeeee26` (its commit swept up my staged squash; content checked identical to the branch) (2026-11-29).
- 039 Live doing-now line + stuck reports say what a session was last doing: `be73b51` (2026-11-29), after send-back round 1. Merged beside task 048's sleep guard as a second PreToolUse entry.
- 043 Launched tabs answer messages under their own name: `4b5a01f` (2026-11-29). Live check still owed: ListAgents on the first launch made by a roster connection started after this merge (running connections still hold the old code).
- 038 Needs-you lanes + Updates digest line: `3a5ba59` + type fix `886b2fe` (2026-11-29). The live pane shows In review only after the front desk's roster connection restarts.
- 041 Developer setup step: `7070936` (2026-11-29), after send-back round 1.
- 042 Cleanup of merged temporary copies: `f3f6e04` (2026-11-29).
- 040 Acceptance criteria + gap check: `ffdda1b` (2026-11-29).

## Queued (in order)

## Paused / parked
- none

## Findings (record-only; numbers from `allocate_number` kind `finding`)
- none

## Next
Review returns as they come. Goal #140 sign-off pending (#2410). Usage-efficiency #877 told 039 is merged; 045 waits for their pane change (b). Goal #136 done. Owed: screenshot of the live pane once the front desk restarts; ListAgents name check (043) on a launch from a fresh roster connection.
