# Status

Live handover for workstream `usage-efficiency`. A fresh architect resumes from this file and `progress.md`.
Updated: 2026-11-29 09:05

## Current goal
Roster goal #141: build token-saving suggestions 1, 3, 4, 5, 6 from findings.md ("Re-measure after go-live") plus goal #139 (check-ins quiet in the chat, "parked" state). State: in progress. Plan signed off 2026-11-29, item #2413 ("go").
User's words, verbatim (#2392): "go on all - except 2. I'm hesitant about tool removal, i think it would be more beneficial to gate tools behind a middleman tool service - is that possible?"
User's words, verbatim (goal #139): "we need additional requirements of the multi-manager:tick NOT showing in the chat and causing so much to scroll through"
Order agreed with improvements architect #870 (decisions.md 2026-11-29): 047 and 048 now; 049 and 050 after #870's 039 merges; 051 after 049; #870's 045 after 049.

## Goal #133 (done)
Investigate token-saving measures (research only). Findings in findings.md, section "Re-measure after go-live". Done item #2391.

## Previous goal
Roster goal #2: make Multi-Manager use less Claude usage. State: done (2026-11-24); waiting for the go-live reload, which the project manager coordinates.
Plan and testing approach signed off 2026-11-24 in item #2. The user's answer, verbatim: "go on all as recommended, except: q2 - ideally we'd wrap plugins in some sort of middle-man so they're still available, but only stuck into context when relevant. "
Findings: `findings.md` in this folder.

## In flight
- 051 Front desk fresh start: dev #887 (Sonnet, 4/4), tab mm-multi-manager-usage-efficiency-dev-051-fd-fresh-start, branch `worktree-mm-multi-manager-usage-efficiency-dev-051-fd-fresh-start`. Dispatched 2026-11-29 09:05. Send-back round 1 (09:19).

## Merged
- 049 Check-ins out of the chat, no message nudges to the front desk: `f9790c3` (2026-11-29, 2 rounds). Cause of overnight empty check-ins: sessions flapping in/out of the act-on list plus 4 dead sessions; fixed with action keys. Live look at the front desk tab still to do (after the pane reloads).
- 050 Fewer false alarms: `35b5ca2` (2026-11-29, 1 round). park_session/unpark_session are front desk / project manager tools; sessions #863-866 still to be parked by one of them once its roster server has the new tools.
- 048 Stop waking managers with short background sleeps: guard (PreToolUse hook) + waiting bullet in all four briefings (2026-11-29, 1 round). Live check of one background sleep still to do.
- 047 Standing rules printed once, in short form: `30ca7d9` (2026-11-29, 1 round). No real summary set yet (architect writes the first for Nuclear Option and shows the user).
- 026 Check-ins that cost nothing when nothing happened: `add9843` (2026-11-24, 3 rounds). The mod asks `manager_digest` in code and starts a turn only on news; no timer in the briefings.
- 029 Skills through a middle-man: `8b14024` (2026-11-24, 2 rounds). Tabs switch off other plugins and the claude.ai connectors, and `find_skill`/`load_skill` serve skills on demand. Headless runs measured the first turn at 48.4k -> 36.5k tokens, before the keep-list grew. Not yet checked in a real tab.
- 027 Fresh start for big, idle managers: `02cce66` (2026-11-24, 2 rounds). Two minor review points are carried into 026: the clean-up after a failed kill during idle stop, and the request expiry re-asking. Not yet run in a real tab.
- 028 Cheaper helper agents, Fable and nudges: `6d13b5a` (2026-11-24). It includes the front desk's refresh_due line in commands/tick.md.
- 030 Use only the C:\dev copy: `ff8a5c4` (2026-11-24). Two desktop shortcuts now point at C:\dev; a one-line warning appears when anything runs from another copy. Running sessions keep their copy until next start. A throwaway test cluster roster sits in the Dropbox copy's scratch-ignored folder (not moved).

## Queued (in order, goal #141; task files in docs/multi-manager/tasks/)
- (none; 051 in flight)

## Paused / parked
- 031 Tool connections through a middle-man: DROPPED 2026-11-29 (user's go on #2392). Would save only about 1.4k tokens per call.
- Live tests of 026 and 027 in real windows. Not possible under the user's "only if headless" (item #25): a manager needs a real terminal. To be checked from real use after go-live.

## Findings (record-only)
- Q3: the "Other active sessions" line stays as it is. The user's agreed default was to turn it off only if it could be switched off per tab, and claude-context-sync has no per-tab switch.

## Next
1. Live-check the 048 guard in a real session once tabs reload the plugin.
2. Review 051 when it returns; on merge, message #888 (mm-multi-manager-improvements), whose 052 waits on it; no more pane edits until 052 merges. Then wrap-goal.
3. After merge: write the first standing-rules short form for Nuclear Option and show it to the user; park sessions #863-866.
