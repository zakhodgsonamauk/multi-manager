# Multi-Manager and multi-model-ai: options for a closer relationship

Roster goal #138. Research only: nothing in the multi-model-ai repo or its local copy has been changed.
Written 2026-11-28 by the multi-model-ai architect (session #872).

User's request, verbatim: "I'd also like a closer relationship with the multi-model-ai project I also have on GitHub and this pc."

## What multi-model-ai is today

- GitHub `zakhodgsonamauk/second-opinion-mcp`, local copy `I:\Dropbox (Personal)\Projects\multi-model-ai`, branch main, clean, version 1.4.0.
- A Node tool connection (no build step, runs straight from `src/index.mjs`) registered once for the whole PC in `C:\Users\zak_h\.claude.json` as `second-opinion`, pointing at the Dropbox path. So every Claude session on this PC, Multi-Manager or not, loads it.
- It asks other models for a second view: quick one-shot reviews (`code_review`, `second_opinion`, `devil_advocate`, ...), agentic reviews that read the repo themselves (`pre_merge_review`, `adversarial_audit`, `evaluate_tests_and_implementation`), multi-model panels (`start_panel_review`, presets default/fast/max) and a one-model fast review (`start_featherweight_review`, on `glm-5.3-flash:cloud`).
- Models: Ollama cloud models by default (glm-5.3, deepseek-v4.1-flash, glm-5.3-flash, kimi-k2.7-code), GPT through a local ChatGPT proxy, and Claude through Claude Code on the user's login.
- Every background job leaves a folder in the **calling** project: `<project>/.claude/second-opinion-jobs/<job>/` with `meta.json` (tool, model, provider, start/end time, status), `progress.jsonl`, `worker.log` and `result.md` (free-text markdown that opens with a verdict line, then Blockers and Concerns). No token counts, no cost, no machine-readable verdict.
- It also holds the user's standalone backup launchers: `launch-cc-with-glm.bat`, `launch-cc-with-minimax.bat`, `launch-cc-with-gpt.bat`, `launch-chatgpt-proxy.cmd`, `launch-claude-primary.cmd`. All use relative paths or environment variables.
- Nothing in it mentions Multi-Manager.

## How Multi-Manager touches it today

- Loosely. No skill requires it. `review-return` uses a Sonnet helper agent as its reviewer; an architect once ran `pre_merge_review` by hand as an "outside review" (`docs/multi-manager/progress.md:28`).
- Multi-Manager keeps it switched on in slimmed sessions (`src/launch/command.ts:50-52`) and ignores its job folders (`.gitignore:7`).
- The roster stores which model each session ran (`sessions.model`, `model_ledger`) and spend, but nothing about how good the work was.
- The paused backup-models goal #4 (`docs/multi-manager/backup-models/`) copied backend settings (glm via Ollama, the LeaderGPU "box", Strata) into `src/backends/` as data; it does not use or name the multi-model-ai launchers. The user dropped GPT and MiniMax from that goal (item #13).

## Options

Each option: what changes for the user, rough size, risks.

### A. Move the local copy from Dropbox to `C:\dev\multi-model-ai`

- What changes: second-opinion runs from C:\dev like Multi-Manager does. Dropbox stops syncing 107 MB of `node_modules` and the constantly-written job folders, and the Dropbox file-lock problem the code already warns about (`src/jobs.mjs`) goes away. GitHub stays the backup (push after each change, as Multi-Manager does).
- Size: small. Clone or copy to `C:\dev\multi-model-ai`, `npm install`, change one path in `C:\Users\zak_h\.claude.json` (the `second-opinion` entry's argument), run its own tests headless (`npm test`). No source file needs a change: nothing hard-codes `I:\` or Dropbox.
- Risks:
  - `.claude.json` is user config, so this needs the user's go typed directly, not relayed.
  - Running sessions keep the old path until they restart; new ones pick up the new path. A wrong path means the second-opinion tools silently vanish from new sessions, so check one new session lists them.
  - Two live copies would drift (task 030's lesson). Rename the Dropbox folder to `multi-model-ai.old-dropbox` rather than deleting it, and delete later.

### B. Add multi-model-ai to the roster as its own project

- What changes: the user can give multi-model-ai goals through the front desk like any other project: architects, developers in temporary copies, sign-offs, spend tracking, standing rules.
- Size: tiny (one `add_project`: folder, a `main` workstream, approval rules).
- Depends on A: temporary copies of the project inside Dropbox would sync and lock.
- Risks: the tool runs straight from source, so **a merge to main goes live in every new Claude session on the PC**. A bad merge could break reviews everywhere. Suggested standing rule for the project: "every merge must pass `npm run check`, and a new session must list the second-opinion tools before the merge is reported done". Developers test headless only (existing rule: no model tests or windows on screen without asking).

### C. Use second-opinion inside Multi-Manager's review step

- What changes: when a developer hands work back, the architect's review gets a second, non-Claude view alongside the existing Sonnet reviewer, so blind spots shared by Claude models are more likely caught.
  - Every returned task: one fast review (`start_featherweight_review`, glm-5.3-flash), started at the same time as the Sonnet reviewer and the click-through, never blocking them.
  - Harder tasks (dispatch complexity 4-5) or anything touching shared files: a panel (`start_panel_review`, preset `fast`).
  - Optional, for plans: a `devil_advocate` pass on a goal's plan before the sign-off goes to the user, only for complexity 4-5 goals.
- Size: small to medium. Mostly wording in `commands/review-return.md` (and `plan-goal.md` for the plan check), plus a time limit and skip-on-failure rule. No roster code needed for the basic version.
- Risks:
  - Noise: outside models raise false alarms, which slow merges. The architect stays the judge; outside findings are advice only.
  - Ollama cloud down or slow: the review must go ahead without it after a time limit.
  - Spend: Ollama cloud usage, not Anthropic spend; the roster does not track it today (see D).
  - Job folders written inside a developer's temporary copy vanish when the developer is stopped; run the outside review from the architect's own folder.

### D. Shared model-quality records (agreed with the quality-metrics goal #137)

- What changes: the roster learns which models do good work, by role and task difficulty, so model choices (the complexity/clarity tiers, which outside reviewers to trust) rest on evidence.
- Agreed shape, shared with goal #137 (roster items #2382, #2383; `decisions.md` 2026-11-28): one `quality_events` row per model judgement or model-built task attempt; one row per consulted model in a panel, grouped by `call_id`. Fields: ts, source (review-return | second-opinion | compare | user), project, goal_id, task, session_id, role (builder | reviewer | helper | judge), model (backend in the name, e.g. `glm-5.3@ollama`; bare `sonnet` means Anthropic direct), tool, input_ref, complexity, clarity, round, outcome (merged | sent_back | abandoned | restarted | approved | findings), tests_passed, tests_failed, findings_count, findings_confirmed, user_verdict, tokens_in, tokens_out, cost_usd, duration_ms, note, call_id.
  - Builders score on first-round merge rate and rounds to merge, by difficulty. Reviewers score on findings confirmed / findings raised, and on confirmed problems they missed.
- multi-model-ai side: write a `result.json` beside `result.md` in each job folder (verdict, blockers and concerns with file and line, model, tokens, duration, one entry per model for panels). Small change in its job code.
- Multi-Manager side: a `quality_events` table, rows written at review-return (including `findings_confirmed` for each outside reviewer), and an import that reads job folders from each roster project's `.claude/second-opinion-jobs/` (fallback: parse `result.md` for old jobs). Medium. Neither side depends on the other being up.
- Depends on C for second-opinion data to exist in volume; the roster-only half (builders' merge rates) can start without it. Best built as one goal shared with #137 so there is one owner of the table.
- Risks: small numbers early on mean noisy scores; show counts next to every rate. Token counts for Ollama cloud may not be available from every provider.

### E. Backup launchers and the paused backup-models goal #4

- What changes if acted on: one place for "start Claude on a backup model" instead of two (multi-model-ai's `.bat` launchers and Multi-Manager's `src/backends/`).
- Recommendation: no action now. Goal #4 is paused waiting for the user's go, and its decision was to leave the user's standalone launchers alone. The user dropped GPT and MiniMax from it (item #13), which are two of multi-model-ai's three launchers. When goal #4 resumes, its architect should read the multi-model-ai launchers as the reference for the glm setup, not copy or call them.
- Size if done later: belongs to goal #4.

### Considered, not recommended

- Shipping second-opinion inside the Multi-Manager plugin instead of the PC-wide registration: it would tie a tool every session uses to Multi-Manager's release cycle, and non-Multi-Manager sessions would lose or duplicate it.
- Second-opinion writing straight into the roster database: couples the two repos; the job-folder import does the same without coupling.

## Recommendation

1. **A then B** first: small, housekeeping, and makes multi-model-ai a normal roster project. Needs the user's typed go for the `.claude.json` path change.
2. **C** next, starting with the fast single reviewer on every returned task plus a panel for complexity 4-5; plan checks optional.
3. **D** after C has run for a while, as one goal shared with quality-metrics (#137).
4. **E**: nothing now; note for goal #4.

## Questions for the user (each with a recommended default)

1. Which options go ahead? Default: A, B and C now; D later with goal #137; E left with goal #4.
2. After the move, what happens to the Dropbox copy? Default: rename to `multi-model-ai.old-dropbox`, delete once a week of normal use shows nothing missing.
3. Outside reviewer for returned tasks? Default: fast single reviewer on every task, panel only for complexity 4-5; plan checks off.

## Side finding (Multi-Manager bug, not part of this goal)

Architect tabs started under the project manager on 2026-11-28 show up for cross-session messages under the project manager's name (`mm-multi-manager-project-manager`), not their own (`mm-multi-manager-quality-metrics`, `mm-multi-manager-multi-model-ai`). So the roster's suggested nudge "to: mm-multi-manager-quality-metrics" fails with "No agent named ... is reachable", and a sender cannot tell the three apart.
