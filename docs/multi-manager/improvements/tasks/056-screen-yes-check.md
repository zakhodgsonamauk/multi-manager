# 056 — Screen-access yes-check: accept a clear go, stop stranding late yeses

Goal #156. Branch: `worktree-mm-multi-manager-improvements-dev-056-screen-yes`. Return report: `docs/multi-manager/improvements/tasks/056-screen-yes-check.return.md` on that branch.

User's words, verbatim (WhatsApp 08:35, 2026-12-19, answer to #2644): "Why do you need me to type yes. I'm fucking telling you here"

His go words that were refused or wasted overnight, verbatim: "Yes. Stop asking and do" (on #2638), "Yes" (on #2643, after its window had run out), "Do the AI Vs AI run" (WhatsApp, not counted at all). Request #2646 then ran out unanswered.

Standing rules for this task: "I prefer larger iterations rather than reviewing tiny changes". Tests headless only, for changed code only; never the full suite, never `test/backends.test.ts`. Commit by path (`git commit -- <paths>`): this folder is shared with other architects. Database changes additive only (none expected here). Never put a test question, test window or prompt on the user's screen. The front desk, project manager and every team run on this plugin live from this folder. Do NOT touch the user's real Claude config or the installed screen-control copy.

## Goal
The screen-control gate (task 055) opens only on the user's own words, passed on verbatim by the front desk. Keep that. Change two things:
1. **What counts as a go.** Today `isYes()` in `src/roster/screen-grants.ts` takes only a whole-answer yes word or "yes" as the first word, so "Yes. Stop asking and do" fails. A clear go in everyday words must count; anything negative, conditional or questioning must still refuse.
2. **How long a request waits for an answer.** Today a request waits 2 hours, then a late yes is silently refused and the session has to ask again. A request now waits **24 hours** for an answer (or until the asking session stops). Access still lasts **2 hours from the yes**.
3. **Say what happened.** When the front desk answers a screen request, the `answer_item` reply says plainly whether access opened, so the front desk can tell the user at once instead of the session finding out later.

## Design (decided; see improvements/decisions.md 2026-12-19 "Task 056")
1. **The go rule** (rename `isYes` to `isGo`; keep `isYes` as an alias only if something else imports it — today only `items.ts` path and the test do). Steps:
   - Normalise: trim, lower-case, curly quotes and apostrophes to straight, collapse whitespace.
   - Refuse if the answer contains `?` anywhere.
   - Remove the phrase "stop asking" (it is impatience, not a refusal), then refuse if any word is a hold or no word: `no, nope, nah, not, don't, dont, never, wait, hold, later, stop, cancel, deny, denied, refuse, refused, but, until, after, unless, tomorrow`.
   - Accept if the first clause (text up to the first `.`, `,`, `!`, `;` or `:`) starts with a go opener, whole words only: `yes, y, yep, yeah, yup, ok, okay, sure, approve, approved, allow, allowed, do it, do that, do this, do the <anything>, go, go ahead, go on, go for it, start, start it, proceed, please do, please go ahead`. "go" and "start" count only as the whole clause or followed by "ahead", "on", "for it", "now", "it", "the <anything>". Anything else refuses.
   - Thumbs-up emoji alone (`👍`) counts as a go.
2. **The table** (all must hold, in `test/screen-grants.test.ts`; replaces the old 055 table):
   - Go: `yes`, `Yes.`, `Yes!`, `YES!!`, `y`, `ok`, `okay`, `yes please`, `Yes, do it`, `Yes. Stop asking and do`, `yep`, `yeah`, `sure`, `go`, `go ahead`, `Go on.`, `do it`, `Do it now`, `do the run`, `Do the AI Vs AI run`, `approve`, `approved`, `allow`, `start it`, `please do`, `👍`.
   - Refuse: `no`, `No.`, `not yet`, `not now`, `nope`, `yes but wait`, `yes, but not now`, `yes after lunch`, `wait`, `hold on`, `later`, `stop`, `don't`, `do not start`, `yes?`, `do it?`, `Why do you need me to type yes. I'm fucking telling you here`, `maybe`, `` (empty), `yesterday`, `yes-man`, `approval`, `go away`, `do you want me to`, `okay but no`, `y es`.
3. **Request window 24 hours.** `createPending` sets the pending row's `expires_at` to created + 24 h (new constant `REQUEST_HOURS = 24`; `GRANT_HOURS = 2` unchanged). A pending request whose session is no longer running is refused by `expireGrants` too. The question body changes to: "<name> (<place>) asks to use screen control (mouse, keyboard, screenshots) for 2 hours from your yes. Reason: <reason>.[ This includes starting or playing a game.] Answer by HH:MM tomorrow|today (24 hours). A clear yes or go allows; no, wait, a condition or a question refuses." (Pick exact wording close to this; test it.)
4. **Answer reply.** `answer_item` on a screen request adds a `screen` field: `{ state: 'active', until: 'HH:MM' }`, or `{ state: 'refused', why: 'not a clear go' | 'the request ran out at HH:MM' | 'the asking session has stopped' }`. Add one line to the `answer_item` tool description: on a screen request, tell the user the `screen` result in plain words.
5. **Front desk briefing, one line** (`briefings/front-desk.md`, near the existing screen line): "When the user's words are a clear go for an open screen-control request (from the panel, chat or WhatsApp, with or without the word yes), answer that request with `answer_item` using their words verbatim; never ask them to retype yes. Never answer one without the user's words." Keep the existing shared screen line in all four briefings unchanged.
6. **Unchanged:** only the front desk can answer a screen request; a grant opens only on a front-desk answer; the typed-phrase route and the shell/game gate are untouched.

## Acceptance criteria
1. Given every answer in the Go list, `isGo` is true; every answer in the Refuse list, false. (`test/screen-grants.test.ts`)
2. Given a request at T0 answered "Yes. Stop asking and do" by the front desk at T0 + 4 h 15 min, then the grant is active until 2 hours after the answer and the gate allows. (`test/screen-grants.test.ts`)
3. Given a request at T0 answered "yes" at T0 + 25 h, then the grant is refused and the reply's `screen` says the request ran out at HH:MM. (`test/screen-grants.test.ts` for the state, `test/server.test.ts` or the existing tool test for the reply field)
4. Given a request whose session has stopped, answered "yes", then refused with "the asking session has stopped". (`test/screen-grants.test.ts`)
5. Given a request answered "yes but wait" by the front desk, then refused and the reply's `screen` says "not a clear go". (same files)
6. Given a non-front-desk answer, the tool still refuses as today (existing test stays green).
7. Given the new question body, then it says "for 2 hours from your yes" and names the 24-hour answer deadline; the old "Answer yes to allow, anything else refuses." is gone. (`test/screen-grants.test.ts`)
8. Given the front desk briefing, then it holds the new line from design 5; the four shared screen lines are unchanged. (`test/briefings.test.ts`)

## Tests first
Write criteria 1-5, 7 and 8 as failing tests first, then the code.

## Files expected to change
`src/roster/screen-grants.ts`, `src/roster/screen-request.ts`, `src/roster/items.ts` (only if the resolve result has to come back out), `src/roster/tools.ts` (answer_item reply + description), `briefings/front-desk.md`, `test/screen-grants.test.ts`, `test/briefings.test.ts`, and `test/server.test.ts` only if the tool-description check needs it. `claim` `src/roster/items.ts` and `src/roster/tools.ts` before editing; `release` when done.

## Focused test command
`node --test test/screen-grants.test.ts test/screen-gate.test.ts test/briefings.test.ts test/server.test.ts test/items.test.ts` plus `npm run typecheck` and eslint on the changed files.

## Out of scope
- Guessing a yes from anything but the user's words; the front desk matching a message to a request is its judgement, not code.
- Changing grant length (2 h), the typed phrase, the shell/game gate, the panel, the installer.
- Restarting the shared screen-control copy (the architect does that).

## Gap check answers (2026-12-19, architect; these override the text above where they differ)
1. **Words** are split on whitespace only after stripping the clause punctuation, so `yes-man` and `approval` are single words that match no opener. `y` counts only as the whole first clause (`y`, `Y.`), never followed by more words (`y es` refuses).
2. **Hold list** also holds `maybe, if, once, when, provided, only, except`. Add to the Refuse table: `yes maybe`, `ok, once the build passes`, `yes if it's quick`.
3. **Reason order** for a refusal: the asking session has stopped (check its `sessions.state` directly in the resolve step; `expireGrants` is not called on the answer path), then the request ran out, then not a clear go.
4. **Getting the result out:** `resolveGrantForItem` returns the screen result (or undefined when the item is no screen request). Add `answerItemWithScreen(db, id, answer, now, answeredBy)` returning `{ item, screen? }`; `answerItem` stays as a thin wrapper returning the item, so existing callers and tests are untouched. `answer_item` in `src/roster/tools.ts` adds `screen` to all three returns (own-question early return, duplicate branch, normal branch) when present.
5. **Clock:** test criteria 2-5 through `answerItemWithScreen` with an injected time; the tool test only checks the field is passed through (real clock, fresh request, "yes" → active; "no" → not a clear go).
6. **Briefing length:** `test/briefings.test.ts` keeps the front desk briefing under 9,900 characters and it is at ~9,640. Use this shorter line, do not raise the bound: "Screen requests: pass the user's clear go (panel, chat or WhatsApp, any wording) to `answer_item` verbatim; never ask them to retype yes, never answer one without their words."
7. **Also change:** `src/roster/tools-screen.ts` tool description (no "for 2 hours"/"answer 'yes'" wording; say: asks the user, request waits 24 hours, a clear go opens it for 2 hours). The panel's answer path (`hooks/register.tsx` around line 320, type `RosterAnswerReply` in `hooks/roster-view.ts` around line 79): optional `screen` field; when present the pop-up message says "Screen control on until HH:MM." or "Screen control not opened: <why>." One pane test in `mod-test/` if the pane tests run (Claude Code's mod switch may be off: then say so in the return report and show the view function result instead). Check `test/screen-gate.test.ts` for any old body/expiry text.
8. **Old test lines** in `test/screen-grants.test.ts` (old yes table with `yeah` as no, old body regexes, `until HH:MM`, "unanswered after 2 hours"): update to the new rule, body and 24 hours. The body's deadline uses local time like `HH_MM`; "today"/"tomorrow" is decided in local time, and the test computes it the same way.

