import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { DatabaseSync } from 'node:sqlite';
import { listItems } from '../src/roster/items.ts';
import { ensureQualityTable } from '../src/roster/quality.ts';
import { BANDS, bandFor, betaCdf, buildScorecard, findFinding, mergeRange } from '../src/roster/scorecard.ts';
import { registerSession, startFrontDesk } from '../src/roster/sessions.ts';
import { registerScorecardTools } from '../src/roster/tools-scorecard.ts';
import type { ToolContext } from '../src/roster/tools.ts';
import { tempRoster } from './helpers.ts';

// complexity/clarity pairs for each band: demand = complexity + (6 - clarity)
const SCORES = { low: [1, 5], middle: [3, 3], high: [5, 1] } as const;

let seq = 0;
function line(db: DatabaseSync, o: { model: string; band: keyof typeof SCORES; task: string; outcome: string; round?: number | null; cost?: number | null }): void {
  ensureQualityTable(db);
  const [complexity, clarity] = SCORES[o.band];
  seq++;
  db.prepare(
    `INSERT INTO quality_events (ts, source, project, task, session_id, role, model, complexity, clarity, round, outcome, cost_usd)
     VALUES (?, 'review-return', 'alpha', ?, ?, 'builder', ?, ?, ?, ?, ?, ?)`,
  ).run(new Date(Date.UTC(2026, 10, 1) + seq * 1000).toISOString(), o.task, seq, o.model, complexity, clarity, o.round ?? null, o.outcome, o.cost ?? null);
}

/** n tasks for a model in a band: `first` merged in round 1, the rest sent back then merged in round 2 (cost split over both rows). */
function tasks(db: DatabaseSync, model: string, band: keyof typeof SCORES, n: number, first: number, tag: string, cost = 1): void {
  for (let i = 0; i < n; i++) {
    const task = `${tag}${i}`;
    if (i < first) line(db, { model, band, task, outcome: 'merged', round: 1, cost });
    else {
      line(db, { model, band, task, outcome: 'sent_back', round: 1, cost: cost / 2 });
      line(db, { model, band, task, outcome: 'merged', round: 2, cost: cost / 2 });
    }
  }
}

test('bands follow the tier score bands', () => {
  assert.deepEqual([bandFor(1, 5), bandFor(2, 5), bandFor(3, 3), bandFor(4, 3), bandFor(5, 1), bandFor(null, 3)], ['low', 'low', 'middle', 'middle', 'high', null]);
  assert.deepEqual([...BANDS], ['low', 'middle', 'high']);
});

test('aggregates match a hand-computed example', (t) => {
  const db = tempRoster(t);
  // sonnet, middle band: 4 tasks. a: merged round 1 ($1). b: sent back then merged round 2 ($0.5 + $0.5).
  // c: restarted ($0.2), then merged round 3 with no cost recorded. d: abandoned.
  line(db, { model: 'sonnet', band: 'middle', task: 'a', outcome: 'merged', round: 1, cost: 1 });
  line(db, { model: 'sonnet', band: 'middle', task: 'b', outcome: 'sent_back', round: 1, cost: 0.5 });
  line(db, { model: 'sonnet', band: 'middle', task: 'b', outcome: 'merged', round: 2, cost: 0.5 });
  line(db, { model: 'sonnet', band: 'middle', task: 'c', outcome: 'restarted', round: 0, cost: 0.2 });
  line(db, { model: 'sonnet', band: 'middle', task: 'c', outcome: 'merged', round: 3, cost: null });
  line(db, { model: 'sonnet', band: 'middle', task: 'd', outcome: 'abandoned', round: 1, cost: 0.3 });
  // opus, high band: one first-round merge.
  line(db, { model: 'opus', band: 'high', task: 'a', outcome: 'merged', round: 1, cost: 2 });
  const { cells, unscored, total_tasks } = buildScorecard(db);
  assert.equal(cells.length, 2);
  const s = cells.find((c) => c.model === 'sonnet' && c.band === 'middle')!;
  // merged tasks a, b, c: (1 + 1 + 0.2) / 3 = 0.7333; average rounds (1 + 2 + 3) / 3 = 2; one row with no cost.
  assert.deepEqual([s.tasks, s.first_round_merges, s.merged, s.avg_rounds, s.restarts, s.abandoned, s.cost_per_merged, s.cost_missing], [4, 1, 3, 2, 1, 1, 0.7333, 1]);
  const o = cells.find((c) => c.model === 'opus')!;
  assert.deepEqual([o.band, o.tasks, o.first_round_merges, o.avg_rounds, o.cost_per_merged], ['high', 1, 1, 1, 2]);
  assert.deepEqual([unscored, total_tasks], [0, 5]);
});

test('the same task under two models counts once for each', (t) => {
  const db = tempRoster(t);
  line(db, { model: 'sonnet', band: 'middle', task: 'x', outcome: 'sent_back', round: 1 });
  line(db, { model: 'opus', band: 'middle', task: 'x', outcome: 'merged', round: 1 });
  const { cells } = buildScorecard(db);
  assert.deepEqual(cells.map((c) => [c.model, c.tasks, c.first_round_merges]), [['opus', 1, 1], ['sonnet', 1, 0]]);
});

test('7 merged out of 10 gives the Beta(8,4) 90% range', () => {
  const r = mergeRange(7, 10);
  // Reference: Beta(8,4) cumulative = P(Binomial(11, x) >= 8), solved for 5% and 95% (computed separately): 0.4356 and 0.8649.
  assert.equal(r.low.toFixed(2), '0.44');
  assert.equal(r.high.toFixed(2), '0.86');
  assert.ok(Math.abs(betaCdf(0.5, 2, 2) - 0.5) < 1e-9);
});

