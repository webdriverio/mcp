// @vitest-environment node
import { spawn, type ChildProcessByStdio } from 'node:child_process';
import { createServer, type AddressInfo } from 'node:net';
import type { Readable } from 'node:stream';
import { afterEach, describe, expect, it } from 'vitest';
import { Client, StreamableHTTPClientTransport, type ClientOptions } from '@modelcontextprotocol/client';
import { BOOT_TIMEOUT_MS, POLL_MS, ROOT, SERVER, TSX, baseEnv, stopChild } from './harness';

const READY_LINE = 'running on Streamable HTTP';
const MODERN_PROTOCOL_VERSION = '2026-07-28';
const LEGACY_PROTOCOL_VERSION = '2025-11-25';

const servers: ChildProcessByStdio<null, null, Readable>[] = [];

async function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = createServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address() as AddressInfo;
      probe.close(() => resolve(port));
    });
  });
}

async function startServer(env: Record<string, string>): Promise<URL> {
  const port = await freePort();
  const child = spawn(TSX, [SERVER, '--http', '--port', String(port), '--host', '127.0.0.1'], { cwd: ROOT, env: baseEnv(env), stdio: ['ignore', 'ignore', 'pipe'] });
  servers.push(child);
  let stderr = '';
  child.stderr.on('data', (chunk: Buffer) => { stderr += chunk.toString(); });
  const deadline = Date.now() + BOOT_TIMEOUT_MS;
  while (!stderr.includes(READY_LINE)) {
    if (child.exitCode !== null || child.signalCode !== null || Date.now() > deadline) {
      throw new Error(`server did not start on port ${port}:\n${stderr}`);
    }
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
  return new URL(`http://127.0.0.1:${port}/mcp`);
}

async function withClient<T>(url: URL, use: (client: Client) => Promise<T>, versionNegotiation?: ClientOptions['versionNegotiation']): Promise<T> {
  const client = new Client({ name: 'http-e2e', version: '1.0.0' }, { versionNegotiation });
  try {
    await client.connect(new StreamableHTTPClientTransport(url));
    return await use(client);
  } finally {
    await client.close().catch(() => undefined);
  }
}

async function listToolNames(url: URL): Promise<string[]> {
  return withClient(url, async (client) => (await client.listTools()).tools.map((tool) => tool.name));
}

afterEach(async () => {
  await Promise.all(servers.splice(0).map(stopChild));
});

describe('http server, default tool visibility', () => {
  it('hides get_cookies behind enable_tools', async () => {
    const names = await listToolNames(await startServer({}));

    expect(names).toContain('enable_tools');
    expect(names).not.toContain('get_cookies');
  }, BOOT_TIMEOUT_MS * 2);
});

describe('http server, WDIO_MCP_TOOLS=gated', () => {
  it('hides cookies until enable_tools, then lists them on a fresh connection', async () => {
    const url = await startServer({ WDIO_MCP_TOOLS: 'gated' });

    const before = await listToolNames(url);
    expect(before).toContain('enable_tools');
    expect(before).not.toContain('get_cookies');

    await withClient(url, (client) => client.callTool({ name: 'enable_tools', arguments: { groups: ['cookies'] } }));

    expect(await listToolNames(url)).toContain('get_cookies');
  }, BOOT_TIMEOUT_MS * 2);
});

describe('http server, protocol era', () => {
  it('negotiates 2026-07-28 in auto mode', async () => {
    const url = await startServer({});
    await withClient(url, async (client) => {
      expect(client.getNegotiatedProtocolVersion()).toBe(MODERN_PROTOCOL_VERSION);
    }, { mode: 'auto' });
  }, BOOT_TIMEOUT_MS * 2);

  it('negotiates 2025-11-25 for a legacy client and lists tools', async () => {
    const url = await startServer({});
    await withClient(url, async (client) => {
      expect(client.getNegotiatedProtocolVersion()).toBe(LEGACY_PROTOCOL_VERSION);
      expect((await client.listTools()).tools.map((tool) => tool.name)).toContain('enable_tools');
    }, { mode: 'legacy' });
  }, BOOT_TIMEOUT_MS * 2);
});
