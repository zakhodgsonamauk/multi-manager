# 044 — Record how every task turns out, its real cost, and pause after two failures

Goal #140. Branch: `worktree-mm-multi-manager-improvements-dev-044-outcomes` (dev session #882, Sonnet, complexity 4, clarity 4). Return report: `docs/multi-manager/improvements/tasks/044-outcome-lines-two-failures.return.md` on that branch.

## Goal
Today nothing records whether a task was merged or sent back, so no model can be scored (`docs/multi-manager/quality-metrics/findings.md`
sections 1 and 5). Add the record, read each developer's real cost from its transcript, and add the user's new rule, verbatim:
"Pause and seek guidance from the user if a task is failed twice".

1. **Outcome lines.** A `quality_events` table, created lazily with `CREATE TABLE IF NOT EXISTS` (additive; old servers never see it),
   with exactly the shared shape in findings.md section 5 (ts, source, project, goal_id, task, session_id, call_id, role, model, tool,
   input_ref, complexity, clarity, round, outcome, tests_passed, tests_failed, findings_count, findings_confirmed, user_verdict,
   tokens_in, tokens_out, cost_usd, duration_ms, note), plus `reviewed_by` (the architect's session id; findings.md section 4).
2. **A roster tool `record_outcome`** (architects): task number, developer session id, outcome (`merged` | `sent_back` | `abandoned` |
   `restarted`), round, optional test counts and note. It fills model, complexity and clarity from the developer's session (model
   rebuilt from `model_ledger` if switched mid-task), and tokens and cost from the developer's transcript (sum over the whole file,
   method of `docs/multi-manager/usage-efficiency/measure/extract.js`, prices from the same place the roster already uses, if any;
   otherwise a small price table with a dated comment). `restart_developer` records a `restarted` line by itself.
3. **Two failures pause.** A failure is a `sent_back`, `restarted` or `abandoned` line for the same project + task. When a call records
   the task's second failure, the reply says `seek_guidance: true` with a one-line instruction: stop work on this task (no third round,
   no further restart), leave the developer's tab as it is, and raise one `question` to the front desk saying what failed twice, the
   options, and a recommended default. `restart_developer` refuses to restart a task that already has two failures, with that same
   instruction (the architect can still restart after the user answers: add an `override_item` parameter that takes the answered
   question's id).
4. **Skill wording.** `commands/review-return.md`: step 3 calls `record_outcome` merged; step 6 calls it sent_back and obeys
   `seek_guidance`; step 7 (the 3-round cap) becomes the two-failures rule. `commands/tick.md` architect `restart` line: obey a refused
   restart. Keep the short numbered-step style.

## Acceptance criteria
1. Given an older roster database, when the new server opens it, then `quality_events` is created and nothing else changes; an old server keeps working against the same file.
2. Given a merged task, when `record_outcome` runs, then one row holds the developer's model, complexity, clarity, round, outcome, reviewer id, tokens and cost from the transcript of the developer session passed in (that session only). A restarted developer is a new session with its own rows; a task's total cost is the sum over its rows (the scorecard in task 045 sums them).
3. Given a developer switched from sonnet to opus mid-task, when its outcome is recorded, then the model reflects the ledger (state the rule you chose: last model, or the one that ran longest).
4. Given a missing or unreadable transcript, when recording, then the row is still written with tokens/cost empty, and the reply says so.
5. Given a task's first `sent_back`, when recorded, then `seek_guidance` is false; given its second failure (any mix of sent_back, restarted, abandoned), then `seek_guidance` is true with the instruction.
6. Given a task with two failures, when `restart_developer` is called without `override_item`, then it refuses with the instruction and launches nothing; with the id of an answered question, then it restarts.
7. Given `restart_developer` succeeds, when it returns, then a `restarted` line exists for that task.
8. Given the three skill files, when read, then they call `record_outcome` at merge and send-back, and the two-failures rule replaces the 3-round cap.

## Tests first
- New `test/quality-events.test.ts`: lazy table on an old schema (1), row contents (2), ledger model rule (3), missing transcript (4), failure counting and `seek_guidance` (5).
- `test/tools-monitor.test.ts` or the existing restart tests: refusal and override (6), restart writes a line (7).
- A transcript-cost unit test with a tiny fake transcript file (2, 4).
- `test/plugin-manifest.test.ts`: skill wording (8).

## Files expected to change
- New `src/roster/quality.ts`; `src/roster/tools.ts` (register the tool) or a new tools file; `src/roster/tools-health.ts` (`restart_developer`); `src/roster/transcript.ts` if the cost reader belongs there.
- `commands/review-return.md`, `commands/tick.md`.

## Out of scope
- The scorecard tool, pane view and digest line (task 045).
- The outside reviewer (task 046); reviewer rows and second-opinion import (phase 2).
- Any non-additive schema change, any change to model tiers.

## Live caution
Running roster servers will not have the tool until they restart; the skill wording must say "if `record_outcome` is missing (older
roster server), note the outcome in progress.md and carry on". Task 038 edits `raise_item` in `src/roster/tools.ts` at the same time:
touch only your own registration there. `claim` `src/roster/tools.ts`, `src/roster/tools-health.ts`, `commands/review-return.md`.

## Test scope
- `node --test test/quality-events.test.ts test/tools-monitor.test.ts test/plugin-manifest.test.ts` (plus any restart test file you touch), `npx eslint <changed files>`, `npm run typecheck`. Never the full suite. Never `test/backends.test.ts`.

## Evidence required
- Test summary lines.
- One real row: run `record_outcome`'s cost reader against one real finished developer transcript on this PC (read-only) and paste the tokens and cost it found.
