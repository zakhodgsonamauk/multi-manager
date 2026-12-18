# 055 — Screen control for any session, only with the user's yes

Goal #149. Branch: `<filled in at dispatch>`. Return report: `docs/multi-manager/improvements/tasks/055-screen-control-gate.return.md` on that branch.

User's words, verbatim (2026-12-18, to the front desk): "can we expand the windows mcp usability to ANY session provided it has the users permission"

Related standing wish (Nuclear Option project, same morning), verbatim: "don't start the game please, come to me for testing"

Standing rules for this task: "I prefer larger iterations rather than reviewing tiny changes". Tests headless only, for changed code only; never the full suite, never `test/backends.test.ts`. Commit by path (`git commit -- <paths>`): this folder is shared with other architects. Database changes additive only. Never close windows or processes by title (by process id only). Never put a test question, test window or prompt on the user's screen. The front desk, project manager and every team run on this plugin live from this folder. Do NOT change the user's real Claude config (`C:\Users\zak_h\.claude.json`, `C:\Users\zak_h\.claude\settings.json`) or Windows start-up entries: you build and test the installer against copies in a temp folder; the architect runs it for real after the user's sign-off.

## Goal
Today the screen-control tool connection (`windows-mcp`: mouse, keyboard, screenshots, app launch on the PC) is set up only for two project folders in `C:\Users\zak_h\.claude.json` (`C:/Users/zak_h/games-chat`, `C:/dev/gta-v-mods`), each starting its own copy (`uvx windows-mcp@0.9.1 serve`, stdio). No other session can use it.

