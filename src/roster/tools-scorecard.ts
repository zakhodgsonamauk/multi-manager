import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { raiseItem } from './items.ts';
import { BANDS, buildScorecard, dueFinding, markShown, type Band } from './scorecard.ts';
import { z } from 'zod';
import { currentIdentity, type ToolContext } from './tools.ts';
import { requireSession } from './sessions.ts';

export interface ScorecardToolOptions {
  now?: () => number;
}

/** model_scorecard: how each builder model did, per difficulty band. Read-only for tiers; its one side effect is the weekly digest line. */
export function registerScorecardTools(server: McpServer, ctx: ToolContext, options: ScorecardToolOptions = {}): void {
  const now = options.now ?? (() => Date.now());
  server.registerTool(
    'model_scorecard',
    {
      description:
        'How each builder model did on past tasks, one row per model and difficulty band (low, middle, high; the same bands that pick the tier): tasks, first-round merge rate with a 90% range (shown only from 30 tasks, else "not enough data yet"), average rounds to merge, restarts, abandoned, cost per merged task. Suggests only: it never changes model tiers, project default models or the backup model. When the front desk calls it and two models in one band clearly differ (30+ tasks each, ranges apart), it also raises one information item (at most one a week).',
      inputSchema: { band: z.enum(BANDS).optional().describe('Only this band') },
    },
    ({ band }) => {
      let result: CallToolResult;
      try {
        const card = buildScorecard(ctx.db);
        let digest_line: string | null = null;
        const id = currentIdentity(ctx).sessionId;
        const caller = id === null ? undefined : requireSession(ctx.db, id);
        if (caller?.role === 'front-desk') {
          const t = new Date(now());
          const finding = dueFinding(ctx.db, card.cells, t);
          if (finding !== null) {
            // Information only: an info item adds no action key, so the front desk is not woken for it.
            raiseItem(ctx.db, { kind: 'info', body: `Model scorecard: ${finding.text}`, raisedBy: caller.id }, t);
            markShown(ctx.db, finding.key, t);
            digest_line = finding.text;
          }
        }
        const cells = band === undefined ? card.cells : card.cells.filter((c) => c.band === (band as Band));
        result = { content: [{ type: 'text', text: JSON.stringify({ min_tasks_for_rate: 30, total_tasks: card.total_tasks, unscored_tasks: card.unscored, cells, digest_line }, null, 2) }] };
      } catch (error) {
        result = { content: [{ type: 'text', text: error instanceof Error ? error.message : String(error) }], isError: true };
      }
      return result;
    },
  );
}
