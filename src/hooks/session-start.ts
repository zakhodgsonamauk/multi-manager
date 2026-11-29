import { one, openRoster, resolveDbPath, type Env } from '../roster/db.ts';
import { freshRulesSummary } from '../roster/projects.ts';
import { formatItem, markSeen, openItemsFor } from '../roster/items.ts';
import { checkIn, getSession } from '../roster/sessions.ts';
import { sessionIdFromEnv } from './common.ts';

export interface SessionStartOutput {
  hookSpecificOutput: { hookEventName: 'SessionStart'; additionalContext: string };
}

export function runSessionStartHook(env: Env, now: Date = new Date()): SessionStartOutput | null {
  const sessionId = sessionIdFromEnv(env);
  if (sessionId === null) return null;
  const db = openRoster(resolveDbPath(env));
  try {
    const session = getSession(db, sessionId);
    if (session === undefined) return null;
    checkIn(db, sessionId, now);
    const items = openItemsFor(db, sessionId);
    markSeen(db, items.map((item) => item.id));
    const lines = [`Multi-Manager: you are roster session #${sessionId} (${env.MM_ROLE ?? 'unknown role'}).`];
    if (items.length === 0) {
      lines.push('No open roster items are addressed to you.');
    } else {
      lines.push('Open roster items addressed to you (act on them; close them with close_item when done):');
      for (const item of items) lines.push(formatItem(item));
    }
    if (session.role !== 'front-desk' && session.project_id !== null) {
      const project = one<{ name: string; standing_rules: string | null }>(db.prepare('SELECT name, standing_rules FROM projects WHERE id = ?').get(session.project_id));
      if (project?.standing_rules) {
        const full = `Standing user rules for ${project.name} (verbatim, they apply to all your work):\n${project.standing_rules}`;
        if (session.role === 'developer') {
          lines.push(`Standing user rules exist for ${project.name}; your task file carries the ones that apply to this task. Full verbatim text: list_projects.`);
        } else {
          // Any error reading the summary falls back to the full text, so start-up never breaks.
          let summary: string | null = null;
          try {
            const row = one<{ standing_rules: string | null; standing_rules_summary: string | null; standing_rules_summary_for: string | null }>(
              db.prepare('SELECT standing_rules, standing_rules_summary, standing_rules_summary_for FROM projects WHERE id = ?').get(session.project_id),
            );
            summary = row === undefined ? null : freshRulesSummary(row);
          } catch {
            summary = null;
          }
          lines.push(summary === null ? full : `Standing user rules for ${project.name} (short form; full verbatim text: list_projects):\n${summary}`);
        }
      }
    }
    return { hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext: lines.join('\n') } };
  } finally {
    db.close();
  }
}
