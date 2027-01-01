import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getState } from '../../src/session/state';
import { ACTION_TIMEOUT_MS } from '../../src/session/agent';
import { switchTabTool, switchTabToolDefinition } from '../../src/tools/tabs.tool';
import { withSessionTarget } from '../../src/session/routing';

const callTool = switchTabTool as unknown as (args: Record<string, unknown>) => Promise<{
  content: { text: string }[];
  isError?: boolean
}>;

const mockGetWindowHandles = vi.fn();
const mockGetWindowHandle = vi.fn();
const mockSwitchToWindow = vi.fn();

vi.mock('../../src/session/state', async (importOriginal) => {
  // eslint-disable-next-line @typescript-eslint/consistent-type-imports
  const actual = await importOriginal<typeof import('../../src/session/state')>();
  return {
    ...actual,
  };
});

vi.mock('webdriverio', () => ({ remote: vi.fn() }));
vi.mock('../../src/session/lifecycle', () => ({
  registerSession: vi.fn(),
  closeSession: vi.fn(),
}));
vi.mock('../../src/providers/local-browser.provider', () => ({
  localBrowserProvider: { buildCapabilities: vi.fn(() => ({})) },
}));

function setupSession(sessionId: string) {
  const state = getState();
  state.browsers.set(sessionId, {
    getWindowHandles: mockGetWindowHandles,
    getWindowHandle: mockGetWindowHandle,
    switchToWindow: mockSwitchToWindow,
  } as any);
  state.currentSession = sessionId;
  state.sessionMetadata.set(sessionId, { type: 'browser', capabilities: {}, isAttached: false });
  state.sessionHistory.set(sessionId, {
    sessionId,
    type: 'browser',
    startedAt: new Date().toISOString(),
    capabilities: {},
    steps: []
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  const state = getState();
  state.browsers.clear();
  state.sessionMetadata.clear();
  state.sessionHistory.clear();
  state.currentSession = null;
});

describe('switch_tab', () => {
  it('switches by handle', async () => {
    setupSession('s1');
    mockSwitchToWindow.mockResolvedValue(undefined);
    const result = await callTool({ handle: 'handle-1' });
    expect(mockSwitchToWindow).toHaveBeenCalledWith('handle-1');
    expect(result.content[0].text).toContain('handle-1');
  });

  it('switches by index', async () => {
    setupSession('s2');
    mockGetWindowHandles.mockResolvedValue(['h0', 'h1', 'h2']);
    mockSwitchToWindow.mockResolvedValue(undefined);
    const result = await callTool({ index: 1 });
    expect(mockSwitchToWindow).toHaveBeenCalledWith('h1');
    expect(result.isError).toBeFalsy();
  });

  it('returns error for out of range index', async () => {
    setupSession('s3');
    mockGetWindowHandles.mockResolvedValue(['h0', 'h1']);
    const result = await callTool({ index: 5 });
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('out of range');
  });

  it('fails with the action timeout when switching never answers', async () => {
    vi.useFakeTimers();
    try {
      setupSession('s5');
      mockSwitchToWindow.mockReturnValue(new Promise(() => {}));
      const pending = callTool({ handle: 'handle-1' });
      await vi.advanceTimersByTimeAsync(ACTION_TIMEOUT_MS);
      const result = await pending;
      expect(result.isError).toBe(true);
      expect(result.content[0].text).toContain('"switch_tab" did not finish within 30s');
      expect(result.content[0].text).toContain('call get_tabs');
    } finally {
      vi.useRealTimers();
    }
  });

  it('returns error when neither handle nor index provided', async () => {
    setupSession('s4');
    const result = await callTool({});
    expect(result.isError).toBe(true);
  });
});

describe('switch_tab client cancellation', () => {
  const withSignal = (signal: AbortSignal) => ({ mcpReq: { signal } });
  const callWith = (args: Record<string, unknown>, extra: unknown) => (switchTabTool as unknown as (a: unknown, e: unknown) => Promise<{ content: { text: string }[]; isError?: boolean }>)(args, extra);
  const tick = () => new Promise((r) => setTimeout(r, 0));

  it('does not switch when the client aborts after the handle lookup', async () => {
    setupSession('s7');
    const controller = new AbortController();
    mockGetWindowHandles.mockImplementationOnce(async () => {
      controller.abort();
      return ['h0', 'h1'];
    });
    const result = await callWith({ index: 1 }, withSignal(controller.signal));
    expect(mockSwitchToWindow).not.toHaveBeenCalled();
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('cancelled by the client');
  });

  it('holds the session queue until the cancelled switch returns', async () => {
    setupSession('s8');
    const controller = new AbortController();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    mockGetWindowHandles.mockImplementationOnce(async () => {
      await gate;
      return ['h0', 'h1'];
    });
    mockSwitchToWindow.mockResolvedValue(undefined);
    const routed = withSessionTarget('switch_tab', switchTabTool, false, switchTabToolDefinition.stopsOnCancel) as unknown as (a: unknown, e: unknown) => Promise<{ content: { text: string }[]; isError?: boolean }>;
    const cancelled = routed({ index: 1 }, withSignal(controller.signal));
    const queued = routed({ handle: 'h9' }, {});
    await tick();
    controller.abort();
    await tick();
    expect(mockSwitchToWindow).not.toHaveBeenCalled();
    release();
    await cancelled;
    await queued;
    expect(mockSwitchToWindow.mock.calls).toEqual([['h9']]);
  });
});
