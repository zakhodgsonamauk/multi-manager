# 058 — Screen-access yes-check: a plain instruction to do the thing counts as a go

Goal #159. Built by the architect directly (one small rule change; the user's game was running, so no developer tab was launched).

User's words, verbatim (WhatsApp 12:20, 2026-12-19, relayed by the WhatsApp session, answer to front-desk question #2672): "Yes to both"

The answer that was wrongly refused on screen request #2670, verbatim: "Run the AI Vs AI again, I've been using the cold front mission, so should you."

Approved wording that must count (sign-off #2649, "approve"): "Yes.", "Yes!", "Yes, do it", "Yes. Stop asking and do", "do it", "go ahead", "do the AI Vs AI run", a thumbs-up. Still refused: "no", "not yet", "wait", "yes but wait", "yes after lunch", any question.

## Why it was refused
`isGo()` in `src/roster/screen-grants.ts` failed it twice over:
1. "Run" is not a go opener (only "do the ..." was), so an instruction starting with another verb never counts.
2. "should" is on the refuse-word list (added at the 056 merge from the outside review), so "so should you" refused the whole answer.

## Rule change (exact; needs the user's sign-off before merge)
1. Take "should" off the refuse-word list. "shouldn't" stays. ("yes, you should wait" still refuses on "wait".)
2. New go openers, first word(s) of the first clause, alone or followed by anything: `run`, `play`, `launch`, `open`, `continue`, `carry on`, `crack on`, `feel free`, `you can`, `you may`. All other checks stay: a question mark, or any refuse word anywhere, still refuses.
3. Two new refuse words for instructions that mean "don't": `safe` ("play it safe"), `else` ("run something else").

Unchanged: only the front desk can answer a screen request, only with the user's words; 24-hour request window; 2-hour access; the typed-phrase route and the shell/game gate.

## Tests (`test/screen-grants.test.ts`)
- Go rows added: "Run the AI Vs AI again, I've been using the cold front mission, so should you.", "Yes to both", "run it", "Play the cold front mission", "launch the game", "carry on", "crack on", "continue", "you can", "feel free".
- Refuse rows added: "run it later", "play it safe", "run something else", "you can't", "you can do it tomorrow", "carry on?", "should you?", "running late".
- All existing Go and Refuse rows stay green.
- Replay on a copy of the live roster with the real code: request #2670's answer opens access; "Yes to both" opens; "yes but wait" refuses.

Focused command: `node --test test/screen-grants.test.ts test/screen-gate.test.ts test/briefings.test.ts`, `npm run typecheck`, eslint on the changed files.

## Out of scope
Matching a WhatsApp message to a request (the front desk's judgement); grant lengths; the panel.

## Outcome (2026-12-19)
Sign-off #2673 answered, verbatim: "Oh fuck me it's not that complicated. If I tell you to do something, you do it". The opener list above was dropped for the wider rule in decisions.md (2026-12-19, Task 058): any instruction is a go unless it refuses. Built on main; tests and replay in progress.md.
