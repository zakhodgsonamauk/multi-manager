import type { DatabaseSync, SQLInputValue } from 'node:sqlite';
import { iso, many, one } from './db.ts';
import type { Session } from './sessions.ts';

/** A yes covers one session for this long. */
export const GRANT_HOURS = 2;
const GRANT_MS = GRANT_HOURS * 3_600_000;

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

const YES_WORDS = new Set(['y', 'yes', 'ok', 'okay', 'approve', 'approved', 'allow']);

/** The yes rule: trim, lower-case, drop trailing . or !; a whole-answer yes word, or "yes" as the first word. */
export function isYes(answer: string): boolean {
  const a = answer.trim().toLowerCase().replace(/[.!]+$/, '');
  if (YES_WORDS.has(a)) return true;
  return /^yes(?:[\s,]|$)/.test(a);
}

export function getGrant(db: DatabaseSync, id: number): ScreenGrant | undefined {
  return one<ScreenGrant>(db.prepare('SELECT * FROM screen_grants WHERE id = ?').get(id));
}

/** Marks grants whose time ran out as expired (active) or refused (pending, unanswered). Called by every write. */
export function expireGrants(db: DatabaseSync, now: Date): void {
  db.prepare("UPDATE screen_grants SET state = 'expired' WHERE state = 'active' AND expires_at < ?").run(iso(now));
  db.prepare("UPDATE screen_grants SET state = 'refused' WHERE state = 'pending' AND expires_at < ?").run(iso(now));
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

/** Creates a pending grant linked to its question item; it lives (as a request) for 2 hours. */
export function createPending(db: DatabaseSync, session: Session, itemId: number, reason: string, game: boolean, now: Date): ScreenGrant {
  expireGrants(db, now);
  const result = db
    .prepare(
      `INSERT INTO screen_grants (roster_session_id, item_id, state, reason, game, expires_at, created_at) VALUES (?, ?, 'pending', ?, ?, ?, ?)`,
    )
    .run(session.id, itemId, reason, game ? 1 : 0, iso(new Date(now.getTime() + GRANT_MS)), iso(now));
  return getGrant(db, Number(result.lastInsertRowid)) as ScreenGrant;
}

/** An item was answered: a pending grant linked to it becomes active (a yes, in time) or refused. */
export function resolveGrantForItem(db: DatabaseSync, itemId: number, answer: string, now: Date): void {
  const grant = one<ScreenGrant>(db.prepare("SELECT * FROM screen_grants WHERE item_id = ? AND state = 'pending'").get(itemId));
  if (grant === undefined) return;
  const fresh = grant.expires_at !== null && grant.expires_at > iso(now);
  if (!fresh || !isYes(answer)) {
    db.prepare("UPDATE screen_grants SET state = 'refused' WHERE id = ?").run(grant.id);
    return;
  }
  db.prepare("UPDATE screen_grants SET state = 'active', granted_at = ?, expires_at = ? WHERE id = ?").run(
    iso(now),
    iso(new Date(now.getTime() + GRANT_MS)),
    grant.id,
  );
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
