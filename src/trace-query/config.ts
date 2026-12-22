import path from 'node:path';
import type { OpenTraceOptions } from '@wdio/devtools-trace-query';

/** Characters a trace tool result may take unless the agent asks for more: about 2k tokens, so one call never floods the context. */
export const TRACE_TOOL_MAX_CHARS = 8_000;

function listOf(value: string | undefined): string[] {
  return (value ?? '').split(',').map((item) => item.trim()).filter(Boolean);
}

/**
 * Where the trace tools may read from, from the environment the caller passes:
 * `WDIO_MCP_TRACE_ROOTS` (comma-separated folders; the working directory unless set),
 * `WDIO_MCP_TRACE_HOSTS` (hosts a trace URL may be fetched from; none unless set),
 * `WDIO_MCP_TRACE_REDACT=off` (return typed passwords and credential headers),
 * and the names and texts to mask besides: `WDIO_MCP_TRACE_REDACT_HEADERS`, `_QUERY_PARAMS`, `_BODY_FIELDS`, `_TEXTS` (comma-separated).
 */
export function traceOpenOptions(env: Record<string, string | undefined>, cwd: string): OpenTraceOptions {
  const roots = listOf(env.WDIO_MCP_TRACE_ROOTS);
  return {
    allowedRoots: (roots.length ? roots : [cwd]).map((root) => path.resolve(cwd, root)),
    allowedHosts: listOf(env.WDIO_MCP_TRACE_HOSTS),
    redact: env.WDIO_MCP_TRACE_REDACT !== 'off',
    ...redactPatternsOf(env),
  };
}

function redactPatternsOf(env: Record<string, string | undefined>): Pick<OpenTraceOptions, 'redactPatterns'> {
  const patterns = {
    headers: listOf(env.WDIO_MCP_TRACE_REDACT_HEADERS),
    queryParams: listOf(env.WDIO_MCP_TRACE_REDACT_QUERY_PARAMS),
    bodyFields: listOf(env.WDIO_MCP_TRACE_REDACT_BODY_FIELDS),
    text: listOf(env.WDIO_MCP_TRACE_REDACT_TEXTS),
  };
  const named = Object.fromEntries(Object.entries(patterns).filter(([, list]) => list.length));
  return Object.keys(named).length ? { redactPatterns: named } : {};
}
