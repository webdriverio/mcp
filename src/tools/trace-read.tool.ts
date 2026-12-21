import { z } from 'zod';
import type { ToolCallback } from '@modelcontextprotocol/sdk/server/mcp.js';
import {
  listTraces,
  traceCompare,
  traceSource,
  traceTimeline,
  type PageRequest,
  type TimelineQuery,
} from '@wdio/devtools-trace-query';
import type { ToolDefinition } from '../types/tool';
import { errorResult } from '../session/agent';
import { traceOpenOptions } from '../trace-query/config';
import { traceById } from '../trace-query/open-traces';
import { actionWindowSchema, budget, pagingSchema, traceIdSchema, traceResult } from '../trace-query/tool-helpers';

const READ_ONLY = { readOnlyHint: true, idempotentHint: true } as const;

export const traceListToolDefinition: ToolDefinition = {
  name: 'trace_list',
  description: [
    'The tests in a run\'s output folder, failed first, with outcome, attempts and zip: from its artifacts manifests, or from each zip\'s own rows when there are none (Python).',
    'Then trace_open with the folder and a test\'s uid + specFile, plus its sessionId when the test ran in several sessions, or with its zip.',
  ].join('\n'),
  inputSchema: {
    folder: z.string().describe('Output folder, such as test-results'),
    ...pagingSchema,
  },
  annotations: { title: 'List Traces', ...READ_ONLY },
  sessionless: true,
};

export const traceListTool: ToolCallback = async ({ folder, cursor, maxChars }: { folder: string } & PageRequest) => {
  try {
    return traceResult(await listTraces(folder, traceOpenOptions(process.env, process.cwd()), { cursor, maxChars: budget(maxChars) }));
  } catch (e) {
    return errorResult(e, 'trace_list');
  }
};

export const traceTimelineToolDefinition: ToolDefinition = {
  name: 'trace_timeline',
  description: 'Actions, console lines and requests of a trace merged in time order, in a window (fromMs/toMs) or around an action; to see what led up to a failure in one call.',
  inputSchema: {
    ...traceIdSchema,
    fromMs: z.number().min(0).optional(),
    toMs: z.number().min(0).optional(),
    ...actionWindowSchema,
    ...pagingSchema,
  },
  annotations: { title: 'Trace Timeline', ...READ_ONLY },
  sessionless: true,
};

export const traceTimelineTool: ToolCallback = async ({ trace, maxChars, ...query }: { trace: string } & TimelineQuery) => {
  try {
    return traceResult(traceTimeline(traceById(trace), { ...query, maxChars: budget(maxChars) }));
  } catch (e) {
    return errorResult(e, 'trace_timeline');
  }
};

export const traceSourceToolDefinition: ToolDefinition = {
  name: 'trace_source',
  description: 'Test source the trace captured, around an action\'s call site (callId) or a file and line, `>` on the line.',
  inputSchema: {
    ...traceIdSchema,
    callId: z.string().optional(),
    file: z.string().optional().describe('With line; a path ending is enough when only one captured file ends that way'),
    line: z.number().int().min(1).optional(),
    contextLines: z.number().int().min(0).max(50).optional().describe('Lines each side; default 3'),
    maxChars: pagingSchema.maxChars,
  },
  annotations: { title: 'Trace Source', ...READ_ONLY },
  sessionless: true,
};

type SourceArgs = { trace: string; callId?: string; file?: string; line?: number; contextLines?: number; maxChars?: number };

export const traceSourceTool: ToolCallback = async ({ trace, callId, file, line, contextLines, maxChars }: SourceArgs) => {
  try {
    if (callId === undefined && (file === undefined || line === undefined)) {
      throw new Error('Pass callId, or file with line');
    }
    const site = callId !== undefined ? { callId } : { file: file!, line: line! };
    return traceResult(traceSource(traceById(trace), { ...site, contextLines, maxChars: budget(maxChars) }));
  } catch (e) {
    return errorResult(e, 'trace_source');
  }
};

export const traceCompareToolDefinition: ToolDefinition = {
  name: 'trace_compare',
  description: [
    'Where two traces first part: a passing and a failing run, or two attempts of one test.',
    'Returns each side\'s action there with its error, the console and requests around it, and a count of what differs after.',
  ].join('\n'),
  inputSchema: {
    a: z.string().describe('Trace id, usually the passing or earlier run'),
    b: z.string().describe('Trace id, usually the failing or later run'),
    maxChars: pagingSchema.maxChars,
  },
  annotations: { title: 'Compare Traces', ...READ_ONLY },
  sessionless: true,
};

export const traceCompareTool: ToolCallback = async ({ a, b, maxChars }: { a: string; b: string; maxChars?: number }) => {
  try {
    return traceResult(traceCompare(traceById(a), traceById(b), { maxChars: budget(maxChars) }));
  } catch (e) {
    return errorResult(e, 'trace_compare');
  }
};
