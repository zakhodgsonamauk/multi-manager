// Pure helpers for the front desk pane: turn the roster tools' JSON into what the pane draws,
// the one-line summary, and which toasts are due. No `$` here, so the logic reads plainly.

import type { PaneModelCell, PaneModels, PaneAnswered, PaneArchitect, PaneHidden, PaneItem, PaneItemCategory, PaneLanes, PaneNote, PaneReviewLine, PaneScreenGrant, PaneWorkLine, PaneProject, PaneProjectManager, PaneSessionState, PaneView } from '../types'

// The roster tools' answers, as far as the pane reads them (src/roster/status.ts, tools-health.ts,
// monitor/enforce.ts). Everything is optional-safe: a field the roster stops sending draws as unknown.

export type RosterItem = {
  id: number
  kind: string
  state: string
  body: string
  raised_by?: string | number | null
  created_at?: string
  /** Task 020 adds these to the roster; the pane reads them when present and works out its own when not. */
  category?: string
  project?: string
  /** The raiser's role, sent by a roster from task 038 on; the pane works it out from names when absent. */
  raised_by_role?: string | null
}

export type RosterStatus = {
  projects: {
    name: string
    spend_today_usd: number
    daily_budget_usd: number | null
    /** Absent from a roster older than project managers. */
    project_manager?: { session_id: number; name: string | null; state: string; model: string | null; last_checkin_at: string | null } | null
    workstreams: {
      name: string
      branch: string
      architect: { session_id: number; name: string | null; minutes_since_checkin: number | null; managed_by?: number | null } | null
    }[]
    active_goals: { id: number; workstream: string; text: string; spent_usd: number; budget_usd: number | null }[]
  }[]
  /** The roster from task 052 on: archived projects and workstreams with nothing running. Absent from an older roster. */
  hidden?: { projects?: { name: string }[]; workstreams?: { project: string; name: string }[] }
  /** The roster from task 055 on: active screen-control grants. Absent from an older roster. */
  screen_control?: { grant_id: number; name: string; expires_at: string }[]
  /** The roster from task 020 on; waiting_for_user is then the same as needs_action. */
  needs_action?: (RosterItem & { raised_by: string | null; raised_by_running?: boolean })[]
  for_information?: (RosterItem & { raised_by: string | null; raised_by_running?: boolean })[]
  waiting_for_user: (RosterItem & { raised_by: string | null; raised_by_running?: boolean })[]
}

export type RosterHealth = {
  paused: boolean
  sessions: {
    session_id: number
    name: string | null
    state: 'ok' | 'hung' | 'stalled' | 'dead'
    status: 'busy' | 'idle' | 'unknown'
    minutes_quiet: number | null
    /** From task 039: the latest recorded action and how long ago. Absent from an older roster. */
    doing_now?: { action: string; minutes_ago: number }
    role?: string
    /** From task 038: one entry per developer, with the open done item it waits on. */
    developer_sessions?: { session_id: number; name: string | null; state: string; status: string; minutes_quiet: number | null; doing_now?: { action: string; minutes_ago: number }; review: { item_id: number; minutes_waiting: number | null } | null }[]
    /** From task 054: ids of open items the team waits on the user for (only when waiting). */
    waiting_on_items?: number[]
    developers?: { total: number; ok: number; hung: string[]; stalled: string[]; dead: string[] }
    /** A project manager's architects, nested (the front desk's view). */
    architects?: RosterHealth['sessions']
  }[]
}

export type RosterResources = {
  session_id: number
  name: string | null
  process_count: number
  max_processes: number | null
  over_max: boolean
  binaries: { binary: string; count: number; session_cap: number | null; machine_cap: number | null; machine_count: number; over: boolean }[]
}[]

export type RosterNudge = { to: string | null; message: string }

/** What a screen-control request did with the answer: access on until HH:MM, or not opened and why. */
export type RosterScreenReply = { state: 'active'; until: string } | { state: 'refused'; why: string }

/** What answer_item hands back: a nudge to deliver, or null with a note when the raiser has stopped. */
export type RosterAnswerReply ={ nudge: RosterNudge | null; watcher_nudge?: RosterNudge | null; note?: string; screen?: RosterScreenReply }

/**
 * The text of an MCP result, parsed as the roster's JSON. A tool error throws with the roster's words. An answer
 * that is not JSON (Claude Code swaps a too-big answer for a note like "Error: result (N characters) exceeds
 * maximum allowed tokens...") throws a short plain message naming the tool, so the pane can carry on without it.
 * Every roster tool the pane calls answers in JSON, so none is read as plain text.
 */
export function rosterJson(result: { content: readonly { type: string; text?: string }[]; isError: boolean }, tool = 'roster'): unknown {
  const text = result.content.map(block => (block.type === 'text' ? (block.text ?? '') : '')).join('')
  if (result.isError) throw new Error(text === '' ? 'the roster reported an error' : text)
  try {
    return JSON.parse(text)
  } catch {
    throw new Error(`the roster's ${tool} answer could not be read (it may be too big): ${oneLine(text, 120)}`)
  }
}

