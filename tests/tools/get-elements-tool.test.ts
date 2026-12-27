import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AgentSession } from '@wdio/session/agent';
import { agentFor } from '../../src/session/agent';
import { refsNamed } from '../../src/session/native-observe';
import { getElementsTool } from '../../src/tools/get-elements.tool';
import { SNAPSHOT_MAX_CHARS } from '../../src/utils/snapshot-text';

vi.mock('../../src/session/agent', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  agentFor: vi.fn(),
}));

vi.mock('../../src/session/state', () => ({
  getBrowser: vi.fn(),
  getState: vi.fn(() => ({
    browsers: new Map(),
    currentSession: null,
    sessionMetadata: new Map(),
    sessionHistory: new Map(),
  })),
}));

type ToolFn = (args: Record<string, unknown>) => Promise<{
  content: { type: string; text: string }[];
  isError?: boolean
}>;
const callTool = getElementsTool as unknown as ToolFn;

const agentSnapshot = vi.fn();
const agent = { snapshot: agentSnapshot } as unknown as AgentSession;

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(agentFor).mockResolvedValue(agent);
  agentSnapshot.mockReset().mockResolvedValue({ text: '- button "Save" [ref=e1]', notes: [] });
});

describe('get_elements tool', () => {
  it('reports no session when none is active', async () => {
    vi.mocked(agentFor).mockReturnValue(undefined);
    const result = await callTool({});
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('No active session');
    expect(agentSnapshot).not.toHaveBeenCalled();
  });

  it('forwards inViewportOnly to the agent snapshot', async () => {
    await callTool({ inViewportOnly: true });
    expect(agentSnapshot).toHaveBeenCalledWith({ interactive: false, selectors: true, viewport: true });
  });

  it('covers the whole page when inViewportOnly is omitted', async () => {
    await callTool({});
    expect(agentSnapshot).toHaveBeenCalledWith({ interactive: false, selectors: true, viewport: false });
  });

  it('uses the session snapshot and appends its notes', async () => {
    agentSnapshot.mockResolvedValue({ text: '- button "Save" [ref=e1]  →  #save', notes: ['page changed'] });
    const result = await callTool({ inViewportOnly: true });
    expect(result.content).toEqual([{ type: 'text', text: '- button "Save" [ref=e1]  →  #save\npage changed' }]);
  });

  it('cuts an oversized snapshot instead of returning a summary', async () => {
    const text = 'x'.repeat(SNAPSHOT_MAX_CHARS + 1);
    agentSnapshot.mockResolvedValue({ text, notes: [] });
    const result = await callTool({});
    expect(agentSnapshot).toHaveBeenCalledWith({ interactive: false, selectors: true, viewport: false });
    expect(result.content[0].text.startsWith('xxx')).toBe(true);
    expect(result.content[0].text.length).toBeLessThanOrEqual(SNAPSHOT_MAX_CHARS);
    expect(result.content[0].text).toContain('… truncated: showing');
    expect(result.content[0].text).not.toContain('too big');
  });

  it('makes the refs it returns session refs', async () => {
    await callTool({});
    expect(refsNamed(agent, 'Save')).toEqual(['button "Save" [ref=e1]']);
  });

  it('returns isError true on failure', async () => {
    agentSnapshot.mockRejectedValue(new Error('browser disconnected'));
    const result = await callTool({});
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('browser disconnected');
  });
});
