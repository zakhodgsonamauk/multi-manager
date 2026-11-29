// Tests of the pane's folding (task 052): project fold, Hidden with Show, idle workstreams, other goals, widths.
// The roster here is a small recorder; the data in `shotRoster` is what the front desk showed at 09:07 on 2026-11-29.

import { expect, mock, test } from 'claude-code/testing'
import type { On } from 'claude-code'
import type { Engine, MockClock } from 'claude-code/testing'

const START_FRONT_DESK = 'mcp__plugin_multi-manager_roster__start_front_desk'

const paneAt = (bodyColumns: number) =>
  ({
    plugin: 'multi-manager',
    component: 'Pane',
    requestId: 'multi-manager',
    props: { title: 'Multi-Manager', isFocused: false, bodyColumns, placement: 'dock', scroll: { offset: 0, bodyRows: 80 }, view: {} },
  }) as const

type Answers = { status: unknown; team_health: unknown; list_items: unknown; resources: unknown }

/** A roster the test can read back: every call is recorded; the archive tools answer with an empty object. */
function recorder(answers: Answers) {
  const calls: { tool: string; args: Record<string, unknown> }[] = []
  const install = (on: On): void => {
    on('mcp.connect', () => ({ value: { isConnected: true, server: 'plugin:multi-manager:roster' } }))
    on('mcp.call', (_, e) => {
      calls.push({ tool: e.tool, args: e.args as Record<string, unknown> })
      const answer = e.tool in answers ? answers[e.tool as keyof Answers] : e.tool.startsWith('archive_') ? {} : undefined
      if (answer === undefined) throw new Error(`unexpected roster tool ${e.tool}`)
      return { value: { content: [{ type: 'text', text: JSON.stringify(answer) }], isError: false } }
    })
    on('ui.toast', () => ({ value: undefined }))
    on('ui.status', () => ({ value: undefined }))
    on('ui.open', () => ({ value: { isPlaced: true } }))
    on('session.start', (_, e) => ({ cwd: e.cwd }))
    on('tool.call', () => ({ result: {} }))
    on('ui.render', ($, e) => {
      const { Text } = $.ui.resolve(e)
      return <Text>engine</Text>
    })
  }
  return { install, calls, of: (tool: string) => calls.filter(c => c.tool === tool).map(c => c.args) }
}

async function startFrontDesk($: Engine, clock: MockClock) {
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.tool.call({ tool: START_FRONT_DESK } as never)
  await clock.settle()
}

const NOW = Date.parse('2026-11-29T09:07:00.000Z')

const idleWs = (name: string) => ({ name, branch: 'main', architect: null })
const goal = (id: number, workstream: string, text: string) => ({ id, workstream, text, state: 'active', spent_usd: 0.5, budget_usd: null })
const quietHealth = { paused: false, sessions: [] as unknown[] }

/** One quiet project: no manager, nothing running. */
const idleProject = (name: string, extra: Record<string, unknown> = {}) => ({
  name,
  folder: `C:/code/${name}`,
  spend_today_usd: 0,
  daily_budget_usd: null,
  workstreams: [idleWs('main')],
  active_goals: [],
  open_items: [],
  ...extra,
})

const runningProject = (extra: Record<string, unknown> = {}) =>
  idleProject('shop', {
    spend_today_usd: 3.2,
    daily_budget_usd: 20,
    workstreams: [{ name: 'main', branch: 'main', architect: { session_id: 2, name: 'mm-shop-main', minutes_since_checkin: 1 } }, idleWs('ui')],
    ...extra,
  })

const answersFor = (projects: unknown[], hidden?: unknown, health: unknown = quietHealth): Answers => ({
  status: { generated_at: '2026-11-29T09:07:00.000Z', waiting_for_user: [], ...(hidden === undefined ? {} : { hidden }), projects },
  team_health: health,
  list_items: [],
  resources: [],
})

const drawn = async (ui: { findAll: (query: object) => Promise<unknown> }): Promise<string[]> => {
  const nodes = (await ui.findAll({})) as { type: string; text?: string; props: { label?: string } }[]
  return nodes.filter(n => n.type === 'Text' || n.type === 'Button').map(n => (n.type === 'Button' ? `[${n.props.label ?? ''}]` : (n.text ?? '')))
}

