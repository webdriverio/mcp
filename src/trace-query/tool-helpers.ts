import { z } from 'zod';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { asTraceData } from '@wdio/devtools-trace-query';
import { TRACE_TOOL_MAX_CHARS } from './config';

/** The fields every trace tool but trace_open takes. */
export const traceIdSchema = {
  trace: z.string().describe('Trace id from trace_open'),
};

export const pagingSchema = {
  cursor: z.string().optional().describe('nextCursor of the previous page'),
  maxChars: z.number().int().min(1000).optional().describe(`Result size cap; default ${TRACE_TOOL_MAX_CHARS}`),
};

export const actionWindowSchema = {
  action: z.string().optional().describe('callId to center on'),
  windowMs: z.number().int().min(0).optional().describe('ms before and after `action`'),
};

/** A query's result as the tool returns it: inside the envelope that marks it as recorded data. */
export function traceResult(result: unknown): CallToolResult {
  return { content: [{ type: 'text', text: asTraceData(result) }] };
}

/** The budget a call asked for, or the tools' default. */
export function budget(maxChars: number | undefined): number {
  return maxChars ?? TRACE_TOOL_MAX_CHARS;
}
