# Findings: self-tracking output quality metrics (goal #137)

The user's request, verbatim (to the front desk, 2026-11-28 ~22:35):
"I'd also like some sort of self tracking output quality metrics to evaluate model performance - please research possible ways of doing that."

This is research only. Nothing has been built. Building any of it needs the user's go.

## The short answer

Multi-Manager already records which model each developer ran on and how hard the task was. It does not record how any task turned out, so today no model can be scored.

The cheapest useful step is to record one line per task attempt when the architect reviews returned work. That line holds the model, the task's difficulty, whether the work was merged or sent back, which round it was, test counts, and the cost. A per-model scorecard can then be built from those lines.

Everything else is optional on top: reviewer accuracy, user corrections, paired "same task on two models" runs, and a repeatable benchmark for backup models.

**Recommendation:** build phase 1 below. Show the scorecard as suggestions only. Never let it change model tiers or the backup model by itself.

## 1. What is recorded today, and what is missing

| Signal | Recorded today? | Where | Usable per model? |
|---|---|---|---|
| Which model a developer ran on | Yes | `sessions.model` | Yes. It is overwritten if the model is switched mid-task; the model switch log (`model_ledger`) can rebuild it. |
| Task difficulty | Yes | `sessions.complexity`, `sessions.clarity` (the 1-5 dispatch scores) | Yes |
| Model switches, Fable use | Yes | `model_ledger` | Yes |
| Items raised (done, blocked, question) | Yes | `items`, with timestamps | Yes, through `raised_by` |
| Stuck nudges, stuck episodes, crashes | Partly | `health_nudges` (the count resets), `health_episodes`, `monitor_deaths` | Yes, but with no history of repeats |
| Developer restarts | Barely | Only a fresh session. Nothing links it back to the session it replaced. | Only by guesswork |
| Spend | Partly | `spend`, self-reported by managers at milestones | Only per manager. It is not measured per developer. |
| **Review outcome (merged or sent back)** | **No** | Only in task markdown files and git commit messages | No |
| **Send-back rounds** | **No** | Only as "Send-back round N" headings in task files | No |
| **Test results** | **No** | Pasted as text into the developer's return report | No |
| **Tokens and cost per developer session** | **No** | The roster reads the transcript tail for context size, but sums nothing. The offline scripts in `usage-efficiency/measure/` can work it out. | Not stored |
| **User corrections** | **No** | Sign-off answers are free text. Direct messages to a tab exist only in transcripts and `info` items. | No |
| Helper-agent review verdicts | No | The architect's own transcript only | No |
| Second-opinion reviews | Outside the roster | `.claude/second-opinion-jobs/<id>/` (meta.json, result.md, worker.log). The verdict is free text ("Verdict: good to merge."). | Parseable |
| Backend for backup models | No | `sessions` has no backend column | No |

Source: a survey of `src/roster/` (db.ts, models.ts, health.ts, spend.ts, model-ledger.ts, transcript.ts) and `commands/review-return.md`, `dispatch.md` and `wrap-goal.md`.

## 2. Which signals are worth having

The signals are ranked by value for the effort. "New" means the roster does not record it yet.

**Builders (developer models)**
1. **First-round merge rate** (new): the share of tasks merged with no send-back. This is the single best quality signal, and it comes free once outcomes are recorded.
2. **Rounds to merge** (new), and how many tasks were abandoned or hit the 3-round cap.
3. **Restarts and stuck episodes per task** (partly recorded): a model that stalls costs the user time even when its code is fine.
4. **Cost per merged task** (new): tokens and cost read from the session transcript, plus send-back rounds. This is the number that settles "is Opus worth it for this kind of task".
5. **Later fixes** (new, phase 3): a later task or finding that fixes this task's code. This is a cheap version of the industry "code survival" measure. Outside studies treat acceptance alone as a weak signal, because it depends heavily on the task mix.

**Reviewers (helper reviewers, second-opinion models)**
6. **Findings confirmed out of findings raised** (new, from the multi-model-ai architect): without it, a reviewer that cries wolf scores the same as a sharp one. The architect already decides which review points are real during review-return, so recording the two counts costs one line.
7. **Missed problems** (new, later): a problem found after merge that the reviewer passed.

**Architects (plans)**
8. **Sign-off answers classified as approved, changed or rejected** (new), plus direct user corrections in a tab (already logged as `info` items, but not classified). This is a quality signal for the planning model.

