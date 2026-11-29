import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import type { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import { one } from './db.ts';
import { requireSession } from './sessions.ts';
import { currentIdentity, type ToolContext } from './tools.ts';

/**
 * The front desk's fresh start (task 051). The pane mod decides when; the roster only keeps the facts the mod must not lose
 * when the conversation is cleared: the handover note, a request in flight, an expired request, and the "start me again" mark.
 */

export const FRESH_NOTE_MAX = 2000;
/** The default conversation limit when no project sets one (the managers' default). */
export const DEFAULT_LIMIT_TOKENS = 200_000;
/** A handover note older than this is not handed to a front desk that starts: it is about another day. */
export const NOTE_FRESH_MS = 12 * 60 * 60_000;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS front_desk_fresh (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  note TEXT,
  note_at INTEGER,
  note_read_at INTEGER,
  requested_at INTEGER,
  expired_at INTEGER,
  pending_at INTEGER,
  cleared_at INTEGER
);`;
const ready = new WeakSet<DatabaseSync>();
export function ensureFreshTable(db: DatabaseSync): void {
  if (ready.has(db)) return;
  db.exec(SCHEMA);
  db.exec('INSERT OR IGNORE INTO front_desk_fresh (id) VALUES (1)');
  ready.add(db);
}

interface FreshRow {
  note: string | null;
  note_at: number | null;
  note_read_at: number | null;
  requested_at: number | null;
  expired_at: number | null;
  pending_at: number | null;
  cleared_at: number | null;
}

function row(db: DatabaseSync): FreshRow {
  ensureFreshTable(db);
  return one<FreshRow>(db.prepare('SELECT * FROM front_desk_fresh WHERE id = 1').get()) as FreshRow;
}

/**
 * The handover note a fresh front desk should read (and, by reading it here, marks it read); null when there is none to show.
 * Only after the pane began a clear (cleared_at, set by begin, kept by finish because the start command runs the front
 * desk's start only after finish has ended the pending mark, removed by abort and by reading): a note left over from a
 * cancelled or expired request is deleted by those actions, and a manual start never shows the restart line.
 */
export function takeHandoverNote(db: DatabaseSync, nowMs: number): string | null {
  const r = row(db);
  if (r.note === null || r.note_at === null || r.note_read_at !== null || r.cleared_at === null || nowMs - r.note_at > NOTE_FRESH_MS) return null;
  db.prepare('UPDATE front_desk_fresh SET note_read_at = ?, cleared_at = NULL WHERE id = 1').run(nowMs);
  return r.note;
}

export const ACTIONS = ['state', 'request', 'cancel', 'expire', 'begin', 'abort', 'finish'] as const;
export type FreshAction = (typeof ACTIONS)[number];

export interface FreshState {
  /** The roster's own clock, ms: every other time here is on it. */
  now: number;
  limit_tokens: number;
  requested_at: number | null;
  /** A note written after the request. */
  note_ready: boolean;
  expired_at: number | null;
  pending_at: number | null;
  /** Open sign-offs and questions addressed to the front desk that it has not seen yet. */
  unseen_open: number;
}

function stateOf(db: DatabaseSync, deskId: number, nowMs: number): FreshState {
  const r = row(db);
  const limit = one<{ m: number | null }>(db.prepare('SELECT MAX(context_limit_tokens) AS m FROM projects WHERE archived_at IS NULL').get())?.m ?? null;
  const unseen = one<{ n: number }>(
    db.prepare("SELECT COUNT(*) AS n FROM items WHERE addressed_to = ? AND state = 'open' AND kind IN ('signoff', 'question') AND seen = 0").get(deskId),
  );
  return {
    now: nowMs,
    limit_tokens: limit ?? DEFAULT_LIMIT_TOKENS,
    requested_at: r.requested_at,
    note_ready: r.requested_at !== null && r.note_at !== null && r.note_at >= r.requested_at,
    expired_at: r.expired_at,
    pending_at: r.pending_at,
    unseen_open: unseen?.n ?? 0,
  };
}

export interface FreshToolOptions {
  now?: () => number;
}

function reply(fn: () => unknown): CallToolResult {
  try {
    const value = fn();
    return { content: [{ type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value) }] };
  } catch (error) {
    return { content: [{ type: 'text', text: error instanceof Error ? error.message : String(error) }], isError: true };
  }
}

function frontDesk(ctx: ToolContext, tool: string): number {
  const id = currentIdentity(ctx).sessionId;
  const caller = id === null ? undefined : requireSession(ctx.db, id);
  if (caller === undefined || caller.role !== 'front-desk') throw new Error(`${tool} is for the front desk only`);
  return caller.id;
}

/** front_desk_note and front_desk_fresh_start: the front desk's handover note and the marks behind its fresh start. */
export function registerFreshStartTools(server: McpServer, ctx: ToolContext, options: FreshToolOptions = {}): void {
  const now = options.now ?? (() => Date.now());

  server.registerTool(
    'front_desk_note',
    {
      description: `Front desk only. Store your handover note for a fresh start (your conversation is about to be cleared and you start again from the roster). Say what the user is in the middle of and anything you promised but have not yet put in the roster. Plain words, at most ${FRESH_NOTE_MAX} characters. It overwrites the last note. Then stop.`,
      inputSchema: { text: z.string().min(1) },
    },
    ({ text }) =>
      reply(() => {
        frontDesk(ctx, 'front_desk_note');
        if (text.length > FRESH_NOTE_MAX) throw new Error(`The note is ${text.length} characters; the limit is ${FRESH_NOTE_MAX}. Shorten it and call front_desk_note again.`);
        ensureFreshTable(ctx.db);
        const t = now();
        ctx.db.prepare('UPDATE front_desk_fresh SET note = ?, note_at = ?, note_read_at = NULL WHERE id = 1').run(text, t);
        return { stored: true, characters: text.length };
      }),
  );

  server.registerTool(
    'front_desk_fresh_start',
    {
      description:
        'Front desk pane only (the Multi-Manager pane calls it; do not call it yourself). Keeps the marks of the front desk fresh start: state, request, cancel, expire, begin, abort, finish.',
      inputSchema: { action: z.enum(ACTIONS) },
    },
    ({ action }) =>
      reply(() => {
        const deskId = frontDesk(ctx, 'front_desk_fresh_start');
        ensureFreshTable(ctx.db);
        const t = now();
        const set = (sql: string, ...args: (number | null)[]): void => void ctx.db.prepare(`UPDATE front_desk_fresh SET ${sql} WHERE id = 1`).run(...args);
        // cancel and expire delete the note: it belongs to a request that came to nothing.
        if (action === 'request') set('requested_at = ?, expired_at = NULL', t);
        else if (action === 'cancel') set('requested_at = NULL, note = NULL, note_at = NULL, cleared_at = NULL');
        else if (action === 'expire') set('requested_at = NULL, note = NULL, note_at = NULL, cleared_at = NULL, expired_at = ?', t);
        // begin keeps the request (an abort before the clear leaves it to be tried again); finish ends both marks.
        else if (action === 'begin') set('pending_at = ?, cleared_at = ?', t, t);
        else if (action === 'abort') set('pending_at = NULL, cleared_at = NULL');
        else if (action === 'finish') set('pending_at = NULL, requested_at = NULL');
        return stateOf(ctx.db, deskId, t);
      }),
  );
}
