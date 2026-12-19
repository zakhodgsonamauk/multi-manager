# 056 — return report (round 2, after send-back round 1)

Branch: `worktree-mm-multi-manager-improvements-dev-056-screen-yes`. Last commit: `6bee19e` (the report commit follows it).

## What changed
- **Go rule.** `isYes` is now `isGo` in `src/roster/screen-grants.ts`. A clear go in everyday words opens a request. A question mark (including the full-width one), any hold word, or a first clause that does not open with a go refuses. "stop asking" is dropped before the check.
- **Hold words (send-back 3).** Added: can't, cant, cannot, won't, wont, shouldn't, isn't, hang, let, think, yet, instead, rather, first, myself, soon, tonight, hour, hours, minute, minutes, why, what, who, how.
- **24-hour window.** A request waits `REQUEST_HOURS = 24` for an answer, or until its asking session stops. Access still lasts 2 hours from the yes.
- **Stopped sessions (send-back 1).** `expireGrants` now refuses pending requests whose session is not running, at once.
- **No false "active" (send-back 2).** `resolveGrantForItem` opens access only when the pending request itself changes in that one update. A request already closed returns "the request was already closed". Earlier reasons still come first: session stopped, then ran out, then not a clear go.
- **Answer reply.** `answerItemWithScreen` in `src/roster/items.ts` returns `{ item, screen? }`; `answerItem` is a thin wrapper. `answer_item` in `src/roster/tools.ts` adds `screen` to all three returns and tells the front desk to say the result in plain words.
- **Question body.** Says "for 2 hours from your yes", names the 24-hour deadline, and drops the old "Answer yes to allow" line.
- **Front desk briefing.** One new line; the four shared screen lines are unchanged.
- **Tool description.** `src/roster/tools-screen.ts` no longer says "for 2 hours" or "answer 'yes'".
- **Pane.** `hooks/roster-view.ts` has a `screen` field on the reply type (comment now sits on its own type, send-back 4). `hooks/register.tsx` shows "Screen control on until HH:MM." or "Screen control not opened: <why>.".
- **Merge.** Main merged in (task 057 landed). The conflict was the `items.ts` import line in `src/roster/tools.ts`; both names kept (`answerItemWithScreen` and `reportsFinishedWork`).

Files touched: `src/roster/screen-grants.ts`, `src/roster/screen-request.ts`, `src/roster/items.ts`, `src/roster/tools.ts`, `src/roster/tools-screen.ts`, `hooks/register.tsx`, `hooks/roster-view.ts`, `briefings/front-desk.md`, `test/screen-grants.test.ts`, `test/briefings.test.ts`, `docs/multi-manager/improvements/decisions.md`.

Claims: `src/roster/items.ts` and `src/roster/tools.ts` claimed for this round and released at the end.

## Tests run
Command: `node --test test/screen-grants.test.ts test/screen-gate.test.ts test/briefings.test.ts test/server.test.ts test/items.test.ts test/finished-work.test.ts`
```
ℹ tests 83
ℹ pass 83
ℹ fail 0
```
Command: `npm run typecheck`
```
> multi-manager@0.1.0 typecheck
> tsc --noEmit -p tsconfig.json
```
(no errors)

Command: `npx eslint src/roster/screen-grants.ts src/roster/screen-request.ts src/roster/items.ts src/roster/tools.ts src/roster/tools-screen.ts test/screen-grants.test.ts test/briefings.test.ts hooks/roster-view.ts hooks/register.tsx`
(no output, exit 0: clean)

Command: `npm run typecheck:mod`
Not usable here. Reports 465 errors, starting with `hooks/register.tsx(13,36): error TS2307: Cannot find module 'claude-code'`. The missing module makes the rest cascade into implicit-any errors. Environment issue, not checked against a clean base.

## Acceptance criteria
1. Go list true, refuse list false: met. Tests "go rule: every clear go…" and "…every refusal…" (refuse list now also has the send-back 3 rows).
2. "Yes. Stop asking and do" at 4 h 15 min: active until 2 h after the answer. Met: "criterion 2: …".
3. "yes" at 25 h refused, reply says it ran out at HH:MM. Met: "criterion 3: …" and "a request unanswered for 24 hours…". Reply field: "through the tools: answer_item reply says whether screen control opened".
4. Session stopped, "yes", refused "the asking session has stopped". Met: "criterion 4: …". Also met before the answer, in expireGrants: "a request whose session stopped is refused by expireGrants at once".
5. "yes but wait" refused, reply "not a clear go". Met: "criterion 5: …".
6. Non-front-desk answer still refused. Met: existing "a session answering its own request…" test passes unchanged.
7. Body says "for 2 hours from your yes", names the 24-hour deadline, old line gone. Met: "criterion 7: …".
8. Front desk briefing holds the new line; four shared lines unchanged. Met: "front desk briefing: the go line…".

Send-back items:
- 1 (stopped sessions in expireGrants): met, test above.
- 2 (no false "active"): met; test "a request already closed gives no access…".
- 3 (hold words and table rows, full-width ？): met; all Go rows still pass; new Refuse rows in the table test.
- 4 (doc comment): met; each comment now sits on its own type.

## Screenshots (opened and judged)
None. No click-through of the pane done here.

## Decisions made
- A request already closed can never open access, even if the session is running (send-back 2). Logged in `docs/multi-manager/improvements/decisions.md`.
- Refused-by-expiry grants are still looked up on a late answer, so the reply always says why (logged round 1).

## Gaps
- **Pane not tested.** The pop-up code has no test. `mod-test/` was not run, and `npm run typecheck:mod` cannot run here (missing `claude-code` module). Needs a check on a machine where the mod runs.
- **Not clicked through.** No screenshot check of the front desk pane.
- **Shared screen-control copy not restarted.** Out of scope; the architect does that.
- **Other tests not run.** Only the focused command plus typecheck and lint above. No full suite, and not `test/backends.test.ts`, per the rules.
