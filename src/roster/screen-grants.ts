import type { DatabaseSync, SQLInputValue } from 'node:sqlite';
import { iso, many, one } from './db.ts';
import type { Session } from './sessions.ts';

/** A yes covers one session for this long. */
export const GRANT_HOURS = 2;
const GRANT_MS = GRANT_HOURS * 3_600_000;
/** A request waits this long for an answer (or until its asking session stops). */
export const REQUEST_HOURS = 24;
const REQUEST_MS = REQUEST_HOURS * 3_600_000;

/** Local clock time, HH:MM. */
export const HH_MM = (d: Date): string => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

/** What the answer did to the request: access opened until HH:MM, or refused and why. */
export type ScreenResult = { state: 'active'; until: string } | { state: 'refused'; why: string };

export type GrantState = 'pending' | 'active' | 'refused' | 'revoked' | 'expired';

export interface ScreenGrant {
  id: number;
  roster_session_id: number | null;
  claude_session_id: string | null;
  item_id: number | null;
  state: GrantState;
  reason: string | null;
  /** 1 when the yes also covers starting or playing a game. */
  game: number;
  granted_at: string | null;
  expires_at: string | null;
  revoked_at: string | null;
  created_at: string;
}

export interface ActiveGrant extends ScreenGrant {
  /** Roster session name, or "tab <first 8 of the Claude session id>" for a plain tab. */
  session_name: string;
}

/**
 * Words that refuse a go wherever they appear (after "stop asking" is removed): no, wait, a condition, a delay,
 * "do it myself", "play it safe", "something else".
 */
const HOLD_WORDS = new Set([
  'no', 'nope', 'nah', 'not', "don't", 'dont', 'never', 'wait', 'hold', 'later', 'stop', 'cancel', 'deny', 'denied', 'refuse', 'refused',
  'but', 'until', 'after', 'unless', 'tomorrow', 'maybe', 'if', 'once', 'when', 'provided', 'only', 'except',
  "can't", 'cant', 'cannot', "won't", 'wont', "shouldn't", "isn't", 'hang', 'let', 'think', 'yet', 'instead', 'rather', 'first', 'myself',
  'soon', 'tonight', 'hour', 'hours', 'minute', 'minutes', 'sec', 'moment', 'late', 'busy',
  'before', 'subject', 'without', 'nothing', 'barring', 'condition', 'long', 'away', 'safe', 'else',
  'leave', 'skip', 'forget', 'ignore', 'bother', 'pause', 'playing', 'afk', 'nevermind',
]);
/** Phrases that refuse wherever they appear: the user is busy on the screen or will do it themselves. */
const HOLD_PHRASES = [/\bin (a |the )?game\b/, /\bmid game\b/, /\bi'?ll\b/, /\bi will\b/, /\bi'?m (on|using)\b/];
/** The only words that are a go on their own, as a one-word answer. */
const ONE_WORD_GO = new Set([
  'yes', 'yep', 'yeah', 'yup', 'y', 'ok', 'okay', 'k', 'sure', 'fine', 'approve', 'approved', 'allow', 'allowed', 'proceed',
  'go', 'start', 'run', 'play', 'launch', 'open', 'continue', 'do',
]);
/** Answers made only of these words acknowledge, they do not tell the session to do anything. */
const FILLER_WORDS = new Set(['thanks', 'thank', 'you', 'cheers', 'ta', 'mate', 'noted', 'seen', 'hmm', 'hm', 'lol', 'haha', 'ah', 'oh']);
/** A clause opening with one of these is a question even without a question mark ("is it safe", "why"). */
const QUESTION_WORDS = new Set(['why', 'what', 'how', 'who', 'which', 'where', 'is', 'are', 'am', 'was', 'were', 'does', 'did']);
/** These open a question only when followed by a person ("do you want", "should i"); "do it" is an instruction. */
const QUESTION_PAIRS = new Set(['do', 'shall', 'should', 'have', 'has']);
const PEOPLE = new Set(['you', 'i', 'we', 'they', 'he', 'she']);
/** A clause opening with one of these (after any leading filler) is the user talking about themselves, not telling. */
const FIRST_PERSON = new Set(['i', "i'm", 'im', "i've", 'ive', "i'd", 'id', 'me', 'my', 'we', "we're", 'were', "we've", 'us', 'our']);
/** Leading words skipped before reading what a clause does ("so", "just", "please"). */
const LEAD_FILLER = new Set(['so', 'and', 'then', 'just', 'please', 'now', 'ok', 'okay', 'oh', 'also', 'mate', 'right', 'well']);
/** A first-person clause still tells when it says so ("I'm telling you", "I want you to run it"). */
const TELLING = /\b(telling|told|want|need|asking) you\b/;

/** Lower-case, straight quotes, single spaces. */
function normalise(answer: string): string {
  return answer
    .trim()
    .toLowerCase()
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/\uff1f/g, '?')
    .replace(/\s+/g, ' ');
}

