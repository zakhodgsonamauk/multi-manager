import type { DatabaseSync } from 'node:sqlite';
import { iso, many, one } from './db.ts';
import { ensureQualityTable } from './quality.ts';

/**
 * Per-model scorecard built from the quality lines (task 044). Read-only on purpose: it suggests, and never changes
 * a model tier, a project default model or the backup model. The only thing it writes is the "already shown" note
 * for its weekly digest line (a small table of its own, made lazily).
 */
export const BANDS = ['low', 'middle', 'high'] as const;
export type Band = (typeof BANDS)[number];

/** Same score bands as resolveModelTier in models.ts: demand 2..3 low, 4..7 middle, 8..10 high. */
export function bandFor(complexity: number | null, clarity: number | null): Band | null {
  if (complexity === null || clarity === null) return null;
  const demand = complexity + (6 - clarity);
  return demand <= 3 ? 'low' : demand <= 7 ? 'middle' : 'high';
}

/** A cell with fewer tasks than this says "not enough data yet" instead of a rate. */
export const MIN_TASKS = 30;
export const SHOW_AGAIN_DAYS = 7;

// ---- Beta posterior -------------------------------------------------------------------------------------------

function logGamma(x: number): number {
  const c = [76.18009172947146, -86.50532032941678, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5];
  let y = x;
  let tmp = x + 5.5;
  tmp -= (x + 0.5) * Math.log(tmp);
  let ser = 1.000000000190015;
  for (const k of c) ser += k / ++y;
  return -tmp + Math.log((2.5066282746310007 * ser) / x);
}

