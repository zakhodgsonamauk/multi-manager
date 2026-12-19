# Status

Live handover for workstream `improvements`. A fresh architect resumes from this file and `progress.md`.
Updated: 2026-12-19 16:56

## Current goal
Roster goal #136: build five approved suggestions from `docs/multi-manager/research/findings.md` section 2 (#1, #2, #3, #4, #6). State: done (2026-11-29).
Plan and testing approach signed off: 2026-11-29, item #2385 ("yep go").

Second goal: roster goal #140 (messaging-name fix, outcome lines + two-failures pause, scorecard, fast outside reviewer). State: done 2026-11-29 (signed off item #2410, "approve").

Third goal: roster goal #143 (pane Collapse/Show, a way back from Hide, less clutter). State: done 2026-11-29. Plan signed off 2026-11-29, item #2430 ("approve on the side pane changes").

Fourth goal: roster goal #145 (every question for the user shows in the side panel; the front desk can raise one). State: done 2026-11-29 (053 merged; live panel check passed 13:18). Plan signed off 2026-11-29, item #2438 ("yes, absolutely needed").

Fifth goal: roster goal #147 (no false stuck alarms while work waits on the user). State: done 2026-11-29 (054 merged; no-alarm logic checked on a copy of the live roster 13:31; panel line not seen live, user in a game). Plan signed off 2026-11-29, item #2447 ("looks good, go").

Sixth goal: roster goal #149 (screen control for any session, only with the user's yes). State: in-progress (built, installed; live panel check owed). Plan signed off 2026-12-18, item #2508 ("approve").

Seventh goal: roster goal #156 (screen-access yes-check accepts a clear go; requests wait 24 h). State: done 2026-12-19 (056 merged `2c0c64c`; replay on a roster copy passed). Plan signed off 2026-12-19, item #2649 ("approve").

Eighth goal: roster goal #157 (wake the front desk on done/finished-work reports). State: done 2026-12-19 (057 merged `e82d069` + `c73d922`; checked on the 28 real reports since last night). Plan signed off 2026-12-19, item #2653 ("approve").

Ninth goal: roster goal #159 (screen yes-check takes a plain instruction, e.g. "Run the AI Vs AI again..."). State: done 2026-12-19. Sign-off #2673 answered: "Oh fuck me it's not that complicated. If I tell you to do something, you do it". Task 058, built by the architect.

Tenth goal: roster goal #169 (a fresh restart of a manager sometimes stalls). State: done 2026-12-19 (059 merged `f331ba6`). Plan signed off 2026-12-19, item #2739 ("go"). Task 059.

## In flight
- none

## Merged
- 059 A fresh restart never stalls: `f331ba6` (2026-12-19, after send-back round 1: idle record while waiting, 30-minute cap, monitor-failure test). Open items no longer block a restart once the note is written; a waiting manager is left alone; a restart late by 10 minutes shows in the front desk digest with the reason. Live only for roster connections and monitor started after the merge.
- 058 Screen yes-check takes any instruction from the user unless it refuses (no, wait, condition, question, busy, "I'll do it"): built on main 2026-12-19. Replay of #2670's real answer on a roster snapshot opened access. Live only after the front desk reconnects its roster connection.
- 056 Screen-access check accepts a clear go; requests wait 24 hours; answer reply says if access opened: `2c0c64c` (2026-12-19, after send-back round 1; architect added condition words from the outside review). Replayed last night's answers on a roster copy: all four go wordings open, "yes but wait" and the complaint refuse, a 25-hour-late yes refuses.
- 057 Wake the front desk on done reports and finished-work notes: `e82d069` + `c73d922` (2026-12-19, first try; architect moved one test out of test/ to fix the typecheck; added saved/packaged/confirmed/built after checking the 28 real reports since last night: 13 wake, incl. #2652).
- 055 Screen control for any session, only with the user's yes: `5c97816` (2026-12-18, after send-back round 1: self-grant through answer_item, hook crash, phrase route in MM sessions, stop pid check). Installed for real 10:32 (backups `*.bak-20261218-103248`), shared copy running on 127.0.0.1:8766 (21 tools with key, refused without). Real hook checks passed. End-to-end yes-in-panel check and panel line wait on the front desk's roster connection restarting (all were started before 10:32).
- 054 No stuck alarm while work waits on the user (team-wide waiting, "waiting on you: #N" panel line, one alarm per idle spell): `8c786f5` (2026-11-29, after send-back round 1). Checked 13:31 on a copy of the live roster with the real health code: waiting means no alarm, the control raises one, repeats raise no second alarm, a new question closes the open alarm. The "waiting on you: #N" panel line was not seen live (user in a game).
- 053 Every user question in the side panel (front desk's own questions in Needs you, rule line in every briefing, info-note warning): `76c26b8` (2026-11-29, first try). Live panel check passed 2026-11-29 13:18: a front-desk test question (#2452) showed in Needs you, was answered from the panel, left the panel and closed in the roster.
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
Goals #156 and #157 done. Both take effect in roster connections started after 09:36 2026-12-19 (front desk: answers and wake; each asking session: 24-hour window).
All five goals (#136, #140, #143, #145, #147) done. Optional, when the user is not in a game: screenshot the panel while a real sign-off or question from a manager is open, to see the "waiting on you: #N" line live. Other owed check: ListAgents name check (043) on a launch from a roster connection started after `4b5a01f`. Outside reviews need the local Ollama program running. Never switch windows or click while the user is in a game unless they said to test. Start nothing new without the user's go.
