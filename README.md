# Multi-Manager

A Claude Code plugin (in design) for giving high-level direction to several software projects at
once from a single Claude Code conversation.

One user-facing **front desk** session launches and directs **architect** sessions (one per project
workstream), and each architect directs its own **developer** agents. A busy project can also have a
**project manager** between the front desk and its architects: front desk, then project manager, then
architects, then developers. A shared local roster tracks
projects, who reports to whom, escalations, sign-offs, spend and resource use.

Status: stage 1 (core) — front desk, roster, architects in Windows Terminal tabs. Windows 11 first.

## Setup (development)

Requires Node 25+, Claude Code 2.1.306+, Windows Terminal.

    npm install
    node scripts/install-terminal-profile.ts   # Terminal picks it up within seconds; restart it if not
    .claude\check.cmd                          # type check, lint, tests

`/multi-manager:front-desk` also installs the Terminal profile, so the second step is optional.

The roster MCP server is declared inline in `.claude-plugin/plugin.json` (`mcpServers`), so it only loads
as part of the plugin. There is deliberately no `.mcp.json` at the repo root: Claude Code would read one as
a project MCP config in any session opened in this folder, where `${CLAUDE_PLUGIN_ROOT}` is unset.

The front desk pane is a mod (Claude Code's plugin UI layer): `hooks/register.tsx`, named under `modules`
in `hooks/hooks.json` beside the classic SessionStart/Stop hooks, with its state contract in
`types/index.d.ts`. It has its own checks, which need the `claude` CLI:

    npm run check:mod    # tsc against the plugin API, claude plugin validate, mod tests (mod-test/)

`npm run typecheck:mod` reads the API types from `.claude-plugin/types/` (gitignored), which Claude Code
writes there whenever it loads this folder with `--plugin-dir` (the front desk does). `npm run test:mod`
stages the mod alone in a temporary folder and runs `claude plugin test` there, because the kit would
otherwise try to run the Node suites in `test/` too.

## Use

Double-click `front-desk.bat` in this repo. A pop-up asks which team to open, and remembers your last
choice:

- **My main team (no folder)**: the shared roster on this PC (`~/.claude/multi-manager/roster.db`),
  opened in this repo's folder. This is the team the old command line opened.
- **A cluster folder**: browse for it, or paste the path. Each cluster folder is a separate team: its
  front desk, and every architect and developer that front desk launches, keep their roster in
  `<folder>\.multi-manager\roster.db` (with a `.gitignore`, so a git repo does not see it). Two folders
  never see each other's projects, sessions or sign-offs, nor the main team's.

Tick "Reachable from my phone" for Remote Control (`front-desk.bat remote` opens the pop-up with it
ticked). OK opens the front desk in its own Windows Terminal window, named `mm-front-desk` for the main
team and `mm-front-desk-<folder name>` for a cluster; Cancel opens nothing. It needs Node and PowerShell 7 (`pwsh`), and says so in a message box if
either is missing or the launch fails.

A cluster folder inside Dropbox (or any synced folder) syncs a live database: use it from one PC only,
or pick a folder outside sync.

The front desk tab runs with `--dangerously-skip-permissions`, the same permission mode as the
architects (otherwise cross-session messages are held for approval), and with the full-screen layout so
the pane docks beside the chat. It already runs `/multi-manager:front-desk`. Other commands: `/multi-manager:pane`, `/multi-manager:add-project`, `/multi-manager:status`,
`/multi-manager:start-architect`, `/multi-manager:stop-architect`. Architects open as tabs in the
`multi-manager` Windows Terminal window; switch to a tab to talk to one directly. Stopping an architect
closes its tab.

**Project managers:** one per project, launched by the front desk (`launch_project_manager`; ask for one,
or accept its suggestion when a project has several workstreams running at once; `stop_project_manager`
stops it). It sorts your input into pieces, and for each one adds the workstream, creates the goal,
launches or nudges the right architect (`/multi-manager:pm-intake`), watches for overlap (same files,
migrations, production releases) and reports one line per piece. It never builds, never approves a
sign-off, and never restarts an architect. Without one, the front desk routes work straight to an
architect. Architects' sign-offs and questions go directly to the front desk; the project manager
watches them. Status, team health and the pane show who manages whom.

**Standing rules:** rules you state once for a project (for example "no production deploy without my
go") are stored per project with `set_project_rules`, word for word, and shown to every session in that
project at start-up instead of being pasted into each goal.

Architects run a light workflow with `/multi-manager:plan-goal`, `/multi-manager:dispatch`,
`/multi-manager:review-return` and `/multi-manager:wrap-goal`. Plans and state live in the project
(`docs/multi-manager/`: status, numbered task files, decisions, progress), from `templates/architect/`.

**Front desk pane:** once the session is the front desk, a pane beside the chat shows every project and
workstream, each architect (busy, idle, stuck or dead, minutes quiet, its developers, processes against
its limit), active goals, spend today, and everything waiting for you, each quoted word for word with a
field to type your answer (Approve / Reject buttons on the phone app). Stop an architect or pause and
resume everything from there. It opens by itself where Claude Code docks panes beside the transcript
(fullscreen terminal); elsewhere run `/multi-manager:pane`. A one-line summary sits above the prompt and
in the status line, and a toast appears when something new waits for you or a session gets stuck. It
refreshes every 15 seconds. Answers typed there are stored exactly as typed, and the pane passes the
"check roster item" message to the architect itself (or asks the front desk to, if it cannot).

**Folder trust:** the first time an architect opens in a project folder Claude Code has never
trusted, the tab shows the trust prompt and the session does not start until you accept it there.
Folders only ever opened with `--dangerously-skip-permissions` count as never trusted.

**Terminal window environment:** a `multi-manager` window keeps the environment it was created with.
If one was first opened from a polluted environment (tabs not appearing in the front desk's agent
list), stop all its tabs and close it before launching again.

Everything Multi-Manager records (projects, sessions, sign-offs, limits) lives only on your own PC: in
the cluster folder's `.multi-manager\roster.db` for a cluster front desk, otherwise (the main team) in
`~/.claude/multi-manager/roster.db` (override with `MM_ROSTER_DB`; the pop-up's main team always uses this default). Nothing personal is stored in this repo.
`node scripts/dump-roster.ts` prints it.


## Backup backends

When Claude usage runs out, a session can fall back on another model. `src/backends/` defines each one as plain
data plus a readiness check (`checkBackend`, which never throws and answers `{ ready, model, contextTokens, note }`).
Nothing launches on them yet. Order of preference: `glm`, then `box`, then `strata`. Keys are named by environment
variable only; no key value is stored anywhere.

- `claude`: the normal subscription. Nothing to set up.
- `glm`: Ollama on this PC (`localhost:11434`) must be running and list `glm-5.3:cloud`.
- `box`: the LeaderGPU box. The private network must be connected, the box LLM running, and the user environment
  variable `LEADERGPU_LLM_KEY` set (falls back to the same name under `HKCU\Environment`). The model and its
  conversation length are read from the box; a "slowed" box is reported.
- `strata`: Strata must be open with a model loaded (`127.0.0.1:47831`), and litellm installed once with
  `python -m pip install "litellm[proxy]"`. One shared litellm is started for the first session that needs it and
  stopped when the last one ends.

## Optional developer setup script

When a developer gets a new copy of a project, Multi-Manager runs a setup step in the copy before the tab opens (never on a restart of an existing copy). If the project has `.multi-manager/dev-setup.ps1` (committed on the workstream branch), it is run with PowerShell in the new copy, with `MM_PROJECT_FOLDER`, `MM_DEV_COPY` and `MM_DEV_PORT` set, and it owns package installs. Without the script, the built-in default runs `npm ci` only when the copy has a `package-lock.json` and no `node_modules` in it or any parent folder. In both cases untracked `.env`, `.env.*` and `.claude/settings.local.json` files are copied from the project folder when the copy lacks them. The step is capped at 5 minutes, runs hidden, and logs to `<project>/.claude/worktrees/<name>.setup.log`. A failure never blocks the launch: the developer's start prompt names the log. Each developer also gets a free local port as `MM_DEV_PORT`.
