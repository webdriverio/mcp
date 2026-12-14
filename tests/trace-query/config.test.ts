import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { traceOpenOptions } from '../../src/trace-query/config';

const CWD = path.resolve('/work/project');

describe('traceOpenOptions', () => {
  it('reads the working directory only, no host, with redaction on, when nothing is set', () => {
    expect(traceOpenOptions({}, CWD)).toEqual({ allowedRoots: [CWD], allowedHosts: [], redact: true });
  });

  it('resolves each root against the working directory', () => {
    const { allowedRoots } = traceOpenOptions({ WDIO_MCP_TRACE_ROOTS: ' test-results , /ci/traces,' }, CWD);
    expect(allowedRoots).toEqual([path.join(CWD, 'test-results'), path.resolve('/ci/traces')]);
  });

  it('reads the hosts a trace URL may come from', () => {
    expect(traceOpenOptions({ WDIO_MCP_TRACE_HOSTS: 'ci.example.com, traces.example.com' }, CWD).allowedHosts).toEqual(['ci.example.com', 'traces.example.com']);
  });

  it('turns redaction off only for off', () => {
    expect(traceOpenOptions({ WDIO_MCP_TRACE_REDACT: 'off' }, CWD).redact).toBe(false);
    expect(traceOpenOptions({ WDIO_MCP_TRACE_REDACT: 'no' }, CWD).redact).toBe(true);
  });
});
