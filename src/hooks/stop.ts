import { openRoster, resolveDbPath, type Env } from '../roster/db.ts';
import { writeAction } from '../roster/activity-log.ts';
import { formatItem, markSeen, unseenItemsFor } from '../roster/items.ts';
import { lifecycleRow, restartPending } from '../monitor/lifecycle.ts';
import { checkIn, getSession } from '../roster/sessions.ts';
import { sessionIdFromEnv } from './common.ts';

export interface StopOutput {
  decision: 'block';
  reason: string;
}

/** Blocks at most once per batch of unseen items: they are marked seen as they are reported. */
export function runStopHook(env: Env, now: Date = new Date()): StopOutput | null {
  const sessionId = sessionIdFromEnv(env);
  if (sessionId === null) return null;
  const db = openRoster(resolveDbPath(env));
  try {
    if (getSession(db, sessionId) === undefined) return null;
    checkIn(db, sessionId, now);
    // Waiting for its fresh restart: push nothing and mark nothing seen; the fresh conversation gets the items.
    const session = getSession(db, sessionId);
    const waiting = session !== undefined && restartPending(lifecycleRow(db, sessionId), session, now.getTime());
    const unseen = waiting ? [] : unseenItemsFor(db, sessionId);
    if (unseen.length === 0) {
      try {
        writeAction(db, sessionId, 'idle', now);
      } catch {
        /* the doing-now line is best effort */
      }
      return null;
    }
    markSeen(db, unseen.map((item) => item.id));
    return {
      decision: 'block',
      reason: [
        'New Multi-Manager roster items are addressed to you. Read them with the roster list_items tool, act on them, then stop:',
        ...unseen.map(formatItem),
      ].join('\n'),
    };
  } finally {
    db.close();
  }
}
