# 053 — return report (round 1)

Branch: `worktree-mm-multi-manager-improvements-dev-053-questions-panel`. Last commit: `899bdae` (plus this report).

## What changed
- `src/roster/items.ts`: `asksUserToDecide(body)` and `INFO_DECISION_WARNING` (phrase list in one constant, why-comment).
- `src/roster/tools.ts`: `raise_item` — front desk's own question/signoff replies `nudge: null`, `nudge_skipped: 'front_desk_pane'` and the new note; an info note that asks for a decision is saved and gets `warning`. `answer_item` — an item the front desk raised itself is stored verbatim, closed at once, reply `nudge: null, nudge_skipped: 'own_question'`. Tool descriptions updated.
- `hooks/roster-view.ts`: asker shown as "front desk" when the raiser's role is front-desk. `hooks/register.tsx` needed no change: its existing no-nudge path already toasts the reply's `note`, and the pane note is queued as before.
- Rule line added to all 7 files (front-desk, project-manager, architect, developer briefings; tick, pm-intake, plan-goal commands). Front-desk briefing has a new "Questions for the user" section.
- `test/briefings.test.ts`: front-desk size cap 9000 -> 9600 (logged in the cap comment).

## Tests run
- `node --test test/briefings.test.ts test/server.test.ts test/plugin-manifest.test.ts test/items.test.ts test/raise-info-nudge.test.ts` -> `ℹ tests 53 / ℹ pass 53 / ℹ fail 0`
- `node scripts/test-mod.ts` (headless; runs all 4 mod test files, the kit cannot filter) -> `150 pass / 0 fail / Ran 150 tests across 4 files.`
- `npx eslint <changed src, hooks/roster-view.ts, test files>` -> clean.
- `npm run typecheck` -> clean.
- `npm run typecheck:mod` -> FAILS, not from this change: `hooks/register.tsx(13,36): error TS2307: Cannot find module 'claude-code'` plus ~400 implicit-any errors that follow from it (the kit's types are not installed in this temporary copy). Not compared against main.

## Acceptance criteria
1. Met — `test/raise-info-nudge.test.ts` "front desk raising its own question or signoff…" (addressed to desk, nudge null, note, in `needs_action`).
2. Met — same test, both question and signoff: answer stored verbatim (spaces kept), `closed`, `own_question`.
3. Met — "an architect's answered question still nudges the architect".
4. Met — `mod-test/front-desk-pane.test.tsx` "a question the front desk raised itself…": in Needs you (1), "from front desk", no stopped toast (only the reply note), no message sent, left the lane after refresh, pane note queued ("answered item #30 (question, from front desk): "Yes, deploy."").
5. Met — 5 true / 5 false cases in `test/items.test.ts`; reply test in `raise-info-nudge.test.ts`.
6, 7. Met — new test in `test/briefings.test.ts`.

## Evidence
Pane text render (from the test, item line in Needs you):
```
Needs you (1)
#30 question from front desk · 0 min ago
```
(Only the header and item head line were captured by the test; I looked at both.)

raise_item reply for the #2434 body (as parsed in the test; item fields omitted):
```json
{"item":{"kind":"info","body":"Please show the user this draft of the standing rules and set them only if they agree."},"nudge":null,"nudge_skipped":"collected_in_digest","note":"Collected in the front desk digest; no message needed.","warning":"This note seems to ask the user to decide. A decision must be a question or signoff item: raise it as one (and close this note)."}
```

## Screenshots (opened and judged)
None; mod tests ran headless, no window opened.

## Decisions made
- Own-question detection: `raised_by === addressed_to` and that session's role is front-desk.
- Guard: "approved"/"signed off" past tense never counts; bare "approve" needs a user word in the same sentence.

## Gaps
- `typecheck:mod` red in this copy (see above); needs a check where `claude-code` types exist.
- Not logged in decisions.md separately (above are the only decisions).
