# Return report: 038 needs-you lanes

Branch: `worktree-mm-multi-manager-improvements-dev-038-needs-you-lanes`

## What changed
- Pane now draws four lanes in order: Needs you, Ready to merge, In review, Working. Empty lanes draw nothing. Plain `info` items collapse into one line, "Updates (N): project count, ...", closed until clicked.
- `team_health` (architect rows): new `developer_sessions` list with each developer's state and the open done item it waits on (`review`). `status` items: new `raised_by_role`. Both additive (`src/roster/tools-health.ts`, `src/roster/status.ts`).
- `raise_item` kind `info`: `nudge: null`, `nudge_skipped: 'collected_in_digest'`, a note. Other kinds unchanged (`src/roster/tools.ts`).
- `hooks/roster-view.ts` (lane building, `digestLine`, `reviewLine`, `workLine`), `hooks/register.tsx` (drawing only), `types/index.d.ts` (`PaneLanes`, `isDigestOpen`). Working lines carry a `doingNow: null` slot for task 039.
- Briefings `architect.md` and `project-manager.md`: info names nobody, send nothing.
- Existing tests updated for new headers, the collapsed digest, and the Clear-all scope (now digest notes only; done reports have their own Clear).

## Tests (verbatim summary lines)
- `node --test test/raise-info-nudge.test.ts test/front-desk-digest.test.ts test/items.test.ts test/status.test.ts test/signoff-tools.test.ts test/health.test.ts test/server.test.ts test/briefings.test.ts test/manager-digest.test.ts` → `ℹ tests 79`, `ℹ pass 79`, `ℹ fail 0`
- `npm run test:mod` (staged mod kit, whole mod-test folder, 3 files; headless, no window) → ` 95 pass`, ` 0 fail`, `Ran 95 tests across 3 files.`
- `npx eslint <changed files>` → no output (clean).
- `npm run typecheck` → clean.
- `npm run typecheck:mod` → fails in this temporary copy before and after my change: `claude-code` module not installed (316 errors before, 327 after; the extra 11 are the same "implicit any" in my new tests; the other non-environment errors at `register.tsx:380,463` are old).

## Pane render (looked at it; test data fills every lane)
```
Needs you (2)
#12 sign-off (shop) from mm-arch-shop · 5 min ago   [Send] [Close]
#13 question (shop) from mm-arch-shop · 1 min ago   [Send] [Close]
Ready to merge (2)
[Clear] [▸ #20 done report · shop · mm-arch-shop · 15 min ago · Done: cart page]
[Clear] [▸ #22 done report · blog · mm-arch-blog · 2 min ago · Done: blog theme]
In review (1)
  mm-shop-main-dev-001-cart · mm-arch-shop, waiting 7 min
Working (2)
  mm-arch-shop (architect) — busy
  mm-shop-main-dev-001-cart (developer) — busy
[▸ Updates (1): shop 1] [Clear all]
Projects ...
```
Order and empty-lane hiding are asserted in `mod-test/front-desk-pane.test.tsx`.

## Criteria
1-3 pane-items + pane tests. 4: old roster test (no developer lines) draws, shows note "developer lines", no error. 5: `test/raise-info-nudge.test.ts`. 6: digest code untouched; test confirms fingerprint unchanged after `team_health` with developer lines.

## Decisions / gaps
- Decisions in `docs/multi-manager/improvements/decisions.md` (2026-11-29).
- Live caution: the running front desk roster server lacks the new fields until it restarts; until then In review is empty and a note says so; done reports file by name.
- Not tested in a real browser or live front desk (only the mod test kit).
