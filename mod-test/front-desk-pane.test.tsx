// Tests of the front desk pane mod (hooks/register.tsx), run by `npm run test:mod` through `claude plugin test`.
// Nothing sits beneath the plugin: the hooks registered here stand for the engine and the roster MCP server.

import { expect, mock, test } from 'claude-code/testing'
import type { On } from 'claude-code'
import type { Engine, MockClock } from 'claude-code/testing'

const START_FRONT_DESK = 'mcp__plugin_multi-manager_roster__start_front_desk'
const POLL_MS = 15_000

const PANE = {
  plugin: 'multi-manager',
  component: 'Pane',
  requestId: 'multi-manager',
  props: {
    title: 'Multi-Manager',
    isFocused: false,
    bodyColumns: 80,
    placement: 'dock',
    scroll: { offset: 0, bodyRows: 40 },
    view: {},
  },
} as const

const BAND = {
  plugin: 'multi-manager',
  component: 'AbovePrompt',
  requestId: 'band',
  props: {
    hasSurvey: false,
    isWorking: false,
    maxRows: 5,
    bodyColumns: 80,
    scroll: { offset: 0, bodyRows: 5 },
    view: {},
  },
} as const

type Item = { id: number; kind: string; body: string; raised_by: string | null; raised_by_role?: string; raised_by_running?: boolean; created_at: string; project?: string }

const SIGN_OFF: Item = {
  id: 12,
  kind: 'signoff',
  body: 'Plan for checkout:\n1. Cart page\n2. **Payment** step',
  raised_by: 'mm-arch-shop',
  project: 'shop',
  created_at: '2026-10-21T10:00:00.000Z',
}

/** A roster the test can change between polls; `calls` records every tool call the mod made. */
let lastRoster: { checkIns: string[]; checkInMode: { value: "ok" | "hang" } } = { checkIns: [], checkInMode: { value: "ok" } }

function fakeRoster(options: { items?: Item[]; busy?: boolean; projects?: boolean } = {}) {
  const roster = {
    items: options.items ?? [SIGN_OFF],
    busy: options.busy ?? true,
    health: 'ok' as 'ok' | 'hung' | 'stalled' | 'dead',
    projects: options.projects ?? true,
    deliver: true,
    calls: [] as { tool: string; args: Record<string, unknown> }[],
    sent: [] as { to: string; text: string }[],
    toasts: [] as string[],
    status: [] as (string | undefined)[],
    prompts: [] as string[],
    /** The check-in lines the panel submitted ('run' each), and whether they wait behind a busy turn. */
    checkIns: [] as string[],
    checkInMode: { value: 'ok' } as { value: 'ok' | 'hang' },
    /** What answer_item hands back: a nudge, or null with a note when the raiser is stopped. */
    answerReply: null as null | { nudge: null | { to: string; message: string }; watcher_nudge?: { to: string; message: string }; note?: string; nudge_skipped?: string },
    /** The answered item leaves the open list at once (the front desk's own question: the roster closes it). */
    closeOnAnswer: false,
    /** The context entries the engine's prompt.submit received, one list per prompt. */
    contexts: [] as (readonly string[] | undefined)[],
    /** What the engine's prompt.submit does: let the prompt in, drop it, or throw. */
    promptMode: 'ok' as 'ok' | 'drop' | 'throw',
    /** close_item refusals by item id. */
    closeFail: {} as Record<number, string>,
    /** Transcript lines written with $.ui.log. */
    logs: [] as string[],
    /** Tools that answer with this error instead (a refusal). */
    refuse: {} as Record<string, string>,
    /** Replaces the whole status or team_health answer (a project manager's tree, or an older roster's shape). */
    statusOverride: undefined as unknown,
    healthOverride: undefined as unknown,
    /** What front_desk_digest answers; undefined: the tool does not exist (an older roster). */
    digest: undefined as unknown,
    /** What model_scorecard answers; undefined: the tool does not exist (an older roster). */
    scorecard: undefined as unknown,
    /** What manager_digest answers (an architect's or project manager's own check-in); undefined: no such tool. */
    managerDigest: undefined as unknown,
    /** How many of the next ui.status calls throw. */
    statusFailures: 0,
    /** Active screen-control grants the status answer carries (task 055). */
    screenControl: [] as { grant_id: number; name: string; expires_at: string }[],
    /** Tools that never answer (a hung roster). */
    hang: new Set<string>(),
    /** The roster's front desk fresh-start marks (task 051), on the test clock; `missing`: an older roster without the tool. */
    fresh: {
      missing: false,
      now: () => 0,
      limit: 200_000,
      requestedAt: null as number | null,
      noteAt: null as number | null,
      expiredAt: null as number | null,
      pendingAt: null as number | null,
      unseen: 0,
      /** Runs inside the begin call, before it answers (something that starts meanwhile). */
      onBegin: undefined as undefined | (() => Promise<void>),
      /** How many of the next finish calls fail (a roster blip). */
      finishFailures: 0,
    },
  }
  const answer = (tool: string, args: Record<string, unknown>): unknown => {
    switch (tool) {
      case 'status':
        if (roster.statusOverride !== undefined) return roster.statusOverride
        return {
          generated_at: '2026-10-21T10:05:00.000Z',
          stale_after_minutes: 30,
          waiting_for_user: roster.items.map(i => ({ raised_by_running: true, ...i })),
          screen_control: roster.screenControl,
          projects: roster.projects
            ? [
                {
                  name: 'shop',
                  folder: 'C:/code/shop',
                  spend_today_usd: 3.2,
                  daily_budget_usd: 20,
                  workstreams: [
                    { name: 'main', branch: 'main', architect: { session_id: 2, name: 'mm-arch-shop', minutes_since_checkin: 1, stale: false } },
                    { name: 'ui', branch: 'feature/ui', architect: null },
                  ],
                  active_goals: [{ id: 3, workstream: 'main', text: 'Build checkout', state: 'active', spent_usd: 1.25, budget_usd: 5 }],
                  open_items: [],
                },
                {
                  name: 'blog',
                  folder: 'C:/code/blog',
                  spend_today_usd: 0,
                  daily_budget_usd: null,
                  workstreams: [{ name: 'main', branch: 'main', architect: null }],
                  active_goals: [],
                  open_items: [],
                },
              ]
            : [],
        }
      case 'team_health':
        if (roster.healthOverride !== undefined) return roster.healthOverride
        return {
          paused: false,
          sessions: roster.projects
            ? [
                {
                  session_id: 2,
                  name: 'mm-arch-shop',
                  role: 'architect',
                  state: roster.health,
                  status: roster.busy ? 'busy' : 'idle',
                  minutes_quiet: 2,
                  nudges: 0,
                  recommended_action: 'none',
                  reason: '',
                  developers: { total: 1, ok: 1, hung: [], stalled: [], dead: [] },
                  developer_sessions: [
                    { session_id: 9, name: 'mm-shop-main-dev-001-cart', state: 'ok', status: 'busy', minutes_quiet: 1, review: { item_id: 40, minutes_waiting: 7 } },
                  ],
                },
              ]
            : [],
        }
      case 'list_items':
        return roster.items.map(i => ({ ...i, raised_by: 2, state: 'open', addressed_to: 1 }))
      case 'front_desk_digest':
        if (roster.digest === undefined) throw new Error('Unknown tool: front_desk_digest')
        return roster.digest
      case 'front_desk_fresh_start': {
        const f = roster.fresh
        if (f.missing) throw new Error('Unknown tool: front_desk_fresh_start')
        if (args.action === 'finish' && f.finishFailures > 0) {
          f.finishFailures -= 1
          throw new Error('roster blip')
        }
        const t = f.now()
        if (args.action === 'request') [f.requestedAt, f.expiredAt] = [t, null]
        else if (args.action === 'cancel') [f.requestedAt, f.noteAt] = [null, null]
        else if (args.action === 'expire') [f.requestedAt, f.noteAt, f.expiredAt] = [null, null, t]
        else if (args.action === 'begin') f.pendingAt = t
        else if (args.action === 'abort') f.pendingAt = null
        else if (args.action === 'finish') [f.pendingAt, f.requestedAt] = [null, null]
        return {
          now: t,
          limit_tokens: f.limit,
          requested_at: f.requestedAt,
          note_ready: f.requestedAt !== null && f.noteAt !== null && f.noteAt >= f.requestedAt,
          expired_at: f.expiredAt,
          pending_at: f.pendingAt,
          unseen_open: f.unseen,
        }
      }
      case 'model_scorecard':
        if (roster.scorecard === undefined) throw new Error('Unknown tool: model_scorecard')
        return roster.scorecard
      case 'manager_digest':
        if (roster.managerDigest === undefined) throw new Error('Unknown tool: manager_digest')
        return roster.managerDigest
      case 'resources':
        return roster.projects
          ? [{ session_id: 2, name: 'mm-arch-shop', role: 'architect', process_count: 12, max_processes: 40, over_max: false, binaries: [] }]
          : []
      case 'answer_item':
        if (roster.closeOnAnswer) roster.items = roster.items.filter(i => i.id !== args.item_id)
        return {
          item: { id: args.item_id, state: 'answered', answer: args.answer },
          ...(roster.answerReply ?? { nudge: { to: 'mm-arch-shop', message: `check roster item #${String(args.item_id)}` } }),
        }
      case 'close_item':
        return { id: args.item_id, state: 'closed' }
      case 'revoke_screen_access':
        roster.screenControl = roster.screenControl.filter(g => g.grant_id !== args.grant_id)
        return { grant: { id: args.grant_id, state: 'revoked' } }
      case 'update_goal':
        return { id: args.goal_id, state: args.state }
      case 'archive_workstream':
      case 'archive_project':
        return { archived_at: args.archived === true ? '2026-10-21T10:06:00.000Z' : null }
      case 'pause':
        return { pause: { id: 1 }, sessions: [{ session_id: 2, name: 'mm-arch-shop', role: 'architect', item_id: 40, nudge: 'check roster item #40' }] }
      default:
        throw new Error(`unexpected roster tool ${tool}`)
    }
  }
  const install = (on: On): void => {
    on('mcp.connect', () => ({ value: { isConnected: true, server: 'plugin:multi-manager:roster' } }))
    on('mcp.call', async (_, e) => {
      roster.calls.push({ tool: e.tool, args: e.args })
      if (e.tool === 'front_desk_fresh_start' && e.args.action === 'begin' && roster.fresh.onBegin !== undefined) await roster.fresh.onBegin()
      if (roster.hang.has(e.tool)) return new Promise<never>(() => undefined)
      const failure = e.tool === 'close_item' ? roster.closeFail[Number(e.args.item_id)] : undefined
      if (failure !== undefined) return { value: { content: [{ type: 'text', text: failure }], isError: true } }
      const refusal = roster.refuse[e.tool]
      if (refusal !== undefined) return { value: { content: [{ type: 'text', text: refusal }], isError: true } }
      return { value: { content: [{ type: 'text', text: JSON.stringify(answer(e.tool, e.args)) }], isError: false } }
    })
    on('session.send', (_, e) => {
      roster.sent.push({ to: e.to, text: e.text })
      return roster.deliver ? { isDelivered: true } : { isDelivered: false, reason: 'nobody by that name' }
    })
    on('prompt.submit', (_, e) => {
      roster.prompts.push(e.text)
      roster.contexts.push(e.context)
      if (e.text.startsWith('The Multi-Manager check-in is due')) {
        roster.checkIns.push('run')
        if (roster.checkInMode.value === 'hang') return new Promise<never>(() => undefined)
      }
      if (roster.promptMode === 'throw') throw new Error('boom')
      if (roster.promptMode === 'drop') return { drop: 'no' }
      return { text: e.text, ...(e.context === undefined ? {} : { context: e.context }) }
    })
    on('ui.log', (_, e) => {
      roster.logs.push(e.text)
      return { value: undefined }
    })
    on('ui.toast', (_, e) => {
      roster.toasts.push(e.text)
      return { value: undefined }
    })
    on('ui.status', (_, e) => {
      if (roster.statusFailures > 0) {
        roster.statusFailures -= 1
        throw new Error('status boom')
      }
      roster.status.push(e.text)
      return { value: undefined }
    })
    on('ui.open', () => ({ value: { isPlaced: true } }))
    on('session.start', (_, e) => ({ cwd: e.cwd }))
    on('tool.call', () => ({ result: {} }))
    // The engine's own band, drawn when the mod passes.
    on('ui.render', ($, e) => {
      const { Text } = $.ui.resolve(e)
      return <Text>engine</Text>
    })
  }
  const toolCalls = (tool: string) => roster.calls.filter(c => c.tool === tool)
  lastRoster = roster
  return { roster, install, toolCalls }
}

/** Starts a session and makes it the front desk the way the briefing does: start_front_desk succeeds. */
async function startFrontDesk($: Engine, clock: MockClock) {
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.tool.call({ tool: START_FRONT_DESK } as never)
  await clock.settle()
}

