import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ServerContext, ToolCallback } from '@modelcontextprotocol/server';
import { getState } from '../../src/session/state';
import { withRunCodeApproval } from '../../src/tools/run-code.tool';

const { agentForMock } = vi.hoisted(() => ({ agentForMock: vi.fn() }));
vi.mock('../../src/session/agent', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  agentFor: agentForMock,
}));

beforeEach(() => {
  const state = getState();
  state.browsers.clear();
  state.sessionMetadata.clear();
  state.sessionHistory.clear();
  state.browsers.set('s1', {} as WebdriverIO.Browser);
  state.currentSession = 's1';
  state.sessionMetadata.set('s1', { type: 'browser', capabilities: {}, isAttached: false });
});

describe('withRunCodeApproval cancellation', () => {
  it('does not run the tool when the client aborts while the agent session is resolved', async () => {
    let resolveAgent!: (agent: undefined) => void;
    agentForMock.mockReturnValue(new Promise<undefined>((resolve) => { resolveAgent = resolve; }));
    const controller = new AbortController();
    const tool = vi.fn(async () => ({ content: [{ type: 'text', text: 'ran' }] }));
    const gated = withRunCodeApproval('always', () => true, tool as unknown as ToolCallback) as unknown as (a: { code: string }, ctx: ServerContext) => Promise<{ isError?: boolean; content: { text: string }[] }>;
    const ctx = { mcpReq: { inputResponses: undefined, requestState: () => undefined, signal: controller.signal } } as unknown as ServerContext;
    const running = gated({ code: 'console.log(1)' }, ctx);
    controller.abort();
    resolveAgent(undefined);
    const result = await running;
    expect(tool).not.toHaveBeenCalled();
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('cancelled by the client before it ran');
  });
});
