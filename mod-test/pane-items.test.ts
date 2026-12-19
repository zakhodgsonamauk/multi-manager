// Pure-function tests for the pane's item sections, the info line, the front-desk note and the 24-hour list.

import { expect, test } from 'claude-code/testing'

import type { PaneItem } from '../types'
import { waitingText, architectLine, goalLine, idleLine, isGoalRunning, isProjectFolded, isProjectIdle, lineBudget, OLD_ROSTER_NOTE, projectLine, readHidden, runningCount, modelRow, modelsLine, readModels, bandLine, buildView, checkInText, decideTick, earlyPeekDecision, isPanelTick, infoLine, isScheduledTick, workLine, lastCheckText, paneNotesText, pruneAnswered, readDigest, recentLine, readScreenControl, screenControlLine } from '../hooks/roster-view.ts'

const NOW = Date.parse('2026-10-21T10:00:00.000Z')
const ago = (minutes: number): string => new Date(NOW - minutes * 60_000).toISOString()

const item = (id: number, kind: string, minutes: number, extra: Record<string, unknown> = {}) => ({
  id,
  kind,
  state: 'open',
  body: `body of ${id}`,
  raised_by: 2,
  created_at: ago(minutes),
  ...extra,
})

const status = (ids: { id: number; kind: string; minutes: number }[]) => ({
  waiting_for_user: ids.map(i => ({ ...item(i.id, i.kind, i.minutes), raised_by: 'mm-shop-arch', raised_by_running: true })),
  projects: [{ name: 'shop', spend_today_usd: 0, daily_budget_usd: null, workstreams: [], active_goals: [] }],
})

test('buildView splits items into action and info, action oldest first, info newest first', () => {
  const rows = [
    { id: 1, kind: 'signoff', minutes: 10 },
    { id: 2, kind: 'done', minutes: 50 },
    { id: 3, kind: 'question', minutes: 90 },
    { id: 4, kind: 'info', minutes: 5 },
    { id: 5, kind: 'blocked', minutes: 30 },
    { id: 6, kind: 'done', minutes: 20 },
  ]
  const view = buildView({ status: status(rows), items: rows.map(r => item(r.id, r.kind, r.minutes)) }, NOW)
  expect(view.action.map(i => i.id)).toEqual([3, 5, 1])
  expect(view.info.map(i => i.id)).toEqual([4, 6, 2])
  expect(view.waiting).toHaveLength(6)
  expect(view.action[0]?.project).toBe('shop')
})

test('buildView leaves an empty section empty, and uses the roster category when it sends one', () => {
  const only = buildView({ items: [item(1, 'done', 5), item(2, 'done', 6, { category: 'action' })] }, NOW)
  expect(only.action.map(i => i.id)).toEqual([2])
  expect(only.info.map(i => i.id)).toEqual([1])
  const none = buildView({ items: [] }, NOW)
  expect(none.action).toEqual([])
  expect(none.info).toEqual([])
})

const base: PaneItem = { id: 815, kind: 'done', body: '\n  Done: cart page ready\nsecond line', raisedBy: 'mm-shop-arch', project: 'shop', category: 'info', isRaiserStopped: false, minutesAgo: 12 }

test('the info line shows kind, project, raiser, age and the first body line, cut to fit', () => {
  expect(infoLine({ ...base, body: 'Done: cart' })).toBe('#815 done report · shop · mm-shop-arch · 12 min ago · Done: cart')
  expect(infoLine({ ...base, project: null, raisedBy: null, minutesAgo: null, body: '' })).toBe('#815 done report')
  const cut = infoLine({ ...base, body: 'x'.repeat(300) }, 60)
  expect(cut).toHaveLength(60)
  expect(infoLine({ ...base, body: 'x'.repeat(300) })).toHaveLength(70)
  expect(cut.endsWith('…')).toBe(true)
})

