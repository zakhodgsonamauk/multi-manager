# 049 — Check-ins stay out of the chat; no message nudges to the front desk

Goal #141. Branch: `<filled in at dispatch>`. Return report: `docs/multi-manager/tasks/049-quiet-checkins.return.md` on that branch.
Task 039 (improvements workstream) is merged (be73b51; it added `doing_now` on `team_health` rows and an async PreToolUse activity hook): both edit `hooks/register.tsx` and `hooks/roster-view.ts`. Build on 038's
`raise_item` reply change for info items (merged 2026-11-29: info items return `nudge: null` with
`nudge_skipped: 'collected_in_digest'`; reuse that shape, e.g. a new reason for items addressed to the front desk).

## The user's words
"we need additional requirements of the multi-manager:tick NOT showing in the chat and causing so much to scroll through"

## Goal
Overnight the pane started about 30 check-in turns in the front desk chat. Each one runs the `multi-manager:tick` command
(`hooks/register.tsx:421-424`), so the whole of `commands/tick.md` plus the digest is printed into the chat, and nearly all of them
had nothing new for the user. Separately, every architect and project manager sends the front desk "check roster item #N" by
message after raising an item, although the front desk's pane already finds new items in code (`front_desk_digest`,
`src/roster/tools-health.ts:158-186`). 407 of the main front desk's 634 message turns did nothing but look.

After this task:
- A check-in turn starts only when the model has something to do. News that needs no action (info items, a session that finished
  normally) shows in the pane's "Updates" line from task 038, not as a chat turn.
- When a check-in turn does start, it is one short line in the chat (for example "Check-in: 2 new items (#2410 sign-off, #2412
  blocked)"), not the tick command text and not the raw digest. The tick rules the model needs live in the role briefing (loaded once)
  or are fetched by the model with a tool call.
- The front desk's reply to a check-in is one or two lines for the user, or nothing visible when there is nothing for the user.
- Nobody nudges the front desk by message any more. Instead the pane starts a check-in within about a minute when a new `signoff`,
  `question` or `blocked` item reaches the front desk (it already polls the roster every 15 s, `register.tsx:44`), instead of waiting
  for the 10-minute check-in.
- First find out why the overnight turns fired with nothing new (look at the main front desk's transcript from 2026-11-28 22:00 to
  2026-11-29 08:00: which digest fields changed the fingerprint each time). Fix the fingerprint so those changes no longer count as
  news. Put what you found in the return report.

How:
- `runCheckIn` (`hooks/register.tsx:407-432`): submit a short prompt instead of `$.command.run({ command: TICK_COMMAND })`. Keep the
  turn recognisable as a check-in: `isPanelTick` (`hooks/roster-view.ts:412`) and `CHECK_IN_OPENING` (`src/monitor/transcript.ts:24`)
  must still match it, or the idle and stuck code will count check-ins as real work.
- `decideTick` (`hooks/roster-view.ts:454-463`): only action-needing news starts a turn.
- `nudge()` / `raise_item` and the answer path (`src/roster/tools.ts:127, 352-384`): no nudge when the item is addressed to the front
  desk; say so in the reply ("the front desk's pane picks this up; no message needed"). Nudges to other sessions stay.
- Remove the "nudge the front desk" lines from the briefings and commands: `briefings/architect.md:5,60`,
  `briefings/project-manager.md:44`, `briefings/front-desk.md:5,32-33`, `commands/plan-goal.md:14`, `commands/tick.md:23,35`,
  `commands/wrap-goal.md:11`, `commands/pm-intake.md:11` (keep nudges to non-front-desk sessions).
- Same short-prompt path for architect and project manager check-ins (`manager_digest`), so their tabs stay readable too.

## Acceptance criteria
1. Given a check-in whose digest has only info items or no change that needs action, when the pane checks in, then no turn starts and the pane's Updates line shows the news.
2. Given a new sign-off item for the front desk, when the pane next polls, then a check-in turn starts within about a minute, without any message from the raising session.
3. Given a check-in turn starts, then the text submitted to the chat is one line naming what is new, and contains neither the tick command's instructions nor the digest JSON.
4. Given a submitted check-in turn, then `isPanelTick` and the transcript check-in matcher still recognise it (stuck and idle code unchanged in effect).
5. Given `raise_item` addressed to the front desk, then the reply has no `nudge` and says no message is needed; given one addressed to an architect, then the nudge is unchanged.
6. Given the overnight front desk transcript, then the return report names the digest fields that caused the empty turns, and a test shows those changes no longer start a turn.
7. Given the briefings and commands, then no line tells a session to message the front desk about an item.
8. Given an old roster server (started before this change) under a new pane, then check-ins still work (degrade to today's behaviour, no crash).

## Tests first
- `mod-test/pane-items.test.ts` / `mod-test/front-desk-pane.test.tsx`: criteria 1, 2, 3, 8.
- `test/front-desk-digest.test.ts`, `test/manager-digest.test.ts`: fingerprint ignores the non-news fields found (6).
- `test/transcript.test.ts` / `test/health.test.ts`: the new check-in text is still recognised (4).
- `test/items.test.ts` / `test/server.test.ts`: no nudge to the front desk (5).
- `test/briefings.test.ts`: no front-desk nudge lines (7).

## Files expected to change
- `hooks/register.tsx`, `hooks/roster-view.ts`, `src/monitor/transcript.ts` (matcher only, if needed).
- `src/roster/tools.ts` (`nudge()`, `raise_item`/answer replies only), `src/roster/items.ts`, `src/roster/tools-health.ts` (digest fingerprint only).
- `commands/tick.md`, `commands/plan-goal.md`, `commands/wrap-goal.md`, `commands/pm-intake.md`, `briefings/*.md`.

## Out of scope
- The "parked" session state (task 050) and stuck detection (task 050).
- Front desk fresh restart (task 051).
- Pane lanes and the Updates line itself (task 038), the "doing now" line (task 039), the scorecard (task 045).
- The project manager's or architects' nudges to each other or to developers.

## Live caution
The user's front desk runs this mod live; a broken check-in silences it. Old roster servers stay running until restart: everything new
degrades quietly. `claim` `hooks/register.tsx`, `hooks/roster-view.ts`, `src/roster/tools.ts` and `src/roster/tools-health.ts`
before editing; `release` when done.

## Test scope
- `npm run test:mod` (mod tests only), `node --test test/front-desk-digest.test.ts test/manager-digest.test.ts test/transcript.test.ts test/items.test.ts test/briefings.test.ts` plus `test/server.test.ts` if the tool list changes, `npx eslint <changed files>`, `npm run typecheck`, `npm run typecheck:mod`.
- Never the full suite. Never `test/backends.test.ts` (it opens windows). Headless only: no `claude -p`, no new windows.

## Evidence required
- Test summary lines.
- The return report's finding on the overnight empty turns (fields, counts).
- The exact one-line check-in text for three sample digests.
