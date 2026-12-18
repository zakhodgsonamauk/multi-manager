// User-level hook, registered by scripts/screen-control.ts. Argument: mcp | shell | prompt (see src/hooks/screen-gate.ts).
// Written so that nothing can make `mcp` mode exit without printing a deny: the gate is loaded inside try, and the
// fallback reason lives here. (An exit with no deny would let the call through.)
const mode = process.argv[2];
const FALLBACK = "Screen control needs the user's yes. Ask the user to type: allow screen control (or, in a Multi-Manager session, use request_screen_access).";
const denyJson = JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: FALLBACK } });
let out: string | null = mode === 'mcp' ? denyJson : null;
try {
  let raw = '';
  for await (const chunk of process.stdin) raw += String(chunk);
  // MM_SCREEN_GATE_IMPORT lets a test point at a missing file to simulate a failed import; a failed import denies (mcp) or allows (shell, prompt).
  const target = process.env.MM_SCREEN_GATE_IMPORT ?? new URL('../src/hooks/screen-gate.ts', import.meta.url).href;
  const { runGate } = (await import(target)) as typeof import('../src/hooks/screen-gate.ts');
  out = runGate(mode === 'shell' || mode === 'prompt' ? mode : 'mcp', raw, process.env);
} catch {
  // keep the default chosen above
}
if (out !== null) process.stdout.write(out);
