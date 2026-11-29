# 046 — return report (round 1)

Branch: `worktree-mm-multi-manager-improvements-dev-046-outside-review`.

## What changed
- `commands/review-return.md` step 2: start a fast outside (non-Claude) review at the same time as the Sonnet reviewer, from the architect's project folder, never block on it. Complexity 1-3: `start_featherweight_review`. Complexity 4-5 or shared files: `start_panel_review` preset `fast`. Hard limit 3 minutes; check once with `check_investigation` / `check_panel`, then `cancel_investigation` (per reviewer job id for a panel) and carry on. Findings are advice. Tools missing or error: carry on, note in `progress.md`.
- `commands/plan-goal.md` step 5: larger pieces, user quoted verbatim.
- `decisions.md`: dated entry with timings.
- `test/plugin-manifest.test.ts`: one new test.

## Measured times (glm-5.3-flash fast review, run from the project folder)
| Diff | Size | Time | Job |
|---|---|---|---|
| `0422b00` Task 022 (small) | 2 files, 28 lines | 120 s | 20261129-083328-223e |
| `c5882e8` Task 012 (medium) | 4 files, 131 lines | 111 s | 20261129-083329-3ced |
| `24123ba` Task 010 (large) | 17 files, 867 lines | 117 s | 20261129-083329-37d9 |
| Panel `fast` on medium | 3 reviewers | 169 s (glm 100 s, deepseek 169 s, gpt-oss 50 s) | panel-20261129-083330-447e |

Slowest single review is 2.0 min, under 5, so the outside review applies to every task (criterion 6 not triggered). Limit set: 3 minutes. The tool advertises "~25 s"; real diffs took about 2 min. Single reviews and the panel ran at the same time, so times may be slightly high.

First attempt failed after ~3 min with `API Error: Unable to connect to API (ECONNREFUSED)` on all six jobs: the local Ollama server was not running. I started it hidden (`ollama serve`), reran, then stopped it (no process left). If it is down when an architect uses this, the review errors and the skill says to carry on without it.

## Tests run
- `node --test test/plugin-manifest.test.ts` → `ℹ tests 10`, `ℹ pass 10`, `ℹ fail 0`
- `npx eslint test/plugin-manifest.test.ts` → no output, exit 0

## Acceptance criteria
1. Met: decisions entry lists the three diffs, sizes, times and panel time.
2. Met: review-return states 3 minutes, cancel and carry on (test "review-return starts a fast outside review…").
3. Met: complexity 1-3 single review in parallel; 4-5 or shared files `fast` panel (wording, test).
4. Met: go ahead without it and note in `progress.md` (wording, test).
5. Met: plan-goal step 5 asks for larger pieces and quotes the user (test).
6. Not triggered: slowest 2.0 min < 5 min.

## Screenshots
None (wording and docs only).

## Decisions made
Limit 3 minutes; logged in `decisions.md` (2026-11-29, Task 046).

## Gaps
- Review result quality not judged; only timing measured.
- Real behaviour in the architect's first use is unverified (wording check only).
- Merge note: task 044 edits other steps of `review-return.md`; my change is one inserted paragraph at the end of step 2.
