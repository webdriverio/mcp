import type { TraceHandle } from '@wdio/devtools-trace-query';

/** Traces kept open at once; opening another closes the one opened longest ago. */
export const MAX_OPEN_TRACES = 8;

// One store for the process: HTTP mode builds a server per request, and an id must outlive it.
const open = new Map<string, TraceHandle>();
let opened = 0;

/** Keeps a handle and returns the id the other trace tools take. */
export function keepTrace(handle: TraceHandle): string {
  const id = `t${++opened}`;
  open.set(id, handle);
  if (open.size > MAX_OPEN_TRACES) {
    open.delete(open.keys().next().value!);
  }
  return id;
}

/** The handle an id names, or an error an agent can act on. */
export function traceById(id: string): TraceHandle {
  const handle = open.get(id);
  if (!handle) {
    throw new Error(`No open trace "${id}": open it with trace_open, which returns its id (the ${MAX_OPEN_TRACES} most recent stay open)`);
  }
  return handle;
}