async function mountWith($: Engine, on: On, clock: MockClock, answers: Answers, width = 80) {
  mock.env(on, {})
  const roster = recorder(answers)
  roster.install(on)
  await startFrontDesk($, clock)
  const ui = await $.ui.mount({ ...paneAt(width), surface: 'desktop' })
  return { ui, roster }
}

// ---- Criteria 1 and 2: project fold -------------------------------------------------------------------------------

test('a project with nothing running is one folded line; one with a running architect is open', async ($, on) => {
  const clock = mock.clock(on, { now: NOW })
  const { ui } = await mountWith($, on, clock, answersFor([runningProject(), idleProject('blog', { spend_today_usd: 1.5, active_goals: [goal(7, 'main', 'Theme')] })]))
  const lines = await drawn(ui)
  expect(lines).toContain('[▾ shop · spent today $3.20 of $20.00]')
  expect(lines).toContain('[▸ blog · today $1.50 · 1 goal]')
  expect(lines.some(l => /^ +main: mm-shop-main/.test(l))).toBe(true)
  // Folded: none of blog's own lines are drawn.
  expect(lines.some(l => /Goal #7/.test(l))).toBe(false)
  expect(lines.some(l => /Hide project/.test(l))).toBe(false)
  await ui.unmount()
})

test('a project with nothing at all says idle, and a count names running managers and goals', async ($, on) => {
  const clock = mock.clock(on, { now: NOW })
  const pm = { session_id: 10, name: 'mm-ops-pm', state: 'running', model: 'opus', last_checkin_at: null }
  const { ui } = await mountWith($, on, clock, answersFor([idleProject('ops', { project_manager: pm }), idleProject('blog')]))
  const lines = await drawn(ui)
  expect(lines).toContain('[▸ blog · today $0.00 · idle]')
  // A project manager counts as running: ops is open by default.
  expect(lines.some(l => /^\[▾ ops/.test(l))).toBe(true)
  await ui.unmount()
})

test('the heading toggle flips a project and a saved choice beats the default on the next refresh', async ($, on) => {
  const clock = mock.clock(on, { now: NOW })
  const { ui } = await mountWith($, on, clock, answersFor([runningProject(), idleProject('blog')]))
  await ui.press({ key: 'project-toggle-blog' })
  expect(await drawn(ui)).toContain('[▾ blog · spent today $0.00]')
  await ui.press({ key: 'project-toggle-shop' })
  expect((await drawn(ui)).some(l => /^\[▸ shop · today \$3\.20 of \$20\.00 · 1 running/.test(l))).toBe(true)
  // A refresh (the poll) keeps the choices: shop stays folded although it runs, blog open although idle.
  await clock.advance(15_000)
  const lines = await drawn(ui)
  expect(lines.some(l => /^\[▸ shop/.test(l))).toBe(true)
  expect(lines.some(l => /^\[▾ blog/.test(l))).toBe(true)
  await ui.press({ key: 'project-toggle-shop' })
  expect((await drawn(ui)).some(l => /^\[▾ shop/.test(l))).toBe(true)
  await ui.unmount()
})

// ---- Criterion 4: Hidden and Show ------------------------------------------------------------------------------------

test('Hidden (2) ends the Projects section folded; opened, Show calls the archive tools with archived false', async ($, on) => {
  const clock = mock.clock(on, { now: NOW })
  const hidden = { projects: [{ name: 'nuclear-option' }], workstreams: [{ project: 'shop', name: 'old-ui' }] }
  const { ui, roster } = await mountWith($, on, clock, answersFor([runningProject()], hidden))
  let lines = await drawn(ui)
  expect(lines).toContain('[▸ Hidden (2)]')
  expect(lines.some(l => /nuclear-option/.test(l))).toBe(false)
  // Projects section: the Hidden line comes after the last project line.
  expect(lines.indexOf('[▸ Hidden (2)]')).toBeGreaterThan(lines.findIndex(l => /^\[▾ shop/.test(l)))
  await ui.press({ key: 'hidden-toggle' })
  lines = await drawn(ui)
  expect(lines.some(l => /nuclear-option \(project\)/.test(l))).toBe(true)
  expect(lines.some(l => /shop\/old-ui/.test(l))).toBe(true)
  await ui.press({ key: 'show-project-nuclear-option' })
  expect(roster.of('archive_project')).toEqual([{ project: 'nuclear-option', archived: false }])
  await ui.press({ key: 'show-ws-shop-old-ui' })
  expect(roster.of('archive_workstream')).toEqual([{ project: 'shop', workstream: 'old-ui', archived: false }])
  // The pane refreshed after each press (status asked again).
  expect(roster.of('status').length).toBeGreaterThan(2)
  await ui.unmount()
})

// ---- Criterion 6: idle workstreams -----------------------------------------------------------------------------------

test('five idle workstreams are one folded Idle (5) line; opened, five lines with Hide buttons', async ($, on) => {
  const clock = mock.clock(on, { now: NOW })
  const names = ['research', 'quality-metrics', 'pane-status', 'usage-efficiency', 'polish']
  const project = runningProject({
    workstreams: [{ name: 'main', branch: 'main', architect: { session_id: 2, name: 'mm-shop-main', minutes_since_checkin: 1 } }, ...names.map(idleWs)],
  })
  const { ui } = await mountWith($, on, clock, answersFor([project]))
  let lines = await drawn(ui)
  expect(lines.some(l => /^ +main: mm-shop-main/.test(l))).toBe(true)
  expect(lines).toContain('[  ▸ Idle (5): research, quality-metrics, pane-status, usage-efficiency, polish]')
  expect(lines.some(l => /no architect running/.test(l))).toBe(false)
  await ui.press({ key: 'idle-toggle-shop' })
  lines = await drawn(ui)
  expect(lines).toContain('[  ▾ Idle (5)]')
  expect(lines.filter(l => /no architect running/.test(l))).toHaveLength(5)
  for (const n of names) expect(await ui.find({ type: 'Button', key: `hide-ws-shop-${n}` })).toBeDefined()
  await ui.unmount()
})

// ---- Criterion 7: goals ----------------------------------------------------------------------------------------------

test('a goal on a running architect is one line; the other open goals fold, with Close when opened', async ($, on) => {
  const clock = mock.clock(on, { now: NOW })
  const project = runningProject({ active_goals: [goal(3, 'main', 'Build checkout'), goal(4, 'ui', 'Old goal'), goal(5, 'ui', 'Older goal')] })
  const { ui, roster } = await mountWith($, on, clock, answersFor([project]))
  let lines = await drawn(ui)
  expect(lines.some(l => /Goal #3 \(main\): Build checkout/.test(l))).toBe(true)
  expect(lines).toContain('[  ▸ Other open goals (2)]')
  expect(lines.some(l => /Goal #4|Goal #5/.test(l))).toBe(false)
  await ui.press({ key: 'goals-toggle-shop' })
  lines = await drawn(ui)
  expect(lines.some(l => /Goal #4/.test(l))).toBe(true)
  expect(lines.some(l => /Goal #5/.test(l))).toBe(true)
  await ui.press({ key: 'goal-close-4' })
  await ui.press({ key: 'goal-done-4' })
  expect(roster.of('update_goal')).toEqual([{ goal_id: 4, state: 'done' }])
  await ui.unmount()
})

// ---- Criteria 5 and 10 are in pane-odd-answers.test.tsx. -----------------------------------------------------------

// ---- Criteria 9 and 11: the 09:07 screenshot data ---------------------------------------------------------------------

const SHOT = (): Answers => {
  const arch = { session_id: 21, name: 'mm-multi-manager-improvements', minutes_since_checkin: 2, managed_by: 20 }
  const mm = {
    name: 'Multi-Manager',
    folder: 'C:/dev/multi-manager',
    spend_today_usd: 41.27,
    daily_budget_usd: null,
    project_manager: { session_id: 20, name: 'mm-multi-manager-pm', state: 'running', model: 'opus', last_checkin_at: '2026-11-29T09:05:00.000Z' },
    workstreams: [
      { name: 'improvements', branch: 'main', architect: arch },
      idleWs('research'),
      idleWs('quality-metrics'),
      idleWs('pane-status'),
      idleWs('usage-efficiency'),
      idleWs('main'),
    ],
    active_goals: [
      goal(143, 'improvements', 'Pane: collapse and show, a way back from Hide, and less clutter in the side pane'),
      goal(101, 'research', 'Old research goal about backup models and the comparison of their cost'),
      goal(77, 'quality-metrics', 'Old goal about measuring how often a first try gets merged'),
    ],
    open_items: [],
  }
  const mmi = { ...idleProject('multi-model-ai', { workstreams: [idleWs('main')] }) }
  return {
    status: { generated_at: '2026-11-29T09:07:00.000Z', waiting_for_user: [], projects: [mm, mmi] },
    team_health: {
      paused: false,
      sessions: [
        {
          session_id: 20,
          name: 'mm-multi-manager-pm',
          role: 'project-manager',
          state: 'ok',
          status: 'idle',
          minutes_quiet: 3,
          architects: [
            {
              session_id: 21,
              name: 'mm-multi-manager-improvements',
              role: 'architect',
              state: 'ok',
              status: 'idle',
              minutes_quiet: 2,
              // Developer health without developer detail: the old roster connection.
              developers: { total: 1, ok: 1, hung: [], stalled: [], dead: [] },
            },
          ],
        },
      ],
    },
    list_items: [],
    resources: [{ session_id: 21, name: 'mm-multi-manager-improvements', process_count: 26, max_processes: null, over_max: false, binaries: [] }],
  }
}

/**
 * Rows as drawn: a button that follows a line indented with spaces shares its row (Hide, Stop, Close, Show); a Text that
 * repeats the end of the line before it is a nested Text the test kit lists twice, not a row of its own.
 */
const rowsOf = (lines: string[]): string[] => {
  const rows: string[] = []
  for (const l of lines) {
    const isButton = l.startsWith('[') && l.endsWith(']')
    const prev = rows[rows.length - 1]
    if (!isButton && prev !== undefined && l.startsWith('· ') && prev.endsWith(l)) continue
    if (isButton && prev !== undefined && !prev.startsWith('[') && /^ {2}/.test(prev) && ['[Hide]', '[Stop]', '[Close]', '[Show]'].includes(l)) rows[rows.length - 1] = prev + ' ' + l
    else rows.push(l)
  }
  return rows
}

/** Screen rows: each row takes as many as its width needs (a row longer than the pane wraps). */
const screenRows = (rows: string[], width: number): number => rows.reduce((n, r) => n + Math.max(1, Math.ceil(r.length / width)), 0)

// Today's pane (before this task) drew these data in 22 rows of text that took 40 screen rows at 48 columns and
// 27 at 70 (measured by running this same data through the old code; the render is in the return report).
const BEFORE_SCREEN_ROWS: Record<number, number> = { 48: 40, 70: 27 }

for (const width of [48, 70]) {
  test(`the 09:07 pane at ${width} columns: no line with a button wraps, and it is shorter than before`, async ($, on) => {
    const clock = mock.clock(on, { now: NOW })
    const { ui } = await mountWith($, on, clock, SHOT(), width)
    const rows = rowsOf(await drawn(ui))
    // Nothing is wider than the pane, so no line with a button wraps and no fragment sits alone on a second row.
    // (The one note line has no button and may wrap as a plain paragraph; every other row fits on one screen row.)
    const fitted = rows.filter(r => !/roster connection is older/.test(r))
    // A row that is a lone button is shown here in [brackets] the pane does not draw: count its label only.
    const widthOf = (r: string): number => (r.startsWith('[') && r.endsWith(']') ? r.length - 2 : r.length)
    for (const row of fitted) expect(widthOf(row)).toBeLessThanOrEqual(width)
    // The one-line developer note replaces the long warning.
    expect(rows.some(l => /Some roster details did not load/.test(l))).toBe(false)
    expect(rows.filter(l => /roster connection is older than the pane/.test(l))).toHaveLength(1)
    // The idle manager and the idle architect show once, under Projects: no Working lane.
    expect(rows.some(l => /^Working/.test(l))).toBe(false)
    expect(rows.filter(l => /mm-multi-manager-impr/.test(l)).length).toBe(1)
    expect(rows.filter(l => /mm-multi-manager-pm/.test(l)).length).toBe(1)
    expect(screenRows(rows, width)).toBeLessThan(BEFORE_SCREEN_ROWS[width] ?? 0)
    await ui.unmount()
  })
}