const plural = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`

/** The kinds of item, in the words the pane uses. */
const KIND_WORDS: Record<string, [string, string]> = {
  signoff: ['sign-off', 'sign-offs'],
  question: ['question', 'questions'],
  blocked: ['blocker', 'blockers'],
  done: ['done report', 'done reports'],
  info: ['note', 'notes'],
}

export function kindWord(kind: string, count = 1): string {
  const words = KIND_WORDS[kind] ?? ['item', 'items']
  return count === 1 ? words[0] : words[1]
}

function minutesSince(iso: string | undefined, now: number): number | null {
  if (iso === undefined) return null
  const at = Date.parse(iso)
  return Number.isNaN(at) ? null : Math.max(0, Math.floor((now - at) / 60_000))
}

/** The item ids a session's health row says it waits on the user for; empty for an older roster. */
function waitingIds(health: { waiting_on_items?: unknown } | undefined): number[] {
  const ids = health?.waiting_on_items
  return Array.isArray(ids) ? ids.filter((x): x is number => typeof x === 'number') : []
}

/** "waiting on you: #1, #2, #3, …": the first three ids, then an ellipsis. */
export function waitingText(ids: readonly number[]): string {
  return `waiting on you: ${ids.slice(0, 3).map(id => `#${id}`).join(', ')}${ids.length > 3 ? ', …' : ''}`
}

const waitingField = (health: { waiting_on_items?: unknown } | undefined): { waitingText?: string } => {
  const ids = waitingIds(health)
  return ids.length > 0 ? { waitingText: waitingText(ids) } : {}
}

function sessionState(health: RosterHealth['sessions'][number] | undefined): PaneSessionState {
  if (health === undefined) return 'no news'
  if (health.state === 'dead') return 'dead'
  if (waitingIds(health).length > 0) return 'waiting'
  if (health.state === 'hung' || health.state === 'stalled') return 'stuck'
  return health.status === 'unknown' ? 'no news' : health.status
}

/** "editing src/a.ts, 3 min ago" from the roster's doing_now, or null when it is missing or odd. */
function doingNowText(value: unknown): string | null {
  if (!isRecord(value) || typeof value.action !== 'string' || value.action === '') return null
  const minutes = numOrNull(value.minutes_ago)
  return minutes === null ? value.action : `${value.action}, ${doingAge(minutes)}`
}

/** "just now" under a minute, then "N min ago", then "N h ago". */
export function doingAge(minutes: number): string {
  if (minutes < 1) return 'just now'
  return minutes < 60 ? `${minutes} min ago` : `${Math.floor(minutes / 60)} h ago`
}

type Developers = { total: number; ok: number; hung: string[]; stalled: string[]; dead: string[] }

/** The developers object as the roster sent it, with every missing or odd field made safe. */
function developersOf(value: unknown): Developers | undefined {
  if (!isRecord(value)) return undefined
  return { total: num(value.total), ok: num(value.ok), hung: strings(value.hung), stalled: strings(value.stalled), dead: strings(value.dead) }
}

function developersLine(devs: Developers): string | null {
  if (devs.total === 0) return null
  const stuck = [...devs.hung, ...devs.stalled]
  const parts = [`${devs.ok} fine`]
  if (stuck.length > 0) parts.push(`${stuck.length} stuck: ${stuck.join(', ')}`)
  if (devs.dead.length > 0) parts.push(`${devs.dead.length} dead: ${devs.dead.join(', ')}`)
  return `${plural(devs.total, 'developer')} (${parts.join('; ')})`
}

function processesLine(resources: RosterResources[number] | undefined): string | null {
  if (resources === undefined) return null
  const max = numOrNull(resources.max_processes)
  const limit = max === null ? '' : ` (limit ${max})`
  return `${plural(num(resources.process_count), 'process', 'processes')}${limit}`
}

const num = (value: unknown, fallback = 0): number => (typeof value === 'number' && Number.isFinite(value) ? value : fallback)
const numOrNull = (value: unknown): number | null => (typeof value === 'number' && Number.isFinite(value) ? value : null)
const str = (value: unknown): string => (typeof value === 'string' ? value : '')
const strings = (value: unknown): string[] => (Array.isArray(value) ? value.filter((x): x is string => typeof x === 'string') : [])

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)

/** What buildView takes: each answer as the roster sent it, or undefined when that call failed. */
export type RosterAnswers = {
  status?: unknown
  health?: unknown
  items?: unknown
  resources?: unknown
  /** What model_scorecard answered; undefined when the tool is missing (an older roster): the Models section is then left out. */
  scorecard?: unknown
  /** Plain lines for calls that failed outright (their answer is undefined). */
  failures?: readonly string[]
}

/** One round of roster answers, joined into the pane's view. An odd answer leaves its part empty and adds a note. */
export function buildView(input: RosterAnswers, now: number): PaneView {
  const missing: string[] = []
  /** An array the roster should have sent: `what` goes in the note when it is not one, unless that call failed already. */
  const list = <T>(value: unknown, what: string, isFailed: boolean): T[] => {
    if (Array.isArray(value)) return value.filter(isRecord) as T[]
    if (!isFailed) missing.push(what)
    return []
  }
  const status = (isRecord(input.status) ? input.status : {}) as Partial<RosterStatus>
  const isStatusFailed = input.status === undefined
  const waitingForUser = list<RosterStatus['waiting_for_user'][number]>(status.waiting_for_user, 'waiting items', isStatusFailed)
  const statusProjects = list<RosterStatus['projects'][number]>(status.projects, 'projects', isStatusFailed)
  const healthAnswer = (isRecord(input.health) ? input.health : {}) as Partial<RosterHealth>
  const healthSessions = list<RosterHealth['sessions'][number]>(healthAnswer.sessions, 'developer health', input.health === undefined)
  const items = list<RosterItem>(input.items, 'open items', input.items === undefined)
  const resourceRows = list<RosterResources[number]>(input.resources, 'process counts', input.resources === undefined)

  // A project manager's architects come nested under it: flatten so every session is found by id.
  const flatHealth = (sessions: RosterHealth['sessions']): RosterHealth['sessions'] =>
    sessions.flatMap(s => [s, ...flatHealth(Array.isArray(s.architects) ? s.architects.filter(isRecord) : [])])
  const health = new Map(flatHealth(healthSessions).map(s => [s.session_id, s]))
  const resources = new Map(resourceRows.map(r => [r.session_id, r]))
  // The 020 roster splits its answer into needs_action and for_information (waiting_for_user is needs_action only);
  // an older one has waiting_for_user alone. Read every list so each item gets its raiser's name either way.
  const named = [
    ...waitingForUser,
    ...list<RosterStatus['waiting_for_user'][number]>(status.needs_action, 'items needing action', true),
    ...list<RosterStatus['waiting_for_user'][number]>(status.for_information, 'information items', true),
  ]
  const raisedBy = new Map(named.map(i => [i.id, i.raised_by]))
  const raiserRole = new Map(named.flatMap(i => (typeof i.raised_by_role === 'string' ? [[i.id, i.raised_by_role] as const] : [])))
  // An older roster sends no raised_by_running: count its raisers as running, as before.
  const stopped = new Set(named.filter(i => i.raised_by !== null && i.raised_by_running === false).map(i => i.id))

  const projects: PaneProject[] = statusProjects.map(p => {
    const workstreams = list<RosterStatus['projects'][number]['workstreams'][number]>(p.workstreams, `workstreams of ${String(p.name)}`, false)
    const goals = list<RosterStatus['projects'][number]['active_goals'][number]>(p.active_goals, `goals of ${String(p.name)}`, false)
    // No project_manager field (an older roster) or null: no project manager line, and no note about it.
    const pm = isRecord(p.project_manager) ? p.project_manager : null
    const projectManager: PaneProjectManager | null =
      pm === null
        ? null
        : {
            sessionId: num(pm.session_id),
            name: typeof pm.name === 'string' ? pm.name : `session #${String(pm.session_id)}`,
            state: sessionState(health.get(num(pm.session_id))),
            ...waitingField(health.get(num(pm.session_id))),
            model: typeof pm.model === 'string' ? pm.model : null,
          }
    return {
      name: str(p.name),
      spendTodayUsd: num(p.spend_today_usd),
      dailyBudgetUsd: numOrNull(p.daily_budget_usd),
      projectManager,
      workstreams: workstreams.map(w => {
        const a = isRecord(w.architect) ? w.architect : null
        if (a === null) return { name: str(w.name), branch: str(w.branch), architect: null, isManaged: false }
        const h = health.get(a.session_id)
        const devs = developersOf(h?.developers)
        const architect: PaneArchitect = {
          sessionId: num(a.session_id),
          name: typeof a.name === 'string' ? a.name : `session #${String(a.session_id)}`,
          state: sessionState(h),
          ...waitingField(h),
          minutesQuiet: numOrNull(h?.minutes_quiet) ?? numOrNull(a.minutes_since_checkin),
          developers: devs === undefined ? null : developersLine(devs),
          troubledDevelopers: devs === undefined ? [] : [...devs.hung, ...devs.stalled, ...devs.dead],
          processes: processesLine(resources.get(a.session_id)),
        }
        return { name: str(w.name), branch: str(w.branch), architect, isManaged: projectManager !== null && a.managed_by === projectManager.sessionId }
      }),
      goals: goals.map(g => ({ id: num(g.id), workstream: str(g.workstream), text: str(g.text), spentUsd: num(g.spent_usd), budgetUsd: numOrNull(g.budget_usd) })),
    }
  })

  const waiting: PaneItem[] = items
    .filter(i => i.state === 'open')
    .map(i => {
      const named = raisedBy.get(i.id)
      // The front desk's own questions to the user show "front desk" as who asked, not its session name.
      const raiser = raiserRole.get(i.id) === 'front-desk' ? 'front desk' : (named ?? (typeof i.raised_by === 'string' ? i.raised_by : null))
      return {
        id: i.id,
        kind: i.kind,
        body: str(i.body),
        raisedBy: raiser,
        project: typeof i.project === 'string' && i.project !== '' ? i.project : projectOf(raiser, projects.map(p => p.name)),
        category: categoryOf(i.kind, i.category),
        isRaiserStopped: stopped.has(i.id),
        minutesAgo: minutesSince(i.created_at, now),
      }
    })
  const action = waiting.filter(i => i.category === 'action').sort((a, b) => byAge(b, a) || a.id - b.id)
  const info = waiting.filter(i => i.category === 'info').sort((a, b) => byAge(a, b) || b.id - a.id)

  // Lanes. A session's role comes from the item (roster 038+), else from the health list by name, else from its name.
  const flatSessions = flatHealth(healthSessions)
  const roleByName = new Map(flatSessions.flatMap(s => (typeof s.name === 'string' && typeof s.role === 'string' ? [[s.name, s.role] as const] : [])))
  const roleOf = (item: PaneItem): string =>
    raiserRole.get(item.id) ?? (item.raisedBy === null ? 'architect' : (roleByName.get(item.raisedBy) ?? (item.raisedBy.includes('-dev-') ? 'developer' : 'architect')))
  const needsYou = action
  const readyToMerge = waiting.filter(i => i.kind === 'done' && roleOf(i) !== 'developer').sort((a, b) => byAge(b, a) || a.id - b.id)
  const digestItems = waiting.filter(i => i.kind === 'info')
  const byProject = new Map<string, number>()
  for (const i of digestItems) byProject.set(i.project ?? 'other', (byProject.get(i.project ?? 'other') ?? 0) + 1)

  const inReview: PaneReviewLine[] = []
  const working: PaneWorkLine[] = []
  let isDeveloperDetailMissing = false
  const visit = (s: RosterHealth['sessions'][number], architectName: string): void => {
    for (const d of Array.isArray(s.developer_sessions) ? s.developer_sessions.filter(isRecord) : []) {
      if (d.state !== 'dead') {
        const label = typeof d.name === 'string' ? d.name : `session #${String(d.session_id)}`
        working.push({ name: label, role: 'developer', state: sessionState({ ...s, ...d, waiting_on_items: undefined } as RosterHealth['sessions'][number]), doingNow: doingNowText(d.doing_now) })
        if (isRecord(d.review)) inReview.push({ task: label, architect: architectName, itemId: num(d.review.item_id), minutesWaiting: numOrNull(d.review.minutes_waiting) })
      }
    }
    if (!Array.isArray(s.developer_sessions) && s.developers !== undefined && num(s.developers.total) > 0) isDeveloperDetailMissing = true
  }
  for (const s of flatSessions) {
    if (s.state === 'dead') continue
    const name = typeof s.name === 'string' ? s.name : `session #${String(s.session_id)}`
    const role = s.role === 'project-manager' ? 'project-manager' : s.role === 'architect' || s.architects === undefined ? 'architect' : 'project-manager'
    if (s.role === 'developer') continue
    // An idle manager shows once, under Projects; only a busy or stuck one is "happening now".
    const state = sessionState(s)
    if (state === 'busy' || state === 'stuck') working.push({ name, role, state, doingNow: doingNowText(s.doing_now) })
    visit(s, name)
  }
  // A developer's own done item also lands in In review when the roster (an item raised to the front desk) names it.
  for (const i of waiting) {
    if (i.kind === 'done' && roleOf(i) === 'developer' && !inReview.some(r => r.itemId === i.id)) {
      inReview.push({ task: i.raisedBy ?? `item #${i.id}`, architect: 'front desk', itemId: i.id, minutesWaiting: i.minutesAgo })
    }
  }
  inReview.sort((a, b) => (b.minutesWaiting ?? -1) - (a.minutesWaiting ?? -1) || a.itemId - b.itemId)
  const lanes: PaneLanes = {
    needsYou,
    readyToMerge,
    inReview,
    working,
    digest: { total: digestItems.length, byProject: [...byProject].map(([project, count]) => ({ project, count })).sort((a, b) => b.count - a.count || a.project.localeCompare(b.project)) },
  }

  const overLimits: string[] = []
  for (const r of resourceRows) {
    const who = typeof r.name === 'string' ? r.name : `session #${String(r.session_id)}`
    if (r.over_max === true) overLimits.push(`${who}: ${num(r.process_count)} processes, limit ${String(numOrNull(r.max_processes) ?? 'unknown')}`)
    const binaries = Array.isArray(r.binaries) ? r.binaries.filter(isRecord) : []
    for (const b of binaries.filter(x => x.over === true)) {
      const sessionCap = numOrNull(b.session_cap)
      const cap =
        sessionCap !== null && num(b.count) > sessionCap
          ? `${num(b.count)} of ${sessionCap} allowed`
          : `${num(b.machine_count)} machine-wide, ${String(numOrNull(b.machine_cap) ?? 'unknown')} allowed`
      overLimits.push(`${who}: ${str(b.binary)} ${cap}`)
    }
  }

  const notes = [...(input.failures ?? [])]
  if (missing.length > 0) notes.push(`Some roster details did not load: ${missing.join(', ')}.`)
  if (isDeveloperDetailMissing) notes.push(OLD_ROSTER_NOTE)
  return { projects, waiting, action, info, lanes, models: readModels(input.scorecard), hidden: readHidden(status.hidden), screenControl: readScreenControl(status.screen_control), isPaused: isRecord(input.health) && input.health.paused === true, overLimits, notes, fetchedAt: now }
}