/** True when a clause (its words) tells the session to do something: not a question, not the user talking about themselves. */
function isInstruction(clause: string[]): boolean {
  let i = 0;
  while (i < clause.length - 1 && LEAD_FILLER.has(clause[i] ?? '')) i++;
  const w = clause.slice(i);
  const [a, b] = w;
  if (a === undefined) return false;
  if (QUESTION_WORDS.has(a)) return false;
  if (QUESTION_PAIRS.has(a) && b !== undefined && PEOPLE.has(b)) return false;
  if (FIRST_PERSON.has(a)) return TELLING.test(w.join(' '));
  return true;
}

/**
 * The go rule (user, 2026-12-19, sign-off #2673: "If I tell you to do something, you do it"): the user's words on a
 * screen request are a go unless they say no, wait, a condition or a question. Trim and lower-case; a question mark
 * refuses; "stop asking" is impatience and is dropped; any hold word refuses; a one-word answer must be a go word;
 * pure thanks or acknowledgement refuses; otherwise at least one clause must tell: not a question, and not the user
 * talking about themselves ("I'm in a game", "I'll do it") unless it says so ("I'm telling you").
 */
export function isGo(answer: string): boolean {
  if (answer.trim() === '👍') return true;
  const text = normalise(answer).replace(/stop asking/g, ' ');
  if (text.includes('?') || text.trim() === '') return false;
  const words = text.replace(/[.,!;:]/g, ' ').split(' ').filter((w) => w !== '');
  if (words.length === 0 || words.some((w) => HOLD_WORDS.has(w))) return false;
  if (HOLD_PHRASES.some((p) => p.test(text))) return false;
  if (words.length === 1) return ONE_WORD_GO.has(words[0] ?? '');
  if (words.every((w) => FILLER_WORDS.has(w))) return false;
  const clauses = text.split(/[.,!;:]/).map((c) => c.split(' ').filter((w) => w !== '')).filter((c) => c.length > 0);
  return clauses.some(isInstruction);
}

export function getGrant(db: DatabaseSync, id: number): ScreenGrant | undefined {
  return one<ScreenGrant>(db.prepare('SELECT * FROM screen_grants WHERE id = ?').get(id));
}

/** Marks grants whose time ran out as expired (active) or refused (pending, unanswered). Called by every write. */
export function expireGrants(db: DatabaseSync, now: Date): void {
  db.prepare("UPDATE screen_grants SET state = 'expired' WHERE state = 'active' AND expires_at < ?").run(iso(now));
  db.prepare("UPDATE screen_grants SET state = 'refused' WHERE state = 'pending' AND expires_at < ?").run(iso(now));
  // A request whose asking session has stopped is refused at once, not left to wait out its 24 hours.
  db.prepare(
    "UPDATE screen_grants SET state = 'refused' WHERE state = 'pending' AND roster_session_id IN (SELECT id FROM sessions WHERE state <> 'running')",
  ).run();
}

export interface AccessQuery {
  rosterSessionId?: number | null;
  claudeSessionId?: string | null;
  /** True when a game start is being checked: only a grant with game = 1 passes. */
  game?: boolean;
}

/** True when an unexpired active grant exists for the roster id or the Claude session id (and a running roster session). */
export function hasAccess(db: DatabaseSync, q: AccessQuery, now: Date): boolean {
  const gameClause = q.game === true ? ' AND g.game = 1' : '';
  const base = `SELECT g.id FROM screen_grants g WHERE g.state = 'active' AND g.expires_at > ?${gameClause}`;
  if (q.rosterSessionId != null) {
    const row = db
      .prepare(`${base} AND g.roster_session_id = ? AND EXISTS (SELECT 1 FROM sessions s WHERE s.id = g.roster_session_id AND s.state = 'running') LIMIT 1`)
      .get(iso(now), q.rosterSessionId);
    if (row !== undefined) return true;
  }
  if (q.claudeSessionId != null && q.claudeSessionId !== '') {
    const row = db.prepare(`${base} AND g.claude_session_id = ? AND g.roster_session_id IS NULL LIMIT 1`).get(iso(now), q.claudeSessionId);
    if (row !== undefined) return true;
  }
  return false;
}

/** Grants that are active right now, with the name to show. Read-only. */
export function activeGrants(db: DatabaseSync, now: Date): ActiveGrant[] {
  const rows = many<ScreenGrant & { name: string | null; sstate: string | null }>(
    db
      .prepare(
        `SELECT g.*, s.name AS name, s.state AS sstate FROM screen_grants g LEFT JOIN sessions s ON s.id = g.roster_session_id
         WHERE g.state = 'active' AND g.expires_at > ? ORDER BY g.id`,
      )
      .all(iso(now)),
  );
  return rows
    .filter((r) => r.roster_session_id === null || r.sstate === 'running')
    .map((row) => {
      const { name, sstate, ...g } = row;
      void sstate;
      return {
      ...g,
      session_name: g.roster_session_id !== null ? (name ?? `session #${g.roster_session_id}`) : `tab ${(g.claude_session_id ?? '').slice(0, 8)}`,
      };
    });
}