function betacf(a: number, b: number, x: number): number {
  const tiny = 1e-30;
  let c = 1;
  let d = 1 - ((a + b) * x) / (a + 1);
  if (Math.abs(d) < tiny) d = tiny;
  d = 1 / d;
  let h = d;
  for (let m = 1; m <= 300; m++) {
    const m2 = 2 * m;
    let aa = (m * (b - m) * x) / ((a - 1 + m2) * (a + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < tiny) d = tiny;
    c = 1 + aa / c;
    if (Math.abs(c) < tiny) c = tiny;
    d = 1 / d;
    h *= d * c;
    aa = (-(a + m) * (a + b + m) * x) / ((a + m2) * (a + 1 + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < tiny) d = tiny;
    c = 1 + aa / c;
    if (Math.abs(c) < tiny) c = tiny;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < 1e-12) break;
  }
  return h;
}

/** Regularised incomplete beta function I_x(a, b): the Beta(a, b) cumulative probability at x. */
export function betaCdf(x: number, a: number, b: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const front = Math.exp(logGamma(a + b) - logGamma(a) - logGamma(b) + a * Math.log(x) + b * Math.log(1 - x));
  return x < (a + 1) / (a + b + 2) ? (front * betacf(a, b, x)) / a : 1 - (front * betacf(b, a, 1 - x)) / b;
}

function betaQuantile(p: number, a: number, b: number): number {
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 80; i++) {
    const mid = (lo + hi) / 2;
    if (betaCdf(mid, a, b) < p) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

/** The 90% range of a first-round merge rate: Beta(1 + successes, 1 + failures), 5th to 95th percentile. */
export function mergeRange(successes: number, total: number): { low: number; high: number } {
  const a = 1 + successes;
  const b = 1 + (total - successes);
  return { low: betaQuantile(0.05, a, b), high: betaQuantile(0.95, a, b) };
}

// ---- Aggregation ----------------------------------------------------------------------------------------------

export interface Cell {
  model: string;
  band: Band;
  tasks: number;
  first_round_merges: number;
  /** Null until the cell has MIN_TASKS tasks. */
  merge_rate: { rate: number; low: number; high: number } | null;
  merge_rate_text: string;
  merged: number;
  avg_rounds: number | null;
  restarts: number;
  abandoned: number;
  cost_per_merged: number | null;
  cost_missing: number;
}

interface Row {
  id: number;
  project: string | null;
  task: string | null;
  model: string | null;
  complexity: number | null;
  clarity: number | null;
  round: number | null;
  outcome: string | null;
  cost_usd: number | null;
}

const pct = (v: number): string => `${Math.round(v * 100)}%`;

/** One cell per model and band that has at least one task. Tasks without scores are left out (counted in `unscored`). */
export function buildScorecard(db: DatabaseSync): { cells: Cell[]; unscored: number; total_tasks: number } {
  ensureQualityTable(db);
  const rows = many<Row>(
    db.prepare("SELECT id, project, task, model, complexity, clarity, round, outcome, cost_usd FROM quality_events WHERE role = 'builder' AND model IS NOT NULL ORDER BY id").all(),
  );
  // Group by model + project + task; the band comes from the task's first row for that model.
  const groups = new Map<string, Row[]>();
  for (const r of rows) {
    const key = `${r.model}\u0000${r.project ?? ''}\u0000${r.task ?? ''}`;
    groups.set(key, [...(groups.get(key) ?? []), r]);
  }
  const cells = new Map<string, Cell & { rounds: number[]; costSum: number }>();
  let unscored = 0;
  for (const list of groups.values()) {
    const band = bandFor(list[0].complexity, list[0].clarity);
    if (band === null) {
      unscored++;
      continue;
    }
    const model = list[0].model as string;
    const key = `${model}\u0000${band}`;
    const c =
      cells.get(key) ??
      { model, band, tasks: 0, first_round_merges: 0, merge_rate: null, merge_rate_text: '', merged: 0, avg_rounds: null, restarts: 0, abandoned: 0, cost_per_merged: null, cost_missing: 0, rounds: [], costSum: 0 };
    cells.set(key, c);
    c.tasks++;
    if (list[0].outcome === 'merged' && list[0].round === 1) c.first_round_merges++;
    c.restarts += list.filter((r) => r.outcome === 'restarted').length;
    c.abandoned += list.filter((r) => r.outcome === 'abandoned').length;
    const merged = list.find((r) => r.outcome === 'merged');
    if (merged !== undefined) {
      c.merged++;
      if (merged.round !== null) c.rounds.push(merged.round);
      for (const r of list) {
        if (r.cost_usd === null) c.cost_missing++;
        else c.costSum += r.cost_usd;
      }
    }
  }
  const out: Cell[] = [...cells.values()].map(({ rounds, costSum, ...c }) => {
    const hasData = c.tasks >= MIN_TASKS;
    const range = mergeRange(c.first_round_merges, c.tasks);
    const merge_rate = hasData ? { rate: c.first_round_merges / c.tasks, low: range.low, high: range.high } : null;
    return {
      ...c,
      merge_rate,
      merge_rate_text: merge_rate === null ? 'not enough data yet' : `${pct(merge_rate.rate)} (${pct(merge_rate.low)}-${pct(merge_rate.high)})`,
      avg_rounds: rounds.length === 0 ? null : Math.round((rounds.reduce((a, b) => a + b, 0) / rounds.length) * 100) / 100,
      cost_per_merged: c.merged === 0 ? null : Math.round((costSum / c.merged) * 1e4) / 1e4,
    };
  });
  out.sort((a, b) => BANDS.indexOf(a.band) - BANDS.indexOf(b.band) || a.model.localeCompare(b.model));
  const total_tasks = out.reduce((n, c) => n + c.tasks, 0);
  return { cells: out, unscored, total_tasks };
}

// ---- Digest finding -------------------------------------------------------------------------------------------

export interface Finding {
  key: string;
  band: Band;
  better: string;
  worse: string;
  gap: number;
  text: string;
}

const title = (model: string): string => model.charAt(0).toUpperCase() + model.slice(1);

/** Two models in one band, each with 30+ tasks, whose 90% ranges do not overlap. The widest gap wins; null when none qualifies. */
export function findFinding(cells: readonly Cell[]): Finding | null {
  let best: Finding | null = null;
  for (const band of BANDS) {
    const rich = cells.filter((c) => c.band === band && c.merge_rate !== null);
    for (let i = 0; i < rich.length; i++) {
      for (let j = i + 1; j < rich.length; j++) {
        const [better, worse] = (rich[i].merge_rate?.rate ?? 0) >= (rich[j].merge_rate?.rate ?? 0) ? [rich[i], rich[j]] : [rich[j], rich[i]];
        const bm = better.merge_rate;
        const wm = worse.merge_rate;
        if (bm === null || wm === null || bm.low <= wm.high) continue;
        const gap = bm.rate - wm.rate;
        if (best !== null && gap <= best.gap) continue;
        let cost = '';
        if (better.cost_per_merged !== null && worse.cost_per_merged !== null && better.cost_per_merged > 0 && worse.cost_per_merged > 0) {
          const [dear, cheap] = better.cost_per_merged >= worse.cost_per_merged ? [better, worse] : [worse, better];
          const ratio = (dear.cost_per_merged as number) / (cheap.cost_per_merged as number);
          if (ratio >= 1.2) cost = `, ${title(dear.model)} at ${ratio.toFixed(1)}x the cost per merged task`;
        }
        best = {
          key: `${[better.model, worse.model].sort().join('+')}@${band}`,
          band,
          better: better.model,
          worse: worse.model,
          gap,
          text: `${title(better.model)} merged first time on ${better.first_round_merges} of ${better.tasks} ${band}-band tasks, ${title(worse.model)} ${worse.first_round_merges} of ${worse.tasks}${cost}.`,
        };
      }
    }
  }
  return best;
}

const FINDINGS_SCHEMA = `
CREATE TABLE IF NOT EXISTS scorecard_findings (
  id INTEGER PRIMARY KEY,
  finding_key TEXT NOT NULL,
  shown_at TEXT NOT NULL
);`;

/** True when a finding was shown in the last 7 days (any pair): at most one line a week, and the same pair never twice in that time. */
export function wasShownRecently(db: DatabaseSync, now: Date): boolean {
  db.exec(FINDINGS_SCHEMA);
  const since = iso(new Date(now.getTime() - SHOW_AGAIN_DAYS * 24 * 60 * 60 * 1000));
  return one(db.prepare('SELECT 1 AS x FROM scorecard_findings WHERE shown_at > ? LIMIT 1').get(since)) !== undefined;
}

export function markShown(db: DatabaseSync, key: string, now: Date): void {
  db.exec(FINDINGS_SCHEMA);
  db.prepare('INSERT INTO scorecard_findings (finding_key, shown_at) VALUES (?, ?)').run(key, iso(now));
}

/** The finding that is due for a digest line now (and not shown within 7 days), or null. Does not mark it shown. */
export function dueFinding(db: DatabaseSync, cells: readonly Cell[], now: Date): Finding | null {
  const finding = findFinding(cells);
  if (finding === null || wasShownRecently(db, now)) return null;
  return finding;
}
