# 049 — return report (round 1)

Branch: `worktree-mm-multi-manager-usage-efficiency-dev-049-quiet-checkins`. Last commit: see `git log` (be01244 before this report).

## What changed
- The pane no longer runs the tick command. A check-in turn is one line, e.g. `The Multi-Manager check-in is due: 2 new items (#2410 sign-off, #2412 blocker). Digest: front_desk_digest.` (`hooks/register.tsx` `runCheckIn`, text built by `checkInText` in `hooks/roster-view.ts`). Same path for architects and project managers (`manager_digest`).
- Digests (`front_desk_digest`, `manager_digest`, `src/roster/tools-health.ts`) now carry `action_keys`: new sign-off/question/blocked items (front desk), every non-note item (managers), sessions to nudge/restart/report, refresh due. The fingerprint is a hash of those keys only. Info/done items (front desk), idle architects, report/restart nudge counts no longer change it.
- `decideTick`: with `action_keys` a turn starts only for a key not shown at the last turn. A key that leaves the list is forgotten, so it counts when it returns. Old servers (no `action_keys`): today's fingerprint rule, unchanged.
- Early start: the front desk's 15 s loop also peeks at the digest between check-ins and starts a check-in when an action key is new (no message needed). A peek with nothing new is completely silent (no band change).
- `isPanelTick` and the transcript matcher (`src/monitor/transcript.ts`, `due[.:]`) recognise the new opening, so idle/stuck code still treats check-ins as not-the-session's-own-work.
- `raise_item` to the front desk: `nudge: null`, `nudge_skipped: 'front_desk_pane'`, note "The front desk's pane picks this up; no message needed." Other nudges (to architects, PMs, watcher nudge, answer path) unchanged.
- Reworded: `briefings/architect.md`, `briefings/project-manager.md`, `commands/plan-goal.md`, `commands/wrap-goal.md`, `commands/pm-intake.md`, `commands/tick.md` (two "message the front desk" lines, and the front desk reply is now "one or two short lines, or nothing visible"). Added a short "Check-in turns" section to `briefings/front-desk.md`. Kept: tick.md nudges to other sessions, `front-desk.md` answer-path nudge, pause nudge.

## Finding: why the overnight turns fired with nothing new
Source: the front desk transcript `~/.claude/projects/C--dev/a1473170-3ec5-4b35-b108-89dbc7dfb4d4.jsonl` (the check-in digests the model received, 2026-11-28 22:00 to 2026-11-29 08:00). 32 distinct digests, 31 changes between them:
- 25 changed because the set of sessions in `act_on` changed (17 of those together with a new item). A project manager (`mm-multi-manager-project-manager`) and an architect (`mm-multi-manager-usage-efficiency`) flapped in and out of `act_on` as `nudge` ↔ gone every ~20 min (they were nudged, woke, then went quiet again). Four dead `nuclear-option-test-bed-*` sessions stayed in `act_on` as `report` the whole night, keeping the digest non-quiet so every flap counted.
- 5 changed because of `new_items` only (a new `blocked` item from the project manager every ~hour: ids 2389, 2393 to 2404).
- 1 changed because of a nudge count only (the `a<id>:<action>:<nudges>` term of the fingerprint), along with a new item.
- 0 changed by idle_past_limit or refresh_due.
So the guess in the task (nudge count) is confirmed but minor (1 of 31). The main cause was sessions entering/leaving `act_on`, with the fingerprint treating every change as news, plus the permanently-listed dead sessions. Each of those turns also printed the whole `tick.md`. Fix: keys instead of a hash compared for equality; a turn needs a key not shown before.

## Tests run
- `npm run test:mod` → `103 pass` / `0 fail` / `Ran 103 tests across 3 files. [15.59s]`
- `node --test test/front-desk-digest.test.ts test/manager-digest.test.ts test/transcript.test.ts test/items.test.ts test/briefings.test.ts test/server.test.ts test/raise-info-nudge.test.ts test/signoff-tools.test.ts test/front-desk-name.test.ts test/health.test.ts` → `ℹ tests 96` `ℹ pass 96` `ℹ fail 0`
- Wider run of every test file that mentions `raise_item` or the digests (lifecycle*, plugin-manifest too) → `ℹ tests 129` `ℹ pass 129` `ℹ fail 0`
- `npx eslint hooks src test mod-test` → clean. `npm run typecheck` → clean.
- `npm run typecheck:mod` → 334 errors, all environment: `Cannot find module 'claude-code'` (the generated `.claude-plugin/types` folder is not in this temporary copy of the project), so implicit-any follows. Not caused by this task; I did not compare against a clean copy.

## One-line check-in text for three sample digests
(`mod-test/pane-items.test.ts`, "three sample digests give three one-line check-in texts"; the pane adds ` Digest: <tool>.`)
1. new question #7: `The Multi-Manager check-in is due: 1 new item (#7 question).`
2. architect `mm-shop-main` to nudge: `The Multi-Manager check-in is due: shop-main nudge.`
3. sign-off #1 and a refresh: `The Multi-Manager check-in is due: 1 new item (#1 sign-off); refresh due.`
And the full submitted line for two items: `The Multi-Manager check-in is due: 2 new items (#2410 sign-off, #2412 blocker). Digest: front_desk_digest.`