/** The roster's active screen-control grants; anything odd (or an older roster that sends none) reads as none. */
export function readScreenControl(value: unknown): PaneScreenGrant[] {
  if (!Array.isArray(value)) return []
  return value.filter(isRecord).flatMap(g => {
    const expiresAt = Date.parse(str(g.expires_at))
    return typeof g.grant_id === 'number' && Number.isFinite(expiresAt) ? [{ grantId: g.grant_id, name: str(g.name), expiresAt }] : []
  })
}

/** "Screen control: mm-shop-main until 14:32" (the user's local time). */
export function screenControlLine(g: PaneScreenGrant): string {
  const d = new Date(g.expiresAt)
  const two = (n: number): string => String(n).padStart(2, '0')
  return `Screen control: ${g.name} until ${two(d.getHours())}:${two(d.getMinutes())}`
}

/** The one line shown when the front desk's roster connection predates the developer lines (tasks 038/039). */
export const OLD_ROSTER_NOTE = "Front desk's roster connection is older than the pane: restart the front desk to see developers and In review."

/** The hidden list as the pane keeps it; anything odd (or an older roster with none) is an empty list. */
export function readHidden(value: unknown): PaneHidden {
  if (!isRecord(value)) return { projects: [], workstreams: [] }
  const projects = Array.isArray(value.projects) ? value.projects.filter(isRecord).flatMap(p => (typeof p.name === 'string' ? [p.name] : [])) : []
  const workstreams = Array.isArray(value.workstreams)
    ? value.workstreams.filter(isRecord).flatMap(w => (typeof w.project === 'string' && typeof w.name === 'string' ? [{ project: w.project, name: w.name }] : []))
    : []
  return { projects, workstreams }
}