test('under 30 tasks the rate says not enough data yet, counts still shown', (t) => {
  const db = tempRoster(t);
  tasks(db, 'sonnet', 'middle', 29, 25, 's');
  tasks(db, 'opus', 'middle', 30, 25, 'o');
  const { cells } = buildScorecard(db);
  const s = cells.find((c) => c.model === 'sonnet')!;
  assert.equal(s.merge_rate, null);
  assert.equal(s.merge_rate_text, 'not enough data yet');
  assert.deepEqual([s.tasks, s.first_round_merges], [29, 25]);
  assert.match(cells.find((c) => c.model === 'opus')!.merge_rate_text, /^83% \(\d+%-\d+%\)$/);
});

test('a finding needs two models, 30+ tasks each, ranges apart; the widest gap wins', (t) => {
  const db = tempRoster(t);
  // middle: sonnet 29/30, opus 15/30. low: sonnet 29/30, haiku 20/30: apart too, but a smaller gap.
  tasks(db, 'sonnet', 'middle', 30, 29, 'a', 1);
  tasks(db, 'opus', 'middle', 30, 15, 'b', 3);
  tasks(db, 'sonnet', 'low', 30, 29, 'c');
  tasks(db, 'haiku', 'low', 30, 20, 'd');
  const f = findFinding(buildScorecard(db).cells)!;
  assert.equal(f.key, 'opus+sonnet@middle');
  assert.match(f.text, /^Sonnet merged first time on 29 of 30 middle-band tasks, Opus 15 of 30, Opus at \d\.\dx the cost per merged task\.$/);
});

test('overlapping ranges or too little data give no finding', (t) => {
  const db = tempRoster(t);
  tasks(db, 'sonnet', 'middle', 30, 27, 'a');
  tasks(db, 'opus', 'middle', 30, 25, 'b');
  assert.equal(findFinding(buildScorecard(db).cells), null);
  tasks(db, 'haiku', 'middle', 10, 0, 'c');
  assert.equal(findFinding(buildScorecard(db).cells), null);
});

type Handler = (args: Record<string, unknown>) => { content: { text: string }[]; isError?: boolean };

function toolSetup(t: TestContext) {
  const db = tempRoster(t);
  const desk = startFrontDesk(db);
  let now = Date.parse('2026-11-29T09:00:00Z');
  const ctx: ToolContext = { db, identity: { sessionId: desk.id, role: 'front-desk' }, pluginRoot: 'I:\\mm', launch: undefined as never };
  const tools = new Map<string, Handler>();
  const server = { registerTool: (name: string, _c: unknown, h: Handler) => tools.set(name, h) } as unknown as McpServer;
  registerScorecardTools(server, ctx, { now: () => now });
  const call = (args: Record<string, unknown> = {}) => JSON.parse(tools.get('model_scorecard')!(args).content[0].text);
  return { db, desk, ctx, call, advance: (ms: number) => (now += ms) };
}

test('the digest line shows once, as an information item, and not again for 7 days', (t) => {
  const { db, desk, call, advance } = toolSetup(t);
  tasks(db, 'sonnet', 'middle', 30, 29, 'a', 1);
  tasks(db, 'opus', 'middle', 30, 15, 'b', 3);
  const first = call();
  assert.match(first.digest_line, /^Sonnet merged first time on 29 of 30 middle-band tasks/);
  const items = listItems(db, { addressedTo: desk.id });
  assert.deepEqual(items.map((i) => i.kind), ['info'], 'information only: no sign-off, question or blocked item, so no action key');
  assert.match(items[0].body, /^Model scorecard: Sonnet merged first time/);
  assert.equal(call().digest_line, null);
  advance(6 * 24 * 3600_000);
  assert.equal(call().digest_line, null);
  advance(2 * 24 * 3600_000);
  assert.match(call().digest_line, /Sonnet merged/, 'a week later it may show again');
  assert.equal(listItems(db, { addressedTo: desk.id }).length, 2);
});

test('no line when ranges overlap, and none for a caller that is not the front desk', (t) => {
  const { db, ctx, call } = toolSetup(t);
  tasks(db, 'sonnet', 'middle', 30, 27, 'a');
  tasks(db, 'opus', 'middle', 30, 25, 'b');
  assert.equal(call().digest_line, null);
  tasks(db, 'haiku', 'middle', 30, 0, 'c');
  const arch = registerSession(db, { role: 'architect', parentId: ctx.identity.sessionId, name: 'arch', pid: 11 });
  ctx.identity = { sessionId: arch.id, role: 'architect' };
  assert.equal(call().digest_line, null);
  assert.equal(listItems(db).length, 0);
});

test('the scorecard never writes to sessions, projects, goals or the model ledger', (t) => {
  const { db, call } = toolSetup(t);
  tasks(db, 'sonnet', 'middle', 30, 29, 'a');
  tasks(db, 'opus', 'middle', 30, 15, 'b');
  const snap = () => JSON.stringify(['sessions', 'projects', 'workstreams', 'goals', 'model_ledger', 'quality_events'].map((tbl) => db.prepare(`SELECT * FROM ${tbl} ORDER BY 1`).all()));
  const before = snap();
  call();
  call({ band: 'high' });
  assert.equal(snap(), before);
});
