import { readFileSync } from 'node:fs';
import type { DatabaseSync } from 'node:sqlite';
import { iso, many, one } from './db.ts';

/**
 * Quality events: one row per model-built task attempt (findings.md section 5 of the quality-metrics research).
 * The table is made lazily with CREATE TABLE IF NOT EXISTS, so it is purely additive: an older roster server
 * opening the same file never reads or needs it.
 */
const SCHEMA = `
CREATE TABLE IF NOT EXISTS quality_events (
  id INTEGER PRIMARY KEY,
  ts TEXT NOT NULL,
  source TEXT NOT NULL,
  project TEXT,
  goal_id INTEGER,
  task TEXT,
  session_id INTEGER,
  call_id TEXT,
  role TEXT,
  model TEXT,
  tool TEXT,
  input_ref TEXT,
  complexity INTEGER,
  clarity INTEGER,
  round INTEGER,
  outcome TEXT,
  tests_passed INTEGER,
  tests_failed INTEGER,
  findings_count INTEGER,
  findings_confirmed INTEGER,
  user_verdict TEXT,
  tokens_in INTEGER,
  tokens_out INTEGER,
  cost_usd REAL,
  duration_ms INTEGER,
  note TEXT,
  reviewed_by INTEGER
);`;

const ready = new WeakSet<DatabaseSync>();

export function ensureQualityTable(db: DatabaseSync): void {
  if (ready.has(db)) return;
  db.exec(SCHEMA);
  ready.add(db);
}

export const OUTCOMES = ['merged', 'sent_back', 'abandoned', 'restarted'] as const;
export type Outcome = (typeof OUTCOMES)[number];

/** A failure for the two-failures rule. */
export const FAILURES: readonly string[] = ['sent_back', 'restarted', 'abandoned'];

export const GUIDANCE_INSTRUCTION =
  'This task has failed twice. Stop work on it: no third round, no further restart. Leave the developer\'s tab as it is. Raise one `question` to the front desk saying what failed twice, the options, and a recommended default. After the user answers, you can restart with `override_item` set to the answered question\'s id.';

export interface QualityEvent {
  id: number;
  ts: string;
  source: string;
  project: string | null;
  goal_id: number | null;
  task: string | null;
  session_id: number | null;
  role: string | null;
  model: string | null;
  complexity: number | null;
  clarity: number | null;
  round: number | null;
  outcome: string | null;
  tests_passed: number | null;
  tests_failed: number | null;
  tokens_in: number | null;
  tokens_out: number | null;
  cost_usd: number | null;
  duration_ms: number | null;
  note: string | null;
  reviewed_by: number | null;
  /** "override:<item id>" on a restart that an answered question let through. */
  input_ref: string | null;
}

/** Task numbers compare as 3-digit strings: "44", "044" and 44 are the same task. */
export function normaliseTask(task: string | number): string {
  const text = String(task).trim();
  return /^\d{1,3}$/.test(text) ? text.padStart(3, '0') : text;
}

/** The task number of a developer, from its stored label and task text (a path like `tasks/044-slug.md`); the label as a fallback. */
export function taskKeyFor(label: string, task: string): string {
  const fromLabel = /^(\d{3})\b/.exec(label.trim());
  if (fromLabel !== null) return fromLabel[1];
  const fromPath = /tasks[\\/](\d{3})-/.exec(task);
  if (fromPath !== null) return fromPath[1];
  const inLabel = /\b(\d{3})\b/.exec(label);
  return inLabel !== null ? inLabel[1] : normaliseTask(label);
}

export function countFailures(db: DatabaseSync, project: string, task: string): number {
  ensureQualityTable(db);
  const row = one<{ n: number }>(
    db.prepare("SELECT COUNT(*) AS n FROM quality_events WHERE project = ? AND task = ? AND outcome IN ('sent_back', 'restarted', 'abandoned')").get(project, normaliseTask(task)),
  );
  return row?.n ?? 0;
}

