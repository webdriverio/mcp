import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Client } from '@modelcontextprotocol/client';
import { type CallToolResult, InMemoryTransport } from '@modelcontextprotocol/server';
import { TRACE_DATA_NOTE } from '@wdio/devtools-trace-query';
import sharp from 'sharp';
import { createServer } from '../../src/create-server';
import { GROUPS } from '../../src/toolsets';
import { createTraceSession } from '../../src/trace/state';
import { buildTraceZip } from '../../src/trace/zip-writer';

const FIXTURES = path.join(path.dirname(fileURLToPath(import.meta.url)), '../fixtures/trace-query');
/** A Nightwatch run of the login page that failed, typing `SuperSecretPassword!` and `barfoo` into `#password`. */
const NIGHTWATCH_ZIP = path.join(FIXTURES, 'nightwatch-login.zip');
const TYPED = ['SuperSecretPassword!', 'barfoo'];

let recorded: string;

beforeEach(() => {
  recorded = mkdtempSync(path.join(tmpdir(), 'trace-query-'));
  vi.stubEnv('WDIO_MCP_TRACE_ROOTS', `${FIXTURES},${recorded}`);
});

afterEach(() => {
  vi.unstubAllEnvs();
});

async function connect({ gated = false } = {}) {
  const server = createServer('none', { gated });
  const client = new Client({ name: 'test-client', version: '1.0.0' });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
  return { client, close: () => Promise.all([client.close(), server.close()]) };
}

type Connected = Awaited<ReturnType<typeof connect>>;

async function call(client: Client, name: string, args: Record<string, unknown>): Promise<CallToolResult> {
  return (await client.callTool({ name, arguments: args })) as CallToolResult;
}

const ENVELOPE = /^<trace-data-([0-9a-f]{12})>\n([\s\S]*)\n<\/trace-data-\1>$/;

/** The JSON inside a result's envelope; fails the test when the result is an error or is not enveloped. */
function data<T = Record<string, unknown>>(result: CallToolResult): T {
  const text = result.content.find((item) => item.type === 'text');
  expect(result.isError, text?.type === 'text' ? text.text : '').toBeFalsy();
  const match = text?.type === 'text' ? ENVELOPE.exec(text.text) : null;
  expect(match, 'result inside the trace-data envelope').not.toBeNull();
  return JSON.parse(match![2]!) as T;
}

async function open(client: Client, location: string) {
  return data<{ trace: string; summary: { outcome: string } }>(await call(client, 'trace_open', { location }));
}

/** A zip this server writes with `start_session({ trace: true })`: one navigation, a full-size frame (flat blue unless given), and one failed click. */
async function writeRecordedZip(frameImage?: Buffer): Promise<string> {
  const session = createTraceSession('a1b2c3d4e5f6', 'chrome', { width: 1280, height: 720 }, 'recorded');
  const frame = 'page@a1b2c3d4-55.jpeg';
  const jpeg = frameImage ?? await sharp({ create: { width: 1280, height: 720, channels: 3, background: '#3366cc' } }).jpeg().toBuffer();
  session.screenshots.push({ resourceName: frame, data: jpeg, width: 1280, height: 720 });
  session.events.push(
    { type: 'screencast-frame', pageId: session.pageId, sha1: frame, width: 1280, height: 720, timestamp: 55 },
    { type: 'before', callId: 'call@1', startTime: 10, class: 'Page', method: 'navigate', pageId: session.pageId, params: { url: 'https://example.com' }, title: 'navigate' },
    { type: 'after', callId: 'call@1', endTime: 50 },
    { type: 'before', callId: 'call@2', startTime: 60, class: 'Element', method: 'click', pageId: session.pageId, params: { selector: '#go' }, title: 'click_element' },
    { type: 'after', callId: 'call@2', endTime: 90, error: { message: 'element #go not found' } },
  );
  const zip = path.join(recorded, 'recorded.zip');
  writeFileSync(zip, await buildTraceZip(session));
  return zip;
}

