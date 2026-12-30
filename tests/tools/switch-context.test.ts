import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getState } from '../../src/session/state';
import { withSessionTarget } from '../../src/session/routing';
import { switchContextTool, switchContextToolDefinition } from '../../src/tools/context.tool';

const mockGetContexts = vi.fn();
const mockSwitchContext = vi.fn();

type Result = { content: { text: string }[]; isError?: boolean };
const callWith = (args: Record<string, unknown>, extra: unknown) => (switchContextTool as unknown as (a: unknown, e: unknown) => Promise<Result>)(args, extra);
const withSignal = (signal: AbortSignal) => ({ mcpReq: { signal } });
const tick = () => new Promise((r) => setTimeout(r, 0));

function setupSession(sessionId: string) {
  const state = getState();
  state.browsers.set(sessionId, { getContexts: mockGetContexts, switchContext: mockSwitchContext } as never);
  state.currentSession = sessionId;
  state.sessionMetadata.set(sessionId, { type: 'android', capabilities: {}, isAttached: false });
}

beforeEach(() => {
  vi.clearAllMocks();
  const state = getState();
  state.browsers.clear();
  state.sessionMetadata.clear();
  state.currentSession = null;
});

describe('switch_context client cancellation', () => {
  it('does not switch when the client aborts after the context list', async () => {
    setupSession('s1');
    const controller = new AbortController();
    mockGetContexts.mockImplementationOnce(async () => {
      controller.abort();
      return ['NATIVE_APP', 'WEBVIEW_a'];
    });
    const result = await callWith({ context: '2' }, withSignal(controller.signal));
    expect(mockSwitchContext).not.toHaveBeenCalled();
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('cancelled by the client');
  });

  it('holds the session queue until the cancelled switch returns', async () => {
    setupSession('s2');
    const controller = new AbortController();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    mockGetContexts.mockImplementationOnce(async () => {
      await gate;
      return ['NATIVE_APP', 'WEBVIEW_a'];
    });
    mockSwitchContext.mockResolvedValue(undefined);
    const routed = withSessionTarget('switch_context', switchContextTool, false, switchContextToolDefinition.stopsOnCancel) as unknown as (a: unknown, e: unknown) => Promise<Result>;
    const cancelled = routed({ context: '2' }, withSignal(controller.signal));
    const queued = routed({ context: 'NATIVE_APP' }, {});
    await tick();
    controller.abort();
    await tick();
    expect(mockSwitchContext).not.toHaveBeenCalled();
    release();
    await cancelled;
    await queued;
    expect(mockSwitchContext.mock.calls).toEqual([['NATIVE_APP']]);
  });
});