test('the note for the front desk: one answer, one clear, several mixed, nothing', () => {
  expect(paneNotesText([])).toBeUndefined()
  expect(paneNotesText([{ id: 812, kind: 'signoff', raisedBy: 'mm-x', answer: 'go ahead' }])).toBe(
    'Multi-Manager pane: since your last turn the user, from the side panel, answered item #812 (signoff, from mm-x): "go ahead" — do not answer it again.',
  )
  expect(paneNotesText([{ id: 815, kind: 'info', raisedBy: null }])).toBe(
    'Multi-Manager pane: since your last turn the user, from the side panel, cleared item #815 (info).',
  )
  const typed = '  Yes — keep **v2**.\nThanks  '
  const mixed = paneNotesText([
    { id: 812, kind: 'signoff', raisedBy: 'mm-x', answer: typed },
    { id: 815, kind: 'info', raisedBy: 'mm-y' },
  ])
  expect(mixed).toContain(`"${typed}"`)
  expect(mixed).toContain('; cleared item #815 (info, from mm-y).')
})

test('recent answers older than 24 hours are dropped', () => {
  const mk = (id: number, hours: number) => ({ id, kind: 'signoff', project: 'shop', answer: 'go', at: NOW - hours * 3_600_000 })
  expect(pruneAnswered([mk(1, 1), mk(2, 23.9), mk(3, 24), mk(4, 30)], NOW).map(a => a.id)).toEqual([1, 2])
  expect(recentLine(mk(1, 1), NOW)).toBe('#1 sign-off, shop: go (60 min ago)')
})

test('buildView with a 020-shaped status names the raiser and project of information items too', () => {
  const row = (id: number, kind: string) => ({ ...item(id, kind, 5), raised_by: 'mm-shop-arch', raised_by_running: true, category: kind === 'done' ? 'info' : 'action' })
  const view = buildView(
    {
      status: {
        needs_action: [row(1, 'signoff')],
        for_information: [row(2, 'done')],
        waiting_for_user: [row(1, 'signoff')],
        projects: [{ name: 'shop', spend_today_usd: 0, daily_budget_usd: null, workstreams: [], active_goals: [] }],
      },
      items: [item(1, 'signoff', 5, { category: 'action' }), item(2, 'done', 5, { category: 'info' })],
    },
    NOW,
  )
  expect(view.info[0]?.raisedBy).toBe('mm-shop-arch')
  expect(view.info[0]?.project).toBe('shop')
  expect(view.action[0]?.project).toBe('shop')
  expect(view.notes).toEqual([])
})

const digest = (over: Record<string, unknown> = {}) => readDigest({ quiet: false, paused: false, fingerprint: 'abc', ...over })

test('a quiet check-in is dropped and the fingerprint forgotten', () => {
  expect(decideTick(digest({ quiet: true, fingerprint: 'q' }), 'abc')).toEqual({ action: 'drop', word: 'all quiet', forgetFingerprint: true })
})

test('a check-in with the same fingerprint as the last one let through is dropped', () => {
  expect(decideTick(digest(), 'abc')).toEqual({ action: 'drop', word: 'nothing new', forgetFingerprint: false })
})

test('a check-in with a new fingerprint goes through with the digest', () => {
  expect(decideTick(digest({ fingerprint: 'def' }), 'abc')).toEqual({ action: 'pass-with-digest', fingerprint: 'def' })
  expect(decideTick(digest(), null)).toEqual({ action: 'pass-with-digest', fingerprint: 'abc' })
})

test('a paused roster drops the check-in, even with trouble', () => {
  expect(decideTick(digest({ paused: true }), null)).toEqual({ action: 'drop', word: 'paused', forgetFingerprint: true })
})

test('no digest (roster away, tool missing, odd answer) lets the check-in through unchanged', () => {
  expect(decideTick(undefined, 'abc')).toEqual({ action: 'pass' })
  for (const odd of [null, 'x', 5, {}, { quiet: 'yes', paused: false, fingerprint: 'a' }, { quiet: true, paused: false }]) {
    expect(readDigest(odd)).toBeUndefined()
  }
})

test("only the timer's own tick counts: a typed tick and other scheduled prompts are left alone", () => {
  const scheduled = { kind: 'scheduled-trigger' }
  expect(isScheduledTick({ text: '/multi-manager:tick', origin: scheduled })).toBe(true)
  expect(isScheduledTick({ text: '/multi-manager:tick', origin: scheduled, command: { name: 'multi-manager:tick' } })).toBe(true)
  expect(isScheduledTick({ text: 'rendered body', origin: scheduled, command: { name: 'multi-manager:tick' } })).toBe(true)
  expect(isScheduledTick({ text: '/multi-manager:tick', origin: { kind: 'composer' } })).toBe(false)
  expect(isScheduledTick({ text: '/multi-manager:status', origin: scheduled, command: { name: 'multi-manager:status' } })).toBe(false)
  expect(isScheduledTick({ text: 'water the plants', origin: scheduled })).toBe(false)
})

