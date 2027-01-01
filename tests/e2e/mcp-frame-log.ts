// Stdio tee for MCP: forwards bytes unchanged and records each JSON-RPC line to $MCP_FRAME_LOG.
// Usage: tsx mcp-frame-log.ts -- <server command> [args...]
import { spawn } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import type { Readable } from 'node:stream';
import { StringDecoder } from 'node:string_decoder';

const LOG = process.env.MCP_FRAME_LOG;
const [command, ...args] = process.argv.slice(process.argv.indexOf('--') + 1);
const child = spawn(command, args, { stdio: ['pipe', 'pipe', 'inherit'] });

function record(direction: 'c2s' | 's2c', stream: Readable) {
  const decoder = new StringDecoder('utf8');
  let pending = '';
  stream.on('data', (chunk: Buffer) => {
    const lines = (pending + decoder.write(chunk)).split('\n');
    pending = lines.pop() ?? '';
    for (const line of lines.filter((text) => text.trim())) {
      let message: unknown;
      try { message = JSON.parse(line); } catch { message = line; }
      appendFileSync(LOG, JSON.stringify({ direction, message }) + '\n');
    }
  });
}

process.stdin.pipe(child.stdin);
child.stdout.pipe(process.stdout);
record('c2s', process.stdin);
record('s2c', child.stdout);
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => child.kill(signal));
process.stdin.on('end', () => { child.kill('SIGTERM'); process.exit(0); });
child.on('exit', (code, signal) => process.exit(code ?? (signal ? 1 : 0)));
