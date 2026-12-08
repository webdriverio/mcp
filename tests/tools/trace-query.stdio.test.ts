// @vitest-environment node
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { type CallToolResult, ToolListChangedNotificationSchema } from '@modelcontextprotocol/sdk/types.js';
import { GROUPS } from '../../src/toolsets';
import { TRACE_TOOL_MAX_CHARS } from '../../src/trace-query/config';

// These tests start the server as its own process and talk to it over stdio
// with the SDK's client, the way any MCP client does, rather than linking the
// two in memory. The client is named neither claude-code nor anything else the
// server recognises, so they show what an agent other than Claude Code gets.

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const FIXTURES = path.join(ROOT, 'tests/fixtures/trace-query');
const SERVER = path.join(ROOT, 'src/server.ts');
const CLIENT_NAME = 'generic-agent';
const STARTUP_MS = 30_000;

/** A login run per adapter from devtools' examples smoke job, with its images shrunk to 1x1 (devtools' trace-format fixtures). */
const ADAPTER_TRACES = ['wdio-login.zip', 'selenium-login.zip', 'nightwatch-login.zip', 'python-login.zip'];

/** The transport's env replaces the parent's apart from PATH and HOME, so no WDIO_MCP_* setting leaks in from the machine. */
async function connect(env: Record<string, string> = {}): Promise<Client> {
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: ['--import', 'tsx', SERVER],
    cwd: ROOT,
    env: { WDIO_MCP_TRACE_ROOTS: FIXTURES, ...env },
    stderr: 'ignore',
  });
  const client = new Client({ name: CLIENT_NAME, version: '1.0.0' });
  await client.connect(transport);
  return client;
}

async function traceToolNames(client: Client): Promise<string[]> {
  return (await client.listTools()).tools.map((tool) => tool.name).filter((name) => name.startsWith('trace_')).sort();
}

async function call(client: Client, name: string, args: Record<string, unknown>): Promise<CallToolResult> {
  return (await client.callTool({ name, arguments: args })) as CallToolResult;
}

const ENVELOPE = /^<trace-data-([0-9a-f]{12})>\n([\s\S]*)\n<\/trace-data-\1>$/;

/** The JSON inside a result's envelope; fails the test when the result is an error, is not enveloped, or is over the default budget. */
function data<T = Record<string, unknown>>(result: CallToolResult, label: string): T {
  const text = result.content.find((item) => item.type === 'text');
  expect(result.isError, `${label}: ${text?.type === 'text' ? text.text : ''}`).toBeFalsy();
  const match = text?.type === 'text' ? ENVELOPE.exec(text.text) : null;
  expect(match, `${label}: result inside the trace-data envelope`).not.toBeNull();
  const json = match![2]!;
  expect(json.length, `${label}: within the default budget`).toBeLessThanOrEqual(TRACE_TOOL_MAX_CHARS);
  return JSON.parse(json) as T;
}

describe('trace tools over stdio, for a client that is not Claude Code', () => {
  it('hides the traces group until enable_tools, then lists it with one tools/list_changed', async () => {
    const client = await connect();
    try {
      expect(await traceToolNames(client)).toEqual([]);
      let notified = 0;
      client.setNotificationHandler(ToolListChangedNotificationSchema, () => {
        notified++;
      });
      await call(client, 'enable_tools', { groups: ['traces'] });
      expect(await traceToolNames(client)).toEqual([...GROUPS.traces.tools].sort());
      expect(notified).toBe(1);
    } finally {
      await client.close();
    }
  }, STARTUP_MS);

  it('lists the trace tools from the start with WDIO_MCP_TRACING_TOOLS=1', async () => {
    const client = await connect({ WDIO_MCP_TRACING_TOOLS: '1' });
    try {
      expect(await traceToolNames(client)).toEqual([...GROUPS.traces.tools].sort());
    } finally {
      await client.close();
    }
  }, STARTUP_MS);

  describe('every trace tool, on a trace from each adapter', () => {
    let client: Client;

    beforeAll(async () => {
      client = await connect({ WDIO_MCP_TRACING_TOOLS: '1' });
    }, STARTUP_MS);

    afterAll(async () => {
      await client?.close();
    });

    it.each(ADAPTER_TRACES)('%s', async (zip) => {
      const opened = data<{ trace: string; summary: { firstError?: { callId?: string } } }>(
        await call(client, 'trace_open', { location: path.join(FIXTURES, zip) }),
        'trace_open',
      );
      const { trace } = opened;
      data(await call(client, 'trace_errors', { trace }), 'trace_errors');
      const actions = data<{ items: { callId: string }[] }>(await call(client, 'trace_actions', { trace }), 'trace_actions');
      expect(actions.items.length).toBeGreaterThan(0);
      const callId = opened.summary.firstError?.callId ?? actions.items.at(-1)!.callId;
      expect(data<{ callId: string }>(await call(client, 'trace_action', { trace, callId }), 'trace_action').callId).toBe(callId);
      data(await call(client, 'trace_console', { trace, levels: [] }), 'trace_console');
      const network = data<{ items: { id: string | number }[] }>(await call(client, 'trace_network', { trace }), 'trace_network');
      if (network.items[0]) {
        data(await call(client, 'trace_network_request', { trace, id: String(network.items[0].id), body: true }), 'trace_network_request');
      }
      data(await call(client, 'trace_snapshot', { trace, callId }), 'trace_snapshot');
      const shot = await call(client, 'trace_screenshot', { trace, callId });
      expect(shot.isError, 'trace_screenshot').toBeFalsy();
      data(await call(client, 'trace_transcript', { trace }), 'trace_transcript');
    }, STARTUP_MS);
  });
});