/** The pending, still-fresh request of a session, if any. */
export function pendingFor(db: DatabaseSync, rosterSessionId: number, now: Date): ScreenGrant | undefined {
  return one<ScreenGrant>(
    db.prepare("SELECT * FROM screen_grants WHERE state = 'pending' AND roster_session_id = ? AND expires_at > ? ORDER BY id DESC LIMIT 1").get(rosterSessionId, iso(now)),
  );
}

/** Creates a pending grant linked to its question item; it waits (as a request) for 24 hours. */
export function createPending(db: DatabaseSync, session: Session, itemId: number, reason: string, game: boolean, now: Date): ScreenGrant {
  expireGrants(db, now);
  const result = db
    .prepare(
      `INSERT INTO screen_grants (roster_session_id, item_id, state, reason, game, expires_at, created_at) VALUES (?, ?, 'pending', ?, ?, ?, ?)`,
    )
    .run(session.id, itemId, reason, game ? 1 : 0, iso(new Date(now.getTime() + REQUEST_MS)), iso(now));
  return getGrant(db, Number(result.lastInsertRowid)) as ScreenGrant;
}

/**
 * An item was answered: a pending grant linked to it becomes active or refused. Reasons, in order: the asking session has
 * stopped; the request ran out; not a clear go. Returns undefined when the item is no screen request.
 */
export function resolveGrantForItem(db: DatabaseSync, itemId: number, answer: string, now: Date): ScreenResult | undefined {
  const grant = one<ScreenGrant>(
    db.prepare("SELECT * FROM screen_grants WHERE item_id = ? AND state IN ('pending', 'refused') ORDER BY id DESC LIMIT 1").get(itemId),
  );
  if (grant === undefined) return undefined;
  const session = grant.roster_session_id === null ? undefined : one<{ state: string }>(db.prepare('SELECT state FROM sessions WHERE id = ?').get(grant.roster_session_id));
  const deadline = new Date(grant.expires_at ?? now.toISOString());
  let why: string | undefined;
  if (session !== undefined && session.state !== 'running') why = 'the asking session has stopped';
  else if (grant.expires_at === null || grant.expires_at <= iso(now)) why = `the request ran out at ${HH_MM(deadline)}`;
  else if (!isGo(answer)) why = 'not a clear go';
  if (why !== undefined) {
    db.prepare("UPDATE screen_grants SET state = 'refused' WHERE id = ? AND state = 'pending'").run(grant.id);
    return { state: 'refused', why };
  }
  // Access opens only when this answer itself changes the pending request; a request closed earlier never opens it.
  const until = new Date(now.getTime() + GRANT_MS);
  const changed = Number(
    db.prepare("UPDATE screen_grants SET state = 'active', granted_at = ?, expires_at = ? WHERE id = ? AND state = 'pending'").run(iso(now), iso(until), grant.id).changes,
  );
  if (grant.state !== 'pending' || changed !== 1) return { state: 'refused', why: 'the request was already closed' };
  return { state: 'active', until: HH_MM(until) };
}

/** The user typed `allow screen control` (game: `... and game`) in a tab: an active grant for that Claude session id. */
export function grantByPhrase(db: DatabaseSync, claudeSessionId: string, game: boolean, now: Date): ScreenGrant {
  expireGrants(db, now);
  db.prepare("UPDATE screen_grants SET state = 'revoked', revoked_at = ? WHERE state = 'active' AND claude_session_id = ? AND roster_session_id IS NULL").run(iso(now), claudeSessionId);
  const result = db
    .prepare(`INSERT INTO screen_grants (claude_session_id, state, reason, game, granted_at, expires_at, created_at) VALUES (?, 'active', 'typed by the user', ?, ?, ?, ?)`)
    .run(claudeSessionId, game ? 1 : 0, iso(now), iso(new Date(now.getTime() + GRANT_MS)), iso(now));
  return getGrant(db, Number(result.lastInsertRowid)) as ScreenGrant;
}

/** `stop screen control` typed in a tab: revokes every active grant for that Claude session id. Returns how many. */
export function revokeByClaudeSession(db: DatabaseSync, claudeSessionId: string, now: Date): number {
  expireGrants(db, now);
  const params: SQLInputValue[] = [iso(now), claudeSessionId];
  return Number(db.prepare("UPDATE screen_grants SET state = 'revoked', revoked_at = ? WHERE state = 'active' AND claude_session_id = ?").run(...params).changes);
}

/** Revokes a grant now. Allowed for the front desk (any grant) and for the grant's own session. */
export function revokeGrant(db: DatabaseSync, grantId: number, by: Session, now: Date): ScreenGrant {
  const grant = getGrant(db, grantId);
  if (grant === undefined) throw new Error(`Unknown screen grant #${grantId}`);
  if (by.role !== 'front-desk' && grant.roster_session_id !== by.id) {
    throw new Error('Only the front desk can revoke another session\'s screen access; a session can only give up its own');
  }
  expireGrants(db, now);
  db.prepare("UPDATE screen_grants SET state = 'revoked', revoked_at = ? WHERE id = ? AND state IN ('active', 'pending')").run(iso(now), grantId);
  return getGrant(db, grantId) as ScreenGrant;
}
