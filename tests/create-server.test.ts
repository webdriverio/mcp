import { describe, expect, it, vi } from 'vitest';
import { Client } from '@modelcontextprotocol/client';
import { CLIENT_CAPABILITIES_META_KEY, InMemoryTransport, PROTOCOL_VERSION_META_KEY, createMcpHandler } from '@modelcontextprotocol/server';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { createServer, elicitsForm, serverInstructions } from '../src/create-server';
import { closeSession, registerSession } from '../src/session/lifecycle';
import { getState } from '../src/session/state';
import type { SessionHistory } from '../src/types/recording';
import { GROUPS } from '../src/toolsets';
import { stubBrowser } from './helpers/stub-browser';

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

describe('elicitsForm', () => {
  it.each([
    [{ elicitation: { form: {} } }, true],
    [{ elicitation: { form: {}, url: {} } }, true],
    [{ elicitation: { url: {} } }, false],
    [{ elicitation: {} }, true],
    [{}, false],
    [undefined, false],
  ])('for %j', (caps, expected) => {
    expect(elicitsForm(caps as Parameters<typeof elicitsForm>[0])).toBe(expected);
  });
});

type RunCodeReply = { resultType?: string; requestState?: string; content?: { text: string }[] };

describe('run_code on the 2026-07-28 revision without initialize', () => {
  const RUN_CODE_CALL = {
    jsonrpc: '2.0' as const,
    id: 1,
    method: 'tools/call' as const,
    params: {
      name: 'run_code',
      arguments: { code: 'console.log("picked")' },
      _meta: { [PROTOCOL_VERSION_META_KEY]: '2026-07-28', [CLIENT_CAPABILITIES_META_KEY]: { elicitation: { form: {} } } },
    },
  };
  const runCodeServer = () => createServer('none', { allowCode: true, runCodeConfirm: 'always' });

  function seedSession() {
    const state = getState();
    state.browsers.set('s1', stubBrowser());
    state.currentSession = 's1';
    state.sessionMetadata.set('s1', { type: 'browser', capabilities: {}, isAttached: false });
    state.sessionHistory.set('s1', { sessionId: 's1', type: 'browser', startedAt: new Date().toISOString(), capabilities: {}, steps: [] });
  }

  function clearSession() {
    const state = getState();
    state.browsers.clear();
    state.sessionMetadata.clear();
    state.sessionHistory.clear();
    state.currentSession = null;
  }

  it('answers input_required over stdio', async () => {
    seedSession();
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    const handle = serveStdio(runCodeServer, { transport: serverTransport });
    const reply = new Promise<unknown>((resolve) => {
      clientTransport.onmessage = (message) => {
        if ('id' in message && message.id === RUN_CODE_CALL.id) resolve(message);
      };
    });
    try {
      await clientTransport.start();
      await clientTransport.send(RUN_CODE_CALL);
      expect(JSON.stringify(await reply)).toContain('"resultType":"input_required"');
    } finally {
      await handle.close();
      clearSession();
    }
  });

  async function postRunCode(handle: ReturnType<typeof createMcpHandler>, body: unknown): Promise<RunCodeReply> {
    const response = await handle.fetch(new Request('http://localhost/mcp', {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', 'MCP-Protocol-Version': '2026-07-28', 'Mcp-Method': 'tools/call', 'Mcp-Name': 'run_code' },
      body: JSON.stringify(body),
    }));
    const text = await response.text();
    const data = text.split('\n').find((line) => line.startsWith('data: '));
    return (JSON.parse(data ? data.slice('data: '.length) : text) as { result: RunCodeReply }).result;
  }

  const answering = (requestState: string | undefined, approve: unknown) => ({
    ...RUN_CODE_CALL,
    id: 2,
    params: { ...RUN_CODE_CALL.params, requestState, inputResponses: { approve } },
  });

  it('answers input_required over HTTP, then runs the code once the client accepts', async () => {
    seedSession();
    const handle = createMcpHandler(runCodeServer);
    try {
      const prompt = await postRunCode(handle, RUN_CODE_CALL);
      expect(prompt.resultType).toBe('input_required');
      const answer = await postRunCode(handle, answering(prompt.requestState, { action: 'accept', content: { approve: true } }));
      expect(answer.content?.[0].text).toBe('picked');
    } finally {
      await handle.close();
      clearSession();
    }
  });

  it('does not run the code or record a step when the client declines over HTTP', async () => {
    seedSession();
    const handle = createMcpHandler(runCodeServer);
    try {
      const prompt = await postRunCode(handle, RUN_CODE_CALL);
      const answer = await postRunCode(handle, answering(prompt.requestState, { action: 'decline' }));
      expect(answer.content?.[0].text).toContain('The user declined to run this code');
      expect(getState().sessionHistory.get('s1')?.steps).toEqual([]);
    } finally {
      await handle.close();
      clearSession();
    }
  });
});
