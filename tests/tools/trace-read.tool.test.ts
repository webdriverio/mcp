import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { createServer } from '../../src/create-server';
import { traceOpenOptions } from '../../src/trace-query/config';

const FIXTURES = path.join(path.dirname(fileURLToPath(import.meta.url)), '../fixtures/trace-query');
const NIGHTWATCH_ZIP = path.join(FIXTURES, 'nightwatch-login.zip');
const SELENIUM_ZIP = path.join(FIXTURES, 'selenium-login.zip');

beforeEach(() => {
  vi.stubEnv('WDIO_MCP_TRACE_ROOTS', FIXTURES);
});

afterEach(() => {
  vi.unstubAllEnvs();
});

async function connect() {
  const server = createServer('none');
  const client = new Client({ name: 'test-client', version: '1.0.0' });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
  return { client, close: () => Promise.all([client.close(), server.close()]) };
}

async function call(client: Client, name: string, args: Record<string, unknown>): Promise<CallToolResult> {
  return (await client.callTool({ name, arguments: args })) as CallToolResult;
}

const ENVELOPE = /^<trace-data-([0-9a-f]{12})>\n([\s\S]*)\n<\/trace-data-\1>$/;

function data<T = Record<string, unknown>>(result: CallToolResult): T {
  const text = result.content.find((item) => item.type === 'text');
  expect(result.isError, text?.type === 'text' ? text.text : '').toBeFalsy();
  const match = text?.type === 'text' ? ENVELOPE.exec(text.text) : null;
  expect(match, 'result inside the trace-data envelope').not.toBeNull();
  return JSON.parse(match![2]!) as T;
}

async function open(client: Client, location: string): Promise<string> {
  return data<{ trace: string }>(await call(client, 'trace_open', { location })).trace;
}

async function failedCallId(client: Client, trace: string): Promise<string> {
  const errors = data<{ items: { kind: string; callId?: string }[] }>(await call(client, 'trace_errors', { trace }));
  return errors.items.find((error) => error.kind === 'action')!.callId!;
}

describe('trace_list, trace_timeline, trace_source and trace_compare', () => {
  it('lists the fixtures folder\'s tests, failed first', async () => {
    const { client, close } = await connect();
    const listed = data<{ items: { outcome: string; zip?: string }[]; total: number }>(
      await call(client, 'trace_list', { folder: FIXTURES }),
    );
    expect(listed.total).toBeGreaterThan(0);
    expect(listed.items[0]!.outcome).toBe('failed');
    expect(listed.items.every((item) => item.zip?.endsWith('.zip'))).toBe(true);
    await close();
  });

  it('merges what happened around the failed action, and shows the source at its call site', async () => {
    const { client, close } = await connect();
    const trace = await open(client, NIGHTWATCH_ZIP);
    const callId = await failedCallId(client, trace);
    const timeline = data<{ items: { kind: string; callId?: string }[] }>(
      await call(client, 'trace_timeline', { trace, action: callId, windowMs: 1000 }),
    );
    expect(timeline.items.some((entry) => entry.kind === 'action' && entry.callId === callId)).toBe(true);
    const source = data<{ source: string[] }>(await call(client, 'trace_source', { trace, callId }));
    expect(source.source.some((line) => line.startsWith('>'))).toBe(true);
    await close();
  });

  it('asks for a callId or a file with a line', async () => {
    const { client, close } = await connect();
    const trace = await open(client, NIGHTWATCH_ZIP);
    const result = await call(client, 'trace_source', { trace, file: 'login.js' });
    expect(result.isError).toBe(true);
    await close();
  });

  it('refuses a callId given with a file and line rather than pick one', async () => {
    const { client, close } = await connect();
    const trace = await open(client, NIGHTWATCH_ZIP);
    const callId = await failedCallId(client, trace);
    const result = await call(client, 'trace_source', { trace, callId, file: 'login.js', line: 1 });
    expect(result.isError).toBe(true);
    expect(JSON.stringify(result.content)).toContain('not both');
    await close();
  });

  it('finds no divergence in a trace against itself, and one between two adapters\' runs', async () => {
    const { client, close } = await connect();
    const a = await open(client, NIGHTWATCH_ZIP);
    const same = data<{ divergence?: unknown; outcome: { a: string; b: string } }>(
      await call(client, 'trace_compare', { a, b: await open(client, NIGHTWATCH_ZIP) }),
    );
    expect(same.divergence).toBeUndefined();
    const other = data<{ divergence?: unknown }>(await call(client, 'trace_compare', { a, b: await open(client, SELENIUM_ZIP), maxChars: 2000 }));
    expect(other.divergence).toBeDefined();
    await close();
  });
});

describe('redaction patterns from the environment', () => {
  it('reads each list, leaving out the ones not set', () => {
    vi.stubEnv('WDIO_MCP_TRACE_REDACT_HEADERS', 'X-Api-Key, X-Team');
    vi.stubEnv('WDIO_MCP_TRACE_REDACT_TEXTS', 'tomsmith');
    expect(traceOpenOptions(process.env, '/work').redactPatterns).toEqual({
      headers: ['X-Api-Key', 'X-Team'],
      text: ['tomsmith'],
    });
    vi.unstubAllEnvs();
    expect(traceOpenOptions({}, '/work').redactPatterns).toBeUndefined();
  });

  it('masks a named text in every result', async () => {
    const { client, close } = await connect();
    const plain = await open(client, NIGHTWATCH_ZIP);
    const unmasked = JSON.stringify(data(await call(client, 'trace_actions', { trace: plain, maxChars: 50_000 })));
    expect(unmasked).toContain('secure area');

    vi.stubEnv('WDIO_MCP_TRACE_REDACT_TEXTS', 'secure area');
    const masked = await open(client, NIGHTWATCH_ZIP);
    const text = JSON.stringify(data(await call(client, 'trace_actions', { trace: masked, maxChars: 50_000 })));
    expect(text).not.toContain('secure area');
    expect(text).toContain('••••');
    await close();
  });
});