**Not worth it now**
- Lines of code and commit counts. They measure activity, not quality.
- An automatic LLM-as-judge score on every task. It adds cost and known biases: judges prefer their own model family, longer answers and polished style. Use it only inside compare mode (section 3, option D), with a judge from a different model family and model names hidden.

## 3. Options

**A. Outcome line at review-return (recommended, phase 1).** This adds one roster table and one tool call. When the architect merges, sends back, abandons or restarts a task, it records an outcome line. The review-return, dispatch and restart steps call it, so architects do not have to remember. Most of the value comes from this option.

**B. Cost per session from transcripts (recommended, phase 1).** The roster already knows each session's transcript file and already reads the end of it. Summing tokens per model over the whole file, using the method of `usage-efficiency/measure/extract.js`, gives real cost per developer with no self-reporting. The alternative is Claude Code's built-in telemetry export, which does emit cost, tokens, model, and edits accepted or rejected per session. It needs a collector process running, which goes against keeping the PC lean, and it adds nothing the transcripts lack.

**C. Reviewer precision and second-opinion import (phase 2, shared with goal #138).** The architect records findings raised and findings confirmed. The second-opinion tool writes a `result.json` per review job, and the roster imports the job folders.

**D. Compare mode (research suggestion #8; phase 3, opt-in).** This runs a small, random share of tasks on two models in separate copies of the project, and the architect picks the better result. It is the only way around the main statistical trap (section 4), because the architect assigns models by difficulty, so Opus always gets the hard tasks. Paired runs also need far fewer tasks to show a real difference. The cost is roughly double for those tasks.

**E. Repeatable benchmark for backup models (phase 3).** Turn the old backup-models comparison (`backup-models/comparison/bench.js`: one tiny task, 16 hidden tests, run by hand once) into a small fixed set of tasks with hidden tests. It would be re-run whenever a backup model or version changes, with results stored as outcome lines (source `bench`). It catches a backup model getting worse before it is used for real work. The old run showed why this matters: thinking-on modes produced no code at all within the token cap.

**F. Outside tracking tools (not recommended).** Langfuse, Phoenix, Helicone, promptfoo and Braintrust track API calls and evaluation runs, but none of them knows whether a task was merged or sent back, and that is the signal that matters here. A roster table is enough. Phoenix or Langfuse would only be worth revisiting if the telemetry export in B were ever turned on.

## 4. Reading the numbers honestly

- **Difficulty skews raw rates.** The model is chosen from the task's difficulty, so a raw "Opus merge rate vs Haiku merge rate" compares different work. Always show rates within difficulty bands, using the dispatch score bands that already pick the tier: low, middle, high. A logistic fit of merge against model and difficulty is a later refinement. Compare mode (D) removes the problem for the tasks it covers.
- **Small numbers mislead.** At a 70% merge rate over 30 tasks, the honest range is about plus or minus 16 points. Show each rate with its count and a range, using a simple Beta posterior (the standard way to put a range on a success rate), and label anything under about 30 tasks per model and band as "not enough data yet". Anthropic's own guidance on model evaluations (arxiv.org/abs/2411.00640) recommends error bars and paired comparisons for the same reason.
- **The grader has biases.** The architect, usually Opus, judges the developer's work, and architects differ in how strict they are. Hard signals (tests, merged or not, later fixes) come first. Record which architect reviewed each task, so strictness can be checked.
- **Elo or Bradley-Terry ratings** (the arena-style head-to-head ratings) only make sense for compare-mode pairs. Per-model success rates with ranges are the right tool for everything else.

## 5. The shared record shape (agreed with goal #138)

This was agreed with the multi-model-ai architect in roster items #2379-#2383. Both findings docs cite it ("shared with goal #138"). One **quality event** is written per model-built task attempt or per model judgement. A panel review writes one row per consulted model, sharing a `call_id`.

- **Who and where:** ts, source (`review-return` | `second-opinion` | `compare` | `user`, and `bench` on the roster side only), project, goal_id, task (NNN), session_id, call_id, role (`builder` | `reviewer` | `helper` | `judge`).
- **Which model:** model, with the backend inside the name when it is not Anthropic direct (for example `glm-5.3@ollama`; a bare `sonnet` means Anthropic direct). Also tool (for example `pre_merge_review`) and input_ref (branch, commit range or file list).
- **Task:** complexity, clarity (the dispatch scores) and round.
- **Result:** outcome (`merged` | `sent_back` | `abandoned` | `restarted` | `approved` | `findings`), tests_passed, tests_failed, findings_count, findings_confirmed (filled in by the architect at review-return), and user_verdict (verbatim).
- **Cost:** tokens_in, tokens_out, cost_usd and duration_ms.
- **Note:** one line.

Storage: the roster owns a `quality_events` table and writes its own events directly. The second-opinion tool writes `result.json` in each job folder and never touches the roster. The roster imports job folders, falling back to parsing `result.md` for old jobs. Neither side depends on the other being up.

## 6. How the scores would be shown

- **A "Models" view in the pane**, with one row per model. Columns: tasks, first-round merge rate (with its range), average rounds, restarts, cost per merged task, and reviewer precision where relevant. A difficulty filter switches between low, middle and high bands. Cells with too little data say so.
- **A roster tool** (`model_scorecard`) that returns the same table, so managers and the front desk can quote it.
- **A short line in the front desk digest** when a real difference shows up with enough data. For example: "Sonnet merged first time on 18 of 20 middle-band tasks, Opus on 9 of 10, at 3x the cost". It appears at most weekly and is not repeated.

## 7. How the scores would be used

- **Tuning model tiers.** The tier rule sits in `src/roster/models.ts`. A difficulty score of 2-3 gives Haiku, 4-7 Sonnet and 8-10 Opus. The scorecard would suggest moving a boundary. For example: "Haiku merges first time on 95% of band 2-3, so try band 4 on Haiku". The user approves any change. Nothing moves automatically.
- **Picking a backup model.** Rank the backup models on the benchmark (option E) plus real outcomes. Suggest a switch when the current one falls behind, and the user decides.
- **Picking reviewers.** Reviewer precision shows which second-opinion model is worth its cost for which kind of review.
- **Spotting a bad patch.** A sudden fall in one model's merge rate, after a model update or a new backend version, gets flagged.

## 8. Phased recommendation

1. **Phase 1 (small):** add the `quality_events` table and an outcome call at review-return, restart and abandon. Read cost per developer session from transcripts. Add the `model_scorecard` tool and the pane view. Test it with unit tests on the scoring and ranges, plus a click-through of the pane view.
2. **Phase 2:** record reviewer findings raised and confirmed, import second-opinion job folders (with goal #138), and classify sign-off answers as approved, changed or rejected.
3. **Phase 3 (opt-in, costs extra model use):** compare mode on a random share of high-band tasks, the repeatable backup-model benchmark, and the later-fix tracking.

## 9. Questions for the user (each with a recommended default)

1. **Should the scorecard ever change model tiers or the backup model by itself?** Recommended: no. It suggests, and the user approves each change.
2. **Compare mode costs double on the tasks it covers. Should it be turned on?** Recommended: not yet. Decide after phase 1 has about a month of data.
3. **Should the front desk get the digest line, or should the scorecard live only in the pane?** Recommended: pane only, plus a digest line only when a clear difference appears.

## Sources

- Roster code survey: `src/roster/db.ts`, `models.ts`, `health.ts`, `spend.ts`, `model-ledger.ts`, `transcript.ts`, `activity.ts`; `commands/review-return.md`; `templates/architect/return.md` and `task.md`.
- Linked docs: `docs/multi-manager/backup-models/` (the GLM, box and Strata comparison), `docs/multi-manager/research/findings.md` (suggestions #8 compare mode and #10 activity log), `docs/multi-manager/usage-efficiency/findings.md` (cost per model from 125,661 model calls) and `docs/multi-manager/pm/progress.md` (the improvements goal's planned "doing now" event stream, which the activity log could share).
- Outside sources:
  - Claude Code telemetry export: https://code.claude.com/docs/en/monitoring-usage
  - Anthropic, statistics for model evaluations: https://arxiv.org/abs/2411.00640
  - LLM-as-judge biases (Zheng et al.): https://arxiv.org/abs/2306.05685
  - LMSYS on Bradley-Terry ratings: https://lmsys.org/blog/2023-12-07-leaderboard
  - Acceptance rates vary by task type: https://arxiv.org/html/2602.08915
  - Survival of agent-written code: https://arxiv.org/html/2601.16809
  - GitHub Copilot metrics: https://docs.github.com/en/copilot/reference/copilot-usage-metrics/copilot-usage-metrics
  - Tool roundup: https://arize.com/resources/langfuse-alternatives/
- Not verified:
  - The research helper read the telemetry docs and the Anthropic paper directly; the other outside claims come from search summaries.
  - The sample-size figures are the helper's own arithmetic.