// ---- Folding and fitting (task 052) --------------------------------------------------------------------------------

/** Managers running in a project: its project manager plus its architects. */
export function runningCount(p: PaneProject): number {
  return (p.projectManager === null ? 0 : 1) + p.workstreams.filter(w => w.architect !== null).length
}

/** A project is idle when no project manager and no architect runs. */
export const isProjectIdle = (p: PaneProject): boolean => runningCount(p) === 0

/** Folded when the user chose so; with no choice saved: folded while idle, open while anything runs. */
export function isProjectFolded(p: PaneProject, folds: Readonly<Record<string, boolean>>): boolean {
  return folds[p.name] ?? isProjectIdle(p)
}

function spendText(p: PaneProject): string {
  return `today ${money(p.spendTodayUsd)}${p.dailyBudgetUsd === null ? '' : ` of ${money(p.dailyBudgetUsd)}`}`
}

/** The project's heading line, as a toggle: "▸ shop · today $3.20 · 2 running, 1 goal" folded, "▾ shop · spent today $3.20" open. */
export function projectLine(p: PaneProject, isFolded: boolean): string {
  if (!isFolded) return `▾ ${p.name} · spent ${spendText(p)}`
  const running = runningCount(p)
  const parts = [running > 0 ? `${running} running` : '', p.goals.length > 0 ? plural(p.goals.length, 'goal') : ''].filter(x => x !== '')
  return `▸ ${p.name} · ${spendText(p)} · ${parts.length === 0 ? 'idle' : parts.join(', ')}`
}

/** How many characters a line's text may use so that, with its button on the same row, nothing wraps. */
export function lineBudget(width: number, buttonLabel = '', indent = 2): number {
  return Math.max(12, width - indent - (buttonLabel === '' ? 0 : buttonLabel.length + 4))
}

/** The folded line of a project's idle workstreams: "▸ Idle (5): research, quality-metrics, …". */
export function idleLine(names: readonly string[], isOpen: boolean, max: number): string {
  return oneLine(`${isOpen ? '▾' : '▸'} Idle (${names.length})${isOpen ? '' : `: ${names.join(', ')}`}`, max)
}

/** One architect line, the useful part first and the process count last (cut first): "main: mm-x — idle, quiet 2 min, 26 processes". */
export function architectLine(w: { name: string; branch: string }, a: PaneArchitect, max: number): string {
  const place = w.branch === 'main' || w.branch === w.name ? w.name : `${w.name} (branch ${w.branch})`
  const quiet = a.minutesQuiet === null ? '' : `, quiet ${a.minutesQuiet} min`
  const processes = a.processes === null ? '' : `, ${a.processes}`
  return oneLine(`${place}: ${a.name} — ${a.waitingText ?? a.state}${quiet}${processes}`, max)
}

