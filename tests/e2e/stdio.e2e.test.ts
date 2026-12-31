// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest';
import { Client, type ClientOptions } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { BOOT_TIMEOUT_MS, POLL_MS, ROOT, SERVER, TSX, baseEnv } from './harness';

const CLIENT_NAMES = ['codex-mcp-client', 'some-unknown-client'];
const MODERN_PROTOCOL_VERSION = '2026-07-28';
const LEGACY_PROTOCOL_VERSION = '2025-11-25';

async function connect(clientName: string, env: Record<string, string> = {}, versionNegotiation: ClientOptions['versionNegotiation'] = { mode: 'legacy' }) {
  const transport = new StdioClientTransport({ command: TSX, args: [SERVER], cwd: ROOT, env: baseEnv(env), stderr: 'pipe' });
  let stderr = '';
  transport.stderr?.on('data', (chunk: Buffer) => { stderr += chunk.toString(); });
  const client = new Client({ name: clientName, version: '1.0.0' }, { versionNegotiation });
  try {
    await client.connect(transport);
  } catch (error) {
    await transport.close();
    throw error;
  }
  const waitForStderr = async (text: string) => {
    const deadline = Date.now() + BOOT_TIMEOUT_MS;
    while (!stderr.includes(text) && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, POLL_MS));
    return stderr;
  };
  return { client, waitForStderr };
}

async function listToolNames(client: Client): Promise<string[]> {
  const { tools } = await client.listTools();
  return tools.map((tool) => tool.name);
}

describe('stdio server, default tool visibility', () => {
  const clients: Client[] = [];

  afterEach(async () => {
    await Promise.all(clients.splice(0).map((client) => client.close()));
  });

  it('hides groups behind enable_tools, identically for each client name', async () => {
    const listings: string[][] = [];
    for (const clientName of CLIENT_NAMES) {
      const { client, waitForStderr } = await connect(clientName);
      clients.push(client);

      const log = await waitForStderr(`MCP client: ${clientName}`);
      expect(log).toContain(`MCP client: ${clientName}`);
      listings.push(await listToolNames(client));
    }

    const [first, ...rest] = listings;
    for (const names of rest) expect(names).toEqual(first);
    expect(first).toEqual(expect.arrayContaining(['enable_tools', 'select_option']));
    expect(first).not.toContain('get_cookies');
  }, BOOT_TIMEOUT_MS * 2 * CLIENT_NAMES.length);
});

describe('stdio server, WDIO_MCP_TOOLS=all', () => {
  it('lists get_cookies and no enable_tools', async () => {
    const { client } = await connect('claude-code', { WDIO_MCP_TOOLS: 'all' });
    try {
      const names = await listToolNames(client);
      expect(names).toContain('get_cookies');
      expect(names).not.toContain('enable_tools');
    } finally {
      await client.close();
    }
  }, BOOT_TIMEOUT_MS * 2);
});

describe('stdio server, WDIO_MCP_TOOLS=traces,cookies', () => {
  it('lists those groups from the start and keeps the others behind enable_tools', async () => {
    const { client, waitForStderr } = await connect('some-unknown-client', { WDIO_MCP_TOOLS: 'traces,cookies,nope' });
    try {
      const names = await listToolNames(client);
      expect(names).toEqual(expect.arrayContaining(['trace_open', 'get_cookies', 'enable_tools']));
      expect(names).not.toContain('mock');
      expect(await waitForStderr('no tool group named nope')).toContain('no tool group named nope');
    } finally {
      await client.close();
    }
  }, BOOT_TIMEOUT_MS * 2);
});

describe('stdio server, WDIO_MCP_TOOLS=gated', () => {
  const clients: Client[] = [];

  afterEach(async () => {
    await Promise.all(clients.splice(0).map((client) => client.close()));
  });

  it('hides groups behind enable_tools and announces the group on enable', async () => {
    const { client } = await connect('claude-code', { WDIO_MCP_TOOLS: 'gated' });
    clients.push(client);

    const before = await listToolNames(client);
    expect(before).toContain('enable_tools');
    expect(before).not.toContain('get_cookies');

    const changed = new Promise<void>((resolve) => {
      client.setNotificationHandler('notifications/tools/list_changed', () => resolve());
    });
    await client.callTool({ name: 'enable_tools', arguments: { groups: ['cookies'] } });
    await changed;

    expect(await listToolNames(client)).toContain('get_cookies');
  }, BOOT_TIMEOUT_MS * 2);
});

describe('stdio server, protocol era', () => {
  it('negotiates 2026-07-28 in auto mode', async () => {
    const { client } = await connect('modern-client', {}, { mode: 'auto' });
    try {
      expect(client.getNegotiatedProtocolVersion()).toBe(MODERN_PROTOCOL_VERSION);
      expect(await listToolNames(client)).toContain('enable_tools');
    } finally {
      await client.close();
    }
  }, BOOT_TIMEOUT_MS * 2);

  it('negotiates 2025-11-25 in legacy mode and lists tools', async () => {
    const { client } = await connect('legacy-client', {}, { mode: 'legacy' });
    try {
      expect(client.getNegotiatedProtocolVersion()).toBe(LEGACY_PROTOCOL_VERSION);
      expect(await listToolNames(client)).toContain('enable_tools');
    } finally {
      await client.close();
    }
  }, BOOT_TIMEOUT_MS * 2);
});
