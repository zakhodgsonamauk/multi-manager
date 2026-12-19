import type { DatabaseSync } from 'node:sqlite';
import { tx } from './db.ts';
import { getItem, raiseItem, type Item } from './items.ts';
import { createPending, expireGrants, HH_MM, pendingFor, REQUEST_HOURS, type ScreenGrant } from './screen-grants.ts';
import { frontDesk, type Session } from './sessions.ts';

export interface ScreenRequest {
  item: Item;
  grant: ScreenGrant;
  /** True when a request of this session was already waiting: nothing new was raised. */
  existing: boolean;
}

function placeOf(db: DatabaseSync, s: Session): string {
  if (s.project_id === null) return s.role;
  const project = db.prepare('SELECT name FROM projects WHERE id = ?').get(s.project_id)?.name;
  const stream = s.workstream_id === null ? undefined : db.prepare('SELECT name FROM workstreams WHERE id = ?').get(s.workstream_id)?.name;
  return `${s.role}, ${String(project)}${stream === undefined ? '' : `/${String(stream)}`}`;
}

/** A session asks the user for screen control: one question item to the front desk plus a pending grant. */
export function requestScreenAccess(db: DatabaseSync, session: Session, input: { reason: string; game?: boolean }, now: Date = new Date()): ScreenRequest {
  const reason = input.reason.trim().replace(/[.!\s]+$/, '');
  if (reason === '') throw new Error('Say what you will do on screen (reason)');
  return tx(db, () => {
    expireGrants(db, now);
    const waiting = pendingFor(db, session.id, now);
    if (waiting?.item_id != null) {
      const item = getItem(db, waiting.item_id);
      if (item !== undefined && item.state === 'open') return { item, grant: waiting, existing: true };
    }
    const deadline = new Date(now.getTime() + REQUEST_HOURS * 3_600_000);
    const day = deadline.toDateString() === now.toDateString() ? 'today' : 'tomorrow';
    const name = session.name ?? `session #${session.id}`;
    const game = input.game === true;
    const body =
      `${name} (${placeOf(db, session)}) asks to use screen control (mouse, keyboard, screenshots) for 2 hours from your yes. ` +
      `Reason: ${reason}.${game ? ' This includes starting or playing a game.' : ''} ` +
      `Answer by ${HH_MM(deadline)} ${day} (24 hours). A clear yes or go allows; no, wait, a condition or a question refuses.`;
    const item = raiseItem(db, { kind: 'question', body, raisedBy: session.id, addressedTo: frontDesk(db, now).id }, now);
    const grant = createPending(db, session, item.id, reason, game, now);
    return { item, grant, existing: false };
  });
}
