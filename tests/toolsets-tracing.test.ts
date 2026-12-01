import { describe, expect, it } from 'vitest';
import { groupsOnFromStart } from '../src/toolsets';
describe('groupsOnFromStart (WDIO_MCP_TRACING_TOOLS)', () => {
  it('reads WDIO_MCP_TRACING_TOOLS', () => {
    for (const v of ['1', 'true', 'yes', 'on']) expect(groupsOnFromStart({ WDIO_MCP_TRACING_TOOLS: v })).toEqual(['traces']);
    for (const v of ['', '0', 'false', 'no', 'off', ' OFF ']) expect(groupsOnFromStart({ WDIO_MCP_TRACING_TOOLS: v })).toEqual([]);
    expect(groupsOnFromStart({})).toEqual([]);
  });
});