// Dollars per million input tokens, same table as docs/multi-manager/usage-efficiency/measure/extract.js (checked 2026-11-29).
// Cache writes cost 1.25x, cache reads 0.1x and output 5x the input price. Unknown models count as opus.
function price(model: string): number {
  const m = model.toLowerCase();
  if (m.includes('opus')) return 5;
  if (m.includes('sonnet')) return 3;
  if (m.includes('haiku')) return 1;
  if (m.includes('fable')) return 15;
  return 5;
}

export interface TranscriptCost {
  /** Everything the model read: fresh input plus cache writes plus cache reads. */
  tokens_in: number;
  tokens_out: number;
  cost_usd: number;
  calls: number;
}

function n(v: unknown): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : 0;
}

/** Pure: sums every model call in transcript text (JSON lines). A call's repeated lines count once (the largest figures win). */
export function sumTranscriptCost(text: string): TranscriptCost {
  const calls = new Map<string, { model: string; in: number; cw: number; cr: number; out: number }>();
  let anon = 0;
  for (const raw of text.split('\n')) {
    if (!raw.includes('"type":"assistant"')) continue;
    let o: { message?: { id?: string; model?: string; usage?: Record<string, unknown> }; requestId?: string; uuid?: string };
    try {
      o = JSON.parse(raw);
    } catch {
      continue;
    }
    const m = o.message;
    if (m === undefined || m.usage === undefined || m.model === '<synthetic>') continue;
    const id = m.id ?? o.requestId ?? o.uuid ?? `anon${anon++}`;
    const c = calls.get(id) ?? { model: m.model ?? '', in: 0, cw: 0, cr: 0, out: 0 };
    c.in = Math.max(c.in, n(m.usage.input_tokens));
    c.cw = Math.max(c.cw, n(m.usage.cache_creation_input_tokens));
    c.cr = Math.max(c.cr, n(m.usage.cache_read_input_tokens));
    c.out = Math.max(c.out, n(m.usage.output_tokens));
    calls.set(id, c);
  }
  let tokens_in = 0;
  let tokens_out = 0;
  let cost = 0;
  for (const c of calls.values()) {
    tokens_in += c.in + c.cw + c.cr;
    tokens_out += c.out;
    cost += (price(c.model) * (c.in + 1.25 * c.cw + 0.1 * c.cr + 5 * c.out)) / 1e6;
  }
  return { tokens_in, tokens_out, cost_usd: Math.round(cost * 1e5) / 1e5, calls: calls.size };
}

/** Reads a whole transcript file and sums its cost; null if it is missing or unreadable. */
export function readTranscriptCost(path: string): TranscriptCost | null {
  try {
    return sumTranscriptCost(readFileSync(path, 'utf8'));
  } catch {
    return null;
  }
}

/**
 * The model a session is counted under. With no model switches, its recorded model. After switches (model_ledger),
 * the model that ran longest between the session's start and `endMs` (ties go to the later one).
 */
export function modelForSession(db: DatabaseSync, session: { id: number; model: string | null; created_at: string }, endMs: number): string | null {
  const changes = many<{ from_model: string | null; to_model: string | null; at: string }>(
    db.prepare('SELECT from_model, to_model, at FROM model_ledger WHERE session_id = ? ORDER BY at, id').all(session.id),
  );
  if (changes.length === 0) return session.model;
  const spans = new Map<string, number>();
  let current = changes[0].from_model ?? session.model;
  let since = Date.parse(session.created_at);
  const add = (model: string | null, until: number) => {
    if (model !== null && until > since) spans.set(model, (spans.get(model) ?? 0) + (until - since));
  };
  for (const c of changes) {
    const at = Date.parse(c.at);
    add(current, at);
    current = c.to_model;
    since = Math.max(since, at);
  }
  add(current, endMs);
  let best: string | null = current ?? session.model;
  let bestMs = -1;
  for (const [model, ms] of spans) {
    if (ms >= bestMs) {
      best = model;
      bestMs = ms;
    }
  }
  return best;
}

