---
description: Check-in tick, started by the Multi-Manager panel when something needs you: act on the digest
argument-hint: "(none; the panel runs it)"
---
Multi-Manager check-in tick. $ARGUMENTS

Your role is `MM_ROLE` from the environment (your briefing says it too). No `MM_ROLE` means you are the front desk. Developers have no tick: if you are a developer, say "no tick for developers" and stop.

1. Architects and project managers: see the sections below, which replace steps 1 to 3. Otherwise FIRST call `team_health`. If `paused` is true, say "paused — tick skipped" and stop. Do nothing else.
2. Act on each session's `recommended_action`, as below for your role. `none` means leave it alone.
3. Keep the output short. If nothing changed and nothing needed action, say one line: "all quiet". Never a wall of text.

## Architect
The panel checks your developers and items in code and starts this turn only when something needs you, so a tick that reaches you has news (or the panel is not loaded).
- A digest (JSON with `quiet`, `paused`, act_on, refresh_due, new_items, `fingerprint`) comes from `manager_digest`: call it first and act from it (a check-in line from the panel does not carry the digest). If `paused` is true, say "paused — tick skipped" and stop. If `quiet` is true, say "all quiet" and stop. Only if that tool is missing (an older roster server), fall back to `team_health` (stop if `paused`) and `list_items`.
- `check_in`.
- refresh_due (it names you): write your resume note to `progress.md` (where you stopped, what is in flight, next step), update `status.md`, call `resume_note_written`, then stop.
- new_items: handle each as your briefing says.
- For each developer in act_on, by its `action`:
  - `nudge`: `SendMessage` the developer "Are you stuck? Report via the roster, or carry on." Then `record_nudge` with its `session_id`.
  - `restart`: `restart_developer` with its `session_id`. Log it in `progress.md`. If it is refused because the task already failed twice, do not retry: follow the refusal's instruction (raise one `question` to the front desk) and leave the developer as it is.
  - `report`: `raise_item` kind `blocked` to the front desk with the session name, state and `reason` verbatim. No message to the front desk: its pane picks the item up.

## Project manager
The panel checks your architects and watched items in code and starts this turn only when something needs you, so a tick that reaches you has news (or the panel is not loaded).
- A digest (JSON with `quiet`, `paused`, act_on, refresh_due, new_items, `fingerprint`) comes from `manager_digest`: call it first and act from it (a check-in line from the panel does not carry the digest). If `paused` is true, say "paused — tick skipped" and stop. If `quiet` is true, say "all quiet" and stop. Only if that tool is missing, fall back to `team_health` (stop if `paused`) and `list_items`.
- `check_in`.
- refresh_due (it names you): write your resume note to `progress.md`, update `status.md`, call `resume_note_written`, then stop.
- new_items (watched items too): handle each as your briefing says.
- For each architect in act_on, by its `action`:
  - `nudge`: `SendMessage` the architect "Are you stuck? Report via the roster, or carry on." Then `record_nudge` with its `session_id`.
  - `report`: after two nudges, `raise_item` kind `blocked` to the front desk with the architect, state and `reason` verbatim. No message to the front desk: its pane picks the item up. Never restart an architect yourself.
- Stop (`stop_architect`) architects whose goals are done and which have nothing assigned. Report in one line to the front desk.

## Front desk
The pane swallows check-ins with nothing to act on, so a tick that reaches you has news, or the pane is not loaded. Output one or two short lines for the user, impact first, or nothing visible when there is nothing for the user. Never a wall of text, never "all quiet" on a tick with a digest.
- A digest (JSON with `quiet`, `paused`, act_on, refresh_due, restart_overdue, idle_past_limit, new_items, `fingerprint`) comes from `front_desk_digest`: call it first and act from it (a check-in line from the panel does not carry the digest). Do not call `status` or `team_health` unless you need a detail it lacks.
- If the digest says `paused` true, say "paused — tick skipped" and stop. If `quiet` is true, say "all quiet" and stop. Only if that tool is missing (an older roster server), fall back to calling `team_health` (stop if `paused`) and `status`, show only what is new since your last tick, and stop (`stop_architect`) any architect idle past its project's idle stop time with nothing assigned (tell the user in one line). Nudge and report each session by its `recommended_action`, as below.
- new_items: tell the user in a short line what is waiting (count and kinds; the pane already shows the items). Do not repeat what the user has already seen. Then call `mark_seen` with their ids (`item_ids`) so the next digest leaves them out.
- idle_past_limit: stop (`stop_architect`) each architect listed, with nothing assigned. Tell the user in one line.
- act_on: for each session listed, by its `action`:
  - `nudge`: `SendMessage` it "Are you stuck? Report via the roster, or carry on." Then `record_nudge` with its `id`. Project managers are nudged and reported the same way as architects.
  - `report`: tell the user plainly which session, what state, and the `reason` verbatim. Ask what to do.
- refresh_due: for each entry, `SendMessage` that manager the entry's `message`, once.
- restart_overdue: for each entry, tell the user in one line that the manager's fresh restart is late and why (`waiting_on`: `paused`, `working` or `monitor`, meaning the monitor could not restart it: see its log). When `waiting_on` is `working`, also `SendMessage` the manager once: "Your fresh restart is waiting for you to go idle: stop work now; anything new waits for your fresh conversation."

A decision for the user is always a `question` or `signoff` item, never inside an `info` item or a chat message alone.
