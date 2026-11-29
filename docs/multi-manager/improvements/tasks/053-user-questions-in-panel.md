# 053 — Every question for the user shows in the side panel

Goal #145. Branch: `worktree-mm-multi-manager-improvements-dev-053-questions-panel`. Return report: `docs/multi-manager/improvements/tasks/053-user-questions-in-panel.return.md` on that branch.

User's words, verbatim (2026-11-29 ~09:45): "yes on those standing rules. HOWEVER - that query does not show in the side panel, it should!"

Standing rules for this task: "I prefer larger iterations rather than reviewing tiny changes". Tests headless only, for changed code only; never the full suite, never `test/backends.test.ts`. Commit by path (`git commit -- <paths>`): this folder is shared with other architects. Database changes additive only. Never close windows by title. The front desk, project manager and every team run on this plugin live from this folder.

## Goal
A question waiting on the user must always show in the side panel's "Needs you" lane with a way to answer, and leave it once answered, whoever asked it. Today two things slip past the panel:
- (a) A manager put a user decision inside an `info` item (#2434: "show the user this draft and set it only if they agree"). The panel showed it as a plain update.
- (b) The front desk itself asks the user things in chat. It has never raised a roster item for those, so the panel never sees them.

## Design (decided; see decisions.md 2026-11-29 "Task 053")
1. **Front desk raises its own questions.** The front desk already has `raise_item`. With no parent, its items route to itself, so a `question` or `signoff` it raises lands in its own "Needs you" lane. Make that path work end to end:
   - `raise_item` by the front desk: reply `nudge: null`, `nudge_skipped: 'front_desk_pane'`, with a `note` saying: "Shown in your panel's Needs you. When the user answers in chat, call answer_item with their words verbatim."
   - `answer_item` on an item the front desk raised itself: record the answer as usual and reply `nudge: null`, `nudge_skipped: 'own_question'`, with a note saying the front desk already has the answer. Never a nudge to itself. The item is closed at once, because nobody else will act on it.
   - The pane: answering such an item from the panel must not show the "raiser is stopped" toast. Show the reply's `note` (or "Answer sent to the front desk."). The existing pane note ("Answered #N from the panel: …") already carries the answer into the front desk's next turn; keep it.
   - In "Needs you", an item the front desk raised shows "front desk" as who asked.
2. **Briefings and skills say it plainly.** One line, the same words in each place:
   "A decision for the user is always a `question` or `signoff` item, never inside an `info` item or a chat message alone."
   - `briefings/front-desk.md`: before asking the user anything that needs a decision (yes/no, a choice, an approval), `raise_item` kind `question` with the question and a recommended default, then ask in chat quoting "#N". When the user answers in chat, `answer_item` with their words verbatim. A relayed request from a manager to "ask the user X" becomes such a question item.
   - `briefings/project-manager.md`, `briefings/architect.md`, `briefings/developer.md` (where it raises items), and `commands/tick.md`, `commands/pm-intake.md`, `commands/plan-goal.md` wherever they describe `info` items.
3. **Guard in the roster.** When `raise_item` gets kind `info` and the body looks like it asks the user to decide, the item is still saved, but the reply gains `warning`: "This note seems to ask the user to decide. A decision must be a question or signoff item: raise it as one (and close this note)." Look-for rule: a pure helper `asksUserToDecide(body)` in `src/roster/items.ts`. True when the body has a `?` in a sentence that names the user ("user", "you"), or uses one of "ask the user", "if the user agrees", "only if they agree", "user's go", "user to decide", "approve", "sign off", "confirm with the user" (case-insensitive). Keep the list in one constant with a why-comment. False for plain reports ("done", "merged", "tests pass"). It warns only and never blocks.

## Acceptance criteria
1. Given the front desk, when it raises a `question` with no `addressed_to`, then the item is addressed to the front desk, the reply has `nudge: null` and the note from design 1, and `status` lists it under `needs_action`. (`test/items.test.ts` or the tools test that covers `raise_item`)
2. Given an open question the front desk raised, when `answer_item` is called on it, then the answer is stored verbatim, the item ends `closed`, and the reply has `nudge: null` and `nudge_skipped: 'own_question'`. (same test file)
3. Given an item raised by an architect, when it is answered, then behaviour is unchanged: answered state and a nudge to the architect. (existing tests still pass, plus one assertion)
4. Given the pane's test data with an open front-desk question, when the pane renders, then the question is in "Needs you" with an answer box, and who asked shows as "front desk". When it is answered from the panel, then no "raiser is stopped" toast appears, the pane note for the front desk is queued, and after the refresh the item has left "Needs you". (pane test)
5. Given `raise_item` kind `info` with the body of #2434 (test data: "Please show the user this draft of the standing rules and set them only if they agree."), when it is raised, then the item is saved as `info` and the reply carries the `warning`. Given "Task 052 merged, tests pass." then there is no warning. (`asksUserToDecide` unit tests: at least 4 true and 4 false cases)
6. Given each briefing and command named in design 2, when searched, then it contains the one-line rule. (a test in `test/briefings.test.ts` that checks each file for the sentence)
7. Given the front desk's briefing, when read, then it says to raise the question item before asking in chat, and to `answer_item` with the user's words verbatim when they answer in chat. (same briefing test)

## Tests first
- Roster: criteria 1-3 and 5 in the existing items/tools test files (find where `raise_item` and `answer_item` are tested; add there).
- Pane: criterion 4 in `mod-test/front-desk-pane.test.tsx` (or `mod-test/pane-items.test.ts` for pure helpers).
- Briefings: criteria 6-7 in `test/briefings.test.ts`.

## Files expected to change
- `src/roster/items.ts` (`asksUserToDecide`, closing the front desk's own answered question), `src/roster/tools.ts` (`raise_item` and `answer_item` replies; tool descriptions where they state who gets nudged).
- `hooks/register.tsx` (answer toast), `hooks/roster-view.ts` (asker shown as "front desk").
- `briefings/front-desk.md`, `briefings/project-manager.md`, `briefings/architect.md`, `briefings/developer.md`, `commands/tick.md`, `commands/pm-intake.md`, `commands/plan-goal.md`.
- Tests named above.
`claim` `hooks/register.tsx`, `hooks/roster-view.ts`, `src/roster/tools.ts` and `src/roster/items.ts` before editing; `release` when done.

## Out of scope
- Pane layout from task 052 (folds, Hidden, Working rule).
- Blocking or rejecting info items: the guard warns only.
- Changing who items route to for architects, project managers or developers.
- Any non-additive database change.

## Test scope
- `node --test` on only the test files you touch (items/tools tests, `test/briefings.test.ts`, plus `test/server.test.ts` and `test/plugin-manifest.test.ts` if a tool description changes), `npx eslint <changed files>`, `npm run typecheck`, `npm run typecheck:mod`.
- Mod tests: only the pane test files you touched, through `scripts/test-mod.ts`. Confirm first it opens no window on the screen.
- Never the full suite. Never `test/backends.test.ts`.

## Evidence required
- Test summary lines.
- A text render of the pane with an open front-desk question in "Needs you", which you looked at.
- The `raise_item` reply (JSON) for the #2434 body showing the warning.

## Gap check answers (2026-11-29, these settle anything vague above)
1. **Signoff too.** Design 1 applies to both `question` and `signoff` raised by the front desk. Criterion 2 gets a second case: an own `signoff`, answered, also ends `closed` with `nudge_skipped: 'own_question'`.
2. **Test files.** Roster criteria 1-3: `test/raise-info-nudge.test.ts` (routing and nudge replies; criterion 3's extra assertion goes here: an architect's answered question still returns a nudge naming the architect). Criterion 5: `asksUserToDecide` unit tests in `test/items.test.ts`, plus one `raise_item` reply test in `test/raise-info-nudge.test.ts`.
3. **Guard cases.** "Sentence" = text split on `.`, `!`, `?` followed by a space or end. A `?` sentence counts only if it contains the whole word "user" or "you"/"your". The bare word "approve" counts only as "approve" or "approval" next to "user"/"you" in the same sentence; "sign off" and "signoff" the same. Required cases:
   - true: "Please show the user this draft of the standing rules and set them only if they agree."; "Ask the user whether to deploy."; "Can you confirm the new limits?"; "Needs the user's go before merging."; "Does the user approve the plan?"
   - false: "Task 052 merged, tests pass."; "Done: 3 files changed, you can see the diff in the report."; "Approved plan from #2410 is now in progress."; "Why did the build fail? Logged in progress.md."; "Signed off by the user earlier (#2438); dispatching 053."
4. **Files that must hold the rule line (all of them, unconditionally):** `briefings/front-desk.md`, `briefings/project-manager.md`, `briefings/architect.md`, `briefings/developer.md`, `commands/tick.md`, `commands/pm-intake.md`, `commands/plan-goal.md`.
5. **Exact rule line** (with backticks, as it must appear in each file):
   ``A decision for the user is always a `question` or `signoff` item, never inside an `info` item or a chat message alone.``
6. **Criterion 7 exact phrases** the briefing test looks for in `briefings/front-desk.md`: "raise_item kind `question`" and "answer_item with their words verbatim".
7. **Pane criterion 4.** Use the existing fake in `mod-test/front-desk-pane.test.tsx`: `fake.roster.toasts` must not contain "stopped"/"nobody was told"; the answer_item fake returns `{nudge: null, nudge_skipped: 'own_question', note: 'Answer recorded; the front desk has it.'}` and the toast shows that note. The queued pane note is checked the way the existing "Answered #N from the panel" test checks it.
8. **Tool-description tests are mandatory:** `test/server.test.ts` and `test/plugin-manifest.test.ts` run in every case (design 1 changes the `raise_item`/`answer_item` descriptions).
9. **Who may answer a front-desk item.** Unchanged rules: any caller `answer_item` allows today may answer; the outcome is the same (stored verbatim, closed, no nudge). No new permission check.
10. **Evidence.** Paste the pane text render into the return report itself, not a separate file.
11. **No windows.** Run mod tests only through `scripts/test-mod.ts` (headless); if anything opens on screen, stop and say so in the return report.
