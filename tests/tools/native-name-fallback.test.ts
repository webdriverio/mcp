import type { AgentSession } from '@wdio/session/agent';
import { SessionError } from '@wdio/session/agent';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getState } from '../../src/session/state';
import { clickTool } from '../../src/tools/click.tool';
import { dragAndDropAction, swipeAction, tapAction, tapElementToolDefinition } from '../../src/tools/gestures.tool';
import { setValueTool } from '../../src/tools/set-value.tool';

vi.mock('../../src/session/agent', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  agentFor: vi.fn(async () => agent),
}));

vi.mock('../../src/session/native-observe', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  observeScreen: vi.fn(async () => 'Screen:\nbutton "Go" [ref=e2]'),
}));

type Result = { content: { text: string }[]; isError?: boolean };
const call = (tool: unknown, args: Record<string, unknown>) => (tool as (a: Record<string, unknown>) => Promise<Result>)(args);

const run = vi.fn();
const $ = vi.fn();
const $$ = vi.fn();
const execute = vi.fn();
const getWindowRect = vi.fn();
const getElementRect = vi.fn();
const screen = 'Screen:\nbutton "Go" [ref=e2]';
const textOf = (result: { content: unknown[] }) => (result.content[0] as { text: string }).text;
const notFound = () => new SessionError('ELEMENT_NOT_FOUND', 'No element matches "Carousel".');
const invalidCss = () => {
  const cause = Object.assign(new Error("Invalid CSS selector 'Display & touch'. Reason: 'css-selector-parser parse error'"), { name: 'invalid selector' });
  return new SessionError('INTERNAL', cause.message, { cause });
};
let agent: AgentSession;

const matchingOnly = (selector: string) => $$.mockImplementation(async (s: string) => (s === selector ? [{}] : []));

beforeEach(() => {
  run.mockReset().mockResolvedValue({ text: '' });
  $.mockReset().mockImplementation(async (selector: string) => (selector === 'Carousel' ? {} : { elementId: selector, dragAndDrop: vi.fn() }));
  $$.mockReset().mockResolvedValue([]);
  execute.mockReset().mockResolvedValue(undefined);
  getWindowRect.mockReset().mockResolvedValue({ x: 0, y: 0, width: 1000, height: 2000 });
  getElementRect.mockReset().mockResolvedValue({ x: 100, y: 500, width: 200, height: 100 });
  agent = { session: { isWeb: false }, run } as unknown as AgentSession;
  const state = getState();
  state.browsers.clear();
  state.sessionMetadata.clear();
  state.browsers.set('s1', { isAndroid: true, isIOS: false, isNativeContext: true, $, $$, execute, getWindowRect, getElementRect } as unknown as WebdriverIO.Browser);
  state.currentSession = 's1';
});

describe('tap_element long-press', () => {
  it('description tells the agent to pass duration to long-press', () => {
    expect(tapElementToolDefinition.description).toContain('pass duration to long-press');
  });

  it('runs the long-press action on a ref with the duration and reports the screen', async () => {
    const result = await tapAction({ selector: 'e4', duration: 1000 });
    expect(run).toHaveBeenCalledWith('long-press', { target: 'e4', duration: 1000 });
    expect(textOf(result)).toBe('Long-pressed e4.\n' + screen);
  });

  it('runs the tap action when no duration is given', async () => {
    await tapAction({ selector: 'e4' });
    expect(run).toHaveBeenCalledWith('tap', { target: 'e4' });
    expect(run).not.toHaveBeenCalledWith('long-press', expect.anything());
  });

  it('holds a coordinate press for the duration, and taps when no duration is given', async () => {
    const performActions = vi.fn();
    const tap = vi.fn();
    Object.assign(getState().browsers.get('s1')!, { performActions, tap });
    await tapAction({ x: 10, y: 20, duration: 1500 });
    expect(performActions).toHaveBeenCalledWith([{
      type: 'pointer',
      id: 'finger1',
      parameters: { pointerType: 'touch' },
      actions: [
        { type: 'pointerMove', duration: 0, x: 10, y: 20 },
        { type: 'pointerDown', button: 0 },
        { type: 'pause', duration: 1500 },
        { type: 'pointerUp', button: 0 },
      ],
    }]);
    expect(tap).not.toHaveBeenCalled();
    await tapAction({ x: 10, y: 20 });
    expect(tap).toHaveBeenCalledWith({ x: 10, y: 20 });
    expect(performActions).toHaveBeenCalledTimes(1);
  });
});

