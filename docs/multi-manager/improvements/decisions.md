# Decisions

One dated entry per decision, newest last. Never rewrite an old entry: add a new one that supersedes it.

## 2026-11-28 — Lanes are derived in the pane, not stored (task 038)

- Context: item kinds and states are CHECK-limited; adding one means rebuilding a table while old roster servers still run.
- Decision: Needs you = open signoff/question/blocked; Ready to merge = open `done` from an architect or PM (finished goal awaiting the user's look); In review = open `done` from a developer (architect reviewing); Working = running sessions. Info items collapse into one digest line, and `raise_item` kind info stops returning a nudge.
- Alternatives: a stored review state column (more precise "ready to merge", but needs every architect to set it; not worth it now).
- Who: the architect.

## 2026-11-28 — "Doing now" kept in a lazily created side table, recorded in-process if possible (task 039)

- Context: a hook per tool call in every session; a node process per tool call would slow every session including the user's front desk.
- Decision: side table `session_activity` (latest action only), created with IF NOT EXISTS like `health_nudges`. Prefer the mod's in-process tool-call handler with throttling; fall back to an async command hook with a bare SQLite write. The developer measures the cost.
- Alternatives: a column on `sessions` (works, but a side table keeps the hot table untouched); a full activity log (suggestion #10, not approved).
- Who: the architect.

## 2026-11-28 — Setup step config is a file in the project, not a roster setting (task 041)

- Context: per-project setup needs a home.
- Decision: optional `<project>/.multi-manager/dev-setup.ps1`, versioned with the project. Built-in defaults otherwise: copy untracked `.env*` and `.claude/settings.local.json`, `npm ci` only when no `node_modules` is found up the tree, one free port as `MM_DEV_PORT`. Runs only for new copies, capped at 5 minutes, never blocks launch. This repo needs no script (its copies find the parent `node_modules`).
- Alternatives: a roster column (needs a tool to set it and is invisible in the repo).
- Who: the architect.

## 2026-11-28 — Cleanup removes a copy only when merging it would change nothing (task 042)

- Context: copies are squash-merged, so `git branch --merged` never reports them; deleting unmerged work is the one irreversible risk.
- Decision: remove an `mm-*` copy and branch only if its session is stopped 60+ minutes, the copy is clean (no untracked files either), and `git merge-tree --write-tree <workstream branch> <branch>` gives the workstream branch's own tree. Any doubt keeps it. Hourly, from the monitor, no process or window handling at all. `agent-*` copies untouched.
- Alternatives: remove on `stop_developer` (a stop is often followed by a restart that reuses the copy).
- Who: the architect.

## 2026-11-28 — Task 040 (docs and skills only) can go to a helper agent

- Context: it changes markdown templates and skill text plus one small test.
- Decision: dispatch as a Sonnet helper agent in its own temporary copy, registered with `register_session`, unless the sign-off says otherwise.
- Who: the architect.

## 2026-11-29 — Goal #140 folded into this workstream's order (tasks 043-046)

- Context: the project manager asked for one plan across goals #136 and #140; the user prefers "larger iterations rather than reviewing tiny changes".
- Decision: four tasks, bigger pieces. 043 messaging-name fix first (it breaks every team's messages). 044 outcome lines + transcript cost + the two-failures pause together (they share the table). 046 outside reviewer (measure, then limit, then wording). 045 scorecard last, after 044 and 039, because it reads 044's table and changes the pane after 038/039.
- Two failures = any two of sent back, restarted, abandoned on the same task. The roster says so in the reply and refuses a third restart until the user answers a question; the 3-round cap is replaced.
- Messaging-name cause (to confirm in 043): launched tabs inherit the launching session's Claude Code identity variables (for example `CLAUDE_JOB_DIR` pointing at the PM's job), so `-n <name>` is lost.
- Who: the architect.

## 2026-11-29 — Cleanup details settled while building task 042
- "Stopped for 60 minutes" uses the session's last check-in time (the roster stores no stop time). A session with the same name still running, or any running session whose folder is inside the copy, keeps the copy.
- The copy must be its own git copy (its top folder is itself) and sit on `worktree-<name>`; anything else is kept. Roster has this seen in real data: older copies on branches like `mm/023-...`, so they are kept, not removed.
- The monitor pass is wired through an optional `cleanup` dependency (set in `realMonitorDeps`), so existing tests never touch real folders.
- The hourly slot is stored in a lazily created `cleanup_state` table; a dry run does not use it up.

## 2026-11-29 — Review of task 042: stop time accepted as last check-in (task 042)

- Context: the reviewer noted a developer quiet for hours and then stopped counts as "stopped for hours" at once.
- Decision: accepted. The copy is still only removed when it is clean and adds nothing over its workstream branch, so no work can be lost; the 60 minutes only delays removal. A `stopped_at` column is not worth a schema change now.
- Also: the return report's "Dropbox path" gap is wrong for the live roster (Multi-Manager's folder is `C:\dev\multi-manager`); only the multi-model-ai project points at Dropbox.
- Who: the architect.

## 2026-11-29 — Task 038: how the pane gets In review and Working data

- Context: the pane only lists items addressed to the front desk, so a developer's `done` (addressed to its architect) never reaches it, and `team_health` only counted developers.
- Decision: additive fields only. `team_health` architect rows gain `developer_sessions` (name, state, status, minutes quiet, and `review` = its oldest open done item with minutes waiting). `status` items gain `raised_by_role`. `raise_item` for `info` returns `nudge: null, nudge_skipped: 'collected_in_digest'`. No new item kind, state or table change.
- Decision: against an old roster the pane files done reports by the raiser's name (health role, then a `-dev-` name check), leaves In review empty, and adds the note "developer lines" when an architect has developers but no detail.
- Decision: the digest line starts collapsed (new `isDigestOpen` state); Ready to merge rows keep the Clear button. Fingerprint code is untouched, so wake-ups are unchanged.
- Who: the developer (task 038).

## 2026-11-29 — task 043: launched tabs keep their own messaging name
- Context: launched tabs showed under the project manager's name in `ListAgents`. The launcher and the tab wrapper already removed `CLAUDECODE`, `CLAUDE_PID` and every `CLAUDE_CODE_*` variable, but not `CLAUDE_JOB_DIR`, the launching session's job folder (e.g. `jobs\816ad233`), which the tab then adopted as its own identity.
- Decision: one shared list, `SESSION_IDENTITY_VARS` in `src/launch/wrapper.ts` (each with a why-comment), now including `CLAUDE_JOB_DIR`. The tab wrapper script, `launchEnv` and the front desk's clear list all use it. `MM_*` variables travel in the session settings file, so stripping never touches them. `sessionEnv` untouched (task 041).
- Not changed: running sessions keep their wrong name until relaunched.
- Who: the developer (task 043).

## 2026-11-29 — Task 039: how the "doing now" line is recorded

- Context: the pane mod runs in a sandbox with no Node, so it cannot open the roster's SQLite file; it could only reach the database by spawning a process per tool call.
- Decision: record with an `async` `PreToolUse` command hook (`scripts/activity-hook.ts` → `src/roster/activity-log.ts`), the task's fallback. It opens SQLite bare, one UPSERT into `session_activity`, no schema/migrate run, never blocks, and exits 0 on any error. It does nothing (and never imports `node:sqlite`) without `MM_SESSION_ID`. A missing database file is skipped, not created.
- Decision (send-back round 1): no throttle state and no waiting. Each hook call reads the session's `session_activity` row and writes only when the text changed or the stored time is 60+ s old. The database row is the only state. A path outside the session's folder shows only its file name.
- Decision: `Stop` writes "idle" directly (that hook already has the database open). The monitor gets the action time as a 4th, optional argument of `readActivity`. `team_health` rows gain an additive `doing_now: { action, minutes_ago }` (left out when nothing is recorded); the pane builds "<action>, <age>" from it. The Working line shows the action instead of the state when there is one.
- Who: the developer (task 039).

## 2026-11-29 — Task 044: outcome lines and the two-failures rule

- Decision: `record_outcome` is registered in `src/roster/tools-health.ts` (beside `restart_developer`), not `tools.ts`: another developer held the claim on `tools.ts` and the task allows a different tools file.
- Decision: a mid-task model switch is counted under the model that ran longest (rebuilt from `model_ledger` between the session's start and the record time; a tie goes to the later model). Cost is still summed per call at each call's own model price.
- Decision: `tokens_in` = fresh input + cache writes + cache reads (everything the model read); `tokens_out` = output. Prices are the table in `usage-efficiency/measure/extract.js` (the roster has none), with a dated comment in `quality.ts`.
- Decision: a task is keyed by project name + 3-digit number. `restart_developer` takes the number from the developer's stored label (`NNN-...`) or the `tasks/NNN-` path in its stored task text; if neither, the label itself. Architects should launch developers with a label starting `NNN-`.
- Decision: the second failure and every later one set `seek_guidance`. A `merged` line never does. `override_item` must be a `question` the caller raised that is answered or closed with an answer.

## 2026-11-29 — Task 046: fast outside review timings and time limit

- Context: measured `start_featherweight_review` (glm-5.3-flash) on three merged diffs of this repo, run from the project folder at the same moment, wall-clock start to result. (First attempt failed in 3 minutes with `ECONNREFUSED`: the local Ollama server was not running. Started it hidden, reran, stopped it after.)
  - Small, `0422b00` (Task 022, 2 files, 28 lines): 120 s, job `20261129-083328-223e`.
  - Medium, `c5882e8` (Task 012, 4 files, 131 lines): 111 s, job `20261129-083329-3ced`.
  - Large, `24123ba` (Task 010, 17 files, 867 lines): 117 s, job `20261129-083329-37d9`.
  - Panel `fast` on the medium one, `panel-20261129-083330-447e`: 169 s for all three (glm 100 s `…-ef34`, deepseek 169 s `…-3881`, gpt-oss 50 s `…-9168`).
  - Note: three single reviews ran together with the panel, so times may be a little slower than alone; the tool's "about 25 s" claim did not hold on real diffs.
- Decision: hard limit 3 minutes from start (slowest single 2.0 min, panel 2.8 min). Past it the architect cancels and carries on without the outside review. Slowest single review is under 5 minutes, so the outside review applies to every task (complexity 1-3 single review, 4-5 or shared files a `fast` panel).
- Who: the developer (task 046).

## 2026-11-29 — Task 052: pane Collapse/Show and clutter (goal #143)

- Context: user asked for Collapse/Show and a way back from Hide; the 09:07 screenshot showed five kinds of clutter (old-connection warning, one line per idle workstream, old goals wrapping, project manager listed twice, buttons wrapping).
- Decision: one larger task (052), per the user's "I prefer larger iterations rather than reviewing tiny changes".
- Decision: "Hide" stays (it archives, nothing deleted), and becomes reversible: the roster's `status` gains an additive `hidden` list, and the pane ends Projects with a folded "Hidden (N)" line whose Show buttons un-archive. Alternative rejected: the pane calling `list_projects`/`list_workstreams` itself (two more calls per refresh, and the pane would rebuild the hidden rule).
- Decision: projects fold to one line; default open when anything runs, folded when idle; choice remembered per viewer in a pane setting.
- Decision: idle workstreams fold into one "Idle (N)" line per project; goals of workstreams with no running architect fold into "Other open goals (N)".
- Decision: Working lists developers, plus a manager only when its doing-now line is not idle. Idle managers appear once, under Projects. This removes the project-manager duplicate and the same duplicate for architects.
- Decision: lines with a button never wrap: text is cut with "…"; process counts go last so they are cut first.
- Decision: the "did not load" note stays as a check but becomes one plain line telling the reader to restart the front desk; it disappears once the front desk's roster connection is current.
- Order with usage-efficiency (#877): its task 051 (front desk fresh start) is in flight and edits `hooks/register.tsx` and `hooks/roster-view.ts`. 052 is dispatched only after 051 merges.

## 2026-11-29 — Task 052 implementation details (developer)
- Decision: "Hide project" sits on its own row under an opened project heading, so the heading (now a toggle button) is never cut by it.
- Decision: an architect line drops "(branch …)" when the branch is main or equals the workstream name; it shows otherwise.
- Decision: a goal line too narrow for its spend is cut as one piece (the spend goes first) so it still fits next to Close.
- Decision: when developer detail is missing together with other parts, the new one-line note is its own line beside "Some roster details did not load: …" (which then lists only the other parts).
- Decision: an archived project with a running project manager is neither shown nor listed under hidden (nothing is hidden-and-idle about it).

## 2026-11-29 — Task 053: every user question in the side panel (goal #145)

- Context: #2434 put a user decision inside an info item, and the front desk asked it in chat only; the panel showed nothing waiting. User: "that query does not show in the side panel, it should!"
- Decision: one task (053). Task 052 is already merged, so there is no ordering conflict.
- Decision: the front desk raises its own `question` items (they already route to itself and show in "Needs you"). Answering its own question never nudges itself and closes the item at once; the pane's existing note carries a panel answer into its next turn.
- Decision: one shared sentence in every briefing and command that mentions info items: "A decision for the user is always a question or signoff item, never inside an info item or a chat message alone."
- Decision: the roster warns, never blocks, when an info item looks like it asks the user to decide (a pure word-list helper). Blocking was rejected: a false match would stop a real report.

## 2026-11-29 Task 054 (goal #147): no stuck alarm while work waits on the user
- Context: the project manager was flagged stuck four times (#2439-#2442) while goal #145 waited on the user's sign-off #2438, which its child architect raised. Task 050's waiting rule counted only a manager's own items, and each nudge started a new stuck episode, so alarms piled up.
- Decision: waiting counts open signoff/question items (under 24 h) raised by the session or anyone below it. Rejected: following goal "pointers" between workstreams; goals have no pointer field, and items raised by children cover the real case.
- Decision: while any item below a manager waits on the user, the manager is ok even with other unfinished goals. Its children keep their own checks, and a manager waiting on the user is normally idle.
- Decision: one open stuck item per session. A repeat episode updates that item in place with no new alert; a new item only after the old one is closed. Nudge ladder unchanged.
- Decision: the panel shows "waiting on you: #N" on the manager's line, at most 3 ids.

## 2026-12-18 Task 055 (goal #149): screen control for any session, only with the user's yes
- Context: `windows-mcp` is set up only for two folders (games-chat, gta-v-mods). Every Multi-Manager session runs with --dangerously-skip-permissions, so Claude Code's own ask prompts never fire.
- Decision: the gate is a PreToolUse hook that denies `mcp__windows-mcp__*` calls without an active grant (deny is proven to hold in that mode by the sleep guard). Fails closed. Registered in the user-level settings.json so it also covers plain tabs; not in the plugin's hooks.json (would run twice).
- Decision: one shared copy of windows-mcp on 127.0.0.1 with an auth key, started at Windows sign-in, reached through one user-level `mcpServers` http entry. Measured 2026-12-18: one copy ~100 MB (`uv.exe` 96 MB); one copy per session rejected as too heavy.
- Decision: a yes covers one session for 2 hours or until it stops, revocable from the panel. Rejected: per task (the roster cannot tell when a task's screen work ends) and open-ended per session (a long-lived front desk would hold it for days).
- Decision: two ways to ask: `request_screen_access` (a question item for Multi-Manager sessions) and the user typing exactly "allow screen control" in any tab (a UserPromptSubmit hook; the model cannot type into its own prompt).
- Decision: the same hook refuses Bash/PowerShell commands that start Nuclear Option without a grant ("don't start the game please, come to me for testing"); this path fails open so a fault never blocks all shell use.
- Decision: games-chat and gta-v-mods keep their own copies and stay pre-approved, as today.
- Limit stated to the user: the gate stops ordinary use without a yes; it cannot stop a session that deliberately forges a database row or edits its own config.
- 2026-12-18 (gap check): starting Nuclear Option needs a grant asked with `game: true` ("This includes starting or playing a game." in the question); a plain screen-control yes does not cover it. Plain tabs: "allow screen control and game". Why: the user's wish "don't start the game please, come to me for testing".

## 2026-12-18 Task 055 build details (developer #905)
- Decision: the hook script takes a mode argument (`mcp`, `shell`, `prompt`) instead of reading the event name from its input, so a garbage input still gets the right failure rule (mcp denies, shell allows, prompt never blocks).
- Decision: the shared copy gets its key through the `WINDOWS_MCP_AUTH_KEY` environment variable (windows-mcp supports it), not `--auth-key`, so the key never shows in the process list or a log.
- Decision: active grants reach the panel inside the existing `status` answer (`screen_control`) instead of a third tool; an older roster simply sends none.
- Decision: hook entries in `settings.json` use the same one-string `node "<path>" <mode>` form as the user's other hooks. Port defaults to 8766; `--port` overrides on `install` and `start` (the config URL and start-up file carry it).
- Decision: Nuclear Option's Steam id is 2168680, read from `I:\SteamLibrary\steamapps\appmanifest_2168680.acf` (name "Nuclear Option"); libraries found through `C:\Program Files (x86)\Steam\steamapps\libraryfolders.vdf`.
- 2026-12-18 (review round 1): only the front desk can answer a screen-control request (the tool refuses others, and a grant activates only on a front-desk answer); the typed phrase is ignored in Multi-Manager sessions (they get prompts the user did not type). Remaining limit for plain tabs: a loop or scheduled prompt a model set for itself, of exactly the phrase, would count.

## 2026-12-19 Task 056 (goal #156): screen-access yes-check
- Context: overnight 2026-12-18/19 the user's clear go was refused or wasted four times: "Yes. Stop asking and do" failed the yes rule (a full stop straight after "Yes" plus more words); "Yes" landed on a request whose 2-hour answer window had run out; "Do the AI Vs AI run" was not a yes word; a fresh request ran out unanswered. User, verbatim: "Why do you need me to type yes. I'm fucking telling you here".
- Decision: a clear go in everyday words counts ("yes", "yes, do it", "do it", "go ahead", "do the run", a thumbs-up); any question mark, no/hold word ("not", "wait", "but", "later", "until" ...) or other opener refuses. "stop asking" is read as impatience, not a refusal. Rejected: accepting any answer from the front desk (would turn a "no, wait" typed in a hurry into a yes).
- Decision: a request waits 24 hours for an answer (was 2); access still lasts 2 hours from the yes. Covers an overnight gap. Rejected: no limit (a days-old request should not open the screen) and reviving lapsed requests (two rules where one does).
- Decision: the answer_item reply says whether access opened and, if not, why, so the front desk tells the user at once.
- Decision: the front desk briefing gains one line: answer an open screen request with the user's go words verbatim, from any channel; never ask them to retype yes; never answer without their words.
- Unchanged: only the front desk's answer opens a grant; the typed phrase and the game-start gate as built in 055.

## 2026-12-19 Task 057 (goal #157): wake the front desk on finished work
- Context: game-patches reported finished work as an info item (#2652, "Done and installed: ..."); the panel wakes the front desk only for sign-off, question and blocked items, so the user had to ask. User, verbatim: "so why the fuck did i have to ask? why wasn't the fix completion reported to me?"
- Decision: wake on any `done` item to the front desk, and on an `info` item whose first line reports finished work or results (a word list: done, installed, merged, fixed, results, ready for you ...; "under way", "not yet", "in progress" keep it quiet). Why: the goal is not to depend on each team choosing the right kind; game-patches' real headlines all start that way. Rejected: a flag the raiser sets on info items (relies on the team again); waking on every info item (brings back the empty overnight turns task 049 removed).
- Decision: woken items keep their `info` lane in the panel (news, not something to answer); only the wake key changes.
- Decision: architect and project manager briefings say to raise `done` for finished work; the front desk briefing is left alone (task 056 uses its last length headroom).
- 2026-12-19 Task 056 detail (developer): a request that is already refused (ran out) still reports why when a late answer arrives, so the front desk always gets a screen result. The pane's pop-up shows "Screen control on until HH:MM." or "Screen control not opened: <why>." (the pane's own typecheck and mod tests were not run here; see the return report).
- 2026-12-19 Task 056 send-back 1 (developer): a request already closed never opens access, even when its session runs (reply: "the request was already closed"). Hold words extended with contractions, "let/think/hang", time words and question words so everyday refusals fail safe; full-width ？ counts as ?.
- 2026-12-19 (live check): ran the wake rule over the 28 real info/done reports to the front desk since 18:00 on 2026-12-18. It woke on 9 clear completions (#2629, #2634, #2637, #2641, #2650, #2652, #2658 ...) and stayed quiet on progress notes. Missed: "version 3 is saved", "final SPEAR fix packaged", "fix confirmed on Zak's launch". Added `saved`, `packaged`, `confirmed`, `built` to the finished words (13 of 28 now wake).

## 2026-12-19 Task 056 merge (architect)
- Decision: the outside review showed conditions after a clean opener still passed ("ok, before lunch", "yes as long as it is quick", "approved, subject to review"). Added `before`, `subject`, `should`, `without`, `nothing`, `barring`, `condition`, `long` to the hold words at merge, with test rows. Over-refusing costs the user one plain "ok"; under-refusing opens the screen.

## 2026-12-19 — Task 058: the screen yes-check takes any instruction from the user (goal #159)
Context: "Run the AI Vs AI again, I've been using the cold front mission, so should you." was refused on #2670 ("run" was not a go opener; "should" was a refuse word). I proposed a short list of extra openers (sign-off #2673). The user answered, verbatim: "Oh fuck me it's not that complicated. If I tell you to do something, you do it".
Decision: read that answer as approval and as the rule itself. The opener list is gone. The user's words on a screen request are a go unless they refuse: a question mark, a refuse word (no, wait, later, a condition, a delay, leave/skip/forget/ignore, safe, else, playing, afk), a refuse phrase (in a game, I'll, I will, I'm on/using), a one-word answer that is not a go word, pure thanks/acknowledgement, or no clause that tells (every clause a question, or the user talking about themselves without "telling you"/"want you"). "should", "why", "what", "who", "how" are no longer refuse words; question-shaped clauses are caught by clause shape instead.
Alternatives: the narrower opener list in #2673 (rejected by the user's answer); accepting every answer that has no refuse word (rejected: "thanks", "I'm in a game" and "I'll do it" would open the screen).

## 2026-12-19 — Task 059: a fresh restart never stalls (goal #169)
Context: game-patches (session 939) stalled 15:34-15:53 on 19 Dec. It wrote its resume note (15:33:06), was woken by a developer's message and the Stop hook's new items, merged one report, then left two done reports (#2709, #2710) open "for the fresh session" and went idle. The monitor's restart check refuses while any item addressed to the manager is open, even after the note is written, so each side waited on the other. 892 restarted fine because it had no open reports.
Decision: once the note is written, open items no longer block the restart (the fresh conversation starts with list_items). While a restart is pending, the Stop hook and manager_digest leave the manager alone, so new items wait for the fresh conversation instead of pulling the old one back into work. The note reply and fresh-start prompt say so; the out-of-date "re-arm your timer" line goes. A restart more than 10 minutes late shows in the front desk digest with the best visible reason (paused, still working, or the monitor failed), and the front desk tells the user and nudges a still-working manager once.
Alternatives: tell managers in the briefing to clear items before stopping (rejected: relies on the model, and items keep arriving); restart even while busy (rejected: kills work mid-step); report only, no fix (rejected: the goal asks for a reliable resume).