test('the pane lists projects, architects and waiting items on terminal and desktop', async ($, on) => {
  const clock = mock.clock(on, { now: Date.parse('2026-10-21T10:05:00.000Z') })
  mock.env(on, {})
  const fake = fakeRoster()
  fake.install(on)
  await startFrontDesk($, clock)

  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })
    expect((await ui.find({ type: 'Button', key: 'project-toggle-shop' }))?.props.label).toBe('▾ shop · spent today $3.20 of $20.00')
    expect((await ui.find({ type: 'Text', text: /^ *main: mm-arch-shop/ }))?.text).toContain('main: mm-arch-shop — busy, quiet 2 min, 12 processes (limit 40)')
    expect(await ui.find({ type: 'Text', text: /1 developer \(1 fine\)/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /Goal #3 \(main\): Build checkout · \$1\.25 of \$5\.00/ })).toBeDefined()
    expect((await ui.find({ type: 'Text', text: /^#12/ }))?.text).toBe('#12 sign-off (shop) from mm-arch-shop · 5 min ago')
    // The body is quoted verbatim: every line kept, behind "> ".
    expect((await ui.find({ type: 'Markdown', key: 'body-12' }))?.text).toBe('> Plan for checkout:\n> 1. Cart page\n> 2. **Payment** step')
    expect(await ui.find({ type: 'Input', key: 'answer-12' })).toBeDefined()
    expect(await ui.find({ type: 'Button', key: 'send-12' })).toBeDefined()
    expect(await ui.find({ type: 'Button', key: 'stop-2' })).toBeDefined()
    expect(await ui.find({ type: 'Button', key: 'mm-pause' })).toBeDefined()
    await ui.unmount()
  }
  // One round of each read tool, nothing written.
  expect(fake.roster.calls.map(c => c.tool).sort()).toEqual(['list_items', 'model_scorecard', 'resources', 'status', 'team_health'])
  expect(fake.toolCalls('list_items')[0]?.args).toEqual({ states: ['open'] })
})

test('Send records the answer exactly as typed and delivers the nudge', async ($, on) => {
  const clock = mock.clock(on)
  mock.env(on, {})
  const fake = fakeRoster()
  fake.install(on)
  await startFrontDesk($, clock)

  const typed = '  Yes, go ahead — but keep **v2** of the API.\nThanks  '
  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })
    await ui.input({ key: 'answer-12', text: typed, kind: 'change' })
    await ui.press({ key: 'send-12' })
    await ui.unmount()
  }
  expect(fake.toolCalls('answer_item').map(c => c.args)).toEqual([
    { item_id: 12, answer: typed },
    { item_id: 12, answer: typed },
  ])
  expect(fake.roster.sent).toEqual([
    { to: 'mm-arch-shop', text: 'check roster item #12' },
    { to: 'mm-arch-shop', text: 'check roster item #12' },
  ])
  expect(fake.roster.prompts).toEqual([])

  // Enter in the field sends too, again verbatim.
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.input({ key: 'answer-12', text: 'No.' })
  expect(fake.toolCalls('answer_item').at(-1)?.args).toEqual({ item_id: 12, answer: 'No.' })
  // An empty answer is never sent.
  await ui.press({ key: 'send-12' })
  expect(fake.toolCalls('answer_item')).toHaveLength(3)
  expect(fake.roster.toasts).toContain('Type an answer first.')
  await ui.unmount()
})

test('a nudge that cannot be delivered is handed to the front desk as a prompt', async ($, on) => {
  const clock = mock.clock(on)
  mock.env(on, {})
  const fake = fakeRoster()
  fake.install(on)
  fake.roster.deliver = false
  await startFrontDesk($, clock)

  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  await ui.input({ key: 'answer-12', text: 'Approved' })
  await ui.unmount()
  expect(fake.toolCalls('answer_item')[0]?.args).toEqual({ item_id: 12, answer: 'Approved' })
  expect(fake.roster.prompts).toHaveLength(1)
  expect(fake.roster.prompts[0]).toContain('to mm-arch-shop: "check roster item #12"')
})

test('on mobile, where there is no text field, quick answers send their word', async ($, on) => {
  const clock = mock.clock(on)
  mock.env(on, {})
  const fake = fakeRoster()
  fake.install(on)
  await startFrontDesk($, clock)

  const ui = await $.ui.mount({ ...PANE, surface: 'mobile' })
  expect(await ui.find({ type: 'Input' })).toBeUndefined()
  await ui.press({ key: 'approve-12' })
  await ui.press({ key: 'reject-12' })
  await ui.unmount()
  expect(fake.toolCalls('answer_item').map(c => c.args)).toEqual([
    { item_id: 12, answer: 'Approve' },
    { item_id: 12, answer: 'Reject' },
  ])
})

test('Pause all asks first, then pauses and nudges every running session', async ($, on) => {
  const clock = mock.clock(on)
  mock.env(on, {})
  const fake = fakeRoster()
  fake.install(on)
  await startFrontDesk($, clock)

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'mm-pause' })
  expect(fake.toolCalls('pause')).toHaveLength(0)
  await ui.press({ key: 'mm-pause-yes' })
  await ui.unmount()
  expect(fake.toolCalls('pause')).toHaveLength(1)
  expect(fake.roster.sent).toEqual([{ to: 'mm-arch-shop', text: 'check roster item #40' }])
})

test('band and status line stay empty when nothing is waiting, stuck or busy', async ($, on) => {
  const clock = mock.clock(on)
  mock.env(on, {})
  const fake = fakeRoster({ items: [], busy: false })
  fake.install(on)
  await startFrontDesk($, clock)

  expect(fake.roster.status.at(-1)).toBeUndefined()
  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...BAND, surface })
    expect((await ui.find({ type: 'Text' }))?.text).toBe('engine')
    await ui.unmount()
  }
})

test('band and status line show one plain line when something needs the user', async ($, on) => {
  const clock = mock.clock(on)
  mock.env(on, {})
  const fake = fakeRoster()
  fake.install(on)
  await startFrontDesk($, clock)

  expect(fake.roster.status.at(-1)).toBe('MM: 1 sign-off waiting · 1 architect busy')
  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...BAND, surface })
    expect((await ui.find({ type: 'Text', text: /^MM:/ }))?.text).toBe('MM: 1 sign-off waiting · 1 architect busy ')
    await ui.unmount()
  }
})

test('a toast announces each new item once, polling every 15 seconds', async ($, on) => {
  const clock = mock.clock(on)
  mock.env(on, {})
  const fake = fakeRoster()
  fake.install(on)
  await startFrontDesk($, clock)
  // What waited when the front desk started is shown by the briefing, not toasted.
  expect(fake.roster.toasts).toEqual([])

  fake.roster.items = [...fake.roster.items, { id: 13, kind: 'question', body: 'Which payment provider?', raised_by: 'mm-arch-shop', project: 'shop', created_at: '2026-10-21T10:04:00.000Z' }]
  await clock.advance(POLL_MS)
  expect(fake.roster.toasts).toEqual(['New question from mm-arch-shop: Which payment provider?'])
  await clock.advance(POLL_MS)
  await clock.advance(POLL_MS)
  expect(fake.roster.toasts).toHaveLength(1)
  expect(fake.toolCalls('status').length).toBeGreaterThanOrEqual(4)
})

test('a session that is not the front desk draws nothing and asks the roster nothing', async ($, on) => {
  const clock = mock.clock(on)
  mock.env(on, { MM_ROLE: 'architect' })
  const fake = fakeRoster()
  fake.install(on)
  await startFrontDesk($, clock)
  await clock.advance(POLL_MS * 3)

  expect(fake.roster.calls).toEqual([])
  expect(fake.roster.toasts).toEqual([])
  const band = await $.ui.mount({ ...BAND, surface: 'terminal' })
  expect((await band.find({ type: 'Text' }))?.text).toBe('engine')
  await band.unmount()
  const pane = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect((await pane.find({ type: 'Text' }))?.text).toContain('front desk session only')
  await pane.unmount()
})

test('a plain session polls nothing until it becomes the front desk', async ($, on) => {
  const clock = mock.clock(on)
  mock.env(on, {})
  const fake = fakeRoster()
  fake.install(on)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await clock.advance(POLL_MS * 3)
  // Only one look for a start-again mark a clear left behind (task 051): no polling, no status.
  expect(fake.roster.calls.map(c => c.tool)).toEqual(['front_desk_fresh_start'])

  await $.tool.call({ tool: START_FRONT_DESK } as never)
  await clock.settle()
  expect(fake.toolCalls('status')).toHaveLength(1)
})

test('a toast says once when an architect gets stuck, and again for a new episode', async ($, on) => {
  const clock = mock.clock(on)
  mock.env(on, {})
  const fake = fakeRoster({ items: [] })
  fake.install(on)
  await startFrontDesk($, clock)

  fake.roster.health = 'stalled'
  await clock.advance(POLL_MS)
  await clock.advance(POLL_MS)
  expect(fake.roster.toasts).toEqual(['mm-arch-shop looks stuck'])
  expect(fake.roster.status.at(-1)).toBe('MM: 1 stuck')

  fake.roster.health = 'ok'
  await clock.advance(POLL_MS)
  fake.roster.health = 'dead'
  await clock.advance(POLL_MS)
  expect(fake.roster.toasts).toEqual(['mm-arch-shop looks stuck', 'mm-arch-shop has stopped unexpectedly'])
})

test('/multi-manager:pane turns the pane on when this session is the front desk', async ($, on) => {
  const clock = mock.clock(on)
  mock.env(on, {})
  const fake = fakeRoster()
  fake.install(on)
  on('command.run', () => ({ text: 'the markdown command ran' }))
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  // Not marked as the front desk yet, but the roster answers team_health for it: it is the front desk.
  const opened = await $.command.run({ command: 'multi-manager:pane', args: '', origin: { kind: 'composer' }, presentation: { isFullscreen: true, columns: 160 } })
  expect(opened.text).toBe('Multi-Manager pane opened.')
  await clock.settle()
  expect(fake.toolCalls('status')).toHaveLength(1)
})

test('/multi-manager:pane in an architect session says where the pane lives', async ($, on) => {
  mock.clock(on)
  mock.env(on, { MM_ROLE: 'architect' })
  const fake = fakeRoster()
  fake.install(on)
  on('command.run', () => ({ text: 'the markdown command ran' }))
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  const answered = await $.command.run({ command: 'multi-manager:pane', args: '', origin: { kind: 'composer' }, presentation: { isFullscreen: true, columns: 160 } })
  expect(answered.text).toContain('belongs to the front desk session')
  expect(fake.roster.calls).toEqual([])
})

