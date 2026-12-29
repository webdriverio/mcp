import { z } from 'zod';
import type { ToolCallback } from '@modelcontextprotocol/server';
import {
  ACTION_STATUS,
  openTrace,
  TRACE_DATA_NOTE,
  traceActionDetail,
  traceActions,
  traceBlankScreens,
  traceErrors,
  traceSummary,
  traceTranscript,
  type ActionQuery,
  type PageRequest,
} from '@wdio/devtools-trace-query';
import type { ToolDefinition } from '../types/tool';
import { errorResult } from '../session/agent';
import { traceOpenOptions } from '../trace-query/config';
import { keepTrace, traceById } from '../trace-query/open-traces';
import { readPixelGrid } from '../trace-query/pixel-grid';
import { budget, pagingSchema, traceIdSchema, traceResult } from '../trace-query/tool-helpers';

const READ_ONLY = { readOnlyHint: true, idempotentHint: true } as const;

export const traceOpenToolDefinition: ToolDefinition = {
  name: 'trace_open',
  description: [
    'Open a trace.zip (WebdriverIO, Selenium, Nightwatch, Python, this server\'s own, or another test tool\'s in the same format) to debug a failed run. Returns its id and a summary: outcome, first error, failed tests, and blankScreens: runs of actions whose screenshot is one flat colour, such as an app hiding its window from screenshots.',
    'location: a zip, a run\'s output folder (pick the test with uid + specFile), or an https URL such as a span\'s devtools.artifact.url.',
    'Then: trace_errors, trace_action on a failed callId, trace_console/trace_network around it, trace_snapshot for the page.',
    TRACE_DATA_NOTE,
  ].join('\n'),
  inputSchema: {
    location: z.string().describe('Zip path, output folder, or https URL'),
    uid: z.string().optional().describe('Test uid (devtools.test.uid), for a folder'),
    specFile: z.string().optional().describe('Spec file (test.suite.name)'),
    attempt: z.number().int().min(0).optional().describe('Earlier attempt; final by default'),
    sessionId: z.string().optional(),
    maxChars: z.number().int().min(1000).optional().describe('Summary size cap; default 8000'),
  },
  annotations: { title: 'Open Trace', ...READ_ONLY },
  sessionless: true,
};

type OpenArgs = { location: string; uid?: string; specFile?: string; attempt?: number; sessionId?: string; maxChars?: number };

export const traceOpenTool: ToolCallback = async ({ location, uid, specFile, attempt, sessionId, maxChars }: OpenArgs) => {
  try {
    const target = uid === undefined ? undefined : { uid, specFile, attempt, sessionId };
    const { handle, source, test } = await openTrace(location, traceOpenOptions(process.env, process.cwd()), target);
    const blankScreens = await traceBlankScreens(handle, readPixelGrid);
    const summary = traceSummary(handle, { maxChars: budget(maxChars), blankScreens });
    return traceResult({ trace: keepTrace(handle), source, ...(test ? { test } : {}), summary });
  } catch (e) {
    return errorResult(e, 'trace_open');
  }
};

export const traceErrorsToolDefinition: ToolDefinition = {
  name: 'trace_errors',
  description: 'Every error in a trace by time: failed actions and steps, console errors, failed requests, each with the callId to inspect.',
  inputSchema: { ...traceIdSchema, ...pagingSchema },
  annotations: { title: 'Trace Errors', ...READ_ONLY },
  sessionless: true,
};

export const traceErrorsTool: ToolCallback = async ({ trace, cursor, maxChars }: { trace: string } & PageRequest) => {
  try {
    return traceResult(traceErrors(traceById(trace), { cursor, maxChars: budget(maxChars) }));
  } catch (e) {
    return errorResult(e, 'trace_errors');
  }
};

export const traceActionsToolDefinition: ToolDefinition = {
  name: 'trace_actions',
  description: 'A trace\'s actions in order, a page at a time; filter by status, by a test or step callId from the summary, or by time.',
  inputSchema: {
    ...traceIdSchema,
    status: z.enum(Object.values(ACTION_STATUS) as [string, ...string[]]).optional(),
    group: z.string().optional().describe('Test or step callId'),
    fromMs: z.number().min(0).optional(),
    toMs: z.number().min(0).optional(),
    ...pagingSchema,
  },
  annotations: { title: 'Trace Actions', ...READ_ONLY },
  sessionless: true,
};

export const traceActionsTool: ToolCallback = async ({ trace, maxChars, ...query }: { trace: string } & ActionQuery) => {
  try {
    return traceResult(traceActions(traceById(trace), { ...query, maxChars: budget(maxChars) }));
  } catch (e) {
    return errorResult(e, 'trace_actions');
  }
};

export const traceActionToolDefinition: ToolDefinition = {
  name: 'trace_action',
  description: 'One action in full: args, result, error with expected and actual, and the test source around its call site.',
  inputSchema: {
    ...traceIdSchema,
    callId: z.string(),
    contextLines: z.number().int().min(0).max(20).optional().describe('Source lines each side; default 3'),
    maxChars: pagingSchema.maxChars,
  },
  annotations: { title: 'Trace Action', ...READ_ONLY },
  sessionless: true,
};

type ActionArgs = { trace: string; callId: string; contextLines?: number; maxChars?: number };

export const traceActionTool: ToolCallback = async ({ trace, callId, contextLines, maxChars }: ActionArgs) => {
  try {
    return traceResult(traceActionDetail(traceById(trace), callId, { contextLines, maxChars: budget(maxChars) }));
  } catch (e) {
    return errorResult(e, 'trace_action');
  }
};

export const traceTranscriptToolDefinition: ToolDefinition = {
  name: 'trace_transcript',
  description: 'The run\'s transcript.md, a page of lines at a time. Larger than the other tools; prefer them.',
  inputSchema: { ...traceIdSchema, ...pagingSchema },
  annotations: { title: 'Trace Transcript', ...READ_ONLY },
  sessionless: true,
};

export const traceTranscriptTool: ToolCallback = async ({ trace, cursor, maxChars }: { trace: string } & PageRequest) => {
  try {
    const page = traceTranscript(traceById(trace), { cursor, maxChars: budget(maxChars) });
    return page ? traceResult(page) : { content: [{ type: 'text', text: 'This trace carries no transcript.' }] };
  } catch (e) {
    return errorResult(e, 'trace_transcript');
  }
};