After this task any session (front desk, project manager, architects, developers, and the user's own plain Claude tabs) sees the tool, but every call is refused by a hook until the user has said yes for that session. Every session runs with `--dangerously-skip-permissions`, so Claude Code's own "ask" prompts never fire: the gate is a PreToolUse hook that answers `permissionDecision: "deny"` (already proven to hold in that mode by `scripts/sleep-guard-hook.ts`).

## Design (decided; see improvements/decisions.md 2026-12-18 "Task 055")
1. **One shared copy of the tool.** One copy costs ~100 MB (measured 2026-12-18: `uv.exe` alone 96 MB); one per session would cost that many times over. So one shared copy runs on this PC only: `uvx windows-mcp@0.9.1 serve --transport streamable-http --host 127.0.0.1 --port <free port, default 8766>` with `--auth-key` (a random key generated once, stored in `%USERPROFILE%\.multi-manager\screen-control.key`, never committed, never printed in logs). It starts at Windows sign-in (a per-user start-up entry, no admin rights) and can be started by hand with `node scripts/screen-control.ts start`. The user-level config gains one `mcpServers` entry `windows-mcp` of type `http` with that URL and an `Authorization: Bearer <key>` header. The two existing per-folder entries stay untouched (same name, so they keep their own copy and override the shared one there).
2. **The gate.** A hook `scripts/screen-gate-hook.ts`, registered in the user-level `settings.json` (so it covers every session, Multi-Manager or not), matcher `mcp__windows-mcp__.*`. It allows a call only when an active grant exists for the calling session; otherwise it denies with a short reason that tells the session how to ask (design 4). It **fails closed**: any error, missing database, unreadable input = deny. Exception: sessions whose working folder is one of the two pre-approved folders (`C:/Users/zak_h/games-chat`, `C:/dev/gta-v-mods`, compared case- and slash-insensitively) are always allowed, as today.
3. **Game start is gated too.** The same hook script, registered for `Bash|PowerShell`, refuses a command that starts Nuclear Option (`NuclearOption.exe` started by any means, or the game's Steam id in a `steam://` link or `-applaunch`; find the Steam id from the Steam app manifest on this PC and write it in a constant with a comment) unless that session has an active grant. The windows-mcp tools that start programs or run shell commands are covered by design 2 already. This path **fails open** (an error allows the command) so a hook fault never blocks all shell use.
4. **How a session asks.**
   - Multi-Manager sessions (`MM_SESSION_ID` set): a new roster tool `request_screen_access` with `reason` (what it will do on screen, and whether it will start or play a game). It raises a `question` item to the front desk, body: "<session name> (<role>, <project>/<workstream>) asks to use screen control (mouse, keyboard, screenshots) until <time 2 hours on>. Reason: <reason>. Answer yes to allow, anything else refuses." It records a pending grant linked to the item. It returns the item id and the nudge rule as `raise_item` does.
   - When that item is answered (from the panel or by the front desk with `answer_item`) and the answer, trimmed and lower-cased, starts with "yes" or "y " or equals "y"/"ok"/"approve"/"approved", the grant becomes active. Any other answer = refused. The front desk asking the user is the existing question flow; nothing new in the front desk.
   - Any session, including plain non-Multi-Manager tabs: the user types a line in that tab that is exactly `allow screen control` (case-insensitive, trimmed). A UserPromptSubmit hook (same script, registered user-level) records an active grant for that Claude session id. `stop screen control` typed the same way revokes it. A model cannot type into its own prompt, so this is the user's own word. The deny reason for a non-Multi-Manager session says: "Screen control needs the user's yes. Ask the user to type: allow screen control".
5. **What a yes covers.** One session (by roster session id, or by Claude session id for plain tabs), for **2 hours** from the yes or until that session stops, whichever is first. A restarted developer is a new session and asks again. The user can revoke any time: the panel's Revoke button (design 6), `stop screen control` in that tab, or a roster tool `revoke_screen_access` (front desk only, or the session itself giving up its own).
6. **Panel.** The front desk pane shows a "Screen control" line only while grants are active: "Screen control: <session name> until 14:32 [Revoke]" (one per grant). Revoke ends that grant at once. A pending request shows only as the normal question in Needs you.
7. **Storage.** A new roster table `screen_grants` (additive): id, roster_session_id (nullable), claude_session_id (nullable), item_id (nullable), state (`pending` | `active` | `refused` | `revoked` | `expired`), reason, granted_at, expires_at, revoked_at, created_at. The hook reads the roster database directly (as `scripts/activity-hook.ts` does), read-only except for the UserPromptSubmit path, with a busy timeout so a locked database denies quickly rather than hangs (hook timeout 5 s).
8. **Installer.** `scripts/screen-control.ts` with commands `install`, `uninstall`, `start`, `stop`, `status`. `install` takes `--claude-json <path>` and `--settings <path>` (defaults: the user's real files) and: backs both files up next to themselves with a dated suffix, adds the `mcpServers.windows-mcp` http entry at the top level of `.claude.json` (never touches `projects.*`), adds the three hook entries to `settings.json` (keeping every existing hook), generates the key if absent, writes the start-up entry. Running `install` twice changes nothing the second time. `uninstall` removes exactly what `install` added. `stop` ends the shared copy by its process id (recorded in a pid file at start), never by name or title.

## Acceptance criteria
1. Given a Multi-Manager session with no grant, when the gate hook gets a `mcp__windows-mcp__Click` call, then it denies with a reason naming `request_screen_access`. (`test/screen-gate.test.ts`)
2. Given a plain session (no `MM_SESSION_ID`) with no grant, then it denies with "Ask the user to type: allow screen control". (`test/screen-gate.test.ts`)
3. Given hook input that is not valid JSON, or a roster database that cannot be opened, then it denies (fails closed). (`test/screen-gate.test.ts`)
4. Given a session whose working folder is `c:\users\zak_h\games-chat` (any case, either slash), then windows-mcp calls are allowed with no grant. (`test/screen-gate.test.ts`)
5. Given `request_screen_access` called by an architect, then one `question` item addressed to the front desk exists with the body in design 4, and a `pending` grant linked to it; the gate still denies. When the item is answered "yes please", then the gate allows; answered "no" or "not now", it stays denied and the grant is `refused`. (`test/screen-grants.test.ts`)
6. Given an active grant, when 2 hours pass (injected clock), or the session is stopped, or it is revoked, then the gate denies. (`test/screen-grants.test.ts`)
7. Given a grant for session A, then session B is still denied. (`test/screen-grants.test.ts`)
8. Given a UserPromptSubmit input with prompt "  Allow Screen Control ", then an active grant for that Claude session id exists and the gate allows that session; "stop screen control" revokes it; a prompt that merely contains the phrase inside a longer sentence grants nothing. (`test/screen-gate.test.ts`)
9. Given a session with no grant, when a Bash or PowerShell command starts `NuclearOption.exe` (e.g. `Start-Process "...\NuclearOption.exe"`, `& 'D:\...\NuclearOption.exe'`) or opens the game's Steam id, then it is refused; a command that only mentions the name (e.g. `grep NuclearOption.exe log.txt`, `Get-Process NuclearOption`) is allowed. With an active grant it is allowed. Given an error in this path, then it allows. (`test/screen-gate.test.ts`)
10. Given copies of a `.claude.json` (with a `projects` section holding the two windows-mcp entries) and a `settings.json` (with existing hooks), when `install` runs twice, then the second run changes nothing, both backups exist from the first run, the projects section is byte-identical, every old hook is still there, and the three new entries exist once each. When `uninstall` runs, then the files equal the originals as parsed JSON. (`test/screen-control-install.test.ts`)
11. Given the shared copy started with `start` on a free test port, when an MCP client lists tools with the key, then it gets windows-mcp's tool list; without the key it is refused; `stop` ends it by process id and no `uv`/`windows-mcp`/`python` process from it is left. Run once, record in the return report (not a repeated test; it starts a real process, hidden window, no screen action).
12. Given pane test data with one active grant, when the pane renders, then it shows "Screen control: <name> until HH:MM" with a Revoke button, and Revoke calls `revoke_screen_access` for that grant; with no active grant there is no Screen control line. (`mod-test/pane-items.test.ts` for the view, one render check in `mod-test/front-desk-pane.test.tsx`)
13. Given the briefings, then the architect, developer, front desk and project manager briefings each say in one line: screen control needs the user's yes, ask with `request_screen_access` stating what you will do and whether you will start a game; never start a game without that yes. (`test/briefings.test.ts`)

## Tests first
Write criteria 1-10 and 13 as failing tests in the named files before any code, then 12. Criterion 11 is a one-off recorded run.

## Files expected to change
- New: `scripts/screen-gate-hook.ts` (thin, like `scripts/sleep-guard-hook.ts`), `src/hooks/screen-gate.ts` (pure decisions), `src/roster/screen-grants.ts`, `scripts/screen-control.ts`, tests named above.
- `src/roster/db.ts` (additive table), `src/roster/tools.ts` or a new `src/roster/tools-screen.ts` (two tools), `src/roster/items.ts` only where an answer must activate/refuse a grant.
- Briefings (where `test/briefings.test.ts` looks), `test/server.test.ts` and `test/plugin-manifest.test.ts` tool lists.
- `hooks/roster-view.ts`, `hooks/register.tsx`, `types/index.d.ts` for the panel line.
- Do NOT add the gate to the plugin's `hooks/hooks.json`: it is registered user-level by the installer so it also covers plain tabs; registering both would run it twice.
`claim` `src/roster/db.ts`, `src/roster/items.ts` and `hooks/roster-view.ts` before editing; `release` when done.

## Out of scope
- Changing the user's real config or start-up entries (the architect does that after sign-off).
- Finer levels of permission (look-only vs full control).
- The two pre-approved folders' own config entries.
- Gating other tools.

## Test scope
- `node --test test/screen-gate.test.ts test/screen-grants.test.ts test/screen-control-install.test.ts test/briefings.test.ts test/server.test.ts test/plugin-manifest.test.ts test/items.test.ts`
- `npx eslint <changed files>`, `npm run typecheck`, `npm run typecheck:mod` (add no new errors; leave no `console.log` in tests).
- Mod tests only through `node scripts/test-mod.ts` (headless). If it says hooks modules are turned off, say so in the report; do not try to switch them on.
- Never the full suite. Never `test/backends.test.ts`.

## Evidence required
- Test summary lines.
- Criterion 11 run output (tool count, refusal without key, no leftover processes listed by id).
- The deny reasons as shown to a session (pasted).
- A text render of the panel's Screen control line from the pane test.
- The Steam id found and where it came from.