test('the band names the last swallowed check, beside or in place of the usual line', () => {
  const at = new Date(2026, 9, 21, 9, 40).getTime()
  expect(lastCheckText({ at, word: 'all quiet' })).toBe('Last check 09:40 — all quiet')
  expect(bandLine(null, null)).toBeUndefined()
  expect(bandLine(null, { at, word: 'nothing new' })).toBe('MM: Last check 09:40 — nothing new')
})

// Task 038: the four lanes and the digest line.
const sess = (id: number, name: string, role: string, extra: Record<string, unknown> = {}) => ({
  session_id: id, name, role, state: 'ok', status: 'busy', minutes_quiet: 1, ...extra,
})
const LANE_HEALTH = {
  paused: false,
  sessions: [
    sess(1, 'mm-shop-pm', 'project-manager', {
      architects: [
        sess(2, 'mm-shop-main', 'architect', {
          developers: { total: 2, ok: 2, hung: [], stalled: [], dead: [] },
          developer_sessions: [
            sess(3, 'mm-shop-main-dev-001-cart', 'developer', { review: { item_id: 40, minutes_waiting: 12 } }),
            sess(4, 'mm-shop-main-dev-002-pay', 'developer', { status: 'idle', review: null }),
            sess(5, 'mm-shop-main-dev-000-old', 'developer', { state: 'dead', review: null }),
          ],
        }),
      ],
    }),
    sess(6, 'mm-blog-main', 'architect', { state: 'stalled', developers: { total: 0, ok: 0, hung: [], stalled: [], dead: [] } }),
    sess(7, 'mm-gone', 'architect', { state: 'dead' }),
  ],
}
const LANE_STATUS = {
  waiting_for_user: [],
  for_information: [
    { ...item(21, 'done', 30), raised_by: 'mm-shop-main', raised_by_role: 'architect', project: 'shop' },
    { ...item(22, 'done', 20), raised_by: 'mm-shop-main-dev-001-cart', raised_by_role: 'developer', project: 'shop' },
    { ...item(23, 'info', 10), raised_by: 'mm-shop-main', raised_by_role: 'architect', project: 'shop' },
    { ...item(24, 'info', 9), raised_by: 'mm-shop-main', raised_by_role: 'architect', project: 'shop' },
    { ...item(25, 'info', 8), raised_by: 'mm-blog-main', raised_by_role: 'architect', project: 'blog' },
  ],
  projects: [{ name: 'shop', spend_today_usd: 0, daily_budget_usd: null, workstreams: [], active_goals: [] }],
}

test('lanes: signoff/question/blocked need you, architect done is ready to merge, developer done is in review, info is only the digest', () => {
  const items = [
    item(10, 'signoff', 50),
    item(11, 'question', 40),
    item(12, 'blocked', 45),
    item(21, 'done', 30),
    item(22, 'done', 20),
    item(23, 'info', 10),
    item(24, 'info', 9),
    item(25, 'info', 8, { project: 'blog' }),
  ]
  const view = buildView({ status: LANE_STATUS, health: LANE_HEALTH, items }, NOW)
  expect(view.lanes.needsYou.map(i => i.id)).toEqual([10, 12, 11])
  expect(view.lanes.readyToMerge.map(i => i.id)).toEqual([21])
  // Developer done 22 is raised to the front desk here, so it lands in In review too, after the architect's own line (12 min) — oldest first.
  expect(view.lanes.inReview.map(r => r.itemId)).toEqual([22, 40])
  expect(view.lanes.digest).toEqual({ total: 3, byProject: [{ project: 'shop', count: 2 }, { project: 'blog', count: 1 }] })
})

test('lanes: In review reads the developer lines and shows task, architect and wait', () => {
  const view = buildView({ status: LANE_STATUS, health: LANE_HEALTH, items: [] }, NOW)
  expect(view.lanes.inReview).toEqual([{ task: 'mm-shop-main-dev-001-cart', architect: 'mm-shop-main', itemId: 40, minutesWaiting: 12 }])
  expect(view.notes).toEqual([])
})