export interface OutcomeInput {
  project: string;
  task: string;
  outcome: Outcome;
  round?: number | null;
  testsPassed?: number | null;
  testsFailed?: number | null;
  note?: string | null;
  reviewedBy: number | null;
  goalId?: number | null;
  /** The answered question that let a restart through; stored on the row so it cannot be used again. */
  overrideItem?: number | null;
  session: { id: number; model: string | null; complexity: number | null; clarity: number | null; created_at: string; role: string };
  cost: TranscriptCost | null;
}

export interface OutcomeResult {
  event_id: number;
  task: string;
  model: string | null;
  failures: number;
  seek_guidance: boolean;
  instruction?: string;
  cost_note?: string;
  /** True when this exact session + outcome + round was already recorded: no second row was written. */
  duplicate?: true;
}

export function recordOutcome(db: DatabaseSync, input: OutcomeInput, now: Date = new Date()): OutcomeResult {
  ensureQualityTable(db);
  const task = normaliseTask(input.task);
  const same = one<{ id: number; model: string | null }>(
    db.prepare('SELECT id, model FROM quality_events WHERE session_id = ? AND project = ? AND task = ? AND outcome = ? AND round IS ? ORDER BY id LIMIT 1').get(input.session.id, input.project, task, input.outcome, input.round ?? null),
  );
  if (same !== undefined) {
    // An accidental repeat must not count as a second failure.
    const repeats = countFailures(db, input.project, task);
    const again = FAILURES.includes(input.outcome) && repeats >= 2;
    return { event_id: same.id, task, model: same.model, failures: repeats, seek_guidance: again, duplicate: true, ...(again ? { instruction: GUIDANCE_INSTRUCTION } : {}) };
  }
  const model = modelForSession(db, input.session, now.getTime());
  const started = Date.parse(input.session.created_at);
  const result = db
    .prepare(
      `INSERT INTO quality_events (ts, source, project, goal_id, task, session_id, role, model, complexity, clarity, round, outcome,
         tests_passed, tests_failed, tokens_in, tokens_out, cost_usd, duration_ms, note, reviewed_by, input_ref)
       VALUES (?, 'review-return', ?, ?, ?, ?, 'builder', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      iso(now),
      input.project,
      input.goalId ?? null,
      task,
      input.session.id,
      model,
      input.session.complexity,
      input.session.clarity,
      input.round ?? null,
      input.outcome,
      input.testsPassed ?? null,
      input.testsFailed ?? null,
      input.cost?.tokens_in ?? null,
      input.cost?.tokens_out ?? null,
      input.cost?.cost_usd ?? null,
      Number.isFinite(started) ? Math.max(0, now.getTime() - started) : null,
      input.note ?? null,
      input.reviewedBy,
      input.overrideItem == null ? null : `override:${input.overrideItem}`,
    );
  const failures = countFailures(db, input.project, task);
  const seek = FAILURES.includes(input.outcome) && failures >= 2;
  return {
    event_id: Number(result.lastInsertRowid),
    task,
    model,
    failures,
    seek_guidance: seek,
    ...(seek ? { instruction: GUIDANCE_INSTRUCTION } : {}),
    ...(input.cost === null ? { cost_note: 'Transcript missing or unreadable: tokens and cost left empty.' } : {}),
  };
}

export function listQualityEvents(db: DatabaseSync, project: string, task: string): QualityEvent[] {
  ensureQualityTable(db);
  return many<QualityEvent>(db.prepare('SELECT * FROM quality_events WHERE project = ? AND task = ? ORDER BY id').all(project, normaliseTask(task)));
}

/** True when this answered question already let a restart through (any task). */
export function isOverrideUsed(db: DatabaseSync, itemId: number): boolean {
  ensureQualityTable(db);
  return one(db.prepare('SELECT 1 AS x FROM quality_events WHERE input_ref = ? LIMIT 1').get(`override:${itemId}`)) !== undefined;
}

/** Does the text name this task: its number or label as a whole word ("44" and "044" both match task 044). */
export function namesTask(text: string, task: string): boolean {
  const key = normaliseTask(task).toLowerCase();
  const words = text.toLowerCase().split(/[^a-z0-9_-]+/).map((w) => (/^[0-9]+$/.test(w) ? normaliseTask(w) : w));
  return words.includes(key);
}
