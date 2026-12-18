// Shared screen-control copy (windows-mcp over http) and its setup. Commands: install | uninstall | start | stop | status.
// Flags: --claude-json --settings --key-file --startup-dir --pid-file --port. Defaults are the user's real files.
import { dirname, join } from 'node:path';
import { install, resolvePaths, start, status, stop, uninstall } from '../src/screen/control.ts';

const [command, ...rest] = process.argv.slice(2);
const flags: Record<string, string> = {};
for (let i = 0; i < rest.length; i += 2) {
  if (!rest[i]?.startsWith('--') || rest[i + 1] === undefined) throw new Error(`Bad argument near "${rest[i] ?? ''}"`);
  flags[rest[i].slice(2)] = rest[i + 1];
}
const pluginRoot = join(dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const paths = resolvePaths(flags, pluginRoot);
const out = (v: unknown): void => void process.stdout.write(`${JSON.stringify(v)}\n`);
switch (command) {
  case 'install': out(install(paths)); break;
  case 'uninstall': out(uninstall(paths)); break;
  case 'start': out(start(paths)); break;
  case 'stop': out(stop(paths)); break;
  case 'status': out(status(paths)); break;
  default: throw new Error('Usage: screen-control.ts install|uninstall|start|stop|status [--flag value ...]');
}