test('Close on a waiting item asks first, then closes it without answering or telling anyone', async ($, on) => {
  const clock = mock.clock(on)
  mock.env(on, {})
  const fake = fakeRoster()
  fake.install(on)
  await startFrontDesk($, clock)

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'close-12' })
  expect((await ui.find({ type: 'Text', text: /^Close #12/ }))?.text).toBe('Close #12 without answering?')
  await ui.press({ key: 'close-no-12' })
  expect(await ui.find({ type: 'Button', key: 'close-yes-12' })).toBeUndefined()
  expect(fake.toolCalls('close_item')).toHaveLength(0)

  await ui.press({ key: 'close-12' })
  await ui.press({ key: 'close-yes-12' })
  await ui.unmount()
  expect(fake.toolCalls('close_item').map(c => c.args)).toEqual([{ item_id: 12 }])
  expect(fake.toolCalls('answer_item')).toHaveLength(0)
  expect(fake.roster.sent).toEqual([])
  expect(fake.roster.prompts).toEqual([])
  expect(fake.roster.toasts).toContain('Closed #12.')
})

test('an item whose raiser has stopped is labelled, and answering it tells nobody', async ($, on) => {
  const clock = mock.clock(on)
  mock.env(on, {})
  const fake = fakeRoster({
    items: [{ id: 14, kind: 'question', body: 'Done: cart page', raised_by: 'mm-arch-old', raised_by_running: false, created_at: '2026-10-21T10:00:00.000Z' }],
  })
  fake.install(on)
  fake.roster.answerReply = { nudge: null, note: 'Answer saved. mm-arch-old is stopped, so nobody was told.' }
  await startFrontDesk($, clock)

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect((await ui.find({ type: 'Text', text: /^#14/ }))?.text).toContain('#14 question from mm-arch-old (stopped)')
  await ui.input({ key: 'answer-14', text: 'Thanks, merge it.' })
  await ui.unmount()
  expect(fake.toolCalls('answer_item').map(c => c.args)).toEqual([{ item_id: 14, answer: 'Thanks, merge it.' }])
  expect(fake.roster.sent).toEqual([])
  expect(fake.roster.prompts).toEqual([])
  expect(fake.roster.toasts).toContain('Answer saved. mm-arch-old is stopped, so nobody was told.')
})

test('a running raiser is not labelled stopped', async ($, on) => {
  const clock = mock.clock(on)
  mock.env(on, {})
  const fake = fakeRoster()
  fake.install(on)
  await startFrontDesk($, clock)
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect((await ui.find({ type: 'Text', text: /^#12/ }))?.text).not.toContain('(stopped)')
  await ui.unmount()
})

test('Close on a goal offers Done, Cancelled and Keep', async ($, on) => {
  const clock = mock.clock(on)
  mock.env(on, {})
  const fake = fakeRoster()
  fake.install(on)
  await startFrontDesk($, clock)

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'goal-close-3' })
  expect(await ui.find({ type: 'Text', text: /Close goal #3\?/ })).toBeDefined()
  await ui.press({ key: 'goal-keep-3' })
  expect(fake.toolCalls('update_goal')).toHaveLength(0)
  await ui.press({ key: 'goal-close-3' })
  await ui.press({ key: 'goal-done-3' })
  await ui.press({ key: 'goal-close-3' })
  await ui.press({ key: 'goal-cancelled-3' })
  await ui.unmount()
  expect(fake.toolCalls('update_goal').map(c => c.args)).toEqual([
    { goal_id: 3, state: 'done' },
    { goal_id: 3, state: 'cancelled' },
  ])
  expect(fake.roster.sent).toEqual([])
})

test('Hide shows only where no architect runs, asks first, and calls the hiding tools', async ($, on) => {
  const clock = mock.clock(on)
  mock.env(on, {})
  const fake = fakeRoster()
  fake.install(on)
  await startFrontDesk($, clock)

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  // shop/main has a running architect: it gets Stop, not Hide, and shop gets no Hide project.
  expect(await ui.find({ type: 'Button', key: 'hide-ws-shop-main' })).toBeUndefined()
  expect(await ui.find({ type: 'Button', key: 'hide-project-shop' })).toBeUndefined()

  // Idle workstreams and idle projects are folded: open them first.
  await ui.press({ key: 'idle-toggle-shop' })
  await ui.press({ key: 'hide-ws-shop-ui' })
  expect(fake.toolCalls('archive_workstream')).toHaveLength(0)
  await ui.press({ key: 'hide-ws-yes-shop-ui' })
  expect(fake.toolCalls('archive_workstream').map(c => c.args)).toEqual([{ project: 'shop', workstream: 'ui', archived: true }])

  await ui.press({ key: 'project-toggle-blog' })
  await ui.press({ key: 'hide-project-blog' })
  await ui.press({ key: 'hide-project-no-blog' })
  expect(fake.toolCalls('archive_project')).toHaveLength(0)
  await ui.press({ key: 'hide-project-blog' })
  await ui.press({ key: 'hide-project-yes-blog' })
  await ui.unmount()
  expect(fake.toolCalls('archive_project').map(c => c.args)).toEqual([{ project: 'blog', archived: true }])
  expect(fake.roster.sent).toEqual([])
})

test('a refused hide says why', async ($, on) => {
  const clock = mock.clock(on)
  mock.env(on, {})
  const fake = fakeRoster()
  fake.install(on)
  fake.roster.refuse.archive_project = 'mm-arch-blog is still running for blog/main: stop it first, then hide it.'
  await startFrontDesk($, clock)

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'project-toggle-blog' })
  await ui.press({ key: 'hide-project-blog' })
  await ui.press({ key: 'hide-project-yes-blog' })
  await ui.unmount()
  expect(fake.roster.toasts).toContain('That did not work: mm-arch-blog is still running for blog/main: stop it first, then hide it.')
})

const treeHealth = (state: string, status: string, developers?: unknown) => ({
  role: 'architect',
  state,
  status,
  minutes_quiet: 1,
  nudges: 0,
  recommended_action: 'none',
  reason: '',
  ...(developers === undefined ? {} : { developers }),
})
const arch = (id: number, name: string, managedBy: number | null) => ({ session_id: id, name, minutes_since_checkin: 1, stale: false, managed_by: managedBy })

/** A project manager (#10) with two architects (#11, #12) under it, one architect (#13) under the front desk. */
function treeAnswers() {
  const status = {
    generated_at: '2026-10-21T10:05:00.000Z',
    stale_after_minutes: 30,
    waiting_for_user: [],
    projects: [
      {
        name: 'shop',
        folder: 'C:/code/shop',
        spend_today_usd: 1,
        daily_budget_usd: null,
        project_manager: { session_id: 10, name: 'mm-shop-pm', state: 'running', model: 'opus', last_checkin_at: '2026-10-21T10:04:00.000Z' },
        workstreams: [
          { name: 'main', branch: 'main', architect: arch(13, 'mm-shop-main', null) },
          { name: 'ui', branch: 'ui', architect: arch(11, 'mm-shop-ui', 10) },
          { name: 'api', branch: 'api', architect: arch(12, 'mm-shop-api', 10) },
        ],
        active_goals: [],
        open_items: [],
      },
    ],
  }
  const health = {
    paused: false,
    sessions: [
      { session_id: 13, name: 'mm-shop-main', ...treeHealth('ok', 'busy', { total: 1, ok: 1, hung: [], stalled: [], dead: [] }) },
      {
        session_id: 10,
        name: 'mm-shop-pm',
        ...treeHealth('ok', 'busy'),
        role: 'project-manager',
        architects: [
          { session_id: 11, name: 'mm-shop-ui', ...treeHealth('ok', 'busy', { total: 2, ok: 1, hung: ['mm-shop-ui-dev'], stalled: [], dead: [] }) },
          { session_id: 12, name: 'mm-shop-api', ...treeHealth('ok', 'idle', { total: 0, ok: 0, hung: [], stalled: [], dead: [] }) },
        ],
      },
    ],
  }
  return { status, health }
}

test('the pane shows the project manager and puts its architects one level deeper', async ($, on) => {
  const clock = mock.clock(on)
  mock.env(on, {})
  const fake = fakeRoster({ items: [] })
  fake.install(on)
  const tree = treeAnswers()
  fake.roster.statusOverride = tree.status
  fake.roster.healthOverride = tree.health
  await startFrontDesk($, clock)

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const pm = await ui.find({ type: 'Text', text: /project manager/ })
  expect(pm?.text).toContain('mm-shop-pm (project manager) — busy, model opus')
  const managed = await ui.find({ type: 'Text', text: /^ +ui: mm-shop-ui/ })
  const own = await ui.find({ type: 'Text', text: /^ +main: mm-shop-main/ })
  // Managed architects sit two spaces deeper than the one under the front desk.
  expect(managed?.text).toMatch(/^ {4}ui: mm-shop-ui — busy/)
  expect(own?.text).toMatch(/^ {2}main: mm-shop-main — busy/)
  expect(await ui.find({ type: 'Text', text: /^ {6}2 developers \(1 fine; 1 stuck: mm-shop-ui-dev\)/ })).toBeDefined()
  expect(await ui.find({ type: 'Button', key: 'stop-11' })).toBeDefined()
  expect(await ui.find({ type: 'Button', key: 'stop-13' })).toBeDefined()
  await ui.unmount()
})

test('a project manager waiting on the user shows "waiting on you: #2438", not stuck', async ($, on) => {
  const clock = mock.clock(on)
  mock.env(on, {})
  const fake = fakeRoster({ items: [] })
  fake.install(on)
  const tree = treeAnswers()
  const pmHealth = tree.health.sessions[1] as Record<string, unknown>
  pmHealth.status = 'idle'
  pmHealth.waiting_on_user = true
  pmHealth.waiting_on_items = [2438]
  fake.roster.statusOverride = tree.status
  fake.roster.healthOverride = tree.health
  await startFrontDesk($, clock)

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const pm = await ui.find({ type: 'Text', text: /project manager/ })
  expect(pm?.text).toContain('mm-shop-pm (project manager) — waiting on you: #2438, model opus')
  expect(pm?.text).not.toContain('stuck')
  await ui.unmount()
})

test('a status from before project managers draws as before, with no note about the missing field', async ($, on) => {
  const clock = mock.clock(on)
  mock.env(on, {})
  const fake = fakeRoster()
  fake.install(on)
  await startFrontDesk($, clock)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /project manager/ })).toBeUndefined()
  expect(await ui.find({ type: 'Text', text: /did not load/ })).toBeUndefined()
  expect((await ui.find({ type: 'Text', text: /^ *main: mm-arch-shop/ }))?.text).toMatch(/^ {2}main: mm-arch-shop/)
  await ui.unmount()
})

const INFO_ITEMS: Item[] = [
  { id: 20, kind: 'done', body: 'Done: cart page\nsecond line', raised_by: 'mm-arch-shop', project: 'shop', created_at: '2026-10-21T09:50:00.000Z' },
  { id: 21, kind: 'info', body: 'FYI the build is slow today', raised_by: 'mm-arch-shop', project: 'shop', created_at: '2026-10-21T10:01:00.000Z' },
  { id: 22, kind: 'done', body: 'Done: blog theme', raised_by: 'mm-arch-blog', project: 'blog', created_at: '2026-10-21T10:03:00.000Z' },
]
const QUESTION: Item = { id: 13, kind: 'question', body: 'Which payment provider?', raised_by: 'mm-arch-shop', project: 'shop', created_at: '2026-10-21T10:04:00.000Z' }

test('the pane shows an action section first and a compact information section, and renders both', async ($, on) => {
  const clock = mock.clock(on, { now: Date.parse('2026-10-21T10:05:00.000Z') })
  mock.env(on, {})
  const fake = fakeRoster({ items: [SIGN_OFF, QUESTION, ...INFO_ITEMS] })
  fake.install(on)
  await startFrontDesk($, clock)

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect((await ui.find({ type: 'Text', text: /^Needs you/ }))?.text).toBe('Needs you (2)')
  expect((await ui.find({ type: 'Text', text: /^Ready to merge/ }))?.text).toBe('Ready to merge (2)')
  expect((await ui.find({ type: 'Button', key: 'digest-toggle' }))?.props.label).toBe('▸ Updates (1): shop 1')
  expect(await ui.find({ type: 'Text', text: /^Waiting for you/ })).toBeUndefined()
  // Oldest action first: #12 (10:00) then #13 (10:04). Information newest first: 22, 21, 20.
  expect((await ui.find({ type: 'Button', key: 'info-toggle-22' }))?.props.label).toBe('▸ #22 done report · blog · mm-arch-blog · 2 min ago · Done: blog theme')
  expect(await ui.find({ type: 'Input', key: 'answer-20' })).toBeUndefined()
  expect(await ui.find({ type: 'Markdown', key: 'info-body-20' })).toBeUndefined()
  await ui.press({ key: 'info-toggle-20' })
  expect((await ui.find({ type: 'Markdown', key: 'info-body-20' }))?.text).toBe('> Done: cart page\n> second line')
  await ui.unmount()
})

test('an empty section is not drawn; with nothing waiting one dim line says so', async ($, on) => {
  const clock = mock.clock(on)
  mock.env(on, {})
  const fake = fakeRoster({ items: [] })
  fake.install(on)
  await startFrontDesk($, clock)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /^Needs you/ })).toBeUndefined()
  expect(await ui.find({ type: 'Button', key: 'digest-toggle' })).toBeUndefined()
  expect((await ui.find({ type: 'Text', text: /^Nothing waiting/ }))?.text).toBe('Nothing waiting.')
  await ui.unmount()
})

test('Clear closes one information item at once; Clear all asks once, then closes them all', async ($, on) => {
  const clock = mock.clock(on, { now: Date.parse('2026-10-21T10:05:00.000Z') })
  mock.env(on, {})
  const fake = fakeRoster({ items: [SIGN_OFF, ...INFO_ITEMS] })
  fake.install(on)
  await startFrontDesk($, clock)

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'digest-toggle' })
  await ui.press({ key: 'info-clear-21' })
  expect(fake.toolCalls('close_item').map(c => c.args)).toEqual([{ item_id: 21 }])
  expect(fake.roster.sent).toEqual([])

  await ui.press({ key: 'info-clear-all' })
  expect(fake.toolCalls('close_item')).toHaveLength(1)
  await ui.press({ key: 'info-clear-all-no' })
  expect(fake.toolCalls('close_item')).toHaveLength(1)
  await ui.press({ key: 'info-clear-all' })
  await ui.press({ key: 'info-clear-all-yes' })
  await ui.unmount()
  expect(fake.toolCalls('close_item').map(c => c.args)).toEqual([{ item_id: 21 }, { item_id: 21 }])
})

test('answer delivers both the raiser nudge and the project manager watcher nudge', async ($, on) => {
  const clock = mock.clock(on)
  mock.env(on, {})
  const fake = fakeRoster()
  fake.install(on)
  fake.roster.answerReply = { nudge: { to: 'mm-arch-shop', message: 'check roster item #12' }, watcher_nudge: { to: 'mm-shop-pm', message: 'item #12 was answered' } }
  await startFrontDesk($, clock)

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.input({ key: 'answer-12', text: 'go ahead' })
  await ui.unmount()
  expect(fake.roster.sent).toEqual([
    { to: 'mm-arch-shop', text: 'check roster item #12' },
    { to: 'mm-shop-pm', text: 'item #12 was answered' },
  ])
})

test('the front desk hears pane actions once, on its next turn, and the chat shows a dim line', async ($, on) => {
  const clock = mock.clock(on, { now: Date.parse('2026-10-21T10:05:00.000Z') })
  mock.env(on, {})
  const fake = fakeRoster({ items: [SIGN_OFF, ...INFO_ITEMS] })
  fake.install(on)
  await startFrontDesk($, clock)

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.input({ key: 'answer-12', text: 'go ahead' })
  await ui.press({ key: 'digest-toggle' })
  await ui.press({ key: 'info-clear-21' })
  expect(fake.roster.logs).toEqual(['Answered #12 from the panel.', 'Cleared #21 from the panel.'])

  await $.prompt.submit({ text: 'what is new?', wait: false, origin: { kind: 'composer' } })
  expect(fake.roster.contexts.at(-1)).toEqual([
    'Multi-Manager pane: since your last turn the user, from the side panel, answered item #12 (signoff, from mm-arch-shop): "go ahead" — do not answer it again; cleared item #21 (info, from mm-arch-shop).',
  ])
  await $.prompt.submit({ text: 'and now?', wait: false, origin: { kind: 'composer' } })
  expect(fake.roster.contexts.at(-1)).toBeUndefined()

  // The answer stays in the collapsed "Recently answered" list.
  expect((await ui.find({ type: 'Button', key: 'recent-toggle' }))?.props.label).toBe('▸ Recently answered (1)')
  expect(await ui.find({ type: 'Text', text: /^ *#12 sign-off, shop/ })).toBeUndefined()
  await ui.press({ key: 'recent-toggle' })
  expect((await ui.find({ type: 'Text', text: /^ *#12 sign-off, shop/ }))?.text).toBe('  #12 sign-off, shop: go ahead (0 min ago)')
  await ui.unmount()
})

const submit = ($: Engine, text: string, extra: Record<string, unknown> = {}) =>
  $.prompt.submit({ text, wait: false, origin: { kind: 'composer' }, ...extra } as never)

test('a session that is not the front desk adds no pane note to its prompts, even with one queued', async ($, on) => {
  const clock = mock.clock(on)
  const env: Record<string, string> = {}
  on('env.get', (_, e) => ({ value: env[e.name] }))
  const fake = fakeRoster()
  fake.install(on)
  await startFrontDesk($, clock)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.input({ key: 'answer-12', text: 'go' })
  await ui.unmount()
  // The note is queued; now the environment says this is an architect: the note is not added and stays queued.
  env.MM_ROLE = 'architect'
  await submit($, 'not the desk')
  expect(fake.roster.contexts.at(-1)).toBeUndefined()
  delete env.MM_ROLE
  await submit($, 'the desk again')
  expect(fake.roster.contexts.at(-1)?.[0]).toContain('answered item #12')
})

test('the note stays queued when the prompt is dropped, when next throws, and for meta and slash-command prompts', async ($, on) => {
  const clock = mock.clock(on)
  mock.env(on, {})
  const fake = fakeRoster()
  fake.install(on)
  await startFrontDesk($, clock)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.input({ key: 'answer-12', text: 'go' })
  await ui.unmount()

  // Meta and slash-command prompts pass untouched; the note waits.
  await submit($, 'tick', { isMeta: true })
  expect(fake.roster.contexts.at(-1)).toBeUndefined()
  await submit($, '/some:command', { command: { name: 'some:command', args: '' } })
  expect(fake.roster.contexts.at(-1)).toBeUndefined()

  fake.roster.promptMode = 'drop'
  await submit($, 'one')
  fake.roster.promptMode = 'throw'
  await submit($, 'two').catch(() => undefined)
  fake.roster.promptMode = 'ok'
  fake.roster.contexts.length = 0
  await submit($, 'three')
  expect(fake.roster.contexts.at(-1)?.[0]).toContain('answered item #12')
  fake.roster.contexts.length = 0
  await submit($, 'four')
  expect(fake.roster.contexts.at(-1)).toBeUndefined()
})

test('Clear all carries on past a failed close, treats already-closed as cleared, and says how many failed', async ($, on) => {
  const clock = mock.clock(on, { now: Date.parse('2026-10-21T10:05:00.000Z') })
  mock.env(on, {})
  const second: Item = { id: 23, kind: 'info', body: 'another note', raised_by: 'mm-arch-shop', project: 'shop', created_at: '2026-10-21T10:02:00.000Z' }
  const fake = fakeRoster({ items: [SIGN_OFF, ...INFO_ITEMS, second] })
  fake.install(on)
  fake.roster.closeFail = { 23: 'Item #23 is not yours to close', 21: 'Item #21 is already closed' }
  await startFrontDesk($, clock)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'info-clear-all' })
  await ui.press({ key: 'info-clear-all-yes' })
  await ui.unmount()
  expect(fake.toolCalls('close_item').map(c => c.args)).toEqual([{ item_id: 23 }, { item_id: 21 }])
  expect(fake.roster.toasts).toContain('Could not clear 1 of 2: Item #23 is not yours to close')
  expect(fake.roster.logs).toEqual(['Cleared #21 from the panel.'])
})

const TICK = { kind: 'scheduled-trigger' } as const
const tick = ($: Engine, extra: Record<string, unknown> = {}) =>
  $.prompt.submit({ text: '/multi-manager:tick', wait: false, origin: TICK, command: { name: 'multi-manager:tick', args: '' }, ...extra } as never)
/** The first scheduled tick after the panel took over is let through once with a note; prime it so later ticks are judged. */
const primeTimerNotice = async ($: Engine, fake: ReturnType<typeof fakeRoster>) => {
  await tick($)
  fake.roster.prompts.length = 0
  fake.roster.contexts.length = 0
}
const QUIET = { quiet: true, paused: false, act_on: [], idle_past_limit: [], new_items: [], fingerprint: 'q0' }
const TROUBLE = { quiet: false, paused: false, act_on: [{ id: 2, name: 'mm-arch-shop', action: 'nudge' }], idle_past_limit: [], new_items: [], fingerprint: 'f1' }

test('a quiet scheduled check-in is dropped, nothing reaches the chat, and the band says when it ran', async ($, on) => {
  const clock = mock.clock(on, { now: Date.parse('2026-10-21T10:05:00.000Z') })
  mock.env(on, {})
  const fake = fakeRoster({ items: [] })
  fake.install(on)
  fake.roster.digest = QUIET
  await startFrontDesk($, clock)
  await primeTimerNotice($, fake)

  const result = await tick($)
  expect(result.drop).toBeDefined()
  expect(fake.roster.prompts).toEqual([]) // never reached the engine beneath
  expect(fake.roster.logs).toEqual([]) // no transcript line
  expect(fake.toolCalls('front_desk_digest')).toHaveLength(1)
  expect(fake.toolCalls('front_desk_digest')[0]?.args).toEqual({}) // nothing let through yet: no `since`
  expect(fake.roster.status.at(-1)).toMatch(/^MM: 1 architect busy · Last check \d\d:\d\d — all quiet$/)
  const ui = await $.ui.mount({ ...BAND, props: { ...BAND.props, isCollapsed: false }, surface: 'terminal' })
  expect((await ui.find({ type: 'Text' }))?.text).toMatch(/Last check \d\d:\d\d — all quiet/)
  await ui.unmount()
})

test('a check-in with news goes through with the digest; the same news again is swallowed', async ($, on) => {
  const clock = mock.clock(on, { now: Date.parse('2026-10-21T10:05:00.000Z') })
  mock.env(on, {})
  const fake = fakeRoster()
  fake.install(on)
  fake.roster.digest = TROUBLE
  await startFrontDesk($, clock)
  await primeTimerNotice($, fake)

  const first = await tick($)
  expect(first.drop).toBeUndefined()
  expect(fake.roster.prompts).toEqual(['/multi-manager:tick'])
  expect(fake.roster.contexts.at(-1)?.[0]).toContain(JSON.stringify(TROUBLE))

  // Ten minutes on, same fingerprint: swallowed; `since` is the time of the one let through.
  await clock.advance(600_000)
  const second = await tick($)
  expect(second.drop).toBeDefined()
  expect(fake.roster.prompts).toHaveLength(1)
  expect(fake.toolCalls('front_desk_digest').at(-1)?.args).toEqual({ since: '2026-10-21T10:05:00.000Z' })
  expect(fake.roster.status.at(-1)).toMatch(/Last check \d\d:\d\d — nothing new$/)

  // New fingerprint: through again, and the "last check" note goes.
  fake.roster.digest = { ...TROUBLE, fingerprint: 'f2' }
  const third = await tick($)
  expect(third.drop).toBeUndefined()
  expect(fake.roster.prompts).toHaveLength(2)
})

test('trouble that clears and comes back is shown again', async ($, on) => {
  const clock = mock.clock(on)
  mock.env(on, {})
  const fake = fakeRoster()
  fake.install(on)
  fake.roster.digest = TROUBLE
  await startFrontDesk($, clock)
  await primeTimerNotice($, fake)
  await tick($)
  fake.roster.digest = QUIET
  expect((await tick($)).drop).toBeDefined()
  fake.roster.digest = TROUBLE
  expect((await tick($)).drop).toBeUndefined()
  expect(fake.roster.prompts).toHaveLength(2)
})

test('a paused roster drops the check-in', async ($, on) => {
  const clock = mock.clock(on)
  mock.env(on, {})
  const fake = fakeRoster()
  fake.install(on)
  fake.roster.digest = { ...TROUBLE, paused: true }
  await startFrontDesk($, clock)
  await primeTimerNotice($, fake)
  expect((await tick($)).drop).toBeDefined()
  expect(fake.roster.status.at(-1)).toMatch(/Last check \d\d:\d\d — paused$/)
})

test('the check-in goes through unchanged when the digest cannot be had or is odd', async ($, on) => {
  const clock = mock.clock(on)
  mock.env(on, {})
  const fake = fakeRoster()
  fake.install(on)
  await startFrontDesk($, clock)
  await primeTimerNotice($, fake)

  // Old roster: no digest tool.
  expect((await tick($)).drop).toBeUndefined()
  // Odd answer.
  fake.roster.digest = { hello: 'there' }
  expect((await tick($)).drop).toBeUndefined()
  // Roster refuses.
  fake.roster.refuse.front_desk_digest = 'Only the front desk can call front_desk_digest'
  expect((await tick($)).drop).toBeUndefined()
  expect(fake.roster.prompts).toHaveLength(3)
  expect(fake.roster.contexts.every(c => c === undefined)).toBe(true)
})

test('a tick the user typed, and other scheduled prompts, are never swallowed', async ($, on) => {
  const clock = mock.clock(on)
  mock.env(on, {})
  const fake = fakeRoster()
  fake.install(on)
  fake.roster.digest = QUIET
  await startFrontDesk($, clock)
  await primeTimerNotice($, fake)

  const typed = { text: '/multi-manager:tick', wait: false, origin: { kind: 'composer' }, command: { name: 'multi-manager:tick', args: '' } }
  expect((await $.prompt.submit(typed as never)).drop).toBeUndefined()
  expect((await $.prompt.submit({ text: 'water the plants', wait: false, origin: TICK } as never)).drop).toBeUndefined()
  expect(fake.roster.prompts).toHaveLength(2)
  expect(fake.toolCalls('front_desk_digest')).toEqual([])
})

test('a session that is not the front desk lets its scheduled tick through', async ($, on) => {
  const clock = mock.clock(on)
  const env: Record<string, string> = {}
  on('env.get', (_, e) => ({ value: env[e.name] }))
  const fake = fakeRoster()
  fake.install(on)
  fake.roster.digest = QUIET
  await startFrontDesk($, clock)
  await primeTimerNotice($, fake)
  env.MM_ROLE = 'architect'
  expect((await tick($)).drop).toBeUndefined()
  expect(fake.toolCalls('front_desk_digest')).toEqual([])
})

test('a digest that never answers lets the tick through within the limit', async ($, on) => {
  const clock = mock.clock(on)
  mock.env(on, {})
  const fake = fakeRoster()
  fake.install(on)
  fake.roster.digest = QUIET
  fake.roster.hang.add('front_desk_digest')
  await startFrontDesk($, clock)
  await primeTimerNotice($, fake)

  let result: { drop?: string } | undefined
  const pending = tick($).then(r => (result = r))
  await clock.advance(3000)
  expect(result).toBeUndefined() // still waiting
  await clock.advance(1500)
  await pending
  expect(result?.drop).toBeUndefined()
  expect(fake.roster.prompts).toEqual(['/multi-manager:tick'])
  expect(fake.roster.contexts.at(-1)).toBeUndefined()
})

test('a check-in neither attaches nor empties the pane notes', async ($, on) => {
  const clock = mock.clock(on)
  mock.env(on, {})
  const fake = fakeRoster()
  fake.install(on)
  fake.roster.digest = TROUBLE
  await startFrontDesk($, clock)
  await primeTimerNotice($, fake)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.input({ key: 'answer-12', text: 'go' })
  await ui.unmount()

  await tick($)
  expect(fake.roster.contexts.at(-1)).toEqual([expect.stringContaining('check-in digest')])
  expect(fake.roster.contexts.at(-1)?.join('')).not.toContain('answered item #12')
  await submit($, 'next real turn')
  expect(fake.roster.contexts.at(-1)?.[0]).toContain('answered item #12')
})

test('a check-in that the engine beneath drops is not remembered as let through', async ($, on) => {
  const clock = mock.clock(on)
  mock.env(on, {})
  const fake = fakeRoster()
  fake.install(on)
  fake.roster.digest = TROUBLE
  await startFrontDesk($, clock)
  await primeTimerNotice($, fake)
  fake.roster.promptMode = 'drop'
  expect((await tick($)).drop).toBeDefined()
  fake.roster.promptMode = 'ok'
  // Same fingerprint, but the first never entered: this one must go through.
  expect((await tick($)).drop).toBeUndefined()
  expect(fake.roster.prompts).toHaveLength(2)
  expect(fake.toolCalls('front_desk_digest').at(-1)?.args).toEqual({})
})

// ---- Task 024: the panel runs the front desk check-ins itself ----

const CHECK_MS = 600_000
const PLUGIN_ORIGIN = { kind: 'plugin', name: 'multi-manager' } as const

/** Stands for the engine running /multi-manager:tick: records each run, then lets the tick prompt in (origin: this plugin). */
function fakeTickCommand(_on: On, mode: { value: 'ok' | 'hang' } = { value: 'ok' }) {
  // Check-ins are now plain one-line prompts: the fake roster's prompt.submit hook counts them.
  const roster = lastRoster
  roster.checkInMode = mode
  return { runs: roster.checkIns, mode }
}

/** The tick prompt the engine raises for the command the panel ran (the test kit cannot raise it from a hook). */
const panelTick = ($: Engine) =>
  $.prompt.submit({ text: '/multi-manager:tick', origin: PLUGIN_ORIGIN, command: { name: 'multi-manager:tick', args: '' } } as never)

const due = async (clock: MockClock, ms = CHECK_MS) => {
  await clock.advance(ms)
  await clock.settle()
}

test('a due check-in with a quiet digest starts no turn and the band shows the last check', async ($, on) => {
  const clock = mock.clock(on, { now: Date.parse('2026-10-21T10:05:00.000Z') })
  mock.env(on, {})
  const fake = fakeRoster({ items: [] })
  fake.install(on)
  fake.roster.digest = QUIET
  const tickCommand = fakeTickCommand(on)
  await startFrontDesk($, clock)
  await due(clock, CHECK_MS - 60_000)
  await due(clock, 60_000)
  expect(fake.toolCalls('front_desk_digest').length).toBeGreaterThan(0) // it looked (early looks between check-ins too)
  expect(tickCommand.runs).toEqual([])
  expect(fake.roster.prompts).toEqual([])
  expect(fake.roster.logs).toEqual([])
  expect(fake.roster.status.at(-1)).toMatch(/Last check \d\d:\d\d — all quiet$/)
})

test('a due check-in with news runs the tick once, the digest rides along, and the same news is not repeated', async ($, on) => {
  const clock = mock.clock(on, { now: Date.parse('2026-10-21T10:05:00.000Z') })
  mock.env(on, {})
  const fake = fakeRoster()
  fake.install(on)
  fake.roster.digest = TROUBLE
  const tickCommand = fakeTickCommand(on)
  await startFrontDesk($, clock)
  await due(clock)
  expect(tickCommand.runs).toEqual(['run'])
  // One short line in the chat, never the tick command text or the digest JSON; the model fetches the digest itself.
  expect(fake.roster.prompts).toEqual(['The Multi-Manager check-in is due: something changed, see the digest. Digest: front_desk_digest.'])
  expect(fake.roster.prompts[0]?.startsWith('/')).toBe(false)
  expect(fake.roster.prompts[0]).not.toContain('"fingerprint"')

  // Same fingerprint next time: nothing runs; `since` is the time the first one went in.
  await due(clock)
  expect(tickCommand.runs).toHaveLength(1)
  expect(fake.toolCalls('front_desk_digest').at(-1)?.args).toEqual({ since: '2026-10-21T10:15:00.000Z' })
  expect(fake.roster.status.at(-1)).toMatch(/Last check \d\d:\d\d — nothing new$/)

  // New fingerprint: runs again.
  fake.roster.digest = { ...TROUBLE, fingerprint: 'f2' }
  await due(clock)
  expect(tickCommand.runs).toHaveLength(2)
})

test('a paused roster starts no check-in turn', async ($, on) => {
  const clock = mock.clock(on)
  mock.env(on, {})
  const fake = fakeRoster()
  fake.install(on)
  fake.roster.digest = { ...TROUBLE, paused: true }
  const tickCommand = fakeTickCommand(on)
  await startFrontDesk($, clock)
  await due(clock)
  expect(tickCommand.runs).toEqual([])
  expect(fake.roster.status.at(-1)).toMatch(/Last check \d\d:\d\d — paused$/)
})

test('any doubt about the digest still runs the check-in, without a digest', async ($, on) => {
  const clock = mock.clock(on)
  mock.env(on, {})
  const fake = fakeRoster()
  fake.install(on)
  const tickCommand = fakeTickCommand(on)
  await startFrontDesk($, clock)
  await due(clock) // old roster: no digest tool
  fake.roster.digest = { hello: 'there' }
  await due(clock) // odd answer
  fake.roster.digest = TROUBLE
  fake.roster.refuse.front_desk_digest = 'Only the front desk can call front_desk_digest'
  await due(clock) // roster refuses
  delete fake.roster.refuse.front_desk_digest
  fake.roster.hang.add('front_desk_digest')
  await due(clock) // never answers: the 4 s limit lets it go
  await due(clock, 5000)
  expect(tickCommand.runs).toHaveLength(4)
  expect(fake.roster.contexts).toHaveLength(4)
  expect(fake.roster.contexts.every(c => c === undefined)).toBe(true)
})

test('no second check-in while the first one is still waiting to run, however long that takes', async ($, on) => {
  const clock = mock.clock(on)
  mock.env(on, {})
  const fake = fakeRoster()
  fake.install(on)
  fake.roster.digest = TROUBLE
  const tickCommand = fakeTickCommand(on, { value: 'hang' })
  await startFrontDesk($, clock)
  await due(clock)
  expect(tickCommand.runs).toHaveLength(1)
  await due(clock) // 10 min after: still pending
  await due(clock) // 20 min after
  expect(tickCommand.runs).toHaveLength(1)
  // Past the 30 minute limit the command has still not run (it waits behind a long busy turn): never a second one.
  await due(clock, 60 * 60_000)
  expect(tickCommand.runs).toHaveLength(1)
})

test('one failure inside a check-in does not stop the later ones', async ($, on) => {
  const clock = mock.clock(on)
  mock.env(on, {})
  const fake = fakeRoster()
  fake.install(on)
  fake.roster.digest = QUIET
  const tickCommand = fakeTickCommand(on)
  await startFrontDesk($, clock)
  fake.roster.statusFailures = 1000 // every band update throws, the quiet check-in's among them
  await due(clock)
  expect(fake.toolCalls('front_desk_digest').length).toBeGreaterThan(0)
  expect(fake.roster.statusFailures).toBeLessThan(1000) // the throws really happened
  fake.roster.statusFailures = 0
  fake.roster.digest = TROUBLE
  await due(clock)
  expect(fake.toolCalls('front_desk_digest').length).toBeGreaterThan(40)
  expect(tickCommand.runs).toHaveLength(1)
})

test('the model cannot arm the tick timer in the front desk; other timers and other roles pass', async ($, on) => {
  const clock = mock.clock(on)
  const env: Record<string, string> = {}
  on('env.get', (_, e) => ({ value: env[e.name] }))
  const fake = fakeRoster()
  fake.install(on)
  await startFrontDesk($, clock)
  const cron = (prompt: string) => $.tool.call({ tool: 'CronCreate', cron: '*/10 * * * *', prompt } as never)
  const refused = await cron('/multi-manager:tick')
  expect(refused.deny).toMatch(/panel runs the front desk.s check-ins itself/)
  expect(refused.deny).toMatch(/do not retry/i)
  expect((await cron('/loop 5m water the plants')).deny).toBeUndefined()
  env.MM_ROLE = 'developer'
  expect((await cron('/multi-manager:tick')).deny).toBeUndefined()
})

test('before the session is the front desk, the tick timer is not refused and no check-in runs', async ($, on) => {
  const clock = mock.clock(on)
  mock.env(on, {})
  const fake = fakeRoster()
  fake.install(on)
  fake.roster.digest = TROUBLE
  const tickCommand = fakeTickCommand(on)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await clock.settle()
  const result = await $.tool.call({ tool: 'CronCreate', cron: '*/10 * * * *', prompt: '/multi-manager:tick' } as never)
  expect(result.deny).toBeUndefined()
  await due(clock, 2 * CHECK_MS)
  expect(tickCommand.runs).toEqual([])
  expect(fake.toolCalls('front_desk_digest')).toEqual([])
})

test('the first scheduled tick after the panel took over carries the delete-your-timer note; later ones are dropped', async ($, on) => {
  const clock = mock.clock(on)
  mock.env(on, {})
  const fake = fakeRoster()
  fake.install(on)
  fake.roster.digest = QUIET
  await startFrontDesk($, clock)
  const first = await tick($)
  expect(first.drop).toBeUndefined()
  expect(fake.roster.contexts.at(-1)?.[0]).toMatch(/CronList and CronDelete/)
  expect((await tick($)).drop).toBeDefined()
})

test('the fingerprint is kept even if the tick prompt never reaches the pane hook', async ($, on) => {
  const clock = mock.clock(on, { now: Date.parse('2026-10-21T10:05:00.000Z') })
  mock.env(on, {})
  const fake = fakeRoster()
  fake.install(on)
  fake.roster.digest = TROUBLE
  const tickCommand = fakeTickCommand(on)
  await startFrontDesk($, clock)
  await due(clock) // the command runs; no panelTick follows
  expect(tickCommand.runs).toHaveLength(1)
  await due(clock) // same news ten minutes on: no second check-in
  expect(tickCommand.runs).toHaveLength(1)
  expect(fake.toolCalls('front_desk_digest').at(-1)?.args).toEqual({ since: '2026-10-21T10:15:00.000Z' })
  expect(fake.roster.status.at(-1)).toMatch(/Last check \d\d:\d\d — nothing new$/)
  // A tick that does arrive later still gets the digest, and does not record a second time.
  fake.roster.digest = { ...TROUBLE, fingerprint: 'f2' }
  await due(clock)
  expect(tickCommand.runs).toHaveLength(2)
  await panelTick($)
  expect(fake.roster.contexts.at(-1)?.[0]).toContain('"fingerprint":"f2"')
})

// ---- Task 049: quiet check-ins: one short line, only for action-needing news, early for new items ----

const ACTION_NEWS = {
  quiet: false,
  paused: false,
  act_on: [],
  idle_past_limit: [],
  new_items: [
    { id: 2410, kind: 'signoff', category: 'action' },
    { id: 2412, kind: 'blocked', category: 'action' },
  ],
  action_keys: ['n2410', 'n2412'],
  fingerprint: 'k1',
}

test('a check-in turn is one short line naming what is new: no tick command text, no digest JSON', async ($, on) => {
  const clock = mock.clock(on, { now: Date.parse('2026-10-21T10:05:00.000Z') })
  mock.env(on, {})
  const fake = fakeRoster()
  fake.install(on)
  fake.roster.digest = ACTION_NEWS
  await startFrontDesk($, clock)
  await due(clock)
  expect(fake.roster.prompts).toEqual(['The Multi-Manager check-in is due: 2 new items (#2410 sign-off, #2412 blocker). Digest: front_desk_digest.'])
  const line = fake.roster.prompts[0] ?? ''
  expect(line.startsWith('/')).toBe(false)
  expect(line).not.toContain('multi-manager:tick')
  expect(line).not.toContain('"fingerprint"')
  expect(line.includes(String.fromCharCode(10))).toBe(false)
  // The same keys again: nothing.
  await due(clock)
  expect(fake.roster.prompts).toHaveLength(1)
})

test('info and done items, nudge-count changes and sessions leaving the list start no turn; the Updates line is the pane', async ($, on) => {
  const clock = mock.clock(on, { now: Date.parse('2026-10-21T10:05:00.000Z') })
  mock.env(on, {})
  const fake = fakeRoster()
  fake.install(on)
  const stuck = { id: 9, name: 'mm-old', role: 'architect', state: 'dead', action: 'report', nudges: 0, reason: 'gone' }
  fake.roster.digest = { ...ACTION_NEWS, act_on: [stuck], new_items: [], action_keys: ['a9:report'], fingerprint: 'k1' }
  await startFrontDesk($, clock)
  await due(clock)
  expect(fake.roster.prompts).toHaveLength(1) // the first sight of the dead session
  // Only an info item and a done report arrive, and the nudge count of the same session changes: nothing starts.
  fake.roster.digest = {
    ...ACTION_NEWS,
    act_on: [{ ...stuck, nudges: 3 }],
    new_items: [{ id: 50, kind: 'info', category: 'info' }, { id: 51, kind: 'done', category: 'info' }],
    action_keys: ['a9:report'],
    fingerprint: 'k1',
  }
  await due(clock, 3 * CHECK_MS)
  expect(fake.roster.prompts).toHaveLength(1)
  expect(fake.roster.status.at(-1)).toMatch(/nothing new$/)
  // A key that left the list and returns is news again (the same as a new episode).
  fake.roster.digest = { ...ACTION_NEWS, act_on: [], new_items: [], action_keys: [], fingerprint: 'k0' }
  await due(clock)
  fake.roster.digest = { ...ACTION_NEWS, act_on: [stuck], new_items: [], action_keys: ['a9:report'], fingerprint: 'k1' }
  await due(clock)
  expect(fake.roster.prompts).toHaveLength(2)
})

test('a new sign-off for the front desk starts a check-in within two poll cycles, with no message from the raiser', async ($, on) => {
  const clock = mock.clock(on, { now: Date.parse('2026-10-21T10:05:00.000Z') })
  mock.env(on, {})
  const fake = fakeRoster()
  fake.install(on)
  fake.roster.digest = { quiet: true, paused: false, act_on: [], idle_past_limit: [], new_items: [], action_keys: [], fingerprint: 'q' }
  await startFrontDesk($, clock)
  await due(clock, 2 * POLL_MS) // minutes before the 10-minute check-in
  expect(fake.roster.prompts).toEqual([])
  fake.roster.digest = ACTION_NEWS
  await due(clock, 2 * POLL_MS)
  expect(fake.roster.prompts).toHaveLength(1)
  expect(fake.roster.prompts[0]).toContain('#2410 sign-off')
  expect(fake.roster.sent).toEqual([])
  // Info news in between starts nothing.
  fake.roster.digest = { ...ACTION_NEWS, new_items: [{ id: 60, kind: 'info', category: 'info' }], action_keys: [], fingerprint: 'k2' }
  await due(clock, 4 * POLL_MS)
  expect(fake.roster.prompts).toHaveLength(1)
})

test('a stuck session whose nudge count rises starts no early turn; the next due check-in does (send-back: the ladder must not burn in seconds)', async ($, on) => {
  const clock = mock.clock(on, { now: Date.parse('2026-10-21T10:05:00.000Z') })
  mock.env(on, {})
  const fake = fakeRoster()
  fake.install(on)
  const row = (nudges: number) => ({ id: 5, name: 'mm-shop-main', role: 'architect', state: 'hung', action: 'nudge', nudges, reason: 'busy but no activity' })
  const digest = (nudges: number, extra: Record<string, unknown> = {}) => ({
    quiet: false, paused: false, act_on: [row(nudges)], idle_past_limit: [], new_items: [], action_keys: [`a5:nudge:${nudges}`], fingerprint: `s${nudges}`, ...extra,
  })
  fake.roster.digest = digest(0)
  await startFrontDesk($, clock)
  await due(clock) // the first due check-in: one turn for the stuck session
  expect(fake.roster.prompts).toHaveLength(1)
  // The model nudged it: the count is 1. Peeks every 15 s for a few minutes: no turn.
  fake.roster.digest = digest(1)
  await due(clock, 8 * POLL_MS)
  expect(fake.roster.prompts).toHaveLength(1)
  fake.roster.digest = digest(2, { act_on: [{ ...row(2), action: 'report' }], action_keys: ['a5:report'] })
  await due(clock, 8 * POLL_MS)
  expect(fake.roster.prompts).toHaveLength(1)
  // The next due check-in acts on the latest rung.
  await due(clock)
  expect(fake.roster.prompts).toHaveLength(2)
  expect(fake.roster.prompts[1]).toContain('shop-main report')
})

test('a new item starts an early turn but leaves a waiting session key for the due check-in', async ($, on) => {
  const clock = mock.clock(on, { now: Date.parse('2026-10-21T10:05:00.000Z') })
  mock.env(on, {})
  const fake = fakeRoster()
  fake.install(on)
  const stuck = { id: 5, name: 'mm-shop-main', role: 'architect', state: 'hung', action: 'nudge', nudges: 0, reason: 'x' }
  fake.roster.digest = { quiet: true, paused: false, act_on: [], idle_past_limit: [], new_items: [], action_keys: [], fingerprint: 'q' }
  await startFrontDesk($, clock)
  await due(clock, 2 * POLL_MS)
  fake.roster.digest = {
    quiet: false, paused: false, act_on: [stuck], idle_past_limit: [], new_items: [{ id: 70, kind: 'question', category: 'action' }],
    action_keys: ['a5:nudge:0', 'n70'], fingerprint: 'm',
  }
  await due(clock, 2 * POLL_MS)
  expect(fake.roster.prompts).toHaveLength(1)
  expect(fake.roster.prompts[0]).toContain('#70 question')
  expect(fake.roster.prompts[0]).not.toContain('nudge')
  await due(clock) // the due check-in still acts on the session
  expect(fake.roster.prompts).toHaveLength(2)
  expect(fake.roster.prompts[1]).toContain('shop-main nudge')
})

test('an old roster server (no action_keys) keeps today check-ins: scheduled only, by fingerprint, no early start, no crash', async ($, on) => {
  const clock = mock.clock(on, { now: Date.parse('2026-10-21T10:05:00.000Z') })
  mock.env(on, {})
  const fake = fakeRoster()
  fake.install(on)
  fake.roster.digest = TROUBLE
  await startFrontDesk($, clock)
  await due(clock, 5 * POLL_MS)
  expect(fake.roster.prompts).toEqual([]) // not early
  await due(clock, CHECK_MS)
  expect(fake.roster.prompts).toHaveLength(1)
  fake.roster.digest = { ...TROUBLE, fingerprint: 'f2' }
  await due(clock)
  expect(fake.roster.prompts).toHaveLength(2)
})

test('when the loop has stopped, the tick timer is not refused, and a scheduled tick restarts the loop', async ($, on) => {
  const clock = mock.clock(on)
  const env: Record<string, string> = {}
  on('env.get', (_, e) => ({ value: env[e.name] }))
  const fake = fakeRoster()
  fake.install(on)
  fake.roster.digest = QUIET
  await startFrontDesk($, clock)
  const cron = (prompt: string) => $.tool.call({ tool: 'CronCreate', cron: '*/10 * * * *', prompt } as never)
  expect((await cron('/multi-manager:tick')).deny).toMatch(/panel runs the front desk/) // loop alive

  // The loop stops beating (here: the role changed under it, to a developer, which runs none) and a minute passes.
  env.MM_ROLE = 'developer'
  await due(clock, 60_000)
  delete env.MM_ROLE
  expect((await cron('/multi-manager:tick')).deny).toBeUndefined() // stale: the model's timer is the one that works

  // A scheduled tick arrives: no delete-your-timer note, judged as before (quiet: dropped), the loop restarts.
  const result = await tick($)
  expect(result.drop).toBeDefined()
  expect(fake.roster.contexts.every(c => c === undefined)).toBe(true)
  expect((await cron('/multi-manager:tick')).deny).toMatch(/panel runs the front desk/)
  const polls = fake.toolCalls('status').length
  await due(clock, 20_000)
  expect(fake.toolCalls('status').length).toBeGreaterThan(polls)
})

// ---- Task 026: architects and project managers get the same quiet check-in, with their own digest ----

const MANAGER_QUIET = { quiet: true, paused: false, act_on: [], new_items: [], fingerprint: 'm0' }
const MANAGER_NEWS = { quiet: false, paused: false, act_on: [{ id: 5, name: 'mm-dev', action: 'nudge' }], new_items: [], fingerprint: 'm1' }

/** A session that is an architect or project manager from the start (MM_ROLE), never the front desk. */
async function startManager($: Engine, role: string) {
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  expect(role).toBeDefined()
}

for (const role of ['architect', 'project-manager']) {
  test(`${role}: a due check-in with a quiet digest starts no turn and asks only for its own digest`, async ($, on) => {
    const clock = mock.clock(on, { now: Date.parse('2026-10-21T10:05:00.000Z') })
    mock.env(on, { MM_ROLE: role })
    const fake = fakeRoster({ items: [] })
    fake.install(on)
    fake.roster.managerDigest = MANAGER_QUIET
    const tickCommand = fakeTickCommand(on)
    await startManager($, role)
    await due(clock, CHECK_MS - 60_000)
    expect(fake.toolCalls('manager_digest')).toHaveLength(0) // not due yet
    await due(clock, 60_000 + POLL_MS) // a manager's first loop turn sets the schedule, so the first check is one turn later
    expect(fake.toolCalls('manager_digest')).toHaveLength(1)
    expect(tickCommand.runs).toEqual([])
    expect(fake.roster.prompts).toEqual([])
    // No pane: none of the front desk's polling, and not the front desk's digest.
    expect(fake.toolCalls('status')).toEqual([])
    expect(fake.toolCalls('team_health')).toEqual([])
    expect(fake.toolCalls('front_desk_digest')).toEqual([])
    // Hours of quiet: still zero turns.
    await due(clock, 6 * CHECK_MS)
    expect(tickCommand.runs).toEqual([])
    expect(fake.roster.prompts).toEqual([])
    expect(fake.toolCalls('manager_digest').length).toBeGreaterThanOrEqual(7)
  })

  test(`${role}: news starts exactly one turn with the digest; the same news starts no second; new news starts one`, async ($, on) => {
    const clock = mock.clock(on, { now: Date.parse('2026-10-21T10:05:00.000Z') })
    mock.env(on, { MM_ROLE: role })
    const fake = fakeRoster({ items: [] })
    fake.install(on)
    fake.roster.managerDigest = MANAGER_NEWS
    const tickCommand = fakeTickCommand(on)
    await startManager($, role)
    await due(clock, CHECK_MS + POLL_MS)
    expect(tickCommand.runs).toEqual(['run'])
    await panelTick($)
    expect(fake.roster.contexts.at(-1)?.[0]).toContain(JSON.stringify(MANAGER_NEWS))
    // Same fingerprint ten minutes on: no second turn; `since` is when the first went in.
    await due(clock)
    expect(tickCommand.runs).toHaveLength(1)
    expect(fake.toolCalls('manager_digest').at(-1)?.args).toEqual({ since: '2026-10-21T10:15:15.000Z' })
    // The news clears and comes back, or changes: a turn again.
    fake.roster.managerDigest = { ...MANAGER_NEWS, fingerprint: 'm2' }
    await due(clock)
    expect(tickCommand.runs).toHaveLength(2)
  })
}

test('a manager whose roster is paused starts no check-in turn', async ($, on) => {
  const clock = mock.clock(on)
  mock.env(on, { MM_ROLE: 'architect' })
  const fake = fakeRoster({ items: [] })
  fake.install(on)
  fake.roster.managerDigest = { ...MANAGER_NEWS, paused: true }
  const tickCommand = fakeTickCommand(on)
  await startManager($, 'architect')
  await due(clock, CHECK_MS + POLL_MS)
  expect(fake.toolCalls('manager_digest')).toHaveLength(1)
  expect(tickCommand.runs).toEqual([])
})

test('a developer session runs no check-in at all', async ($, on) => {
  const clock = mock.clock(on)
  mock.env(on, { MM_ROLE: 'developer' })
  const fake = fakeRoster({ items: [] })
  fake.install(on)
  fake.roster.managerDigest = MANAGER_NEWS
  const tickCommand = fakeTickCommand(on)
  await startManager($, 'developer')
  await due(clock, 3 * CHECK_MS)
  expect(fake.roster.calls).toEqual([])
  expect(tickCommand.runs).toEqual([])
})

test('a manager cannot arm the tick timer while the panel runs its check-ins; other timers pass', async ($, on) => {
  const clock = mock.clock(on)
  mock.env(on, { MM_ROLE: 'architect' })
  const fake = fakeRoster({ items: [] })
  fake.install(on)
  await startManager($, 'architect')
  await due(clock, POLL_MS) // the first loop turn: the loop that runs check-ins is alive
  const cron = (prompt: string) => $.tool.call({ tool: 'CronCreate', cron: '*/10 * * * *', prompt } as never)
  expect((await cron('/multi-manager:tick')).deny).toMatch(/do not retry/i)
  expect((await cron('/loop 5m water the plants')).deny).toBeUndefined()
})

test('an architect that sat quiet for hours gets exactly one turn when an item is addressed to it', async ($, on) => {
  const clock = mock.clock(on, { now: Date.parse('2026-10-21T10:05:00.000Z') })
  mock.env(on, { MM_ROLE: 'architect' })
  const fake = fakeRoster({ items: [] })
  fake.install(on)
  fake.roster.managerDigest = MANAGER_QUIET
  const tickCommand = fakeTickCommand(on)
  await startManager($, 'architect')
  await due(clock, 6 * CHECK_MS) // an hour of quiet check-ins
  expect(tickCommand.runs).toEqual([])
  expect(fake.roster.prompts).toEqual([])
  const item = { id: 40, kind: 'done', category: 'action', raised_by: 'mm-dev', body: 'finished' }
  fake.roster.managerDigest = { ...MANAGER_QUIET, quiet: false, new_items: [item], fingerprint: 'n40' }
  await due(clock)
  expect(tickCommand.runs).toEqual(['run'])
  await panelTick($)
  expect(fake.roster.contexts.at(-1)?.[0]).toContain('"id":40')
  // The item stays unseen for another ten minutes (the model has not read it yet): no second turn.
  await due(clock)
  expect(tickCommand.runs).toHaveLength(1)
})

test('a manager turn that stays busy for over 30 minutes ends with one check-in, not two', async ($, on) => {
  const clock = mock.clock(on, { now: Date.parse('2026-10-21T10:05:00.000Z') })
  mock.env(on, { MM_ROLE: 'architect' })
  const fake = fakeRoster({ items: [] })
  fake.install(on)
  fake.roster.managerDigest = MANAGER_NEWS
  fake.roster.checkInMode.value = 'hang' // the prompt waits behind a busy turn
  await startManager($, 'architect')
  await due(clock, CHECK_MS + POLL_MS)
  expect(fake.roster.checkIns).toHaveLength(1)
  fake.roster.managerDigest = { ...MANAGER_NEWS, fingerprint: 'm9' } // news changed meanwhile
  await due(clock, 45 * 60_000)
  expect(fake.roster.checkIns).toHaveLength(1)
  expect(fake.roster.prompts[0]).toMatch(/^The Multi-Manager check-in is due/)
  expect(fake.roster.prompts[0]).toContain('manager_digest')
})

test('after a pause ends, a problem shown before the pause gets a turn again', async ($, on) => {
  const clock = mock.clock(on, { now: Date.parse('2026-10-21T10:05:00.000Z') })
  mock.env(on, { MM_ROLE: 'architect' })
  const fake = fakeRoster({ items: [] })
  fake.install(on)
  fake.roster.managerDigest = MANAGER_NEWS
  const tickCommand = fakeTickCommand(on)
  await startManager($, 'architect')
  await due(clock, CHECK_MS + POLL_MS)
  expect(tickCommand.runs).toHaveLength(1)
  await panelTick($)
  await due(clock) // same news: nothing
  expect(tickCommand.runs).toHaveLength(1)
  fake.roster.managerDigest = { ...MANAGER_NEWS, paused: true }
  await due(clock)
  expect(tickCommand.runs).toHaveLength(1)
  fake.roster.managerDigest = MANAGER_NEWS // resumed, the same problem is still there
  await due(clock)
  expect(tickCommand.runs).toHaveLength(2)
})

test('the timer refusal speaks to a manager as "your", not the front desk', async ($, on) => {
  const clock = mock.clock(on)
  mock.env(on, { MM_ROLE: 'project-manager' })
  const fake = fakeRoster({ items: [] })
  fake.install(on)
  fake.roster.managerDigest = MANAGER_QUIET
  await startManager($, 'project-manager')
  await due(clock, POLL_MS)
  const refused = await $.tool.call({ tool: 'CronCreate', cron: '*/10 * * * *', prompt: '/multi-manager:tick' } as never)
  expect(refused.deny).toMatch(/runs your check-ins itself/)
  expect(refused.deny).not.toMatch(/front desk/)
})

test('a check-in command that never resolves is taken as lost after 2 hours; a slow one is never doubled before', async ($, on) => {
  const clock = mock.clock(on)
  mock.env(on, {})
  const fake = fakeRoster()
  fake.install(on)
  fake.roster.digest = TROUBLE
  const tickCommand = fakeTickCommand(on, { value: 'hang' })
  await startFrontDesk($, clock)
  await due(clock)
  expect(tickCommand.runs).toHaveLength(1)
  await due(clock, 100 * 60_000) // 1 h 40 min on: slow, not lost
  expect(tickCommand.runs).toHaveLength(1)
  fake.roster.digest = { ...TROUBLE, fingerprint: 'f9' }
  await due(clock, 30 * 60_000) // past 2 hours
  expect(tickCommand.runs).toHaveLength(2)
})

/** The pane's drawn Text and Button lines, top to bottom, as the person would read them. */
const drawnLines = async (ui: { findAll: (query: object) => Promise<unknown> }): Promise<string[]> => {
  const nodes = (await ui.findAll({})) as { type: string; text?: string; props: { label?: string } }[]
  return nodes.filter(n => n.type === 'Text' || n.type === 'Button').map(n => (n.type === 'Button' ? `[${n.props.label ?? ''}]` : (n.text ?? '')))
}

test('the pane draws the four lanes in order, with the Updates digest line last of them', async ($, on) => {
  const clock = mock.clock(on, { now: Date.parse('2026-10-21T10:05:00.000Z') })
  mock.env(on, {})
  const fake = fakeRoster({ items: [SIGN_OFF, QUESTION, ...INFO_ITEMS] })
  fake.install(on)
  await startFrontDesk($, clock)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const lines = await drawnLines(ui)
  const at = (re: RegExp) => lines.findIndex(l => re.test(l))
  const order = [/^Needs you \(2\)/, /^Ready to merge \(2\)/, /^In review \(1\)/, /^Working \(2\)/, /^\[▸ Updates \(1\): shop 1\]/].map(at)
  expect(order.every(i => i >= 0)).toBe(true)
  expect([...order].sort((a, b) => a - b)).toEqual(order)
  expect(lines.some(l => /mm-shop-main-dev-001-cart · mm-arch-shop, waiting 7 min/.test(l))).toBe(true)
  expect(lines.some(l => /mm-arch-shop \(architect\) — busy/.test(l))).toBe(true)
  expect(lines.some(l => /mm-shop-main-dev-001-cart \(developer\) — busy/.test(l))).toBe(true)
  await ui.unmount()
})

test('empty lanes draw no header, and a roster without developer lines or roles still draws with a note', async ($, on) => {
  const clock = mock.clock(on)
  mock.env(on, {})
  const fake = fakeRoster({ items: [] })
  fake.install(on)
  // An older roster: no developer_sessions on team_health, though a developer exists.
  fake.roster.healthOverride = {
    paused: false,
    sessions: [{ session_id: 2, name: 'mm-arch-shop', role: 'architect', state: 'ok', status: 'busy', minutes_quiet: 2, developers: { total: 1, ok: 1, hung: [], stalled: [], dead: [] } }],
  }
  await startFrontDesk($, clock)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const lines = await drawnLines(ui)
  expect(lines.some(l => /^Needs you/.test(l))).toBe(false)
  expect(lines.some(l => /^Ready to merge/.test(l))).toBe(false)
  expect(lines.some(l => /^In review/.test(l))).toBe(false)
  expect(lines.some(l => /Updates/.test(l))).toBe(false)
  expect(lines.some(l => /^Working \(1\)/.test(l))).toBe(true)
  expect(lines.some(l => /roster connection is older than the pane/.test(l))).toBe(true)
  expect(lines.some(l => /error|Roster unavailable/i.test(l))).toBe(false)
  await ui.unmount()
})

test('the Working lane draws each session with what it is doing and how long ago', async ($, on) => {
  const clock = mock.clock(on)
  mock.env(on, {})
  const fake = fakeRoster({ items: [] })
  fake.install(on)
  fake.roster.healthOverride = {
    paused: false,
    sessions: [
      {
        session_id: 2, name: 'mm-arch-shop', role: 'architect', state: 'ok', status: 'busy', minutes_quiet: 2,
        doing_now: { action: 'waiting on a helper agent', minutes_ago: 5 },
        developers: { total: 1, ok: 1, hung: [], stalled: [], dead: [] },
        developer_sessions: [{ session_id: 9, name: 'mm-shop-main-dev-001-cart', state: 'ok', status: 'busy', minutes_quiet: 1, doing_now: { action: 'editing hooks/register.tsx', minutes_ago: 0 }, review: null }],
      },
    ],
  }
  await startFrontDesk($, clock)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const lines = await drawnLines(ui)
  expect(lines.some(l => l.trim() === 'mm-arch-shop (architect) — waiting on a helper agent, 5 min ago')).toBe(true)
  expect(lines.some(l => l.trim() === 'mm-shop-main-dev-001-cart (developer) — editing hooks/register.tsx, just now')).toBe(true)
  await ui.unmount()
})

const SCORECARD = {
  total_tasks: 12,
  cells: [
    { model: 'sonnet', band: 'middle', tasks: 8, merge_rate: null, merge_rate_text: 'not enough data yet', avg_rounds: 1.5, restarts: 1, abandoned: 0, cost_per_merged: 0.73, cost_missing: 0 },
    { model: 'opus', band: 'high', tasks: 4, merge_rate: null, merge_rate_text: 'not enough data yet', avg_rounds: 1, restarts: 0, abandoned: 0, cost_per_merged: 2.1, cost_missing: 1 },
  ],
}

test('the Models section is one line collapsed, shows the chosen band when expanded, and is left out for an older roster', async ($, on) => {
  const clock = mock.clock(on, { now: Date.parse('2026-10-21T10:05:00.000Z') })
  mock.env(on, {})
  const fake = fakeRoster({ items: [] })
  fake.roster.scorecard = SCORECARD
  fake.install(on)
  await startFrontDesk($, clock)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect((await ui.find({ type: 'Button', key: 'models-toggle' }))?.props.label).toBe('▸ Models: 12 tasks recorded, not enough data yet')
  expect(await ui.find({ type: 'Text', text: /^\s*Sonnet:/ })).toBeUndefined()
  await ui.press({ key: 'models-toggle' })
  expect((await ui.find({ type: 'Button', key: 'models-toggle' }))?.props.label).toBe('▾ Models: 12 tasks recorded, not enough data yet')
  expect((await ui.find({ type: 'Text', text: /^\s*Sonnet:/ }))?.text).toContain('Sonnet: 8 tasks · first time not enough data yet · 1.5 rounds to merge · 1 restarted · 0 abandoned · $0.73 per merged task')
  expect(await ui.find({ type: 'Text', text: /^\s*Opus:/ })).toBeUndefined()
  await ui.press({ key: 'models-band-high' })
  expect((await ui.find({ type: 'Text', text: /^\s*Opus:/ }))?.text).toContain('(cost missing on 1)')
  expect(await ui.find({ type: 'Text', text: /^\s*Sonnet:/ })).toBeUndefined()
  await ui.unmount()
})

test('an older roster without model_scorecard shows no Models section and no error', async ($, on) => {
  const clock = mock.clock(on, { now: Date.parse('2026-10-21T10:05:00.000Z') })
  mock.env(on, {})
  const fake = fakeRoster({ items: [] })
  fake.install(on)
  await startFrontDesk($, clock)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await ui.find({ type: 'Button', key: 'models-toggle' })).toBeUndefined()
  expect(await ui.find({ type: 'Text', text: /did not load|unavailable|Unknown tool/ })).toBeUndefined()
  expect(fake.toolCalls('model_scorecard').length).toBeGreaterThan(0)
  await ui.unmount()
})

// ---- Front desk fresh start (task 051) -------------------------------------------------------------------------------

const MIN = 60_000
const FRESH_LINE_START = 'The Multi-Manager check-in is due: fresh start.'

/** A front desk with a big conversation, no unseen items and a quiet user; the commands the pane runs are recorded. */
async function freshDesk($: Engine, on: On, options: { tokens?: number; start?: boolean; env?: Record<string, string> } = {}) {
  const clock = mock.clock(on, { now: Date.parse('2026-11-29T09:00:00.000Z') })
  mock.env(on, options.env ?? {})
  const fake = fakeRoster({ items: [] })
  fake.install(on)
  fake.roster.digest = QUIET
  fake.roster.fresh.now = () => clock.now()
  const state: { tokens: number | undefined; commands: string[]; clearFails: boolean; startFails: boolean; turns: number } = { tokens: options.tokens ?? 500_000, commands: [], clearFails: false, startFails: false, turns: 0 }
  on('session.usage', () => ({ value: { startedAt: 0, context: { ...(state.tokens === undefined ? {} : { tokens: state.tokens }), window: 1_000_000 }, rateLimits: [] } }))
  on('command.run', (_, e) => {
    if (e.command === 'clear' && state.clearFails) throw new Error('refused')
    if (e.command === 'multi-manager:front-desk' && state.startFails) throw new Error('not now')
    state.commands.push(e.command)
    return { text: '' }
  })
  on('turn.start', () => ({ turnId: `t${(state.turns += 1)}` }))
  on('turn.complete', () => ({ text: '' }))
  if (options.start !== false) await startFrontDesk($, clock)
  const asks = () => fake.roster.prompts.filter(p => p.startsWith(FRESH_LINE_START))
  return { clock, fake, state, asks }
}

test('spike: the pane can run the built-in clear command through $.command.run (the kit hands it to the engine)', async ($, on) => {
  const { state } = await freshDesk($, on, { start: false })
  await $.command.run({ command: 'clear', args: '' } as never)
  expect(state.commands).toEqual(['clear'])
})

test('a big conversation, idle for 30 minutes, with nothing unseen: the note line is submitted once', async ($, on) => {
  const { clock, fake, asks } = await freshDesk($, on)
  await due(clock, 20 * MIN)
  expect(asks()).toHaveLength(0)
  await due(clock, 12 * MIN)
  expect(asks()).toHaveLength(1)
  expect(asks()[0]).toBe('The Multi-Manager check-in is due: fresh start. Write your handover note with front_desk_note, then stop.')
  await due(clock, 10 * MIN)
  expect(asks()).toHaveLength(1)
  expect(fake.roster.fresh.requestedAt).not.toBeNull()
})

test('the note stored and the desk idle: clear runs, then the start command once, and the pending mark is cleared', async ($, on) => {
  const { clock, fake, state, asks } = await freshDesk($, on)
  await due(clock, 32 * MIN)
  expect(asks()).toHaveLength(1)
  await due(clock, 2 * MIN)
  expect(state.commands).toEqual([]) // no note yet
  fake.roster.fresh.noteAt = clock.now()
  await due(clock, 30_000)
  expect(state.commands).toEqual(['clear', 'multi-manager:front-desk'])
  expect(fake.roster.fresh.pendingAt).toBeNull()
  expect(fake.roster.fresh.requestedAt).toBeNull()
  await due(clock, 20 * MIN)
  expect(state.commands).toEqual(['clear', 'multi-manager:front-desk'])
})

test('a running turn holds the clear back until it ends', async ($, on) => {
  const { clock, fake, state } = await freshDesk($, on)
  await due(clock, 32 * MIN)
  fake.roster.fresh.noteAt = clock.now()
  await $.turn.start({ text: 'working', turnId: 'x' })
  await due(clock, 2 * MIN)
  expect(state.commands).toEqual([])
  await $.turn.complete({ answer: '', durationMs: 1, isAborted: false, turnId: 'x', reason: 'answer' } as never)
  await due(clock, 30_000)
  expect(state.commands).toEqual(['clear', 'multi-manager:front-desk'])
})

test('under the limit: nothing happens', async ($, on) => {
  const d = await freshDesk($, on, { tokens: 150_000 })
  await due(d.clock, 90 * MIN)
  expect([d.asks().length, d.state.commands.length]).toEqual([0, 0])
})

test('typed to 20 minutes in: no note line until 30 quiet minutes after that', async ($, on) => {
  const { clock, asks } = await freshDesk($, on)
  await due(clock, 20 * MIN)
  await $.prompt.submit({ text: 'status please', origin: { kind: 'composer' } } as never)
  await due(clock, 25 * MIN)
  expect(asks()).toHaveLength(0)
  await due(clock, 6 * MIN)
  expect(asks()).toHaveLength(1)
})

test('mid-turn: no note line while a turn runs', async ($, on) => {
  const { clock, asks } = await freshDesk($, on)
  await $.turn.start({ text: 'long job', turnId: 'x' })
  await due(clock, 90 * MIN)
  expect(asks()).toHaveLength(0)
})

test('an unseen sign-off or question addressed to the front desk blocks the note line', async ($, on) => {
  const { clock, fake, asks } = await freshDesk($, on)
  fake.roster.fresh.unseen = 1
  await due(clock, 90 * MIN)
  expect(asks()).toHaveLength(0)
  fake.roster.fresh.unseen = 0
  await due(clock, MIN)
  expect(asks()).toHaveLength(1)
})

test('no note within 30 minutes: no clear, the expiry is stored, and no new request for 2 hours', async ($, on) => {
  const { clock, fake, state, asks } = await freshDesk($, on)
  await due(clock, 32 * MIN)
  expect(asks()).toHaveLength(1)
  await due(clock, 31 * MIN)
  expect(state.commands).toEqual([])
  expect(fake.roster.fresh.requestedAt).toBeNull()
  expect(fake.roster.fresh.expiredAt).not.toBeNull()
  await due(clock, 100 * MIN)
  expect(asks()).toHaveLength(1)
  await due(clock, 30 * MIN) // over 2 hours after the expiry
  expect(asks()).toHaveLength(2)
})

test('the user types after the request: the fresh start is cancelled, even if the note arrives', async ($, on) => {
  const { clock, fake, state, asks } = await freshDesk($, on)
  await due(clock, 32 * MIN)
  expect(asks()).toHaveLength(1)
  await $.prompt.submit({ text: 'wait, one more thing', origin: { kind: 'composer' } } as never)
  fake.roster.fresh.noteAt = clock.now()
  await due(clock, 2 * MIN)
  expect(fake.roster.fresh.requestedAt).toBeNull()
  await due(clock, 10 * MIN)
  expect(state.commands).toEqual([])
  expect(asks()).toHaveLength(1)
})

test('prompts another session sent are not the user typing', async ($, on) => {
  const { clock, asks } = await freshDesk($, on)
  await due(clock, 20 * MIN)
  await $.prompt.submit({ text: 'check roster item #4', origin: { kind: 'peer-send-message' } } as never)
  await due(clock, 12 * MIN)
  expect(asks()).toHaveLength(1)
})

test('a pane reloaded after the clear with the pending mark set sends the start command exactly once', async ($, on) => {
  const { clock, fake, state } = await freshDesk($, on, { tokens: 8_000, start: false })
  fake.roster.fresh.pendingAt = clock.now() - 20_000
  await startFrontDesk($, clock)
  await due(clock, 45_000)
  expect(state.commands).toEqual(['multi-manager:front-desk'])
  expect(fake.roster.fresh.pendingAt).toBeNull()
  await due(clock, 30 * MIN)
  expect(state.commands).toEqual(['multi-manager:front-desk'])
})

test('a pending mark older than 10 minutes is dropped without a start', async ($, on) => {
  const { clock, fake, state } = await freshDesk($, on, { tokens: 8_000, start: false })
  fake.roster.fresh.pendingAt = clock.now() - 11 * MIN
  await startFrontDesk($, clock)
  await due(clock, 45_000)
  expect(state.commands).toEqual([])
  expect(fake.roster.fresh.pendingAt).toBeNull()
})

test('a clear that is refused starts nothing and leaves no pending mark', async ($, on) => {
  const { clock, fake, state } = await freshDesk($, on)
  state.clearFails = true
  await due(clock, 32 * MIN)
  fake.roster.fresh.noteAt = clock.now()
  await due(clock, 30_000)
  expect(state.commands).toEqual([])
  expect(fake.roster.fresh.pendingAt).toBeNull()
  // The refusal stores the expiry: later ticks ask for no second note within 2 hours.
  expect(fake.roster.fresh.expiredAt).not.toBeNull()
  const asked = fake.roster.prompts.filter(p => p.startsWith(FRESH_LINE_START)).length
  await due(clock, 100 * MIN)
  expect(fake.roster.prompts.filter(p => p.startsWith(FRESH_LINE_START))).toHaveLength(asked)
  expect(state.commands).toEqual([])
})

test('the front desk flag lost after the clear (pending mark set): the start command is sent once', async ($, on) => {
  const { clock, fake, state } = await freshDesk($, on, { tokens: 8_000, start: false })
  fake.roster.fresh.pendingAt = clock.now() - 10_000
  // No start_front_desk call and no MM_ROLE: the pane does not know it is the front desk.
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await due(clock, 45_000)
  expect(state.commands).toEqual(['multi-manager:front-desk'])
  expect(fake.roster.fresh.pendingAt).toBeNull()
  await due(clock, 30 * MIN)
  expect(state.commands).toEqual(['multi-manager:front-desk'])
})

test('the inline start command failing is retried on the next tick, once', async ($, on) => {
  const { clock, fake, state } = await freshDesk($, on)
  state.startFails = true
  await due(clock, 32 * MIN)
  fake.roster.fresh.noteAt = clock.now()
  await due(clock, 20_000)
  expect(state.commands).toEqual(['clear'])
  expect(fake.roster.fresh.pendingAt).not.toBeNull()
  state.startFails = false
  await due(clock, 30_000)
  expect(state.commands).toEqual(['clear', 'multi-manager:front-desk'])
  expect(fake.roster.fresh.pendingAt).toBeNull()
  await due(clock, 20 * MIN)
  expect(state.commands).toEqual(['clear', 'multi-manager:front-desk'])
})

test('an old roster without front_desk_fresh_start: no note, no clear, no crash', async ($, on) => {
  const { clock, fake, state, asks } = await freshDesk($, on)
  fake.roster.fresh.missing = true
  await due(clock, 3 * 60 * MIN)
  expect(asks()).toHaveLength(0)
  expect(state.commands).toEqual([])
  expect(fake.toolCalls('status').length).toBeGreaterThan(0) // the pane itself still works
})

test('an unknown conversation size never starts a fresh start', async ($, on) => {
  const { clock, state, asks } = await freshDesk($, on)
  state.tokens = undefined
  await due(clock, 3 * 60 * MIN)
  expect([asks().length, state.commands.length]).toEqual([0, 0])
})

test('an architect never runs the fresh start', async ($, on) => {
  const { clock, fake, state, asks } = await freshDesk($, on, { start: false, env: { MM_ROLE: 'architect' } })
  fake.roster.managerDigest = { quiet: true, paused: false, act_on: [], idle_past_limit: [], new_items: [], action_keys: [], fingerprint: 'm' }
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await due(clock, 3 * 60 * MIN)
  expect(fake.toolCalls('front_desk_fresh_start')).toHaveLength(0)
  expect([asks().length, state.commands.length]).toEqual([0, 0])
})

test('a plain session that never became the front desk never runs the fresh start', async ($, on) => {
  const { clock, fake, state, asks } = await freshDesk($, on, { start: false })
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await due(clock, 3 * 60 * MIN)
  expect(fake.toolCalls('front_desk_fresh_start').length).toBeLessThanOrEqual(1) // one look at the pending mark per load
  expect([asks().length, state.commands.length]).toEqual([0, 0])
})

test('a check-in or turn starting between the idle look and the clear: no clear, then it happens once the desk is idle', async ($, on) => {
  const { clock, fake, state } = await freshDesk($, on)
  await due(clock, 32 * MIN)
  fake.roster.fresh.noteAt = clock.now()
  fake.roster.fresh.onBegin = async () => {
    fake.roster.fresh.onBegin = undefined
    await $.turn.start({ text: 'a check-in just began', turnId: 'late' }) // starts after the idle look, before the clear
  }
  await due(clock, 30_000)
  expect(state.commands).toEqual([])
  expect(fake.roster.fresh.pendingAt).toBeNull() // aborted: nothing was cleared
  expect(fake.roster.fresh.requestedAt).not.toBeNull() // the request and its note stay
  await $.turn.complete({ answer: '', durationMs: 1, isAborted: false, turnId: 'late', reason: 'answer' } as never)
  await due(clock, 30_000)
  expect(state.commands).toEqual(['clear', 'multi-manager:front-desk'])
})

test('the start command went in but the roster blipped on finish: only the finish is retried, the command never', async ($, on) => {
  const { clock, fake, state } = await freshDesk($, on)
  fake.roster.fresh.finishFailures = 1
  await due(clock, 32 * MIN)
  fake.roster.fresh.noteAt = clock.now()
  await due(clock, 20_000)
  expect(state.commands).toEqual(['clear', 'multi-manager:front-desk'])
  expect(fake.roster.fresh.pendingAt).not.toBeNull()
  await due(clock, 10 * MIN) // past the pause a failed call brings, several ticks
  expect(state.commands).toEqual(['clear', 'multi-manager:front-desk'])
  expect(fake.roster.fresh.pendingAt).toBeNull()
})

test('a size that dips under the limit cancels the request with a cool-down: no new note turn for 2 hours', async ($, on) => {
  const { clock, fake, state, asks } = await freshDesk($, on)
  await due(clock, 32 * MIN)
  expect(asks()).toHaveLength(1)
  state.tokens = 100_000
  await due(clock, 30_000)
  expect(fake.roster.fresh.requestedAt).toBeNull()
  expect(fake.roster.fresh.expiredAt).not.toBeNull()
  state.tokens = 500_000 // flickers back
  await due(clock, 100 * MIN)
  expect(asks()).toHaveLength(1)
  expect(state.commands).toEqual([])
})

test('an unknown size mid-request cancels it with the cool-down too', async ($, on) => {
  const { clock, fake, state, asks } = await freshDesk($, on)
  await due(clock, 32 * MIN)
  state.tokens = undefined
  await due(clock, 30_000)
  expect(fake.roster.fresh.expiredAt).not.toBeNull()
  state.tokens = 500_000
  await due(clock, 60 * MIN)
  expect(asks()).toHaveLength(1)
})

test('a question the front desk raised itself shows in Needs you as "front desk", and answering it from the panel leaves the lane with no stopped message (task 053)', async ($, on) => {
  const clock = mock.clock(on)
  mock.env(on, {})
  const fake = fakeRoster({
    items: [{ id: 30, kind: 'question', body: 'Deploy to production now?', raised_by: 'front-desk', raised_by_role: 'front-desk', created_at: '2026-10-21T10:00:00.000Z' }],
  })
  fake.install(on)
  fake.roster.answerReply = { nudge: null, nudge_skipped: 'own_question', note: 'Answer recorded; the front desk has it.' }
  fake.roster.closeOnAnswer = true
  await startFrontDesk($, clock)

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect((await ui.find({ type: 'Text', text: /^Needs you/ }))?.text).toBe('Needs you (1)')
  expect((await ui.find({ type: 'Text', text: /^#30/ }))?.text).toContain('#30 question from front desk')
  await ui.input({ key: 'answer-30', text: 'Yes, deploy.' })
  expect(fake.toolCalls('answer_item').map(c => c.args)).toEqual([{ item_id: 30, answer: 'Yes, deploy.' }])
  expect(fake.roster.toasts).toEqual(['Answer recorded; the front desk has it.'])
  expect(fake.roster.toasts.join(' ')).not.toMatch(/stopped|nobody was told/)
  expect(fake.roster.sent).toEqual([])
  expect(await ui.find({ type: 'Text', text: /^Needs you/ })).toBeUndefined()
  await ui.unmount()
  await $.prompt.submit({ text: 'what is new?', wait: false, origin: { kind: 'composer' } })
  expect(fake.roster.contexts.at(-1)?.[0]).toContain('answered item #30 (question, from front desk): "Yes, deploy."')
})

test('screen control line shows with Revoke, which calls revoke_screen_access; no grant, no line (12)', async ($, on) => {
  const clock = mock.clock(on, { now: Date.parse('2026-10-21T10:05:00.000Z') })
  mock.env(on, {})
  const fake = fakeRoster()
  fake.roster.screenControl = [{ grant_id: 5, name: 'mm-shop-main', expires_at: '2026-10-21T12:00:00.000Z' }]
  fake.install(on)
  await startFrontDesk($, clock)

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const line = await ui.find({ type: 'Text', text: /^Screen control: mm-shop-main until \d\d:\d\d/ })
  expect(line?.text).toMatch(/^Screen control: mm-shop-main until \d\d:\d\d $/)
  await ui.press({ key: 'screen-revoke-5' })
  await ui.unmount()
  expect(fake.toolCalls('revoke_screen_access').map(c => c.args)).toEqual([{ grant_id: 5 }])
})

test('with no active grant the pane draws no Screen control line (12)', async ($, on) => {
  const clock = mock.clock(on, { now: Date.parse('2026-10-21T10:05:00.000Z') })
  mock.env(on, {})
  const fake = fakeRoster()
  fake.install(on)
  await startFrontDesk($, clock)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /^Screen control/ })).toBeUndefined()
  await ui.unmount()
})
