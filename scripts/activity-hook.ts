// Plugin PreToolUse hook (async). No-op unless MM_SESSION_ID is set; node:sqlite is only loaded when it is.
// Never blocks or fails the tool: every error is swallowed and the exit code is always 0.
if (process.env.MM_SESSION_ID) {
  try {
    const chunks: Buffer[] = [];
    for await (const chunk of process.stdin) chunks.push(chunk as Buffer);
    const payload = JSON.parse(Buffer.concat(chunks).toString('utf8')) as Record<string, unknown>;
    const { recordToolCall } = await import('../src/roster/activity-log.ts');
    await recordToolCall(process.env, payload);
  } catch {
    /* ignore */
  }
}