## Send-back round 1 (2026-12-19)
First pull in the latest main (`git merge main` on your branch): task 057 landed and conflicts with you only on the `./items.ts` import line in `src/roster/tools.ts` (keep both: `answerItemWithScreen` and `reportsFinishedWork`). Then:
1. **`expireGrants` does not refuse requests of stopped sessions** (`src/roster/screen-grants.ts` ~94-98; design 3). Add: pending grants whose `roster_session_id` belongs to a session whose state is not `running` become `refused`. Test: request, stop the session, `expireGrants`, the grant is `refused`.
2. **`resolveGrantForItem` can report access opened when nothing opened** (~168-182). It now also reads `refused` grants; a refused grant whose session is running and whose time has not run out reaches the active branch, the `UPDATE ... AND state = 'pending'` changes no row, yet it returns `{ state: 'active' }`. The front desk would tell the user access is open when it is not. Fix: take the active path only when the grant is `pending` AND the update changed exactly one row; otherwise return `refused` with why `'the request was already closed'`. Test that case.
3. **Everyday refusals that still pass** (the gate must fail safe). Add to the hold words: `can't`, `cant`, `cannot`, `won't`, `wont`, `shouldn't`, `isn't`, `hang`, `let`, `think`, `yet`, `instead`, `rather`, `first`, `myself`, `soon`, `tonight`, `hour`, `hours`, `minute`, `minutes`, `why`, `what`, `who`, `how`. Treat the full-width question mark `？` like `?`. Add to the Refuse table: "ok, let me think about it", "sure, hang on a sec", "yes, you can't", "yes, I won't", "okay, I'll do it myself", "yes, in an hour", "yes, who is asking", "yes？". Every Go row must still pass.
4. **Doc comment** in `hooks/roster-view.ts`: the new `RosterScreenReply` type was put between `RosterAnswerReply`'s comment and its type; move it so each comment sits on its own type.
Then the focused tests (add test/finished-work.test.ts to your command now that 057 is in), typecheck, eslint, update the return report, raise done again.