test('lanes: Working lists each running session once with its state; dead ones are left out', () => {
  const view = buildView({ status: LANE_STATUS, health: LANE_HEALTH, items: [] }, NOW)
  expect(view.lanes.working.map(w => [w.name, w.role, w.state, w.doingNow])).toEqual([
    ['mm-shop-pm', 'project-manager', 'busy', null],
    ['mm-shop-main', 'architect', 'busy', null],
    ['mm-shop-main-dev-001-cart', 'developer', 'busy', null],
    ['mm-shop-main-dev-002-pay', 'developer', 'idle', null],
    ['mm-blog-main', 'architect', 'stuck', null],
  ])
})

test('lanes: with nothing in them every lane is empty and the digest is zero', () => {
  const view = buildView({ status: { waiting_for_user: [], projects: [] }, health: { paused: false, sessions: [] }, items: [] }, NOW)
  expect(view.lanes).toEqual({ needsYou: [], readyToMerge: [], inReview: [], working: [], digest: { total: 0, byProject: [] } })
})

test('lanes: an old roster without role or developer lines still files by name and says what is missing', () => {
  const health = { paused: false, sessions: [sess(2, 'mm-shop-main', 'architect', { developers: { total: 1, ok: 1, hung: [], stalled: [], dead: [] } })] }
  const status = { waiting_for_user: [{ ...item(21, 'done', 5), raised_by: 'mm-shop-main', raised_by_running: true }], projects: [] }
  const view = buildView({ status, health, items: [item(21, 'done', 5)] }, NOW)
  expect(view.lanes.readyToMerge.map(i => i.id)).toEqual([21])
  expect(view.lanes.inReview).toEqual([])
  expect(view.lanes.working.map(w => w.name)).toEqual(['mm-shop-main'])
  expect(view.notes.join(' ')).toContain('roster connection is older than the pane')
})

test('lanes: Working shows what each session is doing and how long ago; no action recorded reads as the state', () => {
  const health = {
    paused: false,
    sessions: [
      sess(2, 'mm-shop-main', 'architect', {
        doing_now: { action: 'running tests', minutes_ago: 0 },
        developers: { total: 2, ok: 2, hung: [], stalled: [], dead: [] },
        developer_sessions: [
          sess(3, 'mm-shop-main-dev-001-cart', 'developer', { doing_now: { action: 'editing src/a.ts', minutes_ago: 3 }, review: null }),
          sess(4, 'mm-shop-main-dev-002-pay', 'developer', { doing_now: { action: 'idle', minutes_ago: 130 }, review: null }),
          sess(5, 'mm-shop-main-dev-003-new', 'developer', { review: null }),
        ],
      }),
    ],
  }
  const view = buildView({ status: LANE_STATUS, health, items: [] }, NOW)
  expect(view.lanes.working.map(workLine)).toEqual([
    'mm-shop-main (architect) — running tests, just now',
    'mm-shop-main-dev-001-cart (developer) — editing src/a.ts, 3 min ago',
    'mm-shop-main-dev-002-pay (developer) — idle, 2 h ago',
    'mm-shop-main-dev-003-new (developer) — busy',
  ])
})

test('three sample digests give three one-line check-in texts', () => {
  const read = (d: Record<string, unknown>) => readDigest({ quiet: false, paused: false, fingerprint: 'x', ...d })
  const one = read({ new_items: [{ id: 7, kind: 'question' }], action_keys: ['n7'] })
  expect(checkInText(one, ['n7'])).toBe('The Multi-Manager check-in is due: 1 new item (#7 question).')
  const two = read({ act_on: [{ id: 5, name: 'mm-shop-main', action: 'nudge' }], action_keys: ['a5:nudge'] })
  expect(checkInText(two, ['a5:nudge'])).toBe('The Multi-Manager check-in is due: shop-main nudge.')
  const three = read({ new_items: [{ id: 1, kind: 'signoff' }], action_keys: ['n1', 'r3'] })
  expect(checkInText(three, ['n1', 'r3'])).toBe('The Multi-Manager check-in is due: 1 new item (#1 sign-off); refresh due.')
})

