import type { AgentSession, RefEntry } from '@wdio/session/agent';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getState } from '../../src/session/state';
import { swipeAction } from '../../src/tools/gestures.tool';

vi.mock('../../src/session/agent', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  agentFor: vi.fn(async () => agent),
}));

const swipe = vi.fn();
const execute = vi.fn();
const getWindowRect = vi.fn();
const $ = vi.fn();
const $$ = vi.fn();
const getPageSource = vi.fn();
const snapshot = vi.fn();
const rects = new Map<string, { x: number; y: number; width: number; height: number }>();
const getElementRect = vi.fn(async (elementId: string) => rects.get(elementId));
const elementAt = (x: number, y: number, width: number, height: number, elementId: string) => {
  rects.set(elementId, { x, y, width, height });
  return { elementId };
};
const element = elementAt(100, 500, 200, 100, 'el-1');
let agent: AgentSession;
let browser: { isAndroid: boolean; isIOS: boolean; isNativeContext: boolean } & Record<string, unknown>;

beforeEach(() => {
  swipe.mockReset().mockResolvedValue(undefined);
  execute.mockReset().mockResolvedValue(undefined);
  getWindowRect.mockReset().mockResolvedValue({ x: 0, y: 0, width: 1000, height: 2000 });
  $.mockReset().mockResolvedValue(element);
  $$.mockReset().mockResolvedValue([]);
  getPageSource.mockReset().mockResolvedValue('<page/>');
  snapshot.mockReset().mockResolvedValue({ text: 'button "Save" [ref=e1]' });
  agent = { session: { isWeb: false }, browser: { getPageSource }, snapshot, ref: vi.fn() } as unknown as AgentSession;
  const state = getState();
  state.browsers.clear();
  state.sessionMetadata.clear();
  browser = { swipe, $, $$, getPageSource, execute, getWindowRect, getElementRect, isAndroid: false, isIOS: true, isNativeContext: true };
  state.browsers.set('s1', browser as unknown as WebdriverIO.Browser);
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

  it('swipes with browser.swipe on iOS', async () => {
    await swipeAction({ direction: 'left', percent: 0.3, selector: '~carousel' });
    expect(swipe).toHaveBeenCalledWith({ direction: 'left', duration: 500, percent: 0.3, scrollableElement: element });
    expect(execute).not.toHaveBeenCalled();
  });

  it('swipes the smallest scrollable that holds the center of the selector element with mobile: swipeGesture on Android', async () => {
    browser.isAndroid = true;
    $$.mockResolvedValueOnce([elementAt(0, 300, 1000, 1500, 'big'), elementAt(100, 400, 400, 300, 'small'), elementAt(0, 0, 100, 100, 'outside')]);
    await swipeAction({ direction: 'left', percent: 0.3, selector: '~carousel' });
    expect($$).toHaveBeenCalledWith('//*[@scrollable="true"]');
    expect(execute).toHaveBeenCalledWith('mobile: swipeGesture', { elementId: 'small', direction: 'left', percent: 0.3 });
    expect(swipe).not.toHaveBeenCalled();
  });

  it('swipes the window rect with mobile: swipeGesture on Android when no scrollable holds the selector element', async () => {
    browser.isAndroid = true;
    await swipeAction({ direction: 'left', selector: '~carousel' });
    expect(execute).toHaveBeenCalledWith('mobile: swipeGesture', { left: 100, top: 400, width: 800, height: 1200, direction: 'left', percent: 0.6 });
  });

  it('swipes the window rect with mobile: swipeGesture on Android when the scrollable lookup throws', async () => {
    browser.isAndroid = true;
    $$.mockRejectedValueOnce(new Error('xpath failed'));
    await swipeAction({ direction: 'left', selector: '~carousel' });
    expect(execute).toHaveBeenCalledWith('mobile: swipeGesture', { left: 100, top: 400, width: 800, height: 1200, direction: 'left', percent: 0.6 });
  });

  it('swipes the window rect inset from its edges with mobile: swipeGesture on Android without a selector', async () => {
    browser.isAndroid = true;
    await swipeAction({ direction: 'up' });
    expect(getWindowRect).toHaveBeenCalled();
    expect(execute).toHaveBeenCalledWith('mobile: swipeGesture', { left: 100, top: 400, width: 800, height: 1200, direction: 'up', percent: 0.6 });
    expect(swipe).not.toHaveBeenCalled();
  });

  it('keeps a full-width row as the swiped element on Android when swiped left', async () => {
    browser.isAndroid = true;
    $.mockResolvedValueOnce(elementAt(0, 800, 1000, 150, 'row'));
    $$.mockResolvedValueOnce([elementAt(0, 300, 1000, 1500, 'list')]);
    await swipeAction({ direction: 'left', selector: '~row' });
    expect(execute).toHaveBeenCalledWith('mobile: swipeGesture', { elementId: 'row', direction: 'left', percent: 0.6 });
  });

  it('swipes the container of a row too short along the swipe axis on Android', async () => {
    browser.isAndroid = true;
    $.mockResolvedValueOnce(elementAt(0, 800, 1000, 150, 'row'));
    $$.mockResolvedValueOnce([elementAt(0, 300, 1000, 1500, 'list')]);
    await swipeAction({ direction: 'up', selector: '~row' });
    expect(execute).toHaveBeenCalledWith('mobile: swipeGesture', { elementId: 'list', direction: 'up', percent: 0.6 });
  });

  it('keeps browser.swipe in an Android webview context', async () => {
    browser.isAndroid = true;
    browser.isNativeContext = false;
    swipe.mockRejectedValueOnce(new Error('The swipe command is only available for mobile platforms in the NATIVE context'));
    const result = await swipeAction({ direction: 'up' });
    expect(result.isError).toBe(true);
    expect(swipe).toHaveBeenCalled();
    expect(execute).not.toHaveBeenCalled();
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