/** A goal on one line, cut to fit: "Goal #3 (main): Build check… · $1.25 of $5.00". */
export function goalLine(g: PaneProject['goals'][number], max: number): string {
  const head = `Goal #${g.id} (${g.workstream}): `
  const tail = ` · ${money(g.spentUsd)}${g.budgetUsd === null ? '' : ` of ${money(g.budgetUsd)}`}`
  const room = max - head.length - tail.length
  // Too narrow for the whole line: cut the line as one piece, the spend going first.
  if (room < 8) return oneLine(`${head}${g.text}${tail}`, max)
  return `${head}${oneLine(g.text, room)}${tail}`
}

/** True when the goal's workstream has a running architect (or is the project manager's own seat while it runs). */
export function isGoalRunning(p: PaneProject, g: PaneProject['goals'][number]): boolean {
  const ws = p.workstreams.find(w => w.name.toLowerCase() === g.workstream.toLowerCase())
  return ws === undefined ? p.projectManager !== null : ws.architect !== null
}

/** The scorecard as the pane keeps it, or null for anything that is not one (the tool is missing or answered oddly). */
export function readModels(value: unknown): PaneModels | null {
  if (!isRecord(value) || !Array.isArray(value.cells)) return null
  const cells = value.cells.filter(isRecord).flatMap((c): PaneModelCell[] => {
    const band = c.band
    if (typeof c.model !== 'string' || (band !== 'low' && band !== 'middle' && band !== 'high')) return []
    return [
      {
        model: c.model,
        band,
        tasks: num(c.tasks),
        mergeRateText: typeof c.merge_rate_text === 'string' ? c.merge_rate_text : 'not enough data yet',
        isRateKnown: isRecord(c.merge_rate),
        avgRounds: numOrNull(c.avg_rounds),
        restarts: num(c.restarts),
        abandoned: num(c.abandoned),
        costPerMerged: numOrNull(c.cost_per_merged),
        costMissing: num(c.cost_missing),
      },
    ]
  })
  return { totalTasks: num(value.total_tasks, cells.reduce((n, c) => n + c.tasks, 0)), cells }
}

export const MODEL_BANDS = ['low', 'middle', 'high'] as const

/** The collapsed Models line: "Models: 12 tasks recorded, not enough data yet". */
export function modelsLine(models: PaneModels, isOpen: boolean): string {
  const known = models.cells.filter(c => c.isRateKnown).length
  const detail = known === 0 ? 'not enough data yet' : `${known} of ${models.cells.length} model and band groups have enough data`
  return `${isOpen ? '▾' : '▸'} Models: ${plural(models.totalTasks, 'task')} recorded, ${detail}`
}

/** One table row of the expanded Models section: model, counts, first-time rate, rounds, restarts, abandoned, cost. */
export function modelRow(c: PaneModelCell): string {
  const name = c.model.charAt(0).toUpperCase() + c.model.slice(1)
  const rounds = c.avgRounds === null ? 'no merges yet' : `${c.avgRounds} rounds to merge`
  const cost = c.costPerMerged === null ? 'no cost yet' : `${money(c.costPerMerged)} per merged task${c.costMissing > 0 ? ` (cost missing on ${c.costMissing})` : ''}`
  return `${name}: ${plural(c.tasks, 'task')} · first time ${c.mergeRateText} · ${rounds} · ${c.restarts} restarted · ${c.abandoned} abandoned · ${cost}`
}

/** Sign-offs, questions and blockers need the user; everything else is information. A category the roster sends wins. */
export function categoryOf(kind: string, given?: unknown): PaneItemCategory {
  if (given === 'action' || given === 'info') return given
  return kind === 'signoff' || kind === 'question' || kind === 'blocked' ? 'action' : 'info'
}

/** The project a session name belongs to: names look like "mm-<project>-...", so the longest project name that fits. */
export function projectOf(raiser: string | null, projects: readonly string[]): string | null {
  if (raiser === null) return null
  const found = projects.filter(p => p !== '' && (raiser === `mm-${p}` || raiser.startsWith(`mm-${p}-`)))
  return found.sort((a, b) => b.length - a.length)[0] ?? null
}

/** Compares by age in minutes (smaller is newer); an item with no age counts as the newest. */
function byAge(a: PaneItem, b: PaneItem): number {
  return (a.minutesAgo ?? -1) - (b.minutesAgo ?? -1)
}

export function ageText(minutes: number | null): string {
  if (minutes === null) return ''
  if (minutes < 120) return `${minutes} min ago`
  const hours = Math.floor(minutes / 60)
  return hours < 48 ? `${hours} h ago` : `${Math.floor(hours / 24)} d ago`
}

/** "Updates (5): improvements 2, usage-efficiency 3". */
export function digestLine(digest: PaneLanes['digest']): string {
  const parts = digest.byProject.map(p => `${p.project} ${p.count}`)
  return `Updates (${digest.total})${parts.length === 0 ? '' : `: ${parts.join(', ')}`}`
}

/** One In review line: task, architect, how long it has waited. */
export function reviewLine(r: PaneReviewLine): string {
  const waited = r.minutesWaiting === null ? '' : `, waiting ${ageText(r.minutesWaiting).replace(' ago', '')}`
  return `${r.task} · ${r.architect}${waited}`
}

/** One Working line: name, role, then what it is doing and how long ago (task 039), or its state when nothing is recorded. */
export function workLine(w: PaneWorkLine): string {
  return `${w.name} (${w.role}) — ${w.doingNow ?? w.state}`
}

/** The compact line for an information item: kind, project, raiser, age, then the first line of its body. */
export function infoLine(item: PaneItem, max = 70): string {
  const head = [`#${item.id} ${kindWord(item.kind)}`, item.project, item.raisedBy, ageText(item.minutesAgo)].filter(x => x !== null && x !== '')
  const first = item.body.split('\n').find(line => line.trim() !== '') ?? ''
  return oneLine(`${head.join(' · ')}${first === '' ? '' : ` · ${first}`}`, max)
}

const DAY_MS = 24 * 60 * 60 * 1000

/** Answers sent from the panel in the last 24 hours. */
export function pruneAnswered(list: readonly PaneAnswered[], now: number): PaneAnswered[] {
  return list.filter(a => now - a.at < DAY_MS)
}