const PLUGIN = { kind: 'plugin', name: 'multi-manager' }
test('the one-line check-in text is recognised as the panel own check-in; a typed one is not', () => {
  const text = 'The Multi-Manager check-in is due: 1 new item (#7 question). Digest: front_desk_digest.'
  expect(isPanelTick({ text, origin: PLUGIN })).toBe(true)
  expect(isPanelTick({ text: '/multi-manager:tick', origin: PLUGIN })).toBe(true)
  expect(isPanelTick({ text, origin: { kind: 'composer' } })).toBe(false)
  expect(isPanelTick({ text: 'hello', origin: PLUGIN })).toBe(false)
})

test('with action keys only action-needing keys not shown at the last turn start a turn', () => {
  const d = (over: Record<string, unknown>) => readDigest({ quiet: false, paused: false, fingerprint: 'h', ...over })
  const first = decideTick(d({ action_keys: ['n1', 'a2:nudge'] }), null)
  expect(first).toEqual({ action: 'pass-with-digest', fingerprint: 'n1|a2:nudge', fresh: ['n1', 'a2:nudge'] })
  // Same keys, different hash (a nudge count moved, an info item came): no turn.
  expect(decideTick(d({ action_keys: ['n1', 'a2:nudge'], fingerprint: 'other' }), 'n1|a2:nudge')).toEqual({ action: 'drop', word: 'nothing new', forgetFingerprint: false, remember: 'n1|a2:nudge' })
  // A key left: nothing, and it is forgotten so it counts when it returns.
  expect(decideTick(d({ action_keys: ['n1'] }), 'n1|a2:nudge')).toEqual({ action: 'drop', word: 'nothing new', forgetFingerprint: false, remember: 'n1' })
  expect(decideTick(d({ action_keys: ['n1', 'a2:nudge'] }), 'n1')).toMatchObject({ action: 'pass-with-digest', fresh: ['a2:nudge'] })
  // No action_keys (an old roster server): judged by the fingerprint as before.
  expect(decideTick(d({ fingerprint: 'h' }), 'h')).toEqual({ action: 'drop', word: 'nothing new', forgetFingerprint: false })
})

test('the Models section reads the scorecard, says not enough data, and ignores an odd or missing answer', () => {
  const answer = { total_tasks: 1, cells: [{ model: 'sonnet', band: 'low', tasks: 1, merge_rate: null, merge_rate_text: 'not enough data yet', avg_rounds: null, restarts: 0, abandoned: 0, cost_per_merged: null, cost_missing: 0 }] }
  const models = readModels(answer)!
  expect(modelsLine(models, false)).toBe('▸ Models: 1 task recorded, not enough data yet')
  expect(modelRow(models.cells[0]!)).toBe('Sonnet: 1 task · first time not enough data yet · no merges yet · 0 restarted · 0 abandoned · no cost yet')
  const known = readModels({ total_tasks: 40, cells: [{ ...answer.cells[0], tasks: 40, merge_rate: { rate: 0.8 }, merge_rate_text: '80% (68%-89%)' }] })!
  expect(modelsLine(known, true)).toBe('▾ Models: 40 tasks recorded, 1 of 1 model and band groups have enough data')
  expect(readModels(undefined)).toBeNull()
  expect(readModels({ cells: 'x' })).toBeNull()
  expect(buildView({ items: [] }, NOW).models).toBeNull()
})

// ---- Task 052: Working lane rule, folding and fitting helpers ----------------------------------------------------------

test('lanes: an idle project manager and an idle architect are left out of Working; a developer stays; a busy architect is in both places', () => {
  const idle = {
    paused: false,
    sessions: [
      sess(1, 'mm-shop-pm', 'project-manager', {
        status: 'idle',
        architects: [
          sess(2, 'mm-shop-main', 'architect', {
            status: 'idle',
            developers: { total: 1, ok: 1, hung: [], stalled: [], dead: [] },
            developer_sessions: [sess(3, 'mm-shop-main-dev-001-cart', 'developer', { review: null })],
          }),
        ],
      }),
    ],
  }
  const view = buildView({ status: LANE_STATUS, health: idle, items: [] }, NOW)
  expect(view.lanes.working.map(w => [w.name, w.role])).toEqual([['mm-shop-main-dev-001-cart', 'developer']])
  // A busy architect with a doing-now line appears in Working too.
  const busy = {
    paused: false,
    sessions: [sess(2, 'mm-shop-main', 'architect', { status: 'busy', doing_now: { action: 'editing a.ts', minutes_ago: 1 } })],
  }
  expect(buildView({ status: LANE_STATUS, health: busy, items: [] }, NOW).lanes.working.map(w => [w.name, w.doingNow])).toEqual([['mm-shop-main', 'editing a.ts, 1 min ago']])
  // "no news" counts as not busy.
  const quiet = { paused: false, sessions: [sess(2, 'mm-shop-main', 'architect', { status: 'unknown' })] }
  expect(buildView({ status: LANE_STATUS, health: quiet, items: [] }, NOW).lanes.working).toEqual([])
})