describe('tap_element', () => {
  it('retries the agent tap with the resolved name and prefixes the result', async () => {
    run.mockRejectedValueOnce(notFound());
    matchingOnly('~Carousel');
    const args = { selector: 'Carousel' };
    const result = await tapAction(args);
    expect(run).toHaveBeenNthCalledWith(2, 'tap', { target: '~Carousel' });
    expect(args.selector).toBe('~Carousel');
    expect(result.content).toEqual([{ type: 'text', text: `Resolved "Carousel" to ~Carousel.\nTapped Carousel.\n${screen}` }]);
  });

  it('retries an invalid CSS selector with the resolved name', async () => {
    run.mockRejectedValueOnce(invalidCss());
    matchingOnly('~Display & touch');
    const args = { selector: 'Display & touch' };
    const result = await tapAction(args);
    expect(run).toHaveBeenNthCalledWith(2, 'tap', { target: '~Display & touch' });
    expect(args.selector).toBe('~Display & touch');
    expect(textOf(result).startsWith('Resolved "Display & touch" to ~Display & touch.')).toBe(true);
  });

  it('does not retry an error that is neither a missing element nor an invalid selector', async () => {
    const cause = Object.assign(new Error('stale'), { name: 'stale element reference' });
    run.mockRejectedValueOnce(new SessionError('INTERNAL', 'stale', { cause }));
    matchingOnly('~Display & touch');
    const result = await tapAction({ selector: 'Display & touch' });
    expect(run).toHaveBeenCalledTimes(1);
    expect(result.isError).toBe(true);
  });

  it('makes one agent call and no name lookup when the selector matches', async () => {
    const args = { selector: '~Carousel' };
    const result = await tapAction(args);
    expect(run).toHaveBeenCalledTimes(1);
    expect($$).not.toHaveBeenCalled();
    expect(args).toEqual({ selector: '~Carousel' });
    expect(textOf(result)).not.toContain('Resolved');
  });

  it('returns the original error when no name matches', async () => {
    run.mockRejectedValueOnce(notFound());
    const result = await tapAction({ selector: 'Carousel' });
    expect(run).toHaveBeenCalledTimes(1);
    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain('No element matches "Carousel".');
  });
});

describe('web-only selectors on native sessions', () => {
  it('adds the native selector hint when a web-only selector fails', async () => {
    run.mockRejectedValueOnce(new Error("Locator Strategy 'partial link text' is not supported"));
    const result = await tapAction({ selector: '*=History' });
    expect(result.content.at(-1)).toEqual({ type: 'text', text: expect.stringContaining('web-only') });
  });

  it('adds no hint when the selector is not web-only', async () => {
    run.mockRejectedValueOnce(new Error('boom'));
    const result = await tapAction({ selector: 'Save' });
    expect(JSON.stringify(result)).not.toContain('web-only');
  });

  it('adds the hint when a web-only selector misses and no name resolves', async () => {
    run.mockRejectedValueOnce(notFound());
    const result = await tapAction({ selector: '=Carousel' });
    expect(JSON.stringify(result.content)).toContain('web-only');
  });

  it('omits the hint in a webview', async () => {
    (getState().browsers.get('s1') as unknown as { isNativeContext: boolean }).isNativeContext = false;
    run.mockRejectedValueOnce(notFound());
    const result = await tapAction({ selector: '=Carousel' });
    expect(JSON.stringify(result.content)).not.toContain('web-only');
  });
});

describe('redaction of the Resolved prefix', () => {
  const ENV = 'WDIO_MCP_FALLBACK_SECRET';
  const SECRET = 'hunter2-s3cret';
  it('shows a remembered fromEnv value redacted in the prefix and the result', async () => {
    process.env[ENV] = SECRET;
    await call(setValueTool, { selector: 'e1', fromEnv: ENV });
    delete process.env[ENV];
    run.mockRejectedValueOnce(notFound()).mockResolvedValueOnce({ text: '' });
    matchingOnly(`~Field ${SECRET}`);
    const result = await tapAction({ selector: `Field ${SECRET}` });
    expect(textOf(result)).toBe(`Resolved "Field process.env.${ENV}" by name.\nTapped Field process.env.${ENV}.\n${screen}`);
    expect(textOf(result)).not.toContain(SECRET);
  });
});

describe('click_element', () => {
  it('retries the agent click with the resolved name and records it', async () => {
    run.mockRejectedValueOnce(notFound());
    matchingOnly('~Carousel');
    const args = { selector: 'Carousel' };
    const result = await call(clickTool, args);
    expect(run).toHaveBeenNthCalledWith(2, 'click', { target: '~Carousel' });
    expect(args.selector).toBe('~Carousel');
    expect(textOf(result).startsWith('Resolved "Carousel" to ~Carousel.\nClicked.')).toBe(true);
  });

  it('makes one agent call and no name lookup when the selector matches', async () => {
    const args = { selector: '~Carousel' };
    await call(clickTool, args);
    expect(run).toHaveBeenCalledTimes(1);
    expect($$).not.toHaveBeenCalled();
    expect(args.selector).toBe('~Carousel');
  });
});

