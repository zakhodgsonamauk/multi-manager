# 055 — return report (round 2, after send-back 1)

(Round 1 report follows the round 2 section, unchanged except where noted.)

Branch: `worktree-mm-multi-manager-improvements-dev-055-screen-gate`.


## Round 2: send-back 1
1. **Self-grant closed (both guards).** `answer_item` refuses any non-front-desk caller on an item linked to a `screen_grants` row: "Only the front desk answers a screen-control request (it carries the user's words)." Second guard: `answerItem` takes the answerer and `resolveGrantForItem` runs only when the answerer's role is `front-desk`; any other `answerItem` call leaves the grant pending. Tests through the tool layer (`test/screen-grants.test.ts`): an architect answering its own request "yes" is refused, a developer answering another session's request is refused, the grant stays `pending` and the gate denies; the front desk answering "yes please" allows; "not now" refuses; a plain `answerItem(..., 'yes')` with no answerer activates nothing.
2. **Hook crash cannot let a call through.** `scripts/screen-gate-hook.ts` now loads the gate with a dynamic `import()` inside `try`, defaults to a hard-coded deny in `mcp` mode, and holds its own fallback reason. Test (child process, `mcp` mode): garbage stdin, a missing database folder, and a failed import (test-only env var `MM_SCREEN_GATE_IMPORT` pointing at a missing file) each print a deny and exit 0. In `shell` mode a failed import allows (fails open, as designed). Safe direction: setting that env var can only make the gate deny.
3. **Phrase route off for Multi-Manager sessions.** `prompt` mode returns at once when `MM_SESSION_ID` is set and records nothing (tested for both phrases). Remaining limit for plain tabs: a prompt a model schedules for itself (a loop or cron prompt of exactly `allow screen control`) would count as the user's word.
4. **`stop` checks what it kills.** It reads the recorded pid's command line (`Get-CimInstance Win32_Process`) and runs `taskkill` only if it names `windows-mcp` (pure function `isSharedCopy`, tested). Otherwise it kills nothing, removes the stale pid file and says so in `note`. A dead pid also just clears the file.
5. **Missing tests added** in `test/screen-gate.test.ts`: mcp call with no / non-object `tool_input` (and `[]`, `null`) and no ids is denied; subfolders of both pre-approved folders are denied; a phrase grant for Claude id A does not allow id B.
6. **Decision named:** the front-desk briefing size limit in `test/briefings.test.ts` was raised from 9600 to 9900 characters to fit the one screen-control line (all four briefings got the line; front desk is the only one near the limit).

Tests this round: `node --test test/screen-gate.test.ts test/screen-grants.test.ts test/screen-control-install.test.ts test/briefings.test.ts test/server.test.ts test/plugin-manifest.test.ts test/items.test.ts test/status.test.ts test/db.test.ts test/signoff-tools.test.ts` gave `ℹ tests 114` / `ℹ pass 114` / `ℹ fail 0`. `npx eslint src test scripts` clean, `npm run typecheck` clean. Pane code unchanged this round, so the mod tests from round 1 stand (156 pass, 0 fail).

---

## Round 1

## What changed
Any session can now see screen control, but every call is refused until the user says yes for that session (2 hours, or until it stops).
- `src/hooks/screen-gate.ts` + `scripts/screen-gate-hook.ts`: the gate. Modes: `mcp` (windows-mcp calls, fails closed), `shell` (game start in Bash/PowerShell, fails open), `prompt` (the typed phrases `allow screen control`, `allow screen control and game`, `stop screen control`; never blocks).
- `src/roster/screen-grants.ts`, `screen-request.ts`, `tools-screen.ts`: grants table `screen_grants` (additive, in `db.ts`), the yes rule, expiry, tools `request_screen_access` and `revoke_screen_access`. `items.ts` `answerItem` activates or refuses the linked grant.
- `src/screen/control.ts` + `scripts/screen-control.ts`: `install`, `uninstall`, `start`, `stop`, `status` for the shared copy.
- Panel: `status` now carries `screen_control`; `hooks/roster-view.ts`, `hooks/register.tsx`, `types/index.d.ts` draw "Screen control: <name> until HH:MM [Revoke]".
- Briefings (all four) got the one-line rule; front-desk size limit in `test/briefings.test.ts` raised 9600 to 9900.
- The gate is NOT in `hooks/hooks.json`; `install` registers it user-level.

## Tests run
- `node --test test/screen-gate.test.ts test/screen-grants.test.ts test/screen-control-install.test.ts test/briefings.test.ts test/server.test.ts test/plugin-manifest.test.ts test/items.test.ts test/status.test.ts test/db.test.ts`
  - `ℹ tests 98` / `ℹ pass 98` / `ℹ fail 0` (status.test.ts and db.test.ts added: status gained a field, db gained a table; `db.test.ts` table list updated).
- `node scripts/test-mod.ts`: ` 156 pass` / ` 0 fail` / `Ran 156 tests across 4 files.` (hooks modules were on; ran headless).
- `npm run typecheck`: clean. `npm run typecheck:mod`: 3 errors, the same 3 `TS2345` in `mod-test/front-desk-pane.test.tsx` (AbovePrompt mount) that exist on main before this task. Note: it needs `.claude-plugin/types` (gitignored); I copied it from the main folder into my temporary copy to run it.
- `npx eslint src test scripts hooks mod-test types`: no errors. No `console.log` in tests.
- Not run: full suite, `test/backends.test.ts`.

