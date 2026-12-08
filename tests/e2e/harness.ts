import { once } from 'node:events';
import type { ChildProcess } from 'node:child_process';
import { join } from 'node:path';

export const ROOT = join(import.meta.dirname, '..', '..');
export const TSX = join(ROOT, 'node_modules', '.bin', 'tsx');
export const SERVER = join(ROOT, 'src', 'server.ts');
export const BOOT_TIMEOUT_MS = 60_000;
export const POLL_MS = 50;
const KILL_TIMEOUT_MS = 5_000;

export const baseEnv = (overrides: Record<string, string>): Record<string, string> => ({
  ...Object.fromEntries(Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined && entry[0] !== 'WDIO_MCP_TOOLS')),
  ...overrides,
});

export async function stopChild(child: ChildProcess): Promise<void> {
  if (child.exitCode !== null || child.signalCode !== null) return;
  const exited = once(child, 'exit');
  child.kill('SIGTERM');
  const forceKill = setTimeout(() => child.kill('SIGKILL'), KILL_TIMEOUT_MS);
  try {
    await exited;
  } finally {
    clearTimeout(forceKill);
  }
}
