import type { AgentSession } from '@wdio/session/agent';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { agentFor } from '../../src/session/agent';
import { getState } from '../../src/session/state';
import { dragAndDropAction } from '../../src/tools/gestures.tool';

vi.mock('../../src/session/agent', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  agentFor: vi.fn(async () => undefined),
}));

const dragAndDrop = vi.fn();

beforeEach(() => {
  dragAndDrop.mockReset();
  const state = getState();
  state.browsers.clear();
  state.sessionMetadata.clear();
  state.browsers.set('s1', { $: vi.fn(async () => ({ dragAndDrop })) } as unknown as WebdriverIO.Browser);
  state.currentSession = 's1';
});

describe('drag_and_drop', () => {
  it('leaves duration unset so WebdriverIO applies its default', async () => {
    await dragAndDropAction({ sourceSelector: '~a', targetSelector: '~b' });
    await dragAndDropAction({ sourceSelector: '~a', x: 1, y: 2 });
    for (const [, options] of dragAndDrop.mock.calls) {
      expect(options).toEqual({});
      expect('duration' in options).toBe(false);
    }
  });

  it('passes an explicit duration through', async () => {
    await dragAndDropAction({ sourceSelector: '~a', targetSelector: '~b', duration: 800 });
    expect(dragAndDrop).toHaveBeenCalledWith(expect.anything(), { duration: 800 });
  });

  it('appends the screen after the drag on a native session', async () => {
    const agent = { session: { isWeb: false }, browser: { getPageSource: vi.fn(async () => '<page/>') }, snapshot: vi.fn(async () => ({ text: 'button "Go" [ref=e2]' })) } as unknown as AgentSession;
    vi.mocked(agentFor).mockReturnValueOnce(Promise.resolve(agent));
    const result = await dragAndDropAction({ sourceSelector: '~a', targetSelector: '~b' });
    expect(result.content).toEqual([{ type: 'text', text: 'Dragged ~a to ~b\nScreen:\nbutton "Go" [ref=e2]' }]);
  });
});
