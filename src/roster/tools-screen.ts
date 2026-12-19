import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import { revokeGrant } from './screen-grants.ts';
import { requestScreenAccess } from './screen-request.ts';
import { me, type ToolContext } from './tools.ts';

async function guard(fn: () => unknown): Promise<CallToolResult> {
  try {
    const value = await fn();
    return { content: [{ type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value, null, 2) }] };
  } catch (error) {
    return { content: [{ type: 'text', text: error instanceof Error ? error.message : String(error) }], isError: true };
  }
}

/** Screen control (the windows-mcp tools) only with the user's yes: ask here, revoke here. The gate itself is a hook. */
export function registerScreenTools(server: McpServer, ctx: ToolContext): void {
  const { db } = ctx;

  server.registerTool(
    'request_screen_access',
    {
      description:
        "Ask the user for screen control (mouse, keyboard, screenshots, app launch on the PC). Raises a question to the front desk. The request waits 24 hours; a clear go from the user opens it for this session only, for 2 hours. Say in `reason` what you will do on screen, and set game: true if you will start or play a game (a game start needs its own yes; never start a game without it). Until it is answered every screen-control call is refused. Returns the item id; the front desk's pane picks it up, so send no message. Check roster item #N later to see the answer.",
      inputSchema: { reason: z.string().min(1).describe('What you will do on screen'), game: z.boolean().optional().describe('True if you will start or play a game') },
    },
    (a) =>
      guard(() => {
        const r = requestScreenAccess(db, me(ctx), { reason: a.reason, game: a.game === true });
        return {
          item_id: r.item.id,
          grant_id: r.grant.id,
          nudge: null,
          nudge_skipped: 'front_desk_pane',
          note: r.existing ? 'A request of yours is already waiting; nothing new was raised.' : "The front desk's pane picks this up; no message needed. Wait for the answer before using screen control.",
        };
      }),
  );

  server.registerTool(
    'revoke_screen_access',
    {
      description: 'End a screen-control grant now. The front desk may revoke any grant; a session may only give up its own.',
      inputSchema: { grant_id: z.number().int().positive() },
    },
    (a) => guard(() => ({ grant: revokeGrant(db, a.grant_id, me(ctx), new Date()) })),
  );
}
