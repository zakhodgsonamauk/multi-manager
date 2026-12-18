import type { DatabaseSync, SQLInputValue } from 'node:sqlite';
import { iso, many } from './db.ts';
import { activeGoals } from './goals.ts';
import { ACTION_KINDS, INFO_KINDS, type ItemKind, type ItemState } from './items.ts';
import { activeGrants } from './screen-grants.ts';
import { listProjects, listWorkstreams, type Project, type Workstream } from './projects.ts';
import { frontDesk, runningArchitect, runningProjectManager, type Session } from './sessions.ts';
import { spendForGoal, spendToday } from './spend.ts';

export const STALE_AFTER_MINUTES = 30;

export interface ArchitectStatus {
  session_id: number;
  name: string | null;
  pid: number | null;
  last_checkin_at: string | null;
  minutes_since_checkin: number | null;
  stale: boolean;
  /** The running project manager's session id, or null when the front desk is its parent. */
  managed_by: number | null;
}

export interface ProjectManagerStatus {
  session_id: number;
  name: string | null;
  state: string;
  model: string | null;
  last_checkin_at: string | null;
}

export interface WorkstreamStatus {
  name: string;
  branch: string;
  architect: ArchitectStatus | null;
}

/** The most characters (the task allows 300; 250 leaves room under the size goal) of a goal text, item body or item answer the status summary carries. */
export const STATUS_TEXT_MAX = 250;

/** The cut for body and answer of items under a project's open_items: mostly architect and developer traffic; list_items has the full text. */
export const PROJECT_ITEM_TEXT_MAX = 120;

/** Cuts text to at most `max` characters, ending with the note saying where the full text lives. */
function cutText(text: string, note: string, max: number = STATUS_TEXT_MAX): { text: string; cut: boolean } {
  if (text.length <= max) return { text, cut: false };
  return { text: `${text.slice(0, max - note.length)}${note}`, cut: true };
}

/** A goal in the summary. `text` is cut to 250 characters (text_cut: true then); the full text is `get_goal N`. */
export interface GoalStatus {
  id: number;
  workstream: string;
  text: string;
  text_cut?: true;
  state: string;
  budget_usd: number | null;
  spent_usd: number;
}

/** An item in the summary. `body` and `answer` are cut to 250 characters, or 120 under a project's open_items (body_cut / answer_cut then); the full text is `list_items`. */
export interface ItemStatus {
  id: number;
  kind: ItemKind;
  state: ItemState;
  body: string;
  body_cut?: true;
  /** Absent until the item is answered. */
  answer?: string;
  answer_cut?: true;
  goal_id: number | null;
  raised_by: string | null;
  /** Whether the raiser's session is still running: answering a stopped one reaches nobody. */
  raised_by_running: boolean;
  /** The raiser's role (developer, architect, project-manager, front-desk), or null. The pane files done reports by it. */
  raised_by_role: string | null;
  addressed_to: string | null;
  seen: boolean;
  created_at: string;
}

export interface ProjectStatus {
  name: string;
  folder: string;
  permission_mode: string;
  idle_stop_minutes: number;
  daily_budget_usd: number | null;
  spend_today_usd: number;
  /** The running project manager, or null when none runs. Its `pm` workstream is not listed in `workstreams`. */
  project_manager: ProjectManagerStatus | null;
  workstreams: WorkstreamStatus[];
  active_goals: GoalStatus[];
  open_items: ItemStatus[];
}

export interface StatusSummary {
  generated_at: string;
  stale_after_minutes: number;
  /** Open decisions (sign-offs, questions, blockers) addressed to the front desk, oldest first. */
  needs_action: ItemStatus[];
  /** Open information items addressed to the front desk, newest first, text cut to 120 characters. */
  for_information: ItemStatus[];
  /** Same as needs_action; kept so older readers keep working. */
  waiting_for_user: ItemStatus[];
  projects: ProjectStatus[];
  /** What the user hid and can show again: archived projects and archived workstreams (of shown projects) with nothing running. */
  hidden: { projects: { name: string }[]; workstreams: { project: string; name: string }[] };
  /** Screen-control grants active right now (the pane shows one line each, with Revoke). */
  screen_control: { grant_id: number; name: string; expires_at: string }[];
}

const ITEM_SELECT = `SELECT i.id, i.kind, i.state, i.body, i.answer, i.goal_id, i.seen, i.created_at,
    r.name AS raised_by, r.role AS raised_by_role, CASE WHEN r.state = 'running' THEN 1 ELSE 0 END AS raised_by_running, a.name AS addressed_to
  FROM items i
  LEFT JOIN goals g ON g.id = i.goal_id
  LEFT JOIN workstreams w ON w.id = g.workstream_id
  LEFT JOIN sessions r ON r.id = i.raised_by
  LEFT JOIN sessions a ON a.id = i.addressed_to`;

function itemRows(db: DatabaseSync, where: string, params: SQLInputValue[], max: number = STATUS_TEXT_MAX, order: string = 'i.created_at, i.id'): ItemStatus[] {
  const rows = many<Omit<ItemStatus, 'seen' | 'raised_by_running' | 'answer'> & { answer: string | null; seen: number; raised_by_running: number }>(
    db.prepare(`${ITEM_SELECT} ${where} ORDER BY ${order}`).all(...params),
  );
  const note = ' … (full text: list_items)';
  return rows.map((row) => {
    const body = cutText(row.body, note, max);
    const { answer: rawAnswer, ...rest } = row;
    const answer = rawAnswer === null ? null : cutText(rawAnswer, note, max);
    return {
      ...rest,
      body: body.text,
      ...(body.cut ? { body_cut: true as const } : {}),
      ...(answer === null ? {} : { answer: answer.text }),
      ...(answer?.cut === true ? { answer_cut: true as const } : {}),
      seen: row.seen === 1,
      raised_by_running: row.raised_by_running === 1,
    };
  });
}

