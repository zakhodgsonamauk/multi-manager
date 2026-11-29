# 038 — "Needs you" lanes in the front desk pane, info items in one digest

Goal #136. Branch: `worktree-mm-multi-manager-improvements-dev-038-needs-you-lanes` (dev session #873, Sonnet, complexity 3, clarity 4). Return report: `docs/multi-manager/improvements/tasks/038-needs-you-lanes.return.md` on that branch.

## Goal
The front desk pane today shows two flat lists ("Needs your action" and "For information (N)"). The user wants to see at a
glance what is waiting on them, and to get fewer separate pings. Group the pane into four lanes, in this order:

1. **Needs you**: open `signoff`, `question` and `blocked` items (today's action list, unchanged behaviour, oldest first).
2. **Ready to merge**: open `done` items raised by an architect or project manager (a finished goal waiting for the user's look or go).
3. **In review**: developer tasks that have returned and are being reviewed by their architect (open `done` items raised by a developer session). One line each: task label, architect, how long it has waited.
4. **Working**: running architects, project managers and developers, one line each with their state (busy / idle / stuck / no news). Task 039 adds a "doing now" text to these lines later, so leave room for it.

Non-urgent `info` items are collected into **one digest line** ("Updates (N): improvements 2, usage-efficiency 3"), expandable as today.
`raise_item` of kind `info` stops asking the raiser to nudge anyone: the reply says the item is collected in the digest and needs no
message. That removes one ping per info item.

## Acceptance criteria
1. Given open items of every kind, when the pane builds its view, then signoff/question/blocked land in Needs you, architect/PM `done` in Ready to merge, developer `done` in In review, and `info` only in the digest line with a correct count per workstream.
2. Given running sessions of each role, when the pane builds its view, then each appears once in Working with its state; stopped sessions do not appear.
3. Given an empty lane, when the pane draws, then that lane is hidden (no empty headers).
4. Given an old roster server that lacks any new field or tool the pane uses, when the pane polls, then it still draws the lanes it can and shows a note, never a blank pane or an error loop.
5. Given `raise_item` kind `info`, when it returns, then `nudge` is null with a reason such as `collected_in_digest`; every other kind still returns its nudge as today.
6. Given the front desk's tick fingerprint (`front_desk_digest`), when only the grouping changes, then the fingerprint for the same set of items is unchanged (no spurious wake-ups).

## Tests first
- `mod-test/pane-items.test.ts`: lane assignment for each item kind and raiser role (criteria 1, 3); per-workstream digest counts.
- `mod-test/front-desk-pane.test.tsx`: draws the four lanes in order, hides empty ones, survives a missing tool/field (criteria 3, 4).
- `test/items.test.ts` (or a new `test/raise-info-nudge.test.ts`): info raise returns no nudge; signoff still does (criterion 5).
- `test/front-desk-digest.test.ts`: fingerprint unchanged for the same items (criterion 6).

## Files expected to change
- `hooks/roster-view.ts` (`buildView`, `categoryOf`, new lane helpers), `hooks/register.tsx` (drawing only), `types/index.d.ts` (`PaneView`).
- Data for In review and Working: an additive field on the `team_health` or `status` reply (for example developer sessions and their open `done` items), in `src/roster/`. Additive only: no new item kind or state (those need a table rebuild), no CHECK change.
- `src/roster/tools.ts` (`raise_item` reply for info).
- `briefings/architect.md:60` and `briefings/project-manager.md:44`: "nudge whoever the reply names; an info item names nobody".

## Out of scope
- The "doing now" text and stuck changes (task 039). Leave a slot in the Working line for it.
- Storing a review state, new item kinds or states, any non-additive schema change.
- Button behaviour, answer flow, pause, resources section.

## Live caution
The front desk, project manager and every team session run on this plugin folder. The pane talks to the front desk's own,
already running roster server, which will not have your new fields until it restarts. Everything new must degrade quietly
(criterion 4). `claim` `hooks/register.tsx`, `hooks/roster-view.ts` and `src/roster/tools.ts` before editing; `release` when done.

## Test scope
- `node --test test/items.test.ts test/front-desk-digest.test.ts` (plus any new test file), `npx eslint <changed files>`, `npm run typecheck`, `npm run typecheck:mod`.
- Mod tests: run ONLY the two pane test files through the mod test runner (see `scripts/test-mod.ts` for how to pass single files). First confirm it opens no window on the screen; if it would, stop and say so in the return report.
- Never the full suite. Never `test/backends.test.ts` (it opens windows).

## Evidence required
- Test summary lines for every command above.
- A text render of the pane from the mod test harness (or a screenshot of it) showing all four lanes plus the digest line, with test data that fills each lane. State that you looked at it.
