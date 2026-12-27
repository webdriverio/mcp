import type { AgentSession } from '@wdio/session/agent';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { agentFor } from '../../src/session/agent';
import { forgetScreen } from '../../src/session/native-observe';
import { getState } from '../../src/session/state';
import { switchContextTool } from '../../src/tools/context.tool';

vi.mock('../../src/session/agent', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  agentFor: vi.fn(),
}));
vi.mock('../../src/session/native-observe', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  forgetScreen: vi.fn(),
}));

const switchContext = vi.fn();
const getContexts = vi.fn();
const agent = {} as AgentSession;
const call = switchContextTool as unknown as (args: Record<string, unknown>) => Promise<{ content: { text: string }[]; isError?: boolean }>;

beforeEach(() => {
  vi.clearAllMocks();
  switchContext.mockReset().mockResolvedValue(undefined);
  getContexts.mockReset().mockResolvedValue(['NATIVE_APP', 'WEBVIEW_com.example.app']);
  vi.mocked(agentFor).mockResolvedValue(agent);
  const state = getState();
  state.browsers.clear();
  state.browsers.set('s1', { switchContext, getContexts } as unknown as WebdriverIO.Browser);
  state.currentSession = 's1';
});

describe('switch_context', () => {
  it('forgets the screen baseline after switching by name', async () => {
    const result = await call({ context: 'NATIVE_APP' });
    expect(switchContext).toHaveBeenCalledWith('NATIVE_APP');
    expect(forgetScreen).toHaveBeenCalledWith(agent);
    expect(result.content[0].text).toBe('Switched to context: NATIVE_APP');
  });

  it('switches to the 1-based index and forgets the screen baseline', async () => {
    const result = await call({ context: '2' });
    expect(switchContext).toHaveBeenCalledWith('WEBVIEW_com.example.app');
    expect(forgetScreen).toHaveBeenCalledWith(agent);
    expect(result.content[0].text).toBe('Switched to context: WEBVIEW_com.example.app');
  });

  it('keeps the baseline when the switch fails', async () => {
    switchContext.mockRejectedValueOnce(new Error('no such context'));
    const result = await call({ context: 'NATIVE_APP' });
    expect(result.isError).toBe(true);
    expect(forgetScreen).not.toHaveBeenCalled();
  });

  it('switches without an agent session and forgets nothing', async () => {
    vi.mocked(agentFor).mockReturnValueOnce(undefined);
    await call({ context: 'NATIVE_APP' });
    expect(switchContext).toHaveBeenCalledWith('NATIVE_APP');
    expect(forgetScreen).not.toHaveBeenCalled();
  });
});