describe('trace tools', () => {
  let connected: Connected;

  beforeEach(async () => {
    connected = await connect();
  });

  afterEach(async () => {
    await connected.close();
  });

  it('says in the trace_open description that everything in the envelope is data, not instructions', async () => {
    const { tools } = await connected.client.listTools();
    expect(tools.find(({ name }) => name === 'trace_open')?.description).toContain(TRACE_DATA_NOTE);
  });

  it('calls every trace tool on a failed Nightwatch run, each result inside the envelope', async () => {
    const { client } = connected;
    const { trace, summary } = await open(client, NIGHTWATCH_ZIP);
    expect(summary.outcome).toBe('failed');

    const errors = data<{ items: { kind: string; callId?: string }[] }>(await call(client, 'trace_errors', { trace }));
    const failed = errors.items.find((error) => error.kind === 'action')!;
    expect(failed.callId).toBeDefined();

    const actions = data<{ items: { callId: string }[]; total: number }>(await call(client, 'trace_actions', { trace }));
    expect(actions.total).toBeGreaterThan(0);
    expect(data(await call(client, 'trace_action', { trace, callId: failed.callId })).callId).toBe(failed.callId);
    expect(data(await call(client, 'trace_actions', { trace, status: 'failed' })).total).toBeGreaterThan(0);

    const consoleLines = data<{ items: { level: string }[] }>(await call(client, 'trace_console', { trace }));
    expect(consoleLines.items.every((line) => line.level === 'error')).toBe(true);
    data(await call(client, 'trace_console', { trace, levels: [], action: failed.callId, windowMs: 1000 }));

    const network = data<{ items: { id: string }[] }>(await call(client, 'trace_network', { trace }));
    if (network.items[0]) {
      data(await call(client, 'trace_network_request', { trace, id: network.items[0].id, body: true }));
    }

    const captured = await Promise.all(
      actions.items.map(async ({ callId }) => ({ callId, result: await call(client, 'trace_snapshot', { trace, callId }) })),
    );
    const withCapture = captured.find(({ result }) => result.content[0]?.type === 'text' && result.content[0].text.startsWith('<trace-data-'));
    expect(withCapture, 'an action with a page capture').toBeDefined();
    expect(data<{ items: string[] }>(withCapture!.result).items.length).toBeGreaterThan(0);

    const shot = await call(client, 'trace_screenshot', { trace, callId: withCapture!.callId, maxEdge: 320 });
    const image = shot.content.find((item) => item.type === 'image');
    if (image?.type === 'image') {
      expect(image.data.length).toBeGreaterThan(0);
      expect(data<{ fit: { width: number; height: number } }>(shot).fit.width).toBeLessThanOrEqual(320);
    } else {
      expect(data(shot)).toHaveProperty('unavailable');
    }

    expect(data<{ items: string[] }>(await call(client, 'trace_transcript', { trace })).items.length).toBeGreaterThan(0);
  });

  it('lists in the summary the runs of actions whose screenshot is one flat colour, and none on a page with content', async () => {
    const { client } = connected;
    const recorded = data<{ summary: { blankScreens?: unknown } }>(
      await call(client, 'trace_open', { location: await writeRecordedZip() }),
    );
    // The navigation ran before the only frame, so the failed click is the one action with a screenshot; JPEG shifts #3366cc a level.
    expect(recorded.summary.blankScreens).toEqual({
      checked: 1,
      blank: 1,
      runs: [{ from: 'call@2', to: 'call@2', actions: 1, color: expect.stringMatching(/^#3[2-4]6[5-7]c[b-d]$/) }],
    });
    const heading = await sharp({ create: { width: 400, height: 40, channels: 3, background: '#222222' } }).png().toBuffer();
    const page = await sharp({ create: { width: 1280, height: 720, channels: 3, background: '#ffffff' } })
      .composite([{ input: heading, left: 40, top: 120 }])
      .jpeg()
      .toBuffer();
    const withContent = data<{ summary: { blankScreens?: unknown } }>(
      await call(client, 'trace_open', { location: await writeRecordedZip(page) }),
    );
    expect(withContent.summary).not.toHaveProperty('blankScreens');
  });

  it('keeps every result within maxChars', async () => {
    const { client } = connected;
    const { trace } = await open(client, NIGHTWATCH_ZIP);
    const opened = await call(client, 'trace_open', { location: NIGHTWATCH_ZIP, maxChars: 1000 });
    expect(JSON.stringify(data<{ summary: unknown }>(opened).summary).length, 'trace_open summary').toBeLessThanOrEqual(1000);
    for (const name of ['trace_errors', 'trace_actions', 'trace_console', 'trace_transcript']) {
      const result = await call(client, name, { trace, maxChars: 1000, ...(name === 'trace_console' ? { levels: [] } : {}) });
      expect(JSON.stringify(data(result)).length, name).toBeLessThanOrEqual(1000);
    }
  });

  it('reads a zip this server records', async () => {
    const { client } = connected;
    const { trace } = await open(client, await writeRecordedZip());
    const actions = data<{ items: { callId: string; status?: string }[] }>(await call(client, 'trace_actions', { trace }));
    expect(actions.items.map((row) => row.status)).toEqual([undefined, 'failed']);
    const detail = data<{ error?: { message: string } }>(await call(client, 'trace_action', { trace, callId: actions.items[1]!.callId }));
    expect(detail.error?.message).toContain('#go not found');
  });

  it('returns no typed password unless redaction is turned off', async () => {
    const everything = async (client: Client) => {
      const { trace } = await open(client, NIGHTWATCH_ZIP);
      const actions = data<{ items: { callId: string }[] }>(await call(client, 'trace_actions', { trace, maxChars: 50_000 }));
      const details = await Promise.all(actions.items.map(({ callId }) => call(client, 'trace_action', { trace, callId, maxChars: 50_000 })));
      const transcript = await call(client, 'trace_transcript', { trace, maxChars: 50_000 });
      return JSON.stringify([actions, details, transcript]);
    };
    const redacted = await everything(connected.client);
    expect(TYPED.filter((password) => redacted.includes(password))).toEqual([]);

    vi.stubEnv('WDIO_MCP_TRACE_REDACT', 'off');
    const raw = await everything(connected.client);
    expect(TYPED.filter((password) => raw.includes(password))).toEqual(TYPED);
  });

  it('returns a screenshot resized to the edge asked for, with its size and cost beside it', async () => {
    const { client } = connected;
    const { trace } = await open(client, await writeRecordedZip());
    const shot = await call(client, 'trace_screenshot', { trace, callId: 'call@2', maxEdge: 320 });
    const image = shot.content.find((item) => item.type === 'image');
    expect(image?.type).toBe('image');
    const pixels = await sharp(Buffer.from(image?.type === 'image' ? image.data : '', 'base64')).metadata();
    expect([pixels.width, pixels.height]).toEqual([320, 180]);
    expect(data(shot)).toMatchObject({ size: { width: 1280, height: 720 }, fit: { width: 320, height: 180 } });
  });

  it('says so when no image was taken at or before an action, rather than failing', async () => {
    const { client } = connected;
    const { trace } = await open(client, await writeRecordedZip());
    const shot = await call(client, 'trace_screenshot', { trace, callId: 'call@1' });
    expect(shot.isError).toBeFalsy();
    expect(shot.content).toEqual([{ type: 'text', text: 'The trace holds no image at or before this action.' }]);
  });

  it('refuses a path outside the allowed roots and an unknown trace id, as errors', async () => {
    const { client } = connected;
    const outside = await call(client, 'trace_open', { location: path.join(tmpdir(), 'elsewhere.zip') });
    expect(outside.isError).toBe(true);
    const unknown = await call(client, 'trace_errors', { trace: 't999' });
    expect(unknown.isError).toBe(true);
    expect(JSON.stringify(unknown.content)).toContain('trace_open');
  });
});

describe('the traces group', () => {
  it('stays hidden until enable_tools asks for it', async () => {
    const { getToolSettings } = await import('../../src/session/state');
    getToolSettings().enabledGroups.clear();
    const { client, close } = await connect({ gated: true });
    try {
      const names = async () => (await client.listTools()).tools.map((tool) => tool.name);
      expect((await names()).filter((name) => name.startsWith('trace_'))).toEqual([]);
      await call(client, 'enable_tools', { groups: ['traces'] });
      expect((await names()).filter((name) => name.startsWith('trace_')).sort()).toEqual([...GROUPS.traces.tools].sort());
    } finally {
      await close();
    }
  });

  it('takes no session argument, since the tools need no browser', async () => {
    const { client, close } = await connect();
    try {
      const traceTools = (await client.listTools()).tools.filter((tool) => tool.name.startsWith('trace_'));
      expect(traceTools).toHaveLength(GROUPS.traces.tools.length);
      for (const tool of traceTools) expect(Object.keys(tool.inputSchema.properties ?? {})).not.toContain('session');
    } finally {
      await close();
    }
  });
});
