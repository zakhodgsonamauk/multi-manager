# Decisions

One dated entry per decision, newest last. Never rewrite an old entry: add a new one that supersedes it.

## 2026-11-28 — Shared quality-event shape with goal #138

- Context: the project manager asked the quality-metrics and multi-model-ai architects to agree one common shape for model quality scores.
- Decision: one `quality_events` row per model-built task attempt or model judgement (shape in findings.md section 5). Backend folded into the model name; second-opinion writes `result.json` per job and the roster imports job folders; one row per panel model sharing `call_id`.
- Alternatives: a JSONL log written by second-opinion (dropped in favour of per-job result.json, which needs no tailing); a separate provider column (dropped, the model string carries it).
- Who: the two architects, roster items #2379-#2383.

## 2026-11-28 — Recommend roster table over outside tracking tools and telemetry export

- Context: Langfuse/Phoenix/Helicone and Claude Code's telemetry export were weighed.
- Decision: recommend a roster table plus cost read from transcripts.
- Alternatives: outside tools do not know merge or send-back outcomes; the telemetry export needs a collector process running (against keeping the PC lean) and adds nothing the transcripts lack.
- Who: the architect.