## Acceptance criteria
1. Met: `test/screen-gate.test.ts` "MM session with no grant is denied, reason names request_screen_access (1)".
2. Met: "plain session ... typing instruction (2)".
3. Met: "bad JSON or an unopenable database denies (3)".
4. Met: "the two pre-approved folders are allowed ... (4)" (also with no database; a look-alike folder is denied).
5. Met: `test/screen-grants.test.ts` "request raises one question ... (5)", "answered yes please allows; no and not now refuse (5)", plus a table test of the yes rule ("yesterday" is not a yes), duplicate-request and 2-hour-unanswered tests.
6. Met: "the grant lasts 2 hours ... (6)", "stopped session loses access (6)", "revoke ends access at once ... (6, gap 12)".
7. Met: "a grant for session A leaves session B denied (7)".
8. Met: "phrase grants, stop revokes, longer sentences grant nothing (8)".
9. Met: "game-start forms are recognised, mentions are not (9)" (14 start forms, 7 non-start), "a game start without a game grant is refused ...", "the game-start path fails open", "phrase ... gives a game grant" (a normal grant does not pass the game check).
10. Met: `test/screen-control-install.test.ts` (install twice: second run changes nothing, exactly 2 backups from the first run, projects section identical, old hooks kept, three new entries once each, key kept, start-up file present; uninstall restores the parsed originals, removes the start-up file, leaves the key) and a run through the script's flags with `MM_SCREEN_TEST=1` (refuses unless all five path flags are given; key never printed).
11. Met, one-off run (below).
12. Met: `mod-test/pane-items.test.ts` "screen control: grants show ..." and `mod-test/front-desk-pane.test.tsx` "screen control line shows with Revoke, which calls revoke_screen_access" and "with no active grant ... no Screen control line".
13. Met: `test/briefings.test.ts` "every briefing says screen control needs the user's yes and how to ask".

### Criterion 11 run (real process, hidden window, no screen action, test port 8791, temp key and files)
```
started pid 46924
tools with key (headers from config): 21
without key refused: Streamable HTTP error: Error POSTing to endpoint: {"error":"Missing or invalid Authorization header.
wrong key refused: Streamable HTTP error: Error POSTing to endpoint: {"error":"Invalid authentication token"}
stopped { stopped: true, pid: 46924 }
pid alive after stop: false
```
The "with key" headers were read from the config entry `install` wrote (`Authorization: Bearer <key>`), sent by the MCP SDK client (not a Claude session). After stop, a process list for `windows-mcp`/port 8791 found only unrelated Chrome processes (their command lines contain "8791" by chance); no `uv`, `windows-mcp` or `python` process was left.

## Evidence
Deny reasons as a session sees them:
- MM session: `Screen control needs the user's yes. Ask with the roster tool request_screen_access (say what you will do on screen and whether you will start or play a game), then wait for the answer. Never start a game without that yes.`
- Plain tab: `Screen control needs the user's yes. Ask the user to type: allow screen control`
- Game start, MM: `Starting Nuclear Option needs the user's yes for a game. Ask with request_screen_access with game: true, say what you will do, then wait for the answer. Do not start the game without it.`
- Game start, plain: `Starting Nuclear Option needs the user's yes for a game. Ask the user to type: allow screen control and game`

Panel line (pane test, grant expiring 12:00Z; shown in local time): `Screen control: mm-shop-main until HH:MM ` followed by a `Revoke` button (key `screen-revoke-5`); pressing it called `revoke_screen_access` with `{ grant_id: 5 }`.

Question item body (as raised): `mm-alpha-main (architect, alpha/main) asks to use screen control (mouse, keyboard, screenshots) until HH:MM. Reason: <reason>. [This includes starting or playing a game.] Answer yes to allow, anything else refuses.`

Steam id: `2168680`, from `I:\SteamLibrary\steamapps\appmanifest_2168680.acf` (name "Nuclear Option"), found through `libraryfolders.vdf`. Written as `NUCLEAR_OPTION_STEAM_ID` in `src/hooks/screen-gate.ts` with a comment.

## Screenshots (opened and judged)
None: headless tests only, as the task says.

## Decisions made
Also: briefing size limit 9600 to 9900 (front-desk briefing, one new line). Logged in `docs/multi-manager/improvements/decisions.md` ("Task 055 build details"): hook mode argument; key via `WINDOWS_MCP_AUTH_KEY` (not on the command line); grants ride in `status` (no third tool); hook command form and port flag; Steam id source.

## Gaps
- The real `.claude.json`, `settings.json` and start-up folder were never touched; `install` was only run against temp copies. The architect runs `node scripts/screen-control.ts install` for real after sign-off, then `start` (or sign out and in).
- `install` rewrites `.claude.json` with 2-space JSON; a live Claude session writing that file at the same moment could race (backup is made first). Run it with few sessions busy.
- Game-start detection is text matching on the command (the forms listed in the task). A script that builds the path at run time is not caught; stated limit, same as the gate overall.
- The 2-hour clock for `hasAccess` and the panel uses the machine's clock; no background job, expired rows are marked on the next write.
- An `uninstall` does not stop the shared copy; use `stop` first.