function architectStatus(session: Session | undefined, now: Date, staleAfter: number, managerId: number | null): ArchitectStatus | null {
  if (session === undefined) return null;
  const minutes =
    session.last_checkin_at === null ? null : Math.floor((now.getTime() - Date.parse(session.last_checkin_at)) / 60_000);
  return {
    session_id: session.id,
    name: session.name,
    pid: session.pid,
    last_checkin_at: session.last_checkin_at,
    minutes_since_checkin: minutes,
    stale: minutes === null || minutes > staleAfter,
    managed_by: managerId !== null && session.parent_id === managerId ? managerId : null,
  };
}

/** Hidden workstreams drop out, unless an architect runs there again: a running architect is never hidden. */
function shownWorkstreams(db: DatabaseSync, project: Project): { workstream: Workstream; architect: Session | undefined }[] {
  return listWorkstreams(db, project.name)
    .map((workstream) => ({ workstream, architect: runningArchitect(db, workstream.id) }))
    .filter(({ workstream, architect }) => workstream.archived_at === null || architect !== undefined);
}

function projectStatus(db: DatabaseSync, project: Project, now: Date, staleAfter: number, deskId: number): ProjectStatus {
  const pm = runningProjectManager(db, project.id);
  // The pm workstream is the project manager's own seat: it is listed as the project manager, not as a workstream.
  const shown = shownWorkstreams(db, project).filter(({ workstream }) => pm === undefined || workstream.id !== pm.workstream_id);
  const pmName = pm === undefined ? '' : (listWorkstreams(db, project.name).find((w) => w.id === pm.workstream_id)?.name.toLowerCase() ?? '');
  const shownNames = new Set(shown.map(({ workstream }) => workstream.name.toLowerCase()));
  return {
    name: project.name,
    folder: project.folder,
    permission_mode: project.permission_mode,
    idle_stop_minutes: project.idle_stop_minutes,
    daily_budget_usd: project.daily_budget_usd,
    spend_today_usd: spendToday(db, project.id, now),
    project_manager:
      pm === undefined ? null : { session_id: pm.id, name: pm.name, state: pm.state, model: pm.model, last_checkin_at: pm.last_checkin_at },
    workstreams: shown.map(({ workstream, architect }) => ({
      name: workstream.name,
      branch: workstream.branch,
      architect: architectStatus(architect, now, staleAfter, pm?.id ?? null),
    })),
    // A hidden workstream's goals hide with it.
    active_goals: activeGoals(db, project.id)
      .filter((g) => shownNames.has(g.workstream.toLowerCase()) || (pm !== undefined && g.workstream.toLowerCase() === pmName))
      .map((g) => {
        const text = cutText(g.text, ` … (full text: get_goal ${g.id})`);
        return {
        id: g.id,
        workstream: g.workstream,
        text: text.text,
        ...(text.cut ? { text_cut: true as const } : {}),
        state: g.state,
        budget_usd: g.budget_usd,
        spent_usd: spendForGoal(db, g.id),
        };
      }),
    open_items: itemRows(db, "WHERE i.state <> 'closed' AND (w.project_id = ? OR (i.goal_id IS NULL AND r.project_id = ?)) AND NOT (i.state = 'open' AND i.addressed_to = ?)", [
      project.id,
      project.id,
      deskId,
    ], PROJECT_ITEM_TEXT_MAX),
  };
}

export function statusSummary(db: DatabaseSync, now: Date = new Date(), staleAfterMinutes: number = STALE_AFTER_MINUTES): StatusSummary {
  const desk = frontDesk(db, now);
  const kinds = (list: readonly string[]) => list.map((k) => `'${k}'`).join(', ');
  const needsAction = itemRows(db, `WHERE i.addressed_to = ? AND i.state = 'open' AND i.kind IN (${kinds(ACTION_KINDS)})`, [desk.id]);
  const all = listProjects(db);
  // An archived project stays shown while anything in it runs (an architect or its project manager), so it never drops out of both lists.
  const isShown = (project: Project): boolean =>
    project.archived_at === null ||
    runningProjectManager(db, project.id) !== undefined ||
    shownWorkstreams(db, project).some((w) => w.architect !== undefined);
  const hidden: StatusSummary['hidden'] = { projects: [], workstreams: [] };
  for (const project of all) {
    if (!isShown(project)) {
      hidden.projects.push({ name: project.name });
      continue;
    }
    for (const w of listWorkstreams(db, project.name)) {
      if (w.archived_at !== null && runningArchitect(db, w.id) === undefined) hidden.workstreams.push({ project: project.name, name: w.name });
    }
  }
  return {
    generated_at: iso(now),
    stale_after_minutes: staleAfterMinutes,
    needs_action: needsAction,
    for_information: itemRows(
      db,
      `WHERE i.addressed_to = ? AND i.state = 'open' AND i.kind IN (${kinds(INFO_KINDS)})`,
      [desk.id],
      PROJECT_ITEM_TEXT_MAX,
      'i.created_at DESC, i.id DESC',
    ),
    waiting_for_user: needsAction,
    hidden,
    screen_control: activeGrants(db, now).map((g) => ({ grant_id: g.id, name: g.session_name, expires_at: g.expires_at ?? '' })),
    projects: all
      .filter(isShown)
      .map((project) => projectStatus(db, project, now, staleAfterMinutes, desk.id)),
  };
}
