# Status

Live handover for workstream `improvements`. A fresh architect resumes from this file and `progress.md`.
Updated: 2026-11-29 13:10 (resume note in progress.md)

## Current goal
Roster goal #136: build five approved suggestions from `docs/multi-manager/research/findings.md` section 2 (#1, #2, #3, #4, #6). State: done (2026-11-29).
Plan and testing approach signed off: 2026-11-29, item #2385 ("yep go").

Second goal: roster goal #140 (messaging-name fix, outcome lines + two-failures pause, scorecard, fast outside reviewer). State: done 2026-11-29 (signed off item #2410, "approve").

Third goal: roster goal #143 (pane Collapse/Show, a way back from Hide, less clutter). State: done 2026-11-29. Plan signed off 2026-11-29, item #2430 ("approve on the side pane changes").

Fourth goal: roster goal #145 (every question for the user shows in the side panel; the front desk can raise one). State: in-progress (053 merged; live panel check owed). Plan signed off 2026-11-29, item #2438 ("yes, absolutely needed").

Fifth goal: roster goal #147 (no false stuck alarms while work waits on the user). State: in-progress (054 merged; live check owed). Plan signed off 2026-11-29, item #2447 ("looks good, go").

## In flight
- none

## Merged
- 054 No stuck alarm while work waits on the user (team-wide waiting, "waiting on you: #N" panel line, one alarm per idle spell): `8c786f5` (2026-11-29, after send-back round 1). Live check owed: watch real check-ins and screenshot the panel line once the front desk's roster connection has restarted after 13:04.
- 053 Every user question in the side panel (front desk's own questions in Needs you, rule line in every briefing, info-note warning): `76c26b8` (2026-11-29, first try). Live panel check owed: the front desk's roster connection (started 09:37) still runs the old code; check once it restarts.
- 052 Pane Collapse/Show, Hidden (N) with Show, idle workstreams/goals folded, no duplicate manager lines, no wraps: `027fa2d` + follow-up `139dc32` (outside-review fixes) (2026-11-29, first try). Live check done 2026-11-29 09:55 in the real front desk pane: fold/open a project, open/close Idle, Hide then Show one workstream.
- 045 Per-model scorecard (tool, pane Models section, digest line) + no double counting + single-use restart override: `df36fa2` + state-contract fix `35a91fb` (2026-11-29).
- 046 Fast outside reviewer (3-minute limit, every task) + plan in larger pieces: `06df191` (2026-11-29). Needs the local Ollama program running; it is set to start with Windows but was not running on 2026-11-29.
- 044 Outcome record, real cost, two-failures pause: landed inside usage-efficiency's commit `eeeee26` (its commit swept up my staged squash; content checked identical to the branch) (2026-11-29).
- 039 Live doing-now line + stuck reports say what a session was last doing: `be73b51` (2026-11-29), after send-back round 1. Merged beside task 048's sleep guard as a second PreToolUse entry.
- 043 Launched tabs answer messages under their own name: `4b5a01f` (2026-11-29). Live check still owed: ListAgents on the first launch made by a roster connection started after this merge (running connections still hold the old code).
- 038 Needs-you lanes + Updates digest line: `3a5ba59` + type fix `886b2fe` (2026-11-29). The live pane shows In review only after the front desk's roster connection restarts.
- 041 Developer setup step: `7070936` (2026-11-29), after send-back round 1.
- 042 Cleanup of merged temporary copies: `f3f6e04` (2026-11-29).
- 040 Acceptance criteria + gap check: `ffdda1b` (2026-11-29).

## Queued (in order)
- none

## Paused / parked
- none

## Findings (record-only; numbers from `allocate_number` kind `finding`)
- F1 (2026-11-29) Pane goal lines start with the same boilerplate ("User's request, verbatim (typed to the front desk 2026-11...") so the cut line says nothing about the goal. A short goal title would fix it.
- F2 (2026-11-29) In the live pane, the first click on a newly drawn button sometimes does nothing and a second click works (seen 3 times in the click-through). Likely Claude Code's pane mouse handling, not this mod; unconfirmed.
- F3 (2026-11-29) Opened "Idle (N)" lines are not indented under their heading (cosmetic). Nuclear Option Test Bed shows 90 open goals (old goals never closed): data tidy for the front desk.

## Next
Both goals (#136, #140) done. Owed checks: screenshot of the live pane after the front desk restarts on its own; ListAgents name check (043) on a launch from a roster connection started after `4b5a01f`. Outside reviews need the local Ollama program running. Goal #143 done (052 merged and checked live). Goal #147: 054 merged (`8c786f5`); live check owed (needs a front desk roster connection started after 13:04). Goal #145: 053 merged (`76c26b8`). The front desk restarted at 12:54 (after the 053 merge at 12:39), so its connection has 053; the live panel check is ready but the user was in a full-screen game at 13:06, so no screen clicks then. Do it when the user is not in a game (take a screenshot first; never switch windows during a game) (raise a test question as the front desk would, screenshot Needs you, answer from the panel, confirm it leaves). Start nothing new without the user's go.
