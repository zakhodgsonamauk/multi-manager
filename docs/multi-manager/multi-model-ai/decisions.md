# Decisions

One dated entry per decision, newest last. Never rewrite an old entry: add a new one that supersedes it.

## 2026-11-28 — Shared model-quality record agreed with goal #137

- Context: the project manager asked the multi-model-ai and quality-metrics architects to agree one shape for model quality scores.
- Decision: one `quality_events` row per model judgement or model-built task attempt (one row per consulted model in a panel, grouped by `call_id`). Fields per roster items #2382 and #2383: ts, source, project, goal_id, task, session_id, role (builder | reviewer | helper | judge), model (backend inside the name, e.g. `glm-5.3@ollama`), tool, input_ref, complexity, clarity, round, outcome (merged | sent_back | abandoned | restarted | approved | findings), tests_passed, tests_failed, findings_count, findings_confirmed, user_verdict, tokens_in, tokens_out, cost_usd, duration_ms, note, call_id. Second-opinion writes `result.json` in each job folder; the roster imports job folders (fallback: parse `result.md`). Neither side depends on the other being up.
- Alternatives: second-opinion writing to the roster database directly (rejected: couples the two repos); one row per panel call (rejected: hides which model was right).
- Who: the two architects (#871, #872), research proposal only; nothing built until the user picks.
