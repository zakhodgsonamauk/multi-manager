# Research: similar projects and related AI coding tools (goal #134)

User's request, verbatim: "4. research similar projects on github, and tangential/related ai coding tools/projects and suggest improvements"

Date: 2026-11-28. Method: two Sonnet helper agents ran web searches and read GitHub repos and vendor posts. Star counts and
last-push dates came from the GitHub API on that date. Many feature claims come from READMEs or third-party write-ups.
Anything marked (unverified) was not confirmed at the source. Reddit and Hacker News were not checked in depth.

## 1. Short comparison

### Closest relatives on GitHub

| Project | Stars / last push | What it is | Compared with Multi-Manager |
|---|---|---|---|
| Gas Town (gastownhall/gastown) | 18.9k / Nov 2026 | A "Mayor" Claude acts as front door. Under it sit "rigs" (projects) and "polecats" (workers), one worktree each, with mailboxes and a ledger kept in git. | Closest in shape. Its open issues describe leaked records and patrol loops that fake progress. That supports keeping our 10-minute check in code with no model in it. |
| Orchestrator.inc (OrchestratorInc/agent-orchestrator) | 15.3k / Nov 2026 | Desktop app on Windows, Mac and Linux, plus phone apps. One worktree per task, and a main agent per project that spawns workers. | Closest in UI. Its board has lanes "Working / Needs you / In review / Ready to merge". A reviewer agent reads each PR first, and CI failures go back to the worker that owns them. |
| Tmux-Orchestrator | 1.8k / stale since Jul 2025 | Orchestrator, then PM, then engineers in tmux, with scheduled check-ins. | Same hierarchy idea, but it runs on prompts only: nothing is stored and nothing is enforced. |
| claude-squad | 8.9k / Nov 2026 | Text-screen manager: one tmux session and worktree per agent. | Flat, with no hierarchy. The Windows binary fails. Users ask for a worktree setup hook. |
| vibe-kanban (BloopAI) | 28.8k / Nov 2026 | Web kanban: one issue = branch + terminal + dev server. | Its README says it is being wound down. Users complain about leftover worktrees and a slow refresh. |
| Backlog.md | 7.5k / Nov 2026 | Markdown task files in git, shared by agents. Each task has acceptance criteria and a definition of done. | Very close to our task files, but it has acceptance criteria as fields. |
| mcp_agent_mail | 2.2k / Nov 2026 | Agent inboxes and advisory file leases kept in SQLite. | Like our roster items and claims. |
| ccswarm | 157 / Nov 2026 | Fixed pipeline with a "quorum" of several reviewers. | Interesting review idea. Its README admits key parts are not built yet. |
| container-use (Dagger), Sculptor (Imbue) | 4.1k / 288 | One container per agent. | Stronger isolation than worktrees, but users report connection and lock errors. |
| ccmanager, agent-of-empires, Paradev, Xum (Coder), happy | 1.3k to 24.9k | Session managers and phone clients for many CLIs. | Flat. Paradev has no Windows build. happy is the phone client most like our Remote Control use. |

Gone or fading: Crystal is deprecated (Feb 2026), Roo Code is archived (Kilo carries on), and claude-task-master has had no push since April 2026. Claude Flow, now named Ruflo (82.6k stars), is a large "swarm" toolkit; its claims could not be checked against real use.

### Wider AI coding tools

- **OpenAI Codex.** One sandbox per cloud task. "Auto-review" puts a reviewer agent where the human approval used to be, and OpenAI reports about 200x fewer human stops.
- **GitHub Agent HQ / Mission Control.** One place to steer many agents from different vendors. You can give one task to several agents and compare the results. It keeps an audit log for each agent.
- **Google Jules, Devin.** The user approves a plan before any code is written. Devin can now run child Devins. A "Wiki" of each repo is refreshed automatically, and a strong planner is paired with a cheap executor (unverified).
- **Cursor.** One worktree per parallel agent, plus agents that can use a computer and test the real app. Users complain that agents hang and that there is no shared task list.
- **Kiro, GitHub Spec Kit, BMAD.** Specs come first. Acceptance criteria are written so they can be tested, and a "clarify" pass finds gaps before building starts.
- **Anthropic's multi-agent research system.** An Opus lead with Sonnet workers beat Opus alone by 90%. The main failure was vague task briefs. Tightly coupled work suits multi-agent setups badly.
- **LangGraph.** A pending human question survives a restart, and the answer resumes the exact step that was blocked.
- **Claude Code itself.** "Agent teams" are experimental and off by default: teammate sessions message each other directly. Hooks fire on about 17 lifecycle events.

### Where Multi-Manager already leads

As far as the helpers could check, no other project combines all of these:
- a four-level hierarchy with a stored roster;
- items that flow up to the user and are answered word for word;
- global pause with resume notes;
- a wake-up check that runs in code and costs no model spend;
- stuck detection with restart;
- a model tier for each task;
- spend per goal;
- standing project rules;
- native Windows.

Most competitors are flat session managers.

## 2. Ranked improvement suggestions

These were checked against the current code (2026-11-28). Claims are already released when a session dies. Task files
already have an "Evidence required" section. There is no worktree setup step, no cleanup of old worktrees, and no live view
of what each session is doing.

