import { describe, expect, it, vi } from 'vitest';
import { Client } from '@modelcontextprotocol/client';
import { InMemoryTransport } from '@modelcontextprotocol/server';
import { createServer, serverInstructions } from '../src/create-server';
import { closeSession, registerSession } from '../src/session/lifecycle';
import type { SessionHistory } from '../src/types/recording';
import { GROUPS } from '../src/toolsets';

const CLIENTS = ['claude-code', 'codex-mcp-client', 'cursor-vscode', 'Roo Code', 'Zed', ''];

async function connect(clientName: string, gated = false, allowCode = false) {
  const server = createServer('none', { gated, allowCode });
  const client = new Client({ name: clientName, version: '1.0.0' });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
  return { client, close: () => Promise.all([client.close(), server.close()]) };
}

async function listedTools(clientName: string, gated = false, allowCode = false): Promise<string[]> {
  const { client, close } = await connect(clientName, gated, allowCode);
  try {
    return (await client.listTools()).tools.map((tool) => tool.name);
  } finally {
    await close();
  }
}

describe('serverInstructions', () => {
  it.each([[false, false], [false, true], [true, false], [true, true]])('stays within 4096 characters (gated: %s, allowCode: %s)', (gated, allowCode) => {
    expect(serverInstructions(gated, allowCode).length).toBeLessThanOrEqual(4096);
  });

  it('lists the groups as ordinary families when not gated', () => {
    expect(serverInstructions(false, false)).toContain('Tool families:');
    expect(serverInstructions(false, false)).not.toContain('enable_tools');
  });

  it('states the hidden-group rule when gated', () => {
    expect(serverInstructions(true, false)).toContain('Tool families. The Group lines below are hidden by default; if enable_tools is listed, call it with a group name or "all":');
    expect(serverInstructions(true, false)).not.toMatch(/call enable_tools/);
  });

  it.each([false, true])('includes the WebdriverIO knowledge block (gated: %s)', (gated) => {
    const text = serverInstructions(gated, false);
    for (const token of ['WebdriverIO knowledge:', '`query_docs` has the current details', 'Vitest', 'Built in, so search the docs', 'is a standalone script', 'Services and integrations cover', 'Do not pin a WebdriverIO major']) {
      expect(text).toContain(token);
    }
  });

  it.each([[false, false], [false, true], [true, false], [true, true]])('names only tools, groups and resources that are registered (gated: %s, allowCode: %s)', async (gated, allowCode) => {
    const registered = new Set([...await listedTools('test-client', false, allowCode), 'enable_tools']);
    const referenced = [...serverInstructions(gated, allowCode).matchAll(/`([^`]+)`/g)].map((match) => match[1]);
    const unknown = referenced.filter((name) => !registered.has(name) && !(name in GROUPS) && !name.startsWith('wdio://'));
    expect(unknown).toEqual([]);
    expect(referenced.includes('run_code')).toBe(allowCode);
  });

  it.each([false, true])('maps every group and its tools (gated: %s)', (gated) => {
    for (const [group, { tools }] of Object.entries(GROUPS)) {
      expect(serverInstructions(gated, false)).toContain(`\`${group}\``);
      for (const tool of tools) expect(serverInstructions(gated, false)).toContain(`\`${tool}\``);
    }
  });

  it('is sent to the client on initialize', async () => {
    const { client, close } = await connect('cursor');
    try {
      expect(client.getInstructions()).toBe(serverInstructions(false, false));
    } finally {
      await close();
    }
  });
});

describe('tool listing', () => {
  it('lists every gated tool plus every group tool when not gated', async () => {
    const all = await listedTools('test-client');
    const gated = (await listedTools('test-client', true)).filter((name) => name !== 'enable_tools');
    expect(all).toEqual(expect.arrayContaining([...gated, ...Object.values(GROUPS).flatMap(({ tools }) => tools)]));
  });

  it.each(CLIENTS)('lists every tool, without enable_tools, for client %j', async (clientName) => {
    const names = await listedTools(clientName);
    expect(names).not.toContain('enable_tools');
    expect(names).toEqual(expect.arrayContaining(['tap_element', 'mock', 'get_cookies', 'select_option']));
    expect([...names].sort()).toEqual((await listedTools('test-client')).sort());
  });

  it('notifies a connected client when an android session shows mobile tools, and again when it closes', async () => {
    const { client, close } = await connect('test-client', true);
    const changed = vi.fn();
    client.setNotificationHandler('notifications/tools/list_changed', changed);
    const browser = { deleteSession: vi.fn().mockResolvedValue(undefined) } as unknown as WebdriverIO.Browser;
    const history: SessionHistory = { sessionId: 'a1', type: 'android', startedAt: new Date().toISOString(), capabilities: {}, steps: [] };
    const names = async () => (await client.listTools()).tools.map((tool) => tool.name);
    try {
      registerSession('a1', browser, { type: 'android', capabilities: {}, isAttached: false }, history);
      await vi.waitFor(() => expect(changed).toHaveBeenCalledTimes(1));
      expect(await names()).toContain('tap_element');

      await closeSession('a1', false, false);
      await vi.waitFor(() => expect(changed).toHaveBeenCalledTimes(2));
      expect(await names()).not.toContain('tap_element');
    } finally {
      await close();
    }
  });

  it('rejects a call to a tool hidden by the live session platform', async () => {
    const { client, close } = await connect('test-client', true);
    const browser = { deleteSession: vi.fn().mockResolvedValue(undefined) } as unknown as WebdriverIO.Browser;
    const history: SessionHistory = { sessionId: 'b1', type: 'browser', startedAt: new Date().toISOString(), capabilities: {}, steps: [] };
    try {
      registerSession('b1', browser, { type: 'browser', capabilities: {}, isAttached: false }, history);
      await expect(client.callTool({ name: 'tap_element', arguments: {} })).rejects.toMatchObject({ code: -32602, message: expect.stringContaining('Tool tap_element disabled') });
    } finally {
      await closeSession('b1', false, false);
      await close();
    }
  });

  it.each(CLIENTS)('hides groups and platform tools, and adds enable_tools, for client %j when gated', async (clientName) => {
    const names = await listedTools(clientName, true);
    expect(names).toContain('enable_tools');
    expect(names).not.toContain('get_cookies');
    expect(names).not.toContain('tap_element');
  });
});