export function recentLine(a: PaneAnswered, now: number): string {
  const minutes = Math.max(0, Math.floor((now - a.at) / 60_000))
  return `#${a.id} ${kindWord(a.kind)}${a.project === null ? '' : `, ${a.project}`}: ${oneLine(a.answer, 80)} (${ageText(minutes)})`
}

/**
 * The note handed to the front desk model about what the user did from the panel, or undefined when nothing is queued.
 * Answers are quoted exactly as typed.
 */
export function paneNotesText(notes: readonly PaneNote[]): string | undefined {
  if (notes.length === 0) return undefined
  const parts = notes.map(n => {
    const from = n.raisedBy === null ? '' : `, from ${n.raisedBy}`
    return n.answer === undefined
      ? `cleared item #${n.id} (${n.kind}${from})`
      : `answered item #${n.id} (${n.kind}${from}): "${n.answer}" — do not answer it again`
  })
  return `Multi-Manager pane: since your last turn the user, from the side panel, ${parts.join('; ')}.`
}

/** Every architect in the view, with its place. */
export function architects(view: PaneView): { project: string; workstream: string; architect: PaneArchitect }[] {
  return view.projects.flatMap(p =>
    p.workstreams.flatMap(w => (w.architect === null ? [] : [{ project: p.name, workstream: w.name, architect: w.architect }])),
  )
}

/** The band and status line: one line, or undefined when there is nothing to say. */
export function summaryLine(view: PaneView | null): string | undefined {
  if (view === null) return undefined
  const parts: string[] = []
  const byKind = new Map<string, number>()
  for (const item of view.waiting) byKind.set(item.kind, (byKind.get(item.kind) ?? 0) + 1)
  for (const [kind, count] of byKind) parts.push(`${count} ${kindWord(kind, count)} waiting`)
  const all = architects(view).map(a => a.architect)
  const stuck = all.filter(a => a.state === 'stuck').length + all.reduce((n, a) => n + a.troubledDevelopers.length, 0)
  const dead = all.filter(a => a.state === 'dead').length
  const busy = all.filter(a => a.state === 'busy').length
  if (stuck > 0) parts.push(`${stuck} stuck`)
  if (dead > 0) parts.push(`${dead} dead`)
  if (busy > 0) parts.push(`${plural(busy, 'architect')} busy`)
  if (view.isPaused) parts.push('paused')
  return parts.length === 0 ? undefined : `MM: ${parts.join(' · ')}`
}

/** Trouble keys ("<name>:stuck", "<name>:dead") for every session in trouble now. */
export function troubleKeys(view: PaneView): string[] {
  const keys: string[] = []
  for (const { architect } of architects(view)) {
    if (architect.state === 'stuck' || architect.state === 'dead') keys.push(`${architect.name}:${architect.state}`)
    for (const dev of architect.troubledDevelopers) keys.push(`${dev}:stuck`)
  }
  return keys
}

/** The toasts due for this view, and the announced sets to keep. */
export function dueToasts(
  view: PaneView,
  announced: { items: readonly number[]; trouble: readonly string[] },
): { toasts: string[]; items: number[]; trouble: string[] } {
  const toasts: string[] = []
  const seenItems = new Set(announced.items)
  for (const item of view.waiting) {
    if (seenItems.has(item.id)) continue
    const from = item.raisedBy === null ? '' : ` from ${item.raisedBy}`
    toasts.push(`New ${kindWord(item.kind)}${from}: ${oneLine(item.body, 80)}`)
  }
  const seenTrouble = new Set(announced.trouble)
  const trouble = troubleKeys(view)
  for (const key of trouble) {
    if (seenTrouble.has(key)) continue
    const cut = key.lastIndexOf(':')
    const name = key.slice(0, cut)
    toasts.push(key.slice(cut + 1) === 'dead' ? `${name} has stopped unexpectedly` : `${name} looks stuck`)
  }
  // Items stay announced while they wait; trouble is forgotten once it clears, so a new episode toasts again.
  return { toasts, items: view.waiting.map(i => i.id), trouble }
}

export function oneLine(text: string, max: number): string {
  const flat = text.replace(/\s+/g, ' ').trim()
  return flat.length <= max ? flat : `${flat.slice(0, max - 1)}…`
}

/** A body quoted verbatim as Markdown: every line kept, each behind "> ". */
export function quote(body: string): string {
  return body
    .split('\n')
    .map(line => `> ${line}`)
    .join('\n')
}

export function money(usd: number): string {
  return `$${usd.toFixed(2)}`
}

/** The slash command the front desk's timer fires. */
export const TICK_COMMAND = 'multi-manager:tick'

/** What the front desk's timer prompt looks like to `prompt.submit`: only the timer's own firing counts, never one the user typed. */
export function isScheduledTick(e: { text: string; origin: { kind: string }; command?: { name: string } }): boolean {
  if (e.origin.kind !== 'scheduled-trigger') return false
  return e.command?.name === TICK_COMMAND || e.text.trim().split(/\s+/)[0] === `/${TICK_COMMAND}`
}

/** The check-in the panel itself starts (`$.command.run`, or the fallback prompt): origin is this plugin, not the timer. */
export function isPanelTick(e: { text: string; origin: { kind: string; name?: string }; command?: { name: string } }): boolean {
  if (e.origin.kind !== 'plugin' || e.origin.name !== 'multi-manager') return false
  return e.command?.name === TICK_COMMAND || e.text.trim().split(/\s+/)[0] === `/${TICK_COMMAND}` || e.text.startsWith(CHECK_IN_OPENING)
}

/** How every check-in line the panel submits begins (the transcript reader matches the same words: src/monitor/transcript.ts). */
export const CHECK_IN_OPENING = 'The Multi-Manager check-in is due'

/** A `CronCreate` that arms the front desk's old timer: its prompt is the tick command. */
export function isTickTimerPrompt(prompt: unknown): boolean {
  return typeof prompt === 'string' && prompt.trim().split(/\s+/)[0] === `/${TICK_COMMAND}`
}