const proj = (extra: Record<string, unknown> = {}) =>
  buildView({ status: { waiting_for_user: [], projects: [{ name: 'shop', spend_today_usd: 3.2, daily_budget_usd: 20, workstreams: [], active_goals: [], ...extra }] } }, NOW).projects[0]!

test('projects fold by default when idle, open when anything runs, and a saved choice wins', () => {
  const idle = proj({ workstreams: [{ name: 'main', branch: 'main', architect: null }] })
  const running = proj({ workstreams: [{ name: 'main', branch: 'main', architect: { session_id: 2, name: 'mm-shop-main' } }] })
  const withPm = proj({ project_manager: { session_id: 1, name: 'mm-shop-pm', state: 'running', model: null, last_checkin_at: null } })
  expect([isProjectIdle(idle), isProjectIdle(running), isProjectIdle(withPm)]).toEqual([true, false, false])
  expect([isProjectFolded(idle, {}), isProjectFolded(running, {}), isProjectFolded(withPm, {})]).toEqual([true, false, false])
  expect([isProjectFolded(idle, { shop: false }), isProjectFolded(running, { shop: true })]).toEqual([false, true])
  expect(runningCount(running)).toBe(1)
  expect(runningCount(withPm)).toBe(1)
})

test('the folded project line carries name, spend today and a short count; a zero part is left out', () => {
  const goals = [{ id: 1, workstream: 'main', text: 'a', spent_usd: 0, budget_usd: null }]
  const pm = { session_id: 1, name: 'mm-shop-pm', state: 'running', model: null, last_checkin_at: null }
  const arch = { name: 'main', branch: 'main', architect: { session_id: 2, name: 'mm-shop-main' } }
  expect(projectLine(proj({ project_manager: pm, workstreams: [arch, { ...arch, name: 'ui' }], active_goals: goals }), true)).toBe('▸ shop · today $3.20 of $20.00 · 3 running, 1 goal')
  expect(projectLine(proj({ active_goals: goals }), true)).toBe('▸ shop · today $3.20 of $20.00 · 1 goal')
  expect(projectLine(proj({ workstreams: [arch] }), true)).toBe('▸ shop · today $3.20 of $20.00 · 1 running')
  expect(projectLine(proj(), true)).toBe('▸ shop · today $3.20 of $20.00 · idle')
  expect(projectLine(proj({ daily_budget_usd: null }), false)).toBe('▾ shop · spent today $3.20')
})

test('fit helpers: the budget leaves room for the button, the idle line is cut with …, the architect line puts the process count last', () => {
  expect(lineBudget(48, 'Hide')).toBe(48 - 2 - 4 - 4)
  expect(lineBudget(70)).toBe(68)
  expect(lineBudget(10, 'Close')).toBe(12)
  const names = ['research', 'quality-metrics', 'pane-status', 'usage-efficiency']
  expect(idleLine(names, false, 200)).toBe('▸ Idle (4): research, quality-metrics, pane-status, usage-efficiency')
  const cut = idleLine(names, false, 30)
  expect(cut).toHaveLength(30)
  expect(cut.endsWith('…')).toBe(true)
  expect(idleLine(names, true, 30)).toBe('▾ Idle (4)')
  const a = { sessionId: 2, name: 'mm-x', state: 'idle' as const, minutesQuiet: 2, developers: null, troubledDevelopers: [], processes: '26 processes' }
  expect(architectLine({ name: 'improvements', branch: 'main' }, a, 200)).toBe('improvements: mm-x — idle, quiet 2 min, 26 processes')
  expect(architectLine({ name: 'improvements', branch: 'main' }, a, 30)).toBe('improvements: mm-x — idle, qu…')
  expect(architectLine({ name: 'ui', branch: 'feature/ui' }, a, 200)).toContain('ui (branch feature/ui): mm-x')
  const g = { id: 3, workstream: 'main', text: 'Build the whole checkout flow with payments', spentUsd: 1.25, budgetUsd: 5 }
  expect(goalLine(g, 200)).toBe('Goal #3 (main): Build the whole checkout flow with payments · $1.25 of $5.00')
  expect(goalLine(g, 50)).toHaveLength(50)
  expect(goalLine(g, 50)).toContain('· $1.25 of $5.00')
  expect(goalLine(g, 30)).toHaveLength(30)
})