| # | Suggestion | What changes for the user | Cost | Part it touches | Source |
|---|---|---|---|---|---|
| 1 | **"Needs you" lanes in the pane.** Group by what needs the user (Needs you / In review / Ready to merge / Working) instead of a flat list. Collect non-urgent info items into one digest. | The user sees at a glance what is waiting on them, and gets fewer separate pings. | Small | Front desk pane, roster item states | Orchestrator.inc, vibe-kanban, Mission Control |
| 2 | **Live "doing now" line for each session.** A hook records each session's latest action (editing X, running tests, waiting) into the roster. | The pane shows what each agent is actually doing. Stuck detection gets sharper: no action for N minutes, not just quiet. | Medium | Hooks, roster, pane, stuck ladder | disler observability dashboard, container-use watch, Mission Control |
| 3 | **Testable acceptance criteria in every task file, plus a gap check before dispatch.** Add an "Acceptance criteria" section (given/when/then). A cheap pass flags vague or conflicting tasks before any developer starts. | Fewer send-back rounds. Product questions reach the user once, batched, before work starts, instead of halfway through. | Small | Task template, plan-goal and review-return skills | Backlog.md, Kiro, Spec Kit, Anthropic |
| 4 | **Developer setup step.** A per-project script runs when a temporary copy of the project is made: install packages, copy settings files, pick free ports. | Developers stop losing their first turns to missing packages or port clashes. | Small | Developer launch | claude-squad users, Paradev, container-use |
| 5 | **Evidence gate enforced in code.** The merge step refuses a return that lacks test output lines, or screenshots for visual changes. | Evidence is no longer up to the architect remembering. The user can trust a "done". | Small to medium | Review-return, roster done items | Devin Review, Claude Code hooks, ccswarm |
| 6 | **Cleanup of old temporary copies and branches.** The 10-minute check removes copies and merged branches left by stopped developers. | Keeps the PC lean (a standing user preference) and the repo tidy. | Small | Monitor, stop_developer | vibe-kanban complaints |
| 7 | **Reviewer agent answers routine questions from standing rules.** Before a question reaches the user, a cheap agent checks whether a standing rule already answers it. If so, it answers and quotes the rule, and the user sees it in the digest. | Fewer interruptions. Caution: it must never answer a sign-off or anything needing consent. Only questions a standing rule covers word for word. | Medium | Roster items, standing rules, front desk | Codex Auto-review |
| 8 | **Compare mode for hard tasks.** Run one task twice (for example Sonnet and Opus) in separate copies, and the architect picks the better one. | Better results on the hardest tasks, plus real data to tune the model tiers. | Medium | Developer launch, model tiering, review-return | Agent HQ, Crystal, uzi, Orchestrator.inc |
| 9 | **Restarted developer resumes from a task card.** On restart, the new developer gets a short card: the task, rounds so far, its last return, and what it was doing. | Restarts stop starting cold, and stuck tasks recover faster. | Small to medium | restart_developer, session tasks | Gas Town (persistent identity, short-lived sessions), LangGraph |
| 10 | **Per-session activity log.** A timeline of files touched, tests run and models used, kept in the roster and openable from the pane. | When something goes wrong the user can see what happened without asking the architect. | Medium | Roster, pane | Mission Control audit log, Anthropic tracing, Augment |

Worth watching, not ranked:
- **Claude Code "agent teams".** Sessions message each other directly. If it becomes stable it may replace part of our cross-session nudging.
- **Gas Town and Orchestrator.inc.** The two closest competitors.
- **Remote access from the phone.** A phone-first page for items and pause (Orchestrator.inc, happy) is large and mostly covered by Remote Control today.

Building any of these is new scope and needs the user's go.

## 3. Token-saving ideas passed to the usage-efficiency workstream

- Opus lead with cheaper workers. Anthropic measured it as the best setup; Devin pairs a strong planner with a cheap executor in the same way.
- Multi-agent runs cost about 15x a chat (Anthropic). Only split work that is truly independent.
- Size the review to the task: a deep or second-model review only for high-complexity tasks.
- Restart card: a short "current task card" per developer instead of re-reading the plan (Gas Town ledger).
- Give the woken architect only what changed since the last check, not the full state.
- Use small structured task files, so an agent reads one file instead of the whole plan (Backlog.md, task-master).

## Sources (main)
- https://github.com/gastownhall/gastown
- https://github.com/OrchestratorInc/agent-orchestrator
- https://github.com/smtg-ai/claude-squad
- https://github.com/BloopAI/vibe-kanban
- https://github.com/MrLesk/Backlog.md
- https://github.com/Dicklesworthstone/mcp_agent_mail
- https://github.com/dagger/container-use
- https://github.com/disler/claude-code-hooks-multi-agent-observability
- https://alignment.openai.com/auto-review
- https://github.blog/ai-and-ml/github-copilot/how-to-orchestrate-agents-using-mission-control/
- https://www.anthropic.com/engineering/multi-agent-research-system
- https://cognition.ai/blog/devin-can-now-manage-devins
- https://code.claude.com/docs/en/agent-teams
- https://github.github.com/spec-kit/
- https://docs.langchain.com/oss/python/langgraph/interrupts