/** What the model reads when it tries to arm the tick timer while the panel runs check-ins. */
export const timerRefusal = (isManager: boolean): string =>
  `No timer needed: the Multi-Manager panel runs ${isManager ? 'your' : "the front desk's"} check-ins itself and starts a check-in turn when something needs you. Do not arm a timer and do not retry.`

/** Rides along with the first timer-fired check-in after the panel took over, so the model removes its own timer. */
export const timerNotice = (isManager: boolean): string =>
  `The Multi-Manager panel now runs ${isManager ? 'your' : 'the front desk'} check-ins itself. Call CronList and CronDelete the job whose prompt is /multi-manager:tick; do not arm another. Then carry on with this check-in as usual.`

/** What `front_desk_digest` answers (the parts the pane reads). */
export type RosterDigest = { quiet: boolean; paused: boolean; fingerprint: string; actionKeys?: string[]; newItems?: { id: number; kind: string; wakes?: boolean }[]; actors?: { id: number; name: string; action: string }[] }

/** The digest if it has the expected shape, else undefined (an odd answer lets the tick through). */
export function readDigest(value: unknown): RosterDigest | undefined {
  if (typeof value !== 'object' || value === null) return undefined
  const d = value as Record<string, unknown>
  if (typeof d.quiet !== 'boolean' || typeof d.paused !== 'boolean' || typeof d.fingerprint !== 'string') return undefined
  // action_keys is what newer roster servers add; an older server's digest lacks it and is judged as before.
  const keys = Array.isArray(d.action_keys) && d.action_keys.every(k => typeof k === 'string') ? (d.action_keys as string[]) : undefined
  const rows = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.filter((r): r is Record<string, unknown> => typeof r === 'object' && r !== null) : [])
  const newItems = rows(d.new_items).flatMap(r => (typeof r.id === 'number' && typeof r.kind === 'string' ? [{ id: r.id, kind: r.kind, ...(r.wakes === true ? { wakes: true } : {}) }] : []))
  const actors = rows(d.act_on).flatMap(r =>
    typeof r.id === 'number' && typeof r.name === 'string' && typeof r.action === 'string' ? [{ id: r.id, name: r.name, action: r.action }] : [],
  )
  return { quiet: d.quiet, paused: d.paused, fingerprint: d.fingerprint, ...(keys === undefined ? {} : { actionKeys: keys, newItems, actors }) }
}

/** What the pane says about the last check it swallowed (shown in the band and status line). */
export type LastCheck = { at: number; word: 'all quiet' | 'nothing new' | 'paused' }

/**
 * What to do with a scheduled check-in, given the digest (undefined when it could not be had: roster away, digest tool
 * missing, odd answer) and the fingerprint of the last check-in let through (null: none yet).
 * Never drops on a missing digest.
 */
export type TickDecision =
  | { action: 'pass' }
  | { action: 'pass-with-digest'; fingerprint: string; fresh?: string[] }
  | { action: 'drop'; word: LastCheck['word']; forgetFingerprint: boolean; remember?: string }

export function decideTick(digest: RosterDigest | undefined, lastFingerprint: string | null): TickDecision {
  if (digest === undefined) return { action: 'pass' }
  // Paused: the tick would only say "paused — tick skipped", and the pane shows paused already. The fingerprint is
  // forgotten, so a problem shown before the pause gets a turn again after the resume.
  if (digest.paused) return { action: 'drop', word: 'paused', forgetFingerprint: true }
  // Quiet: forget the fingerprint, so trouble that goes and comes back is shown again.
  if (digest.quiet) return { action: 'drop', word: 'all quiet', forgetFingerprint: true }
  if (digest.actionKeys !== undefined) {
    // A newer roster server lists only what needs action (new sign-off, question and blocked items, sessions to nudge,
    // restart or report, a refresh, and finished-work reports: done items and notes that report results). The remembered
    // text is the keys shown at the last turn: a turn starts only for a key not in it. Progress notes, nudge counts and
    // sessions that left the list never start one.
    const shown = new Set(lastFingerprint === null || lastFingerprint === '' ? [] : lastFingerprint.split('|'))
    const fresh = digest.actionKeys.filter(k => !shown.has(k))
    const keys = digest.actionKeys.join('|')
    if (fresh.length === 0) return { action: 'drop', word: 'nothing new', forgetFingerprint: false, remember: keys }
    return { action: 'pass-with-digest', fingerprint: keys, fresh }
  }
  if (digest.fingerprint === lastFingerprint) return { action: 'drop', word: 'nothing new', forgetFingerprint: false }
  return { action: 'pass-with-digest', fingerprint: digest.fingerprint }
}

/**
 * Between check-ins (the 15-second peek) only a new item key ("n<id>": sign-off, question, blocked, finished-work report)
 * starts a turn. A session's rung (a nudge count rising, restart, report) and a refresh wait for the 10-minute check-in:
 * peeking every 15 s would burn the whole nudge ladder in seconds. The other keys stay unshown, so that check-in still
 * acts on them. Returns undefined when the peek stays silent.
 */
export function earlyPeekDecision(decision: TickDecision, previousFingerprint: string | null): TickDecision | undefined {
  if (decision.action !== 'pass-with-digest' || decision.fresh === undefined) return undefined
  const items = decision.fresh.filter(k => /^n[0-9]+$/.test(k))
  if (items.length === 0) return undefined
  const shown = previousFingerprint === null || previousFingerprint === '' ? [] : previousFingerprint.split('|')
  return { action: 'pass-with-digest', fingerprint: [...shown, ...items].join('|'), fresh: items }
}

/**
 * The one line a check-in turn shows in the chat: what is new, in a few words, never the digest. `fresh` are the action
 * keys not shown yet ("n2410", "a7:nudge", "r3"); without them (an older roster server, or no digest) it is a generic line.
 */
