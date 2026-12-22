import { z } from 'zod';
import sharp from 'sharp';
import type { ToolCallback } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import {
  asTraceData,
  traceConsole,
  traceNetwork,
  traceNetworkRequest,
  traceScreenshot,
  traceSnapshot,
  type ConsoleQuery,
  type NetworkQuery,
  type ScreenshotImage,
  type TraceSnapshotRequest,
} from '@wdio/devtools-trace-query';
import type { ToolDefinition } from '../types/tool';
import { errorResult } from '../session/agent';
import { coerceBoolean } from '../utils/zod-helpers';
import { traceById } from '../trace-query/open-traces';
import { actionWindowSchema, budget, pagingSchema, traceIdSchema, traceResult } from '../trace-query/tool-helpers';

const READ_ONLY = { readOnlyHint: true, idempotentHint: true } as const;

const CONSOLE_LEVELS = ['trace', 'debug', 'log', 'info', 'warn', 'error'] as const;
const CONSOLE_SOURCES = ['browser', 'test', 'terminal'] as const;
const REQUEST_STATUSES = ['ok', 'redirect', 'error', 'pending', 'unknown'] as const;

export const traceConsoleToolDefinition: ToolDefinition = {
  name: 'trace_console',
  description: 'Console and test output lines from a trace, errors only unless `levels` says otherwise ([] for all). Counts per level come with every page.',
  inputSchema: {
    ...traceIdSchema,
    levels: z.array(z.enum(CONSOLE_LEVELS)).optional(),
    sources: z.array(z.enum(CONSOLE_SOURCES)).optional(),
    text: z.string().optional().describe('Substring, any case'),
    ...actionWindowSchema,
    ...pagingSchema,
  },
  annotations: { title: 'Trace Console', ...READ_ONLY },
  sessionless: true,
};

export const traceConsoleTool: ToolCallback = async ({ trace, maxChars, ...query }: { trace: string } & ConsoleQuery) => {
  try {
    return traceResult(traceConsole(traceById(trace), { ...query, maxChars: budget(maxChars) }));
  } catch (e) {
    return errorResult(e, 'trace_console');
  }
};

export const traceNetworkToolDefinition: ToolDefinition = {
  name: 'trace_network',
  description: 'Requests from a trace in time order with status and timing, no headers or bodies; filter by status kind, URL or around an action.',
  inputSchema: {
    ...traceIdSchema,
    status: z.array(z.enum(REQUEST_STATUSES)).optional(),
    url: z.string().optional().describe('Substring, any case'),
    ...actionWindowSchema,
    ...pagingSchema,
  },
  annotations: { title: 'Trace Network', ...READ_ONLY },
  sessionless: true,
};

export const traceNetworkTool: ToolCallback = async ({ trace, maxChars, ...query }: { trace: string } & NetworkQuery) => {
  try {
    return traceResult(traceNetwork(traceById(trace), { ...query, maxChars: budget(maxChars) }));
  } catch (e) {
    return errorResult(e, 'trace_network');
  }
};

export const traceNetworkRequestToolDefinition: ToolDefinition = {
  name: 'trace_network_request',
  description: 'One request from trace_network: headers, timings, and its response body when `body` is set.',
  inputSchema: {
    ...traceIdSchema,
    id: z.string().describe('Request id from trace_network'),
    body: coerceBoolean.optional(),
    maxBodyChars: z.number().int().min(1).optional(),
    maxChars: pagingSchema.maxChars,
  },
  annotations: { title: 'Trace Request', ...READ_ONLY },
  sessionless: true,
};

type RequestArgs = { trace: string; id: string; body?: boolean; maxBodyChars?: number; maxChars?: number };

export const traceNetworkRequestTool: ToolCallback = async ({ trace, id, maxChars, ...options }: RequestArgs) => {
  try {
    return traceResult(await traceNetworkRequest(traceById(trace), id, { ...options, maxChars: budget(maxChars) }));
  } catch (e) {
    return errorResult(e, 'trace_network_request');
  }
};

export const traceSnapshotToolDefinition: ToolDefinition = {
  name: 'trace_snapshot',
  description: 'The accessibility tree with locators at an action, as the page was then; scope it to a locator or to text to keep it small.',
  inputSchema: {
    ...traceIdSchema,
    callId: z.string(),
    locator: z.string().optional().describe('A node\'s locator, as written after →'),
    text: z.string().optional().describe('Text in a node\'s role or name'),
    ...pagingSchema,
  },
  annotations: { title: 'Trace Snapshot', ...READ_ONLY },
  sessionless: true,
};

export const traceSnapshotTool: ToolCallback = async ({ trace, callId, maxChars, ...scope }: { trace: string; callId: string } & TraceSnapshotRequest) => {
  try {
    const snapshot = traceSnapshot(traceById(trace), callId, { ...scope, maxChars: budget(maxChars) });
    return snapshot ? traceResult(snapshot) : { content: [{ type: 'text', text: 'The trace holds no page capture at or before this action.' }] };
  } catch (e) {
    return errorResult(e, 'trace_snapshot');
  }
};

export const traceScreenshotToolDefinition: ToolDefinition = {
  name: 'trace_screenshot',
  description: 'The screenshot at an action, as an image (about 600 tokens at the default size). Try trace_snapshot first: it is text and usually enough.',
  inputSchema: {
    ...traceIdSchema,
    callId: z.string(),
    maxEdge: z.number().int().min(64).max(1568).optional().describe('Longest side in pixels; default 1024'),
  },
  annotations: { title: 'Trace Screenshot', ...READ_ONLY },
  sessionless: true,
};

/** The image at the size the library fitted it to, in its own format. */
async function fittedImage({ bytes, mimeType, size, fit }: ScreenshotImage): Promise<Buffer> {
  if (fit.width === size.width && fit.height === size.height) return Buffer.from(bytes);
  const resized = sharp(bytes).resize(fit.width, fit.height);
  return (mimeType === 'image/png' ? resized.png() : resized.jpeg()).toBuffer();
}

type ScreenshotArgs = { trace: string; callId: string; maxEdge?: number };

export const traceScreenshotTool: ToolCallback = async ({ trace, callId, maxEdge }: ScreenshotArgs): Promise<CallToolResult> => {
  try {
    const shot = await traceScreenshot(traceById(trace), callId, { maxEdge });
    if (!shot) return { content: [{ type: 'text', text: 'The trace holds no image at or before this action.' }] };
    if ('unavailable' in shot) return traceResult(shot);
    const { bytes: _bytes, ...about } = shot;
    return {
      content: [
        { type: 'image', data: (await fittedImage(shot)).toString('base64'), mimeType: shot.mimeType },
        { type: 'text', text: asTraceData(about) },
      ],
    };
  } catch (e) {
    return errorResult(e, 'trace_screenshot');
  }
};
