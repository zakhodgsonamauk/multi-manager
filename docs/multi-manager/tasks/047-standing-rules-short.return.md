# 047 — return report (round 1)

Branch: `worktree-mm-multi-manager-usage-efficiency-dev-047-rules-short`.

## What changed
Managers (architect, project manager) now get a short one-line-per-rule form of the standing rules at start-up when a fresh summary exists; otherwise the full text exactly as before. Developers get one pointer line and never the rules.
- `src/roster/db.ts`: two additive columns `standing_rules_summary`, `standing_rules_summary_for`.
- `src/roster/projects.ts`: `setProjectRules(db, name, text, summary?)`, `freshRulesSummary()`, 1,500-char limit.
- `src/roster/tools.ts`: `set_project_rules` takes optional `summary`. `list_projects` already returns whole rows, so it now carries both new fields (no new tool).
- `src/hooks/session-start.ts`: manager short form / full fallback; developer pointer line. Summary lookup is in try/catch, falling back to the full text.
- Briefings: one line each in front-desk, project-manager, architect.

Stale rule: the summary stores a fingerprint of the rules it was written for. Setting rules with no summary keeps the old summary but the fingerprint no longer matches, so the hook prints the full text. Works even if an older server writes rules.

## Tests run
- `node --test test/session-start-hook.test.ts test/projects.test.ts test/db.test.ts test/signoff-tools.test.ts` -> `ℹ tests 32 / ℹ pass 32 / ℹ fail 0`
- `node --test test/briefings.test.ts` -> `ℹ pass 17 / ℹ fail 0`
- `npm run typecheck` -> no errors
- `npx eslint <changed src and test files>` -> no output (clean)

## Acceptance criteria
1. Met: session-start-hook test, "short form" assertion (summary shown, full text absent).
2. Met: same test, no summary -> full verbatim text.
3. Met: developer line asserted exactly; no rules, no summary. Note: the task text says "rule count" in criterion 3 but its exact line has none; I followed the exact line.
4. Met: same test, new rules without summary -> full new text.
5. Met: projects.test.ts (`""` clears, clearing rules clears, 1501 chars refused with nothing stored, 1500 accepted).
6. Met: db.test.ts (old schema gains both columns; reopening is harmless; old-style query still reads).
7. Met: front desk and other-project sessions assert no "Standing user rules" text; only briefing wording changed.

## Evidence: start-up text (copy of the live roster, scratch file only)
No project named for the game exists in the live roster; I used `financial-portal` (largest rules, 1,532 chars).
- Manager before (no summary): 1,614 chars, about 404 tokens (full text).
- Manager after: 1,178 chars, about 295 tokens, but my summary there was a crude auto-cut of the first lines, not a written one, so this saving is not representative. A real hand-written summary is what gives the saving.
- Developer: 139 chars, about 35 tokens:
`Standing user rules exist for financial-portal; your task file carries the ones that apply to this task. Full verbatim text: list_projects.`
- Manager short header: `Standing user rules for financial-portal (short form; full verbatim text: list_projects):`

## Screenshots
None (no UI).

## Decisions made
Fingerprint instead of a stale flag; logged in `docs/multi-manager/usage-efficiency/decisions.md`.

## Gaps
- No real summary written for any project (out of scope).
- `list_projects` also shows the fingerprint field (harmless noise).
- Did not run the full suite or `backends.test.ts`, per scope.
