# 057 — Wake the front desk when finished work or results come in

Goal #157. Branch: `worktree-mm-multi-manager-improvements-dev-057-wake-done`. Return report: `docs/multi-manager/improvements/tasks/057-wake-on-finished-work.return.md` on that branch.

User's go, verbatim (2026-12-19): "yes add it to the multi-manager team" (answering the front desk's offer: "The proper fix is for the panel to wake me when a 'done' report comes in, so I don't depend on each team remembering to message me").

What went wrong, user's words verbatim: "so why the fuck did i have to ask? why wasn't the fix completion reported to me?" Game-patches filed info item #2652 at 08:57 ("Done and installed: the loading-screen error flood fix"). The panel starts a front-desk check-in turn only for sign-off, question and blocked items, so #2652 sat unseen until the user asked.

Standing rules for this task: "I prefer larger iterations rather than reviewing tiny changes". Tests headless only, for changed code only; never the full suite, never `test/backends.test.ts`. Commit by path (`git commit -- <paths>`): this folder is shared with other architects. No database changes. Never put a test question, test window or prompt on the user's screen. The front desk, project manager and every team run on this plugin live from this folder. Task 056 (screen yes-check) runs at the same time and also edits `src/roster/items.ts`, `src/roster/tools.ts` and `briefings/front-desk.md`: keep your edits in those files small and do NOT edit `briefings/front-desk.md`.

## How the wake works today (read before changing)
- `front_desk_digest` in `src/roster/tools-health.ts` builds `action_keys`; new items addressed to the front desk add an `n<id>` key only when `itemCategory(kind)` is `action` (sign-off, question, blocked).
- The pane (`hooks/register.tsx` `runCheckIn`, `hooks/roster-view.ts` `decideTick`) starts a turn for any key it has not shown yet; between the 10-minute check-ins its 15-second peek lets only `n<id>` keys through. So an `n` key = the front desk is woken within seconds.
- `itemCategory` also decides the panel lanes (action = Needs you). Done and info items must stay `info` there: they are news, not something for the user to answer.

## Design (decided; see improvements/decisions.md 2026-12-19 "Task 057")
1. **Which items wake the front desk.** A new item addressed to the front desk, not yet seen, wakes it when:
   - its kind is `done`, or
   - its kind is `info` and it reports finished work or results: `reportsFinishedWork(body)` (new, pure, in `src/roster/items.ts`) is true.
   Everything else stays as today (progress notes do not wake it).
2. **`reportsFinishedWork(body)`** looks only at the first line, up to 160 characters (the headline the team chose). True when that headline contains, as a whole word, any of: `done`, `finished`, `complete`, `completed`, `installed`, `merged`, `shipped`, `deployed`, `fixed`, `released`, `results`, `ready to test`, `ready for you`, `passed`, `failed`. False when the headline says the work is not finished yet: `not done`, `not yet`, `under way`, `underway`, `in progress`, `starting`, `will be`. Case-insensitive.
3. **The digest.** In `front_desk_digest`, those items add an `n<id>` key to `action_keys` (same key form, so the pane's early peek wakes the front desk at once). Each `new_items` entry gains `wakes: true` when it woke the front desk. `category` stays as today. Update the tool description and the code comment that today say info and done items never start a turn.
4. **The check-in line.** `checkInText` in `hooks/roster-view.ts` already names the item kind (`#2652 done`, `#2652 note`, whatever `kindWord` gives): no change needed beyond checking it reads well; if `info` reads as something odd, make it read "report".
5. **The raiser is told.** `raise_item`'s reply for an info item that wakes the front desk adds `note: 'Finished work: the front desk is woken and tells the user.'` (replacing the "Collected in the front desk digest" note for that case). The decision warning (053) is unchanged.
6. **Briefings** (`briefings/architect.md`, `briefings/project-manager.md`; NOT front-desk.md): one line each: "Finished work or results the user is waiting for: raise `done` (it wakes the front desk at once); keep `info` for progress notes." Keep both under their length checks in `test/briefings.test.ts` (project manager must stay no longer than architect).

## Acceptance criteria
1. `reportsFinishedWork` table (`test/items.test.ts` or a new `test/finished-work.test.ts`): true for "Done and installed: the loading-screen error flood fix", "Done and installed (game was closed; backup at ...)", "Eurofighter milestone 4 (for WhatsApp): SPEAR fixed, installed in the game", "Results: 12 of 14 missions passed", "Task 038 merged", "Ready for you to test: the new menu"; false for "SPEAR 3: cause found, fix under way (for WhatsApp).", "Starting the build now", "Fix not done yet: waiting on the game to close", "Plan for goal #157", "", and a body whose first line is a plain progress note but whose third line says "done".
2. Given a `done` item addressed to the front desk, unseen, then `front_desk_digest` lists an `n<id>` key for it and `wakes: true`; its `category` is still `info`. (`test/front-desk-digest.test.ts`)
3. Given an `info` item "Done and installed: X" to the front desk, then same as 2; given an `info` item "Cause found, fix under way", then no key and no `wakes`, and `quiet` is false as today (the item is still listed). (`test/front-desk-digest.test.ts`)
4. Given a `done` item marked seen, or addressed to a project manager, then no key. (`test/front-desk-digest.test.ts`)
5. Given the pane's `decideTick` with an early peek and a digest whose only new key is the `n<id>` of a done item, then it passes with that key (the existing peek rule lets `n` keys through: one test to prove it). (`mod-test/` if Claude Code's mod switch lets pane tests run; otherwise call `decideTick` from a node test and say so in the return report.)
6. Given `raise_item` of an info item "Done and installed: X" to the front desk, then the reply's note says the front desk is woken; a plain progress note keeps today's note. (`test/server.test.ts` or the existing raise tests)
7. Given the architect and project manager briefings, then each holds the line from design 6 and the length checks pass. (`test/briefings.test.ts`)

## Tests first
Write criteria 1-4, 6 and 7 as failing tests first, then the code, then 5.

## Files expected to change
`src/roster/items.ts` (new pure helper), `src/roster/tools-health.ts` (digest keys, `wakes`, description), `src/roster/tools.ts` (raise_item note), `hooks/roster-view.ts` only if the kind word needs it, `briefings/architect.md`, `briefings/project-manager.md`, tests named above. `claim` `src/roster/items.ts` and `src/roster/tools.ts` before editing (task 056 may hold them: wait or message its developer); `release` when done.

## Focused test command
`node --test test/front-desk-digest.test.ts test/items.test.ts test/briefings.test.ts test/server.test.ts` (plus any new test file), `npm run typecheck`, eslint on the changed files.

## Out of scope
- Changing the panel lanes (done/info stay out of Needs you).
- Waking project managers or architects differently (their digest is unchanged).
- Re-sending old unseen items: only items still unseen and open at the next check count, as today.