export function checkInText(digest: RosterDigest | undefined, fresh: readonly string[] | undefined): string {
  if (digest === undefined) return `${CHECK_IN_OPENING}: no digest from the roster, call your digest tool.`
  if (fresh === undefined) return `${CHECK_IN_OPENING}: something changed, see the digest.`
  const items = fresh.flatMap(k => {
    const id = /^n(\d+)$/.exec(k)?.[1]
    if (id === undefined) return []
    const item = digest.newItems?.find(i => i.id === Number(id))
    // A woken note reads "report" (the plain word for it is "note", which sounds like nothing to do).
    const word = item === undefined ? undefined : item.kind === 'info' && item.wakes === true ? 'report' : kindWord(item.kind)
    return [`#${id}${word === undefined ? '' : ` ${word}`}`]
  })
  const shownItems = items.length > 4 ? [...items.slice(0, 4), `+${items.length - 4} more`] : items
  const parts: string[] = []
  if (items.length > 0) parts.push(`${items.length} new ${items.length === 1 ? 'item' : 'items'} (${shownItems.join(', ')})`)
  const actors = fresh.flatMap(k => {
    const m = /^a(\d+):(\w+)(?::\d+)?$/.exec(k)
    if (m === null) return []
    const who = digest.actors?.find(a => a.id === Number(m[1]))?.name ?? `session #${m[1]}`
    return [`${who.replace(/^mm-/, '')} ${m[2]}`]
  })
  if (actors.length > 0) parts.push(actors.length > 3 ? `${actors.slice(0, 3).join(', ')} +${actors.length - 3} more` : actors.join(', '))
  if (fresh.some(k => /^r\d+$/.test(k))) parts.push('refresh due')
  return `${CHECK_IN_OPENING}: ${parts.length === 0 ? 'something needs you' : parts.join('; ')}.`
}

/** "Last check 09:40 — all quiet" (local time). */
export function lastCheckText(check: LastCheck): string {
  const d = new Date(check.at)
  const two = (n: number): string => String(n).padStart(2, '0')
  return `Last check ${two(d.getHours())}:${two(d.getMinutes())} — ${check.word}`
}

/** The band and status line with the last swallowed check-in added. */
export function bandLine(view: PaneView | null, check: LastCheck | null): string | undefined {
  const line = summaryLine(view)
  if (check === null) return line
  const text = lastCheckText(check)
  return line === undefined ? `MM: ${text}` : `${line} · ${text}`
}

/** The context entry that carries the digest to the model on a check-in that is let through. */
export function digestContext(digest: unknown): string {
  return `Multi-Manager check-in digest (from the pane; act from this, do not call status or team_health unless it lacks a detail you need): ${JSON.stringify(digest)}`
}

// ---- Front desk fresh start (task 051) -------------------------------------------------------------------------
// When the front desk's conversation is big and the user has been away, the pane has the front desk write a handover
// note, then clears the conversation and starts the front desk again. The decision is pure so the tests can run it on
// a simulated clock; any doubt means no fresh start.

/** The user must have typed nothing for this long. */
export const FRESH_QUIET_MS = 30 * 60_000
/** A request whose note never came is dropped after this long (the managers' own limit). */
export const FRESH_REQUEST_TTL_MS = 30 * 60_000
/** After a request expired, no new one for this long. */
export const FRESH_COOLDOWN_MS = 2 * 60 * 60_000
/** A "start me again" mark older than this is dropped unsent: the moment has gone. */
export const FRESH_PENDING_MAX_MS = 10 * 60_000
/** A failing or missing fresh-start tool (an old roster) is not asked again for this long. */
export const FRESH_RETRY_MS = 5 * 60_000
/** The one line that asks for the note. It opens like every check-in the panel starts, so it is not counted as the user's activity. */
export const FRESH_LINE = `${CHECK_IN_OPENING}: fresh start. Write your handover note with front_desk_note, then stop.`
/** The command that starts the front desk again after the clear. */
export const FRESH_START_COMMAND = 'multi-manager:front-desk'

/** What `front_desk_fresh_start` answers; every time is on the roster's own clock (`now`). */
export type FreshState = {
  now: number
  limit_tokens: number
  requested_at: number | null
  note_ready: boolean
  expired_at: number | null
  pending_at: number | null
  unseen_open: number
}

/** Reads the roster's answer, or undefined when it is not what the pane expects (an old or odd roster). */
export function readFreshState(value: unknown): FreshState | undefined {
  if (typeof value !== 'object' || value === null) return undefined
  const v = value as Record<string, unknown>
  const num = (x: unknown): number | null => (typeof x === 'number' && Number.isFinite(x) ? x : null)
  const now = num(v.now)
  const limit = num(v.limit_tokens)
  const unseen = num(v.unseen_open)
  if (now === null || limit === null || limit <= 0 || unseen === null || typeof v.note_ready !== 'boolean') return undefined
  return { now, limit_tokens: limit, requested_at: num(v.requested_at), note_ready: v.note_ready, expired_at: num(v.expired_at), pending_at: num(v.pending_at), unseen_open: unseen }
}

/** A prompt a person sent (the terminal, the phone, a channel), as against one the system, a timer, a session or this panel sent. */
export function isHumanPrompt(origin: { kind: string }): boolean {
  return ['composer', 'bridge', 'channel', 'auto-continuation', 'sdk'].includes(origin.kind)
}

export type FreshDecision = 'none' | 'request' | 'cancel' | 'expire' | 'clear' | 'send-start' | 'drop-pending'

/**
 * What the pane does next. The caller has already ruled out a turn running and the panel's own check-in in flight
 * (except for the pending mark, which waits for nothing). `tokens` is undefined when the size is unknown: then never.
 */
export function decideFreshStart(input: { state: FreshState; tokens: number | undefined; userQuietMs: number }): FreshDecision {
  const { state: s, tokens, userQuietMs } = input
  if (s.pending_at !== null) return s.now - s.pending_at <= FRESH_PENDING_MAX_MS ? 'send-start' : 'drop-pending'
  const isOver = tokens !== undefined && tokens > s.limit_tokens
  if (s.requested_at !== null) {
    const asked = s.now - s.requested_at
    // The user typed since the request: off (their quiet time starts over by itself). The conversation no longer big, or its
    // size unknown: off too, but with the cool-down, so a size that flickers cannot start a billed note turn every few minutes.
    if (userQuietMs < asked) return 'cancel'
    if (!isOver) return 'expire'
    if (s.note_ready) return 'clear'
    return asked > FRESH_REQUEST_TTL_MS ? 'expire' : 'none'
  }
  if (!isOver || userQuietMs < FRESH_QUIET_MS || s.unseen_open > 0) return 'none'
  if (s.expired_at !== null && s.now - s.expired_at < FRESH_COOLDOWN_MS) return 'none'
  return 'request'
}