test('a goal counts as running when its workstream has an architect, or it is the project manager seat while one runs', () => {
  const p = proj({
    workstreams: [{ name: 'main', branch: 'main', architect: { session_id: 2, name: 'a' } }, { name: 'ui', branch: 'ui', architect: null }],
    project_manager: { session_id: 1, name: 'pm', state: 'running', model: null, last_checkin_at: null },
  })
  const g = (workstream: string) => ({ id: 1, workstream, text: '', spentUsd: 0, budgetUsd: null })
  expect([isGoalRunning(p, g('main')), isGoalRunning(p, g('ui')), isGoalRunning(p, g('pm'))]).toEqual([true, false, true])
})

test('readHidden keeps the roster hidden list and reads an older or odd answer as empty', () => {
  expect(readHidden({ projects: [{ name: 'nuclear-option' }, null, { name: 3 }], workstreams: [{ project: 'shop', name: 'old' }, { project: 'x' }] })).toEqual({
    projects: ['nuclear-option'],
    workstreams: [{ project: 'shop', name: 'old' }],
  })
  expect(readHidden(undefined)).toEqual({ projects: [], workstreams: [] })
  expect(buildView({ status: { waiting_for_user: [], projects: [] } }, NOW).hidden).toEqual({ projects: [], workstreams: [] })
  expect(buildView({ status: { waiting_for_user: [], projects: [], hidden: { projects: [{ name: 'a' }], workstreams: [] } } }, NOW).hidden.projects).toEqual(['a'])
})

test('notes: the developer-detail case is the one new line and replaces the old wording; other missing parts keep theirs', () => {
  const devsOnly = { paused: false, sessions: [sess(2, 'mm-shop-main', 'architect', { developers: { total: 1, ok: 1, hung: [], stalled: [], dead: [] } })] }
  const status = { waiting_for_user: [], projects: [] }
  expect(buildView({ status, health: devsOnly, items: [], resources: [] }, NOW).notes).toEqual([OLD_ROSTER_NOTE])
  const both = buildView({ status, health: devsOnly, items: { nope: true }, resources: [] }, NOW).notes
  expect(both).toEqual(['Some roster details did not load: open items.', OLD_ROSTER_NOTE])
  expect(buildView({ status, health: LANE_HEALTH, items: [], resources: [] }, NOW).notes).toEqual([])
})

// ---- Task 054: waiting on you ------------------------------------------------------------------------------------------

test('waiting: a manager whose health row has waiting_on_items shows "waiting on you: #N", never stuck; an older row renders as before', () => {
  const status = { waiting_for_user: [], projects: [{ name: 'shop', spend_today_usd: 0, daily_budget_usd: null, project_manager: { session_id: 1, name: 'mm-shop-pm', state: 'running', model: 'opus', last_checkin_at: null }, workstreams: [{ name: 'ui', branch: 'ui', architect: { session_id: 2, name: 'mm-shop-ui', minutes_since_checkin: 1, managed_by: 1 } }], active_goals: [] }] }
  const waiting = { paused: false, sessions: [sess(1, 'mm-shop-pm', 'project-manager', { status: 'idle', reason: 'waiting on the user (#2438)', waiting_on_user: true, waiting_on_items: [2438], architects: [sess(2, 'mm-shop-ui', 'architect', { status: 'idle', waiting_on_items: [1, 2, 3, 4] })] })] }
  const view = buildView({ status, health: waiting, items: [] }, NOW)
  const pm = view.projects[0]!.projectManager!
  expect([pm.state, pm.waitingText]).toEqual(['waiting', 'waiting on you: #2438'])
  const arch = view.projects[0]!.workstreams[0]!.architect!
  expect([arch.state, arch.waitingText]).toEqual(['waiting', 'waiting on you: #1, #2, #3, …'])
  expect(architectLine({ name: 'ui', branch: 'ui' }, arch, 200)).toContain('waiting on you: #1, #2, #3, …')
  expect(architectLine({ name: 'ui', branch: 'ui' }, arch, 200)).not.toContain('stuck')
  // A waiting session is not on the Working line.
  expect(view.lanes.working).toEqual([])
  expect(waitingText([1, 2, 3])).toBe('waiting on you: #1, #2, #3')
  // An older roster row has no field: idle as before.
  const old = { paused: false, sessions: [sess(1, 'mm-shop-pm', 'project-manager', { status: 'idle' })] }
  const oldPm = buildView({ status, health: old, items: [] }, NOW).projects[0]!.projectManager!
  expect([oldPm.state, oldPm.waitingText]).toEqual(['idle', undefined])
})

