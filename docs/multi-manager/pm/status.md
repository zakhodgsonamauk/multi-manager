# Project manager status (multi-manager)

Updated: 2026-11-29 13:05

Project manager: roster session #867, workstream `pm`. Restarted fresh by the system at 13:00 (big conversation); resume from this file and the end of progress.md.

## Architects
- #888 improvements (tab mm-multi-manager-improvements; messages by its own name now work):
  - Goal #145 (pointer #144): user questions always in the side panel. Task 053 merged (76c26b8). Left: live panel check once the front desk's roster connection restarts. Front desk asked (#2445) to message #888 "front desk restarted".
  - Goal #147 (pointer #146): no false "stuck" alarms while work waits on the user (pointer goal + child's open sign-off case that 050 missed). Task 054 merged (8c786f5). Live check waits for the front desk's next roster restart.

## Goals done today
- #132 (version, commit, token research, outside research), #133, #134, #135, #136 (038-042), #137, #138, #139 + #141 (047-051, quiet check-ins), #140 (043-046: naming fix, outcome lines, two-failures pause, outside reviewer, scorecard), #142/#143 (052 pane Collapse/Show).

## Overlaps
- Only #888 running; both its goals touch the pane/check-in code, it orders them itself.

## Next
- When #888 reports done on #145/#147: check commits are on origin/main and typecheck, close the item, mark pointer goals #144/#146 done, stop #888 if nothing is left, one-line info to the front desk.
- Later, only with the user's go: re-measure token use after a full day of real use (from 2026-11-30; scripts in conductor/usage-remeasure-2026-11-28/).
- Known gaps: start-up project check fails on lint in docs/multi-manager/backup-models/comparison/bench.js (old comparison script); outside reviewer needs local Ollama running (it was not, 09:05); front desk fresh start (051) not yet seen live.
- Rules learned: user decisions always go in a question/signoff item, never inside info. Commit by path (git commit -- <paths>) in this shared folder.