describe('set_value', () => {
  it('retries the agent fill with the resolved name and records it', async () => {
    run.mockRejectedValueOnce(notFound());
    matchingOnly('~Carousel');
    const args = { selector: 'Carousel', value: 'abc' };
    const result = await call(setValueTool, args);
    expect(run).toHaveBeenNthCalledWith(2, 'fill', { target: '~Carousel', text: 'abc' });
    expect(args.selector).toBe('~Carousel');
    expect(textOf(result).startsWith('Resolved "Carousel" to ~Carousel.\nFilled Carousel.')).toBe(true);
  });

  it('makes one agent call and no name lookup when the selector matches', async () => {
    const args = { selector: '~Carousel', value: 'abc' };
    await call(setValueTool, args);
    expect(run).toHaveBeenCalledTimes(1);
    expect($$).not.toHaveBeenCalled();
    expect(args.selector).toBe('~Carousel');
  });
});

describe('swipe', () => {
  it('swipes inside the resolved element and prefixes the result', async () => {
    matchingOnly('~Carousel');
    const list = { elementId: 'list-1' };
    $$.mockImplementation(async (s: string) => (s === '~Carousel' ? [{}] : [list]));
    getElementRect.mockImplementation(async (id: string) => (id === 'list-1' ? { x: 0, y: 300, width: 1000, height: 1500 } : { x: 100, y: 500, width: 200, height: 100 }));
    const args = { direction: 'left' as const, selector: 'Carousel' };
    const result = await swipeAction(args);
    expect($).toHaveBeenCalledWith('~Carousel');
    expect(execute).toHaveBeenCalledWith('mobile: swipeGesture', { elementId: 'list-1', direction: 'left', percent: 0.6 });
    expect(args.selector).toBe('~Carousel');
    expect(result.content).toEqual([{ type: 'text', text: `Resolved "Carousel" to ~Carousel.\nSwiped left\n${screen}` }]);
  });

  it('makes no name lookup when the selector matches', async () => {
    const result = await swipeAction({ direction: 'left', selector: '~Carousel' });
    expect($$).toHaveBeenCalledTimes(1);
    expect($$).toHaveBeenCalledWith('//*[@scrollable="true"]');
    expect(textOf(result)).not.toContain('Resolved');
  });
});

describe('drag_and_drop', () => {
  it('drags the resolved source element and prefixes the result', async () => {
    matchingOnly('~Carousel');
    const args = { sourceSelector: 'Carousel', targetSelector: '~b' };
    const result = await dragAndDropAction(args);
    expect($).toHaveBeenCalledWith('~Carousel');
    expect(args.sourceSelector).toBe('~Carousel');
    expect(args.targetSelector).toBe('~b');
    expect(result.content).toEqual([{ type: 'text', text: `Resolved "Carousel" to ~Carousel.\nDragged Carousel to ~b\n${screen}` }]);
  });

  it('makes no name lookup when the source matches', async () => {
    const result = await dragAndDropAction({ sourceSelector: '~Carousel', targetSelector: '~b' });
    expect($$).not.toHaveBeenCalled();
    expect(textOf(result)).not.toContain('Resolved');
  });
});

describe('redaction of gesture text', () => {
  const ENV = 'WDIO_MCP_GESTURE_SECRET';
  const remember = async (value: string) => {
    process.env[ENV] = value;
    await call(setValueTool, { selector: 'e1', fromEnv: ENV });
    delete process.env[ENV];
  };

  it('redacts a remembered value in the drag heading', async () => {
    const SECRET = 'hunter2-s3cret';
    await remember(SECRET);
    const result = await dragAndDropAction({ sourceSelector: '~Field ' + SECRET, targetSelector: '~b' });
    expect(textOf(result)).toBe('Dragged ~Field process.env.' + ENV + ' to ~b\n' + screen);
  });

  it('shows neither the raw nor the escaped form of a regex-special secret resolved by resourceIdMatches', async () => {
    const SECRET = 'pa$$word';
    await remember(SECRET);
    run.mockRejectedValueOnce(notFound()).mockResolvedValueOnce({ text: '' });
    matchingOnly('android=new UiSelector().resourceIdMatches(".*:id/pa\\$\\$word")');
    const result = await tapAction({ selector: SECRET });
    expect(textOf(result)).toBe('Resolved "process.env.' + ENV + '" by name.\nTapped process.env.' + ENV + '.\n' + screen);
    for (const form of ['pa$$word', 'pa\\$\\$word', 'resourceIdMatches']) expect(textOf(result)).not.toContain(form);
  });
});