## Acceptance criteria
1. Met. `mod-test/front-desk-pane.test.tsx` "info and done items, nudge-count changes and sessions leaving the list start no turn" (status line reads "nothing new"); `pane-items.test.ts` "with action keys only action-needing keys…". Caveat: see decision 2 (a `nudge` rung's count counts).
2. Met. "a new sign-off for the front desk starts a check-in within two poll cycles…" (simulated clock, 2 × 15 s, `roster.sent` empty).
3. Met. "a check-in turn is one short line…": not starting with `/`, no `multi-manager:tick`, no `"fingerprint"`, no newline.
4. Met. `pane-items.test.ts` "the one-line check-in text is recognised…"; `test/transcript.test.ts` (new line is not the session's own activity).
5. Met. `test/raise-info-nudge.test.ts` "an item for the front desk gets no nudge…" (all four kinds), architect/PM nudges unchanged; `signoff-tools`, `front-desk-name` tests updated.
6. Met. Finding above; `test/front-desk-digest.test.ts` "two digests that differ only in info or done items share a fingerprint and action_keys", `test/manager-digest.test.ts` "a note changes neither…", and the pane test with two synthetic digests differing only in act_on nudge count / info and done items.
7. Met. `test/briefings.test.ts` "no briefing or command tells a session to message the front desk…".
8. Met. "an old roster server (no action_keys) keeps today's check-ins…" (scheduled only, fingerprint rule, no crash).

## Screenshots (opened and judged)
None. The pane look is unchanged; the change is what reaches the chat.

## Decisions made
(also in `docs/multi-manager/decisions.md`, 2026-11-29 task 049)
1. The digest cannot ride along as hidden context: the plugin's own `prompt.submit` hook is not run for a prompt the plugin submits (the old fallback comment says the same, and the new test saw no context). So the line ends `Digest: <tool>.` and the model fetches it with one call. This also meant the rules had to be in the briefing (new "Check-in turns" section) or in `commands/tick.md` read once as a file.
2. Deviation from the task text: a `nudge` rung keeps its nudge count in its key (`a<id>:nudge:<n>`). Without it, nothing starts a turn for the second nudge, and the nudge, nudge, escalate ladder stalls. Report/restart rows ignore the count (the overnight dead sessions). If you want the count fully ignored, drop the `actionKey` helper in `tools-health.ts`; the ladder then needs another trigger.
3. The pane remembers the last action keys (joined with `|`) in the same atom as the old fingerprint; no new state.
4. Early peeks only for the front desk (a local roster call every 15 s). Managers still check every 10 minutes.

## Gaps
- Not run live (headless only; no real pane). The real engine's behaviour for a plugin-submitted prompt and for the `isPanelTick` origin is taken from the test kit.
- `idle_past_limit` news no longer starts a turn by itself (it is not in the list of action-needing news); the monitor's own idle stop is what acts on it. Check that is wanted.
- `tools-health.ts` was claimed by task 050 for a while; I took it once released. Expect a small merge in the digest block if 050 edits the same lines.
- Claims on `hooks/register.tsx`, `hooks/roster-view.ts`, `src/roster/tools.ts`, `src/roster/tools-health.ts` are released with this report.

---

# Round 2 (send-back round 1)

1. **Early peek acts only on item keys.** `runCheckIn` early path (`hooks/register.tsx`): of the fresh keys only `n<id>` (sign-off, question, blocked) start a turn. Session rungs (`a*:nudge|restart|report`) and refresh keys wait for the 10-minute check-in. The early turn stores the earlier keys plus the new item keys only, so the due check-in still acts on the session keys. New tests (`mod-test/front-desk-pane.test.tsx`): "a stuck session whose nudge count rises starts no early turn; the next due check-in does" (count 0 to 1 to a `report` rung over 16 peeks: still 1 prompt; due check-in: 2nd prompt naming `shop-main report`) and "a new item starts an early turn but leaves a waiting session key for the due check-in".
2. **Digest is fetched, not "in context".** Reworded `briefings/architect.md`, `briefings/project-manager.md`, `briefings/front-desk.md` and the three role sections of `commands/tick.md` to "call `manager_digest` / `front_desk_digest` first". Pinned in `test/briefings.test.ts` ("check-in rules say to fetch the digest…"). The front desk briefing stayed under its 8500 cap after the merge by trimming my own section (8493 chars).
3. **tick.md front desk `new_items`** now says to tell the user in a short line what is waiting (count and kinds; the pane shows the items), then `mark_seen`. Pinned in the same test (no "body quoted verbatim").
4. **Merged main** (050 parked sessions, 044 `record_outcome`). Conflicts only in `commands/tick.md` (kept main's restart-refusal sentence and my "no message to the front desk" report line) and `docs/multi-manager/decisions.md` (kept both sides). `tools-health.ts` merged cleanly. Re-ran after the merge: `node --test` on every test file that mentions `raise_item`, the digests or the transcript, plus `test/items.test.ts` and `test/health.test.ts`: `ℹ tests 148` `ℹ pass 148` `ℹ fail 0`. `npm run test:mod`: `105 pass` `0 fail`. `npx eslint hooks src test mod-test` clean, `npm run typecheck` clean.
5. **`npm run typecheck:mod` against main.** The 334 errors were only from the generated `.claude-plugin/types` folder (gitignored) missing in this temporary copy. With that folder copied in: main has 3 errors, this branch has the same 3 (`mod-test/front-desk-pane.test.tsx`, `ui.mount` target type, `MountTarget<..., "AbovePrompt">`, different line numbers only). Nothing new from this task.
