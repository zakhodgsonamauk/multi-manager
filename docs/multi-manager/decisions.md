# Decisions

One dated entry per decision, newest last. Never rewrite an old entry: add a new one that supersedes it.

## 2026-10-23 — No plan sign-off for goal #15

- Context: the project's approval rules ask for a plan sign-off, but goal #15 quotes the user: "proceed without user input as far as possible." The front desk adds "No plan sign-off needed."
- Decision: skip the sign-off item; post the plan as an info item instead.
- Alternatives: raise a sign-off anyway (contradicts the user's words).
- Who: the user (goal #15, verbatim), applied by the architect.

## 2026-10-23 — Fix the plan's broken launch-model tests rather than the code

- Context: the earlier session stopped at plan task 6 because two plan tests were wrong (architect test pre-registers a running architect, so nothing launches; temp databases never closed, so Windows cannot delete them). It was waiting for a decision.
- Decision: fix the tests (fresh project for the architect test, close every database, track every temp folder). The planned code stays.
- Alternatives: change `launchArchitect` to relaunch over a running architect (wrong: it would create duplicates).
- Who: the architect.

## 2026-10-23 — Front desk tab sets its own environment

- Context: the plan passed `MM_ROSTER_DB` as the environment of the `wt.exe` call. A running Windows Terminal does not reliably hand that to new tabs, so a cluster front desk could silently use the global roster. The current `front-desk.bat` also clears inherited Claude variables and sets `CLAUDE_CODE_NO_FLICKER=1`, which the plan dropped.
- Decision: the front desk tab runs an encoded pwsh script (same approach as architect/developer launches) that sets those variables itself.
- Alternatives: rely on wt.exe inheritance (unreliable); write a temp .bat per launch (more moving parts).
- Who: the architect.

## 2026-10-23 — Who may change a session's model

- Context: the plan's permission check let any architect change any session, and let a session relaunch itself mid-call.
- Decision: front desk may change any architect or developer; an architect only its own developers; nobody their own session through the tool; never the front desk.
- Alternatives: the plan's rule (too broad).
- Who: the architect.

## 2026-10-23 — Relaunches keep the recorded model

- Context: restart-architect, restart-developer and restore-after-reboot relaunch tabs; without the model they would fall back to the Claude default.
- Decision: every relaunch passes the session's stored model.
- Who: the architect.

## 2026-10-23 — Pane "close" means hide, never delete (goal #17)

- Context: the user wants to close waiting items and things under Projects that are no longer needed.
- Decision: items get closed (existing close_item); goals get marked done or cancelled; workstreams and projects get an `archived_at` flag that hides them from the pane and status but keeps them in the roster and listings, and can be undone. Hiding is refused while an architect for it runs. Answering an item whose raiser is stopped records the answer and nudges nobody.
- Alternatives: deleting rows (loses history, breaks foreign keys); a single "dismiss" that answers with a canned text (still tries to nudge).
- Who: the architect.
## 2026-10-23 — Task 001 detail: how a model change relaunches a tab

- Context: task 001 (change a running tab's model) left open what happens to claims, pauses, and sessions with no recorded model.
- Decision: (1) a model change keeps the session's claims, because it continues under the same roster id with the same conversation; a crash restart still drops them. (2) Changing a running session's model is refused while its project is paused, so it cannot undo a pause; a stopped session can still have its model recorded. (3) Only haiku, sonnet and opus are accepted, also in the launcher function, not only the tool. (4) A session with no recorded model (launched before models existed) restarts on the project default, else sonnet, and that model is then recorded. (5) The model is written on the session row inside the shared launch step, so every launch path records it the same way. (6) `set_project_default_model` is front desk only, matching the front-desk briefing.
- Alternatives: release claims like a restart (the relaunched developer would think it still holds files); allow changes during a pause (would quietly restart a paused tab); keep a null model on restart (tab falls back to the Claude default, the problem this goal fixes).
- Who: developer #47 (task 001).

## 2026-10-23 — Task 001: fast-forwarded the developer branch to main before starting

- Context: the developer copy was created from an older version that lacked the task file and the code it builds on.
- Decision: on the architect's instruction, ran `git merge --ff-only main` on the developer branch before any work (no own commits existed, so nothing was mixed in).
- Who: architect #46, run by developer #47.

## 2026-10-23 — Task 001 round 2: a failed model change leaves things as they were

- Context: architect send-back round 1. A model change could relaunch over a tab it had not closed, or leave a closed tab marked with the new model.
- Decision: (1) no relaunch unless the old process was provably closed; the error gives the reason and the model is unchanged. This supersedes nothing: claims are still kept on a successful change. (2) The session's model is written only after the new tab opens, for every launch path. (3) If the relaunch fails after the close, the session is stopped, keeps its old model, its claims are released, and the error names `restart_architect` / `restart_developer`. No ledger row is written, because the tool writes it only after success. (4) Asking for the current model returns "already on <model>" with no relaunch and no ledger row. (5) After a model change a developer continues its task; an architect still waits for the user's go. (6) `restartArchitect` still ignores "nothing to kill" warnings, because a dead architect has no process, so they would only be noise.
- Who: architect #46 (send-back), detail by developer #47.

## 2026-10-23 — Task 001 round 2: read the send-back from main instead of merging main

- Context: the architect asked for `git merge main` to get the send-back round. The developer rules forbid merging, and by then the branch had its own commits.
- Decision: read the round with `git show main:<task file>` and did not merge. The architect's squash-merge brings in the rest.
- Who: developer #47.

## 2026-10-23 — A hidden workstream or project with a running architect shows again (task 003)

- Context: hiding is refused while an architect runs, but an architect can still be launched into a hidden workstream later (the launcher is task 001's file, so it does not un-hide).
- Decision: `status` skips a hidden workstream only while no architect runs there, and a hidden project only while none of its shown workstreams has one. A running architect is never hidden from the user; the flag stays set and drops it again once the architect stops.
- Alternatives: un-hide on launch (touches the launcher, out of scope); hide regardless (a running architect could vanish from the pane, with no Stop button).
- Who: the developer.

## 2026-10-23 — answer_item's "nobody to tell" rule (task 003)

- Context: answering an item whose raiser had stopped produced a nudge to a dead session.
- Decision: the nudge goes to the item's new addressee only if that session is on the roster and running. Otherwise `nudge: null` with a plain `note` ("Answer saved. mm-x is stopped, so nobody was told."). An item with no raiser still goes back to its addressee (the front desk), as before. The logic lives in `answerReply` in items.ts so it is tested without the tool server.
- Who: the developer.
## 2026-10-23 — Front desk picker details (task 002)

- Context: task 002 left the picker's detail to the developer.
- Decision:
  - OK only closes the pop-up once the folder exists (a bad path shows a message and keeps the pop-up open); the result is read from the form's DialogResult, so no click-handler variable is involved. Enter is OK, Esc is Cancel.
  - A pasted path wrapped in quotes (Explorer's "Copy as path") is accepted.
  - The last folder is remembered only after a successful launch, in `%LOCALAPPDATA%\multi-manager\last-cluster.txt`.
  - The tab clears exactly the eight variables today's `front-desk.bat` cleared, not every `CLAUDE_CODE_*` variable as the architect wrapper does, so a user's own `CLAUDE_CODE_*` settings still reach the front desk.
  - The front desk tab does not join a kill-on-close Job or record pid/exit files like architect tabs: it is not a roster session that the launcher stops or restarts.
  - `front-desk.bat` starts the picker with `start "" powershell -WindowStyle Hidden`, so no console window stays open behind the pop-up, and strips the trailing backslash from its folder (a `"C:\path\"` argument would swallow the closing quote).
  - The runner waits for `wt.exe` to exit and treats a non-zero exit as a failure (as the architect launch does); it exits 1 with the reason on stderr (missing folder, wt.exe not found, wt.exe failed), and the picker shows that text in a message box.
- Alternatives: the plan's `$confirmed` flag (never set, because of PowerShell scope); clearing all `CLAUDE_CODE_*` (drops user settings).
- Who: developer #48.

## 2026-10-23 — Front desk picker, round 2 (task 002 send-back)

- Context: the architect's send-back asked for a way back to the main (shared) roster, and for the tab and runner to drop a managed session's identity while keeping the user's own Claude Code settings.
- Decision:
  - The pop-up has two choices: "My main team (no folder)" and "A cluster folder". The main team opens in the plugin folder with no `MM_ROSTER_DB`, as the old bat did. The remembered choice is the word `main` or the folder's absolute path (UTF-8). Nothing remembered means the main team, since that is the team already running on this PC.
  - The tab script clears `MM_ROSTER_DB` as well as the eight Claude variables and `MM_ROLE`/`MM_SESSION_ID`/`MM_PARENT_ID`/`MM_VOICE`, then sets it only for a cluster. Otherwise a picker started from a cluster session's shell would open the "main team" on that cluster. Cost: a user-set global `MM_ROSTER_DB` no longer applies to the pop-up's main team (the README says so).
  - The environment handed to `wt.exe` drops only those eight Claude variables and four `MM_*` identity variables (names compared case-insensitively, as Windows does); other `CLAUDE_CODE_*` settings pass through. Supersedes the use of `launchEnv` in the runner.
  - The runner logic moved into `src/launch/front-desk-launch.ts` (`runFrontDeskLaunch`, injected spawn) so it is unit tested; `scripts/front-desk-launch.ts` only wires it to the real spawn. `--main` and `--folder` are mutually exclusive and one is required.
  - A cluster folder gets `.multi-manager\.gitignore` containing `*` (written with `wx`, never overwritten); the folder's own `.gitignore` is never touched.
  - If only remembering the choice fails after a successful launch, the picker says nothing: the front desk did open.
- Alternatives: leave an inherited `MM_ROSTER_DB` alone for the main team (risks opening a cluster by mistake).
- Who: developer #48, from the architect's send-back round 1.

## 2026-10-23 — Cluster front desks get their own name (task 004)

- Context: messages are addressed by session name; every front desk was `mm-front-desk`, so two open front desks make every nudge to the front desk fail as ambiguous.
- Decision: the main team keeps `mm-front-desk`; a cluster front desk is `mm-front-desk-<folder slug>`, passed to the roster through `MM_FRONT_DESK_NAME`.
- Alternatives: number them (unstable across reopenings); leave as is (breaks routinely with clusters).
- Who: the architect.

## 2026-10-23 — Front desk name details (task 004, developer #52)

- The name is worked out once, in `frontDeskName` (`src/launch/front-desk-launch.ts`), from the folder's last part through the existing `sessionName` slug rule. A drive root (`D:\` or `D:\.`) has no folder name, so its drive letter stands in: `mm-front-desk-d`.
- The roster reads the name in `frontDeskNameFromEnv` (`src/roster/sessions.ts`): `MM_FRONT_DESK_NAME`, blank counts as unset, else `mm-front-desk`. An explicit `name` argument to `start_front_desk` still wins.
- `MM_FRONT_DESK_NAME` joins the variables the front desk tab clears first, so the main team never inherits a cluster's name. It is not added to the list dropped from wt.exe's environment: the tab clears it anyway.
- Picker: `front-desk.bat remote` passes `-Remote`, which only pre-ticks the phone box. A cluster folder handed to node loses a trailing backslash, and a bare drive root goes as `D:\.`. On this PC the old picker passed `X:\` through intact (Windows PowerShell only quotes arguments with spaces), so this is a guard for the reported case rather than a reproduced fix.

## 2026-10-23 — Picking up a tab's process after the launch gave up (task 005, developer #53)

- The monitor's lookup is injected as `MonitorDeps.findSessionPid(name, isLive)`; the real one is `findSessionPid` from `src/launch/process.ts`, the same rule `findLivePid` uses. "Live" comes from the monitor's own process snapshot (a `claude.exe` with that pid), so the tick makes no extra process listing call.
- The pickup (`adoptLatePids`) runs first in each tick, before death detection, so a session found this tick is death-checked and gets its conversation id from the existing refresh in the same tick.
- A pid already recorded for another running session is never given to a second one, even if a session file names the pid-less session.
- `changeSessionModel` reads the conversation id only after `ownsProcess(pid, name)` confirms the process is this session's `claude.exe`, using the recorded pid or, if none, `findPid(name)`. It saves the id on the row before the close, so it survives even if the close or relaunch then fails.
- Alternatives: have the monitor call `findLivePid` (one extra tasklist call per pid-less session per tick).

## 2026-10-23 — Late pid pickup must stay inside the session's folder (task 005 round 2, developer #53)

- One helper, `cwdWithin(cwd, folder)` in `src/launch/process.ts`: Windows paths, case-insensitive, `/` and `\` alike, `..` resolved, trailing separators ignored; "within" is equal or under (`C:\work\alpha2` is not under `C:\work\alpha`); a missing or blank path is never within. `findSessionPid` takes an optional `within` folder that uses it, and `findLivePid` / `LaunchDeps.findPid` pass it through.
- The folder is the session row's `folder`, falling back to its project's folder (both are the project folder today; a developer's worktree lives under it).
- Monitor: a pid-less session with no folder is skipped, never matched by name alone.
- Model change: the conversation is read from a process found by name only if it runs inside the session's folder. The close (`killTarget`, shared by stop, restart and model change) now applies the same folder rule when it looks a process up by name, so a model change never closes another cluster's same-named tab. It refuses with its usual "could not close" message instead. Without a folder on the row it still matches by name, as before.
- Not changed: the launch's own wait (`waitForPid`) and the voice tool's lookup still match by name only.

## 2026-11-01 — Goal #10: developer copies made by the launcher, not by `claude --worktree`
Context: `claude --worktree` bases the copy on the remote's default branch (29 commits behind local main on 2026-11-01), and developer tabs started with it die at launch in tell-me-a-story-2.
Decision: the launcher runs `git worktree add` itself, from the workstream's `branch`, at `<project>/.claude/worktrees/<name>` on branch `worktree-<name>` (same place and name as before), and opens claude in that folder. Existing copies are reused untouched; a leftover branch with its own commits is refused, never reused or reset.
Alternatives: keep `--worktree` and tell developers to merge the area branch first (today's workaround, error-prone); a Claude Code worktree hook (version-dependent, harder to test).
Also: diagnosis (006) is done by the architect, not a developer, because launching a developer is the broken thing. Work happens on branch `fix/dev-launch` in a separate copy; `main` (the live plugin) only gets the squash-merge after the end-to-end check passes.

## 2026-11-03 — Task 016: code-graph switch
Context: goal #102, a project's project manager decides whether the project uses code-review-graph.
Decision: `set_code_graph {project, enabled}` runs the enable/disable commands first and stores `projects.code_graph` only if they succeed. Commands go through an injectable async runner (`ToolContext.codeGraphRunner`, default `execFile`), never a shell (a Windows shell strips the quotes out of the JSON argument). Spawn options come from one pure helper: `windowsHide`, 60 s timeout, `launchEnv()` so the session's Claude Code variables do not leak. Enable checks `code-review-graph --version` first and changes nothing if missing; it skips `add-json` only when `claude mcp get` shows `Scope: Local config`. Disable counts only the real "absent" wording as success: `No MCP server named "X" in local scope` and `No repository matching '<path>' found in config.`. A half-done enable/disable says what was already changed and that running the same command again finishes it.
Alternatives: store first then run commands (leaves a wrong flag on failure); edit `~/.claude.json` directly (forbidden by the task); sync `spawnSync` (blocks the roster server up to 60 s per call).

## 2026-11-03 — Task 019: project managers own the code-search switch
Context: goal #102. The project manager should know it owns its project's code-review-graph switch and when to turn it on. The front desk may also switch it (task 016 allows it).
Decision: the project manager briefing has a short "Code search tool" section: off unless the teams will search a large codebase, about 0.57 GB per open tab when on, the index updater and stale-data cleanup are automatic, and the project manager logs its decision in `decisions.md`. The front desk briefing gets one line saying it may also switch it. `/multi-manager:pm-intake` decides the switch when a project gets its first workstream, default off.
Alternatives: leave the switch to the front desk only (the project manager then cannot act on what it knows about its project); turn it on by default for every project (costs memory on every open tab).

## 2026-11-03 — Task 017: developer tool-connection file
- The extra file is `<rosterDir>\sessions\<id>.mcp.json`, written through the same `writeSettings` dependency as the settings file. It is added only for developers of a project with `code_graph` on; passed as `--mcp-config` (never `--strict-mcp-config`).
- Clean-up always lists the file (`SessionFiles.mcp`), also on launch and for projects with the switch off, so a switch turned off later leaves no stale file.

## 2026-11-03 — Task 018: code-review-graph watcher lifecycle
- The watcher steps sit behind an optional `codeGraph` entry in `LaunchDeps` (real one in `realDeps`), so launcher tests stay pure. Every step is wrapped: a failure is logged to stderr and never blocks a launch or stop.
- "Another architect or project manager still running" is one count query on the project's sessions (state running, excluding the one just stopped). Stopping a project manager stops its architects first, so the last stop releases the watcher.
- "Watch list empty" is read from `daemon status` (no rows under the Alias/Path rule line). Leftover watchers are found with one `Get-CimInstance Win32_Process` query on `watch --repo` and closed with `taskkill /PID <n> /T /F`; `serve` programs never match.
- Registry prune takes a `GraphFs` object (registry path, data root, file helpers) so tests use a temp folder. A `data_dir` is deleted only if strictly inside the data root (Windows path compare; a lookalike sibling or the root itself is refused and logged).

## 2026-11-10 — Task 020: item categories, auto-clear, digest, clear command
- `listItems` returns rows with a `category` field (action = signoff, question, blocked; info = done, info), so `list_items` and every caller get it from one place.
- Auto-clear is one UPDATE inside `runTick` (`autoClearItems`), after enforcement, in the same try block; the count is `autoClosed` on the tick result. Compared on `created_at` ISO strings.
- `start_front_desk` text leaves out `waiting_for_user` (the status tool and `statusSummary` keep it). With the copy the start text was 26,716 characters, over the 25,000 goal; without it, 24,395. Briefings do not read the key.
- `front_desk_digest`: `act_on` covers architects and project managers (the top-level rows of the front desk's `team_health`, same `scope` and `sessionHealth`); developers are their architect's concern. Answer is compact JSON (no indent) so a quiet answer is 102 characters. Fingerprint = first 8 hex of sha1 over act_on ids+actions, idle ids, new item ids.
- `clear_items` uses `created_at <=` the cutoff: an item raised exactly N minutes ago counts as older than N.

## 2026-11-10 — Task 022: quiet front desk check-in
- One `prompt.submit` handler, not two: the engine refuses a second unmatched `on("prompt.submit")`. The pane-notes handler now starts with `if (isScheduledTick(e)) return handleTick(...)`.
- A tick is recognised by origin `scheduled-trigger` plus either `command.name === 'multi-manager:tick'` or text starting `/multi-manager:tick` (the types do not say whether a scheduled command arrives with `command` set, so both are accepted). A tick typed by the user has origin `composer` and is never touched.
- Paused digest: drop (the pane shows paused). Quiet digest: drop and forget the fingerprint (keep the time as `since`), so trouble that clears and returns is shown again. Same fingerprint as the last one let through: drop. Everything else, and every error: let through (digest added as context only when it has the expected shape).
- "Last check HH:MM — word" (local time) is added to the band and status line from a `lastCheck` atom, cleared when a tick is let through. `lastTick` (fingerprint, time) and `lastCheck` live in `$.state`, so a reload keeps them.
- `tick.md` front desk section: replaces steps 1-3 for the front desk; fallback order is digest in context, then `front_desk_digest`, then today's `team_health` + `status`.

## 2026-11-10 — Task 023: front desk recognised after a server restart
- Recognition lives in a new `src/roster/identity.ts` probe, injected into the tool context. It runs only when the environment gives no identity: no `MM_SESSION_ID`, and `MM_ROLE` absent or `front-desk`. Any other environment identity is used as before and the session file is never read.
- Match rule: the parent process's session file `name` must equal the front-desk record's name, or `MM_FRONT_DESK_NAME` (else the default) when the record has none. No record, no name, unreadable file, or a different name: stays unregistered with the old message.
- Recognition only checks the front desk in (updates `last_checkin_at`). It does not change name, state or anything else, and it never creates a record.
- Tool calls retry unthrottled. The monitor's check retries at most every 30 s while unrecognised.
- Every tool that reads identity now goes through `currentIdentity(ctx)`; a recognised identity is kept on the context.

## 2026-11-10 — Task 025: digest leaves out seen items
- `front_desk_digest` `new_items` now also requires `seen = 0`. Items already marked seen are never re-sent, with or without `since`. `quiet` and the fingerprint follow from the shorter list.
- Items that come back unseen (for example, handed back after a re-route) show again, because the flag is the only thing that hides them.
- `commands/tick.md` front desk section: after showing new items, call `mark_seen` with their ids. The front desk must do this itself; the digest does not mark anything.
- The "real roster tool" test now allows `item_ids` (a parameter name, not a tool), same as `session_id`.

## 2026-11-24 — Task 027: fresh start for big, idle managers
- Context size and the session's own activity come from the end of the transcript (last 6 MB, cached by file size and time): `src/monitor/transcript.ts`. Size = latest assistant call's input + cache read + cache write tokens.
- Idle signal: a turn Claude Code marks `turnOrigin: "scheduled"` (the timer check-in), plus the replies and tool results inside it, is ignored. `own_activity_ms` is the last line outside such turns. The roster check-in time, the session file's status time and the transcript's file time are NOT used for idle stop or refresh, because the timer bumps all three. Stuck detection (`last_activity_ms`) is unchanged.
- Setting: `projects.context_limit_tokens`, default 200000, set through `add_project`.
- Code cannot wake an idle session, so the note turn goes through the front desk: the monitor flags the manager, `front_desk_digest` lists it in `refresh_due` with the message to send, the manager calls the new tool `resume_note_written`, and the next monitor pass (manager idle again for 1 minute, nothing pending) restarts it fresh. No note, no restart. A note followed by 3+ minutes of real work is stale and is asked for again.
- "Clean" means: idle, quiet 5 min, no open non-info item addressed to it (a developer's done report under review is one) and no answered item it has not read. Running developers do not block a refresh.
- Fresh restart reuses `restartArchitect` unchanged (launcher.ts is off limits): the saved conversation id is cleared first, and two reason strings in `command.ts` (`FRESH_AFTER_REFRESH`, `FRESH_AFTER_IDLE_STOP`) make `restartPrompt` return the resume-from-notes prompt instead of "wait for the go".
- Idle stop now runs in code in the monitor tick for architects and project managers: idle, own quiet over `idle_stop_minutes`, no running developers (architect) or architects (project manager), no open non-info item for it, project not paused. A waiting goal does not block it. The stop is recorded in a new table `manager_lifecycle`.
- Bring-back: while a stopped-by-idle manager has any open item (or unread answer) addressed to it, the same monitor pass restarts it fresh. The mark is cleared first, so a failed bring-back raises one `blocked` item to the front desk and is not retried every 30 s.
- `front_desk_digest.idle_past_limit` is left as it was (report only); the monitor now acts first.
- Env var: `CLAUDE_CODE_AUTO_COMPACT_WINDOW` is honoured (a low value made a real run summarise). Set to 400000 for architects and project managers in `sessionEnv`, above the refresh limit so the roster acts first. Architect approved keeping it (item #6).

## 2026-11-24 — Task 027, send-back round 1
- No second copy of a live manager: `lifecycle.ts` proves the process is the session's own (its wrapper, else its claude.exe, same rules as the launcher's stop) and kills it itself, checking the exit code, before any relaunch. Unproven or failed kill: skip, report in `errors`, open no tab. `launcher.ts` is not edited. Refresh does not use `stopSession`, because that would stop its developers too.
- Idle stop records `idle_stopped_at` (and the pid it had) only when the kill worked; if the stop did not kill, the session row is set back to running.
- "Something is waiting for a manager" is one definition for refresh, idle stop and bring-back: any open item addressed to it (information items too) or an unread answer. An info item therefore keeps an idle manager alive until it clears itself. Bring-back never runs for a session stopped in the same pass.
- Only an idle-stopped manager is brought back: the mark carries the stopped pid and is dropped when the session runs again or has another pid. Never restored while paused.
- A resume-note request expires after 30 minutes or when the context is back under the limit (the digest then goes quiet).
- The saved conversation id is cleared only after the guards pass, and put back if the relaunch throws.
- Transcript: a user line with no `turnOrigin` that is not meta and not a tool result starts the session's own turn.
- Automatic-summary window: Claude Code's documentation says the value is capped at the model's own context window (read second-hand through a summary, not word for word), so 400000 on a smaller model gives that model's normal limit and never raises it. Kept at 400000.

## 2026-11-24 — Task 027, send-back round 1
- No second copy of a live manager: `lifecycle.ts` proves the process is the session's own (its wrapper, else its claude.exe, same rules as the launcher's stop) and kills it itself, checking the exit code, before any relaunch. Unproven or failed kill: skip, report in `errors`, open no tab. `launcher.ts` is not edited. Refresh does not use `stopSession`, because that would stop its developers too.
- Idle stop records `idle_stopped_at` (and the pid it had) only when the kill worked; if the stop did not kill, the session row is set back to running.
- "Something is waiting for a manager" is one definition for refresh, idle stop and bring-back: any open item addressed to it (information items too) or an unread answer. An info item therefore keeps an idle manager alive until it clears itself. Bring-back never runs for a session stopped in the same pass.
- Only an idle-stopped manager is brought back: the mark carries the stopped pid and is dropped when the session runs again or has another pid. Never restored while paused.
- A resume-note request expires after 30 minutes or when the context is back under the limit (the digest then goes quiet).
- The saved conversation id is cleared only after the guards pass, and put back if the relaunch throws.
- Transcript: a user line with no `turnOrigin` that is not meta and not a tool result starts the session's own turn.
- Automatic-summary window: Claude Code's documentation says the value is capped at the model's own context window (read second-hand through a summary, not word for word), so 400000 on a smaller model gives that model's normal limit and never raises it. Kept at 400000.
- 2026-11-29 (task 048): Sleep guard is a PreToolUse command hook (`scripts/sleep-guard-hook.ts`, 5 s timeout) with the testable decision in `src/hooks/sleep-guard.ts`. It denies only a background Bash/PowerShell command whose first statement (after leading spaces, `(`, `nohup`, `VAR=value`) is `sleep`, `Start-Sleep`, `timeout /t` or `ping -n ... 127.0.0.1`. Everything else, and any error or odd input, is allowed. Architect briefing length cap raised 8000 to 8500 for the new waiting bullet.
- 2026-11-29 (task 049): Check-ins are one-line prompts (`prompt.submit`, text "The Multi-Manager check-in is due: <news>. Digest: <tool>."), not the tick command. The engine does not run the plugin's own `prompt.submit` hook for a prompt the plugin submits, so the digest cannot ride along as hidden context; the model fetches it with `front_desk_digest` / `manager_digest`. Digests gained `action_keys` (action-needing items, sessions to nudge/restart/report, refresh); the pane starts a turn only for a key not shown at the last turn. A nudge rung keeps its count in its key (`a<id>:nudge:<n>`): dropping it would stall the nudge, nudge, escalate ladder, because no turn would start for the second nudge. Report/restart rows and everything else ignore the count. The front desk also peeks at the digest every 15 s and starts a check-in early when a key is new (old roster servers without `action_keys` wait for the 10-minute check-in as before). `raise_item` to the front desk returns `nudge: null`, `nudge_skipped: 'front_desk_pane'`.
- 2026-11-29 (task 050): Parking = `sessions.parked_at` (also added to the CREATE TABLE so the role-CHECK table rebuild keeps it). Filtered in `scope()`, `unresolvedDeaths` (so `restorable_sessions`/`restore_all` follow) and `reviveSession` clears it (launch and restart both go through it). A parked running session is skipped by `scope()`; `detectStuck` is left alone (it reads sessions directly and is not a digest). Helper-agent change time is a new optional reader `helperMtimeMs` and counts only for running sessions (`readActivity` 5th arg `includeHelpers`). "Waiting on the user" = architect/project-manager with an open signoff/question it raised, created under 24 h ago, checked after the dead test so a dead session stays dead; additive `waiting_on_user: true` on `team_health` rows.
- 2026-11-29 (task 051): Front desk fresh start. The pane (`hooks/register.tsx`, `maybeFreshStart` on the 15 s loop) decides; the roster keeps only the facts a clear must not lose, in the side table `front_desk_fresh` (note, request time, expiry, pending mark), through two front-desk-only tools in `src/roster/tools-fresh-start.ts`: `front_desk_note(text)` (max 2,000 characters, refused above, overwrites) and `front_desk_fresh_start(action)` (state, request, cancel, expire, begin, finish; `state` also carries the limit, the unseen sign-off/question count and the roster clock, so every age is computed on one clock). Conversation size is `$.session.usage().context.tokens` (the engine's own figure), not the transcript file: a hooks module has no Node. Turn running = `turn.start`/`turn.complete` of the main loop. "User typed" = a prompt whose origin is composer, bridge, channel, auto-continuation or sdk (anything else, including other sessions' messages and the panel's own lines, is not); using the pane's answer/close buttons counts too; the quiet time starts at activation, so a reload waits it out again. Order on a clear: `begin` (pending mark), then `clear`, then the start command, then `finish`; a refused clear clears the mark and starts nothing; a start command that fails keeps the mark (retried on the next tick, dropped after 10 minutes). A pane found with the mark after a reload sends the start once. The tool failing (old roster) pauses the whole feature for 5 minutes. `start_front_desk` hands over the note only if unread and under 12 hours old, then marks it read. Briefing length cap raised 8500 to 9000 for the two fresh-start lines.
- 2026-11-29 (task 051, send-back round 1): A refused clear stores the expiry (2 h). The pending-mark path no longer needs the front desk flag (one look per load). Busy is re-read before begin and before clear; the new roster action abort drops only the pending mark; begin keeps the request, finish ends both. isStartSent keeps the start command from being sent twice. A size dip or unknown size mid-request expires (cool-down) instead of cancelling. cancel and expire delete the note; start_front_desk shows it only while the pending mark is set. Start-text size cap 25,000 to 27,500.
