# 044 — return report (round 1)

Branch: `worktree-mm-multi-manager-improvements-dev-044-outcomes`.

## What changed
- New `src/roster/quality.ts`: the `quality_events` table (made on first use, `CREATE TABLE IF NOT EXISTS`, nothing else touched), failure counting, the model rule, and the transcript cost reader.
- `src/roster/tools-health.ts`: new architect tool `record_outcome`; `restart_developer` now writes a `restarted` line, refuses a task that already failed twice, and takes `override_item`.
- `commands/review-return.md`: step 3 records `merged`, step 6 records `sent_back` and obeys `seek_guidance`, step 7 is now the two-failures rule. Each says what to do if `record_outcome` is missing (older server). `commands/tick.md`: a refused restart is obeyed, not retried.
- Tests: new `test/quality-events.test.ts`; restart cases in `test/health.test.ts`; wording test in `test/plugin-manifest.test.ts`.

## Tests run
`node --test test/quality-events.test.ts test/health.test.ts test/plugin-manifest.test.ts test/tools-monitor.test.ts`
```
ℹ tests 32
ℹ pass 32
ℹ fail 0
```
`npx eslint src/roster/quality.ts src/roster/tools-health.ts test/quality-events.test.ts test/health.test.ts test/plugin-manifest.test.ts` — no output (clean).
`npm run typecheck` — no errors.

## Acceptance criteria
1. Met — "quality_events is made lazily and is the only change to an older file" (only new table; sessions SQL unchanged; reopen changes nothing). The table is additive, so an old server never touches it.
2. Met — "a merged outcome holds the developer model, scores, round, reviewer, tokens and cost". Cost comes from that session's own transcript; a restart is a new session with its own rows.
3. Met — "a developer switched mid-task…". Rule: model that ran longest, tie to the later one.
4. Met — "a missing transcript still writes the row, empty, and says so" (`cost_note`).
5. Met — "the second failure, in any mix…" (sent_back, merged, restarted, abandoned mixes).
6. Met — health.test "restart_developer writes a restarted line; a task with two failures refuses…": refused with `seek_guidance: true`, nothing launched; an open question does not override, an answered one does.
7. Met — same test: a `restarted` line exists after each restart.
8. Met — plugin-manifest "review-return and tick call record_outcome and obey the two-failures rule"; "After round 3" is gone.

## Screenshots (opened and judged)
None. No screen change.

## Real row
Cost reader on a finished developer transcript on this PC (task 042's developer, 1.2 MB, read-only):
`{"tokens_in":2418568,"tokens_out":21029,"cost_usd":1.30125,"calls":25}`

## Decisions made
See `docs/multi-manager/improvements/decisions.md`, entry "Task 044". Main ones: `record_outcome` lives in `tools-health.ts` (`tools.ts` was claimed by another developer); model rule; task keyed by `NNN` from the developer's label or task path.

## Gaps
- A developer launched with a label that has no `NNN-` and a task text with no `tasks/NNN-` path is keyed by its label, so its failures only count against the same label. Architects should label developers `NNN-slug`.
- `record_outcome`'s tool wiring is tested through `restart_developer` and the health test helper; the tool's own reply shape (`seek_guidance`) is tested there on the second failure.
- Cost needs the developer's `claude_session_id` in the roster; if unset the row is written with cost empty and says so.
- Not run: full suite, `test/backends.test.ts` (per task).