test('waiting: developers under a waiting architect keep their own state and stay on the Working line', () => {
  const status = { waiting_for_user: [], projects: [{ name: 'shop', spend_today_usd: 0, daily_budget_usd: null, workstreams: [{ name: 'ui', branch: 'ui', architect: { session_id: 2, name: 'mm-shop-ui', minutes_since_checkin: 1 } }], active_goals: [] }] }
  const health = {
    paused: false,
    sessions: [
      sess(2, 'mm-shop-ui', 'architect', {
        status: 'idle',
        waiting_on_user: true,
        waiting_on_items: [2438],
        developer_sessions: [
          sess(3, 'mm-shop-ui-dev-001-a', 'developer', { status: 'busy', review: null }),
          sess(4, 'mm-shop-ui-dev-002-b', 'developer', { state: 'stalled', status: 'idle', review: null }),
        ],
      }),
    ],
  }
  const view = buildView({ status, health, items: [] }, NOW)
  expect(view.projects[0]!.workstreams[0]!.architect!.waitingText).toBe('waiting on you: #2438')
  expect(view.lanes.working.map(w => [w.name, w.state])).toEqual([['mm-shop-ui-dev-001-a', 'busy'], ['mm-shop-ui-dev-002-b', 'stuck']])
})

test('screen control: grants show as "Screen control: <name> until HH:MM"; none means no line (12)', () => {
  const until = new Date(NOW + 90 * 60_000)
  const hhmm = `${String(until.getHours()).padStart(2, '0')}:${String(until.getMinutes()).padStart(2, '0')}`
  const view = buildView({ status: { ...status([]), screen_control: [{ grant_id: 7, name: 'mm-shop-main', expires_at: until.toISOString() }, { grant_id: 'x', name: 'bad' }] } }, NOW)
  expect(view.screenControl).toHaveLength(1)
  expect(screenControlLine(view.screenControl[0]!)).toBe(`Screen control: mm-shop-main until ${hhmm}`)
  expect(view.screenControl[0]?.grantId).toBe(7)
  expect(buildView({ status: status([]) }, NOW).screenControl).toEqual([])
  expect(readScreenControl(undefined)).toEqual([])
})

test('057: the early peek passes the n key of a woken done item, and only n keys', () => {
  const digest = readDigest({
    quiet: false,
    paused: false,
    fingerprint: 'f',
    action_keys: ['a9:nudge:2', 'n2652'],
    new_items: [{ id: 2652, kind: 'done', category: 'info', wakes: true }],
    act_on: [],
  })!
  const decision = decideTick(digest, 'a9:nudge:1')
  expect(earlyPeekDecision(decision, 'a9:nudge:1')).toEqual({ action: 'pass-with-digest', fingerprint: 'a9:nudge:1|n2652', fresh: ['n2652'] })
  // Only a session rung: silent.
  expect(earlyPeekDecision(decideTick({ ...digest, actionKeys: ['a9:nudge:2'] }, 'a9:nudge:1'), 'a9:nudge:1')).toBe(undefined)
  expect(checkInText(digest, ['n2652'])).toContain('#2652 done report')
  const note = readDigest({ quiet: false, paused: false, fingerprint: 'f', action_keys: ['n7'], new_items: [{ id: 7, kind: 'info', wakes: true }], act_on: [] })!
  expect(checkInText(note, ['n7'])).toContain('#7 report')
})
