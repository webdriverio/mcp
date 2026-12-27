import type { AgentSession, RefEntry } from '@wdio/session/agent';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getState } from '../../src/session/state';
import { swipeAction } from '../../src/tools/gestures.tool';

vi.mock('../../src/session/agent', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  agentFor: vi.fn(async () => agent),
}));

const swipe = vi.fn();
const $ = vi.fn();
const getPageSource = vi.fn();
const snapshot = vi.fn();
const element = { elementId: 'el-1' };
let agent: AgentSession;

beforeEach(() => {
  swipe.mockReset().mockResolvedValue(undefined);
  $.mockReset().mockResolvedValue(element);
  getPageSource.mockReset().mockResolvedValue('<page/>');
  snapshot.mockReset().mockResolvedValue({ text: 'button "Save" [ref=e1]' });
  agent = { session: { isWeb: false }, browser: { getPageSource }, snapshot, ref: vi.fn() } as unknown as AgentSession;
  const state = getState();
  state.browsers.clear();
  state.sessionMetadata.clear();
  state.browsers.set('s1', { swipe, $, getPageSource } as unknown as WebdriverIO.Browser);
  state.currentSession = 's1';
});

describe('swipe', () => {
  it('passes direction as the finger movement and defaults percent to 0.6', async () => {
    await swipeAction({ direction: 'up' });
    await swipeAction({ direction: 'left' });
    expect(swipe).toHaveBeenNthCalledWith(1, { direction: 'up', duration: 500, percent: 0.6, scrollableElement: undefined });
    expect(swipe).toHaveBeenNthCalledWith(2, { direction: 'left', duration: 500, percent: 0.6, scrollableElement: undefined });
  });

  it('swipes inside the element resolved from a WebdriverIO selector', async () => {
    await swipeAction({ direction: 'left', selector: '~carousel' });
    expect($).toHaveBeenCalledWith('~carousel');
    expect(swipe).toHaveBeenCalledWith(expect.objectContaining({ direction: 'left', scrollableElement: element }));
  });

  it('swipes inside the selector a snapshot ref was taken with', async () => {
    vi.mocked(agent.ref).mockReturnValueOnce({ id: 'e12', candidates: ['~carousel-card'], selector: '~Carousel' } as unknown as RefEntry);
    await swipeAction({ direction: 'left', selector: 'e12' });
    expect(agent.ref).toHaveBeenCalledWith('e12');
    expect($).toHaveBeenCalledWith('~Carousel');
    expect(swipe).toHaveBeenCalledWith(expect.objectContaining({ direction: 'left', scrollableElement: element }));
  });

  it('falls back to the first candidate when the ref has no selector', async () => {
    vi.mocked(agent.ref).mockReturnValueOnce({ id: 'e12', candidates: ['~Carousel', 'id=carousel'] } as unknown as RefEntry);
    await swipeAction({ direction: 'left', selector: 'e12' });
    expect($).toHaveBeenCalledWith('~Carousel');
  });

  it('returns an error for a ref the snapshot does not hold, without touching the driver', async () => {
    const result = await swipeAction({ direction: 'up', selector: 'e12' });
    expect(result).toEqual({ isError: true, content: [{ type: 'text', text: 'Error swiping: Unknown ref e12; take a snapshot first.' }] });
    expect(swipe).not.toHaveBeenCalled();
    expect($).not.toHaveBeenCalled();
  });

  it('returns an error without swiping when the selector matches no element', async () => {
    $.mockResolvedValueOnce({});
    const result = await swipeAction({ direction: 'up', selector: '~missing' });
    expect(result).toEqual({ isError: true, content: [{ type: 'text', text: 'No element matches ~missing. Pass a ref from the snapshot, e.g. e12.' }] });
    expect(swipe).not.toHaveBeenCalled();
  });

  it('names the screen refs for a selector that matches no element', async () => {
    snapshot.mockResolvedValue({ text: '- group "Carousel" [ref=e12]\n- scrollview "Swipe-screen" [ref=e3]' });
    await swipeAction({ direction: 'up' });
    $.mockResolvedValueOnce({});
    const result = await swipeAction({ direction: 'up', selector: '~Carousel' });
    expect(result).toEqual({ isError: true, content: [{ type: 'text', text: 'No element matches ~Carousel. Pass a ref from the screen instead: group "Carousel" [ref=e12].' }] });
  });

  it('gives the generic ref hint when no screen line has the selector name', async () => {
    $.mockResolvedValueOnce({});
    const result = await swipeAction({ direction: 'up', selector: 'id=missing' });
    expect(result).toEqual({ isError: true, content: [{ type: 'text', text: 'No element matches id=missing. Pass a ref from the snapshot, e.g. e12.' }] });
  });

  it('reports the screen after the swipe, then that it is unchanged', async () => {
    const first = await swipeAction({ direction: 'up' });
    expect(first.content).toEqual([{ type: 'text', text: 'Swiped up\nScreen:\nbutton "Save" [ref=e1]' }]);
    const second = await swipeAction({ direction: 'up' });
    expect(second.content).toEqual([{ type: 'text', text: 'Swiped up\nScreen unchanged after swipe.' }]);
  });

  it('lists the changed lines when the screen changed', async () => {
    const rest = 'button "Cancel" [ref=e3]\nbutton "Help" [ref=e4]';
    snapshot.mockResolvedValueOnce({ text: `button "Save" [ref=e1]\n${rest}` });
    await swipeAction({ direction: 'up' });
    snapshot.mockResolvedValueOnce({ text: `button "Next" [ref=e2]\n${rest}` });
    const result = await swipeAction({ direction: 'up' });
    expect(result.content).toEqual([{ type: 'text', text: 'Swiped up\nChanges after swipe:\n- button "Save" [ref=e1]\n+ button "Next" [ref=e2]' }]);
  });
});
