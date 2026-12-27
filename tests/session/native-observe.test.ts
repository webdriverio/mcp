import type { AgentSession } from '@wdio/session/agent';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { screenAfter } from '../../src/session/agent';
import { FIRST_SCREEN_MAX_LINES, forgetScreen, observeScreen, refsNamed, SCREEN_MAX_LINES, SCREEN_READ_TIMEOUT_MS, SETTLE_MAX_MS, SETTLE_POLL_MS } from '../../src/session/native-observe';

const getPageSource = vi.fn();
const snapshot = vi.fn();
let agent: AgentSession;

const observe = async (action = 'click') => {
  const pending = observeScreen(agent, action);
  await vi.runAllTimersAsync();
  return pending;
};

beforeEach(() => {
  vi.useFakeTimers();
  getPageSource.mockReset();
  snapshot.mockReset();
  agent = { browser: { getPageSource }, snapshot } as unknown as AgentSession;
});

afterEach(() => {
  vi.useRealTimers();
});

describe('refsNamed', () => {
  it('returns the ref lines of the last screen named like the selector, ignoring case, at most three', async () => {
    snapshot.mockResolvedValue({ text: '  - group "Carousel" [ref=e12]\n    - button "Next" [ref=e13]\n  - scrollview "Swipe-screen" [ref=e3]\n  - group "carousel" [ref=e14]\n  - group "Carousel" [ref=e15]\n  - group "Carousel" [ref=e16]' });
    await observe();
    expect(refsNamed(agent, 'Carousel')).toEqual(['group "Carousel" [ref=e12]', 'group "carousel" [ref=e14]', 'group "Carousel" [ref=e15]']);
    expect(refsNamed(agent, 'Swipe-screen')).toEqual(['scrollview "Swipe-screen" [ref=e3]']);
  });

  it('leaves out the rest of the line, which can hold a typed value', async () => {
    snapshot.mockResolvedValue({ text: '- textbox "Email" [ref=e4] value="hunter22"' });
    await observe();
    expect(refsNamed(agent, 'Email')).toEqual(['textbox "Email" [ref=e4]']);
  });

  it('matches names that contain quotes', async () => {
    snapshot.mockResolvedValue({ text: '- button "Say \\"hi\\"" [ref=e5]' });
    await observe();
    expect(refsNamed(agent, 'Say "hi"')).toEqual(['button "Say \\"hi\\"" [ref=e5]']);
  });

  it('returns nothing before a screen is observed', () => {
    expect(refsNamed(agent, 'Carousel')).toEqual([]);
  });

  it('names refs of a snapshot that forgot the baseline', () => {
    forgetScreen(agent, '- group "Carousel" [ref=e12]');
    expect(refsNamed(agent, 'Carousel')).toEqual(['group "Carousel" [ref=e12]']);
  });
});

describe('settle', () => {
  it('waits until two consecutive page sources are equal, then snapshots', async () => {
    getPageSource.mockResolvedValueOnce('a').mockResolvedValueOnce('b').mockResolvedValue('b');
    snapshot.mockResolvedValue({ text: 'button "Go" [ref=e1]' });
    await observe();
    expect(getPageSource).toHaveBeenCalledTimes(3);
    expect(snapshot).toHaveBeenCalledTimes(1);
  });

  it('polls every SETTLE_POLL_MS', async () => {
    getPageSource.mockResolvedValueOnce('a').mockResolvedValueOnce('b').mockResolvedValue('b');
    snapshot.mockResolvedValue({ text: 'x' });
    const pending = observeScreen(agent, 'click');
    await vi.advanceTimersByTimeAsync(SETTLE_POLL_MS * 2 - 1);
    expect(getPageSource).toHaveBeenCalledTimes(2);
    await vi.runAllTimersAsync();
    await pending;
    expect(getPageSource).toHaveBeenCalledTimes(3);
  });

  it('stops polling after SETTLE_MAX_MS while the source keeps changing', async () => {
    let version = 0;
    getPageSource.mockImplementation(async () => String(version++));
    snapshot.mockResolvedValue({ text: 'x' });
    await observe();
    expect(getPageSource.mock.calls.length).toBeLessThanOrEqual(SETTLE_MAX_MS / SETTLE_POLL_MS + 1);
    expect(snapshot).toHaveBeenCalledTimes(1);
  });

  it('stops polling when the page source cannot be read and still snapshots', async () => {
    getPageSource.mockRejectedValue(new Error('gone'));
    snapshot.mockResolvedValue({ text: 'x' });
    await observe();
    expect(getPageSource).toHaveBeenCalledTimes(1);
    expect(snapshot).toHaveBeenCalledTimes(1);
  });
});

describe('observeScreen', () => {
  beforeEach(() => {
    getPageSource.mockResolvedValue('same');
  });

  it('returns the whole screen, capped, when there is no earlier observation', async () => {
    const lines = Array.from({ length: FIRST_SCREEN_MAX_LINES + 5 }, (_, i) => `line ${i}`);
    snapshot.mockResolvedValue({ text: lines.join('\n') });
    expect(await observe()).toBe(['Screen:', ...lines.slice(0, FIRST_SCREEN_MAX_LINES), '… 5 more lines, call snapshot for the full tree'].join('\n'));
    expect(snapshot).toHaveBeenCalledWith({ interactive: false });
  });

  it('shows a first screen of 100 lines whole, without a marker', async () => {
    const lines = Array.from({ length: 100 }, (_, i) => `line ${i}`);
    snapshot.mockResolvedValue({ text: lines.join('\n') });
    expect(await observe()).toBe(['Screen:', ...lines].join('\n'));
  });

  it('caps the screen after a snapshot forgot the baseline at SCREEN_MAX_LINES', async () => {
    const lines = Array.from({ length: 100 }, (_, i) => `line ${i}`);
    forgetScreen(agent, 'button "Go" [ref=e1]');
    snapshot.mockResolvedValue({ text: lines.join('\n') });
    expect(await observe()).toBe(['Screen:', ...lines.slice(0, SCREEN_MAX_LINES), '… 40 more lines, call snapshot for the full tree'].join('\n'));
  });

  it('caps a full screen after an action at SCREEN_MAX_LINES', async () => {
    const lines = Array.from({ length: 100 }, (_, i) => `new ${i}`);
    snapshot.mockResolvedValueOnce({ text: 'old' }).mockResolvedValueOnce({ text: lines.join('\n') });
    await observe();
    expect(await observe()).toBe(['Screen after click:', ...lines.slice(0, SCREEN_MAX_LINES), '… 40 more lines, call snapshot for the full tree'].join('\n'));
  });

  it('drops the indentation the whole screen shares, then halves each level', async () => {
    snapshot.mockResolvedValue({ text: ['  root', '    button "A"', '      text "B"'].join('\n') });
    expect(await observe()).toBe('Screen:\nroot\n button "A"\n  text "B"');
  });

  it('says so when nothing changed', async () => {
    snapshot.mockResolvedValue({ text: 'a\nb' });
    await observe();
    expect(await observe('fill e3')).toBe('Screen unchanged after fill e3.');
  });

  it('lists removed and added lines, counting duplicates', async () => {
    snapshot.mockResolvedValueOnce({ text: 'a\na\nb\nkeep\nkeep' }).mockResolvedValueOnce({ text: 'a\nc\nkeep\nkeep' });
    await observe();
    expect(await observe()).toBe('Changes after click:\n- a\n- b\n+ c');
  });

  it('trims the indentation of changed lines', async () => {
    const keep = Array.from({ length: 10 }, (_, i) => `keep ${i}`);
    snapshot.mockResolvedValueOnce({ text: [...keep, '    old'].join('\n') }).mockResolvedValueOnce({ text: [...keep, '      new'].join('\n') });
    await observe();
    expect(await observe()).toBe('Changes after click:\n- old\n+ new');
  });

  it('reports the new screen when the changes are as many as its lines', async () => {
    snapshot.mockResolvedValueOnce({ text: 'a\nb\nc' }).mockResolvedValueOnce({ text: '  x\n  y\n  z' });
    await observe();
    expect(await observe('tap')).toBe('Screen after tap:\nx\ny\nz');
  });

  it('leaves wrapper lines out of the screen', async () => {
    snapshot.mockResolvedValue({ text: '- group\n- button "Go" [ref=e2]\n- view\n- text "Hi" [ref=e3]' });
    expect(await observe()).toBe('Screen:\n- button "Go" [ref=e2]\n- text "Hi" [ref=e3]');
  });

  it('lists wrapper lines in a change as they are', async () => {
    const heads = '- heading "A" [ref=e1]\n- heading "B" [ref=e5]\n- heading "C" [ref=e6]';
    snapshot.mockResolvedValueOnce({ text: `${heads}\n- button "Go" [ref=e2]` }).mockResolvedValueOnce({ text: `${heads}\n- button "Stop" [ref=e4]\n- group` });
    await observe();
    expect(await observe()).toBe('Changes after click:\n- - button "Go" [ref=e2]\n+ - button "Stop" [ref=e4]\n+ - group');
  });

  it('shows both lines when a bare container line replaces a selected one', async () => {
    snapshot.mockResolvedValueOnce({ text: 'keep 1\nkeep 2\nkeep 3\n- group [selected]' }).mockResolvedValueOnce({ text: 'keep 1\nkeep 2\nkeep 3\n- group' });
    await observe();
    expect(await observe()).toBe('Changes after click:\n- - group [selected]\n+ - group');
  });

  it('keeps container-like lines other than the container roles', async () => {
    snapshot.mockResolvedValue({ text: '- progressbar\n- button "Go" [ref=e2]' });
    expect(await observe()).toBe('Screen:\n- progressbar\n- button "Go" [ref=e2]');
  });

  it('lifts the children of a dropped wrapper to its level', async () => {
    snapshot.mockResolvedValue({ text: '- group\n  - button "A" [ref=e1]\n  - group\n    - text "B" [ref=e2]\n- button "C" [ref=e3]' });
    expect(await observe()).toBe('Screen:\n- button "A" [ref=e1]\n- text "B" [ref=e2]\n- button "C" [ref=e3]');
  });

  it('shows a change made only of wrapper lines instead of calling the screen unchanged', async () => {
    const heads = '- heading "A" [ref=e1]\n- heading "B" [ref=e5]\n- heading "C" [ref=e6]';
    snapshot.mockResolvedValueOnce({ text: heads }).mockResolvedValueOnce({ text: `${heads}\n- view` });
    await observe();
    expect(await observe()).toBe('Changes after click:\n+ - view');
  });

  it('caps the changed lines and names how many are left', async () => {
    const keep = Array.from({ length: 100 }, (_, i) => `keep ${i}`);
    const lines = Array.from({ length: SCREEN_MAX_LINES + 5 }, (_, i) => `new ${i}`);
    snapshot.mockResolvedValueOnce({ text: [...keep, 'old'].join('\n') }).mockResolvedValueOnce({ text: [...keep, ...lines].join('\n') });
    await observe();
    const shown = lines.map((line) => `+ ${line}`).slice(0, SCREEN_MAX_LINES - 1);
    expect(await observe()).toBe(['Changes after click:', '- old', ...shown, '… 6 more lines, call snapshot for the full tree'].join('\n'));
  });
});

describe('settling after an action', () => {
  beforeEach(() => {
    getPageSource.mockResolvedValue('same');
  });

  it('waits for the screen to change instead of reporting it unchanged', async () => {
    snapshot.mockResolvedValueOnce({ text: 'a\nb\nkeep' }).mockResolvedValueOnce({ text: 'a\nb\nkeep' }).mockResolvedValueOnce({ text: 'a\nc\nkeep' });
    await observe();
    expect(await observe('tap')).toBe('Changes after tap:\n- b\n+ c');
  });

  it('reports unchanged once the screen stays the same for SETTLE_MAX_MS', async () => {
    snapshot.mockResolvedValue({ text: 'a\nb' });
    await observe();
    expect(await observe('tap')).toBe('Screen unchanged after tap.');
    expect(snapshot.mock.calls.length).toBeGreaterThan(SETTLE_MAX_MS / SETTLE_POLL_MS);
  });
});

describe('indentation-only moves', () => {
  it('does not report a line whose depth alone changed', async () => {
    snapshot.mockResolvedValueOnce({ text: 'a\n  b\n  c\n  d' }).mockResolvedValueOnce({ text: 'a\n  b\n    c\n  e' });
    await observe();
    expect(await observe()).toBe('Changes after click:\n- d\n+ e');
  });
});

describe('forgetScreen', () => {
  it('starts the next report from the whole screen', async () => {
    getPageSource.mockResolvedValue('same');
    snapshot.mockResolvedValue({ text: 'a\nb' });
    await observe();
    forgetScreen(agent);
    expect(await observe('click')).toBe('Screen:\na\nb');
  });

  it('drops the named refs of the screen', async () => {
    getPageSource.mockResolvedValue('same');
    snapshot.mockResolvedValue({ text: '- group "Carousel" [ref=e12]' });
    await observe();
    forgetScreen(agent);
    expect(refsNamed(agent, 'Carousel')).toEqual([]);
  });
});

describe('superseded reads', () => {
  it('screenAfter reports nothing for a read that a newer read overtook', async () => {
    getPageSource.mockResolvedValue('same');
    snapshot.mockResolvedValue({ text: 'a' });
    const native = { ...agent, session: { isWeb: false } } as unknown as AgentSession;
    const older = screenAfter(native, 'click');
    const newer = observeScreen(native, 'click');
    await vi.runAllTimersAsync();
    expect(await older).toBeUndefined();
    expect(await newer).toBe('Screen:\na');
  });
});

describe('screen read timeout', () => {
  beforeEach(() => {
    getPageSource.mockResolvedValue('same');
    snapshot.mockReturnValue(new Promise(() => {}));
  });

  it('rejects when the snapshot hangs past SCREEN_READ_TIMEOUT_MS', async () => {
    const pending = observeScreen(agent, 'click');
    const rejected = expect(pending).rejects.toThrow('timed out');
    await vi.advanceTimersByTimeAsync(SCREEN_READ_TIMEOUT_MS);
    await rejected;
  });

  it('does not keep a timed-out read as the baseline when it finishes late', async () => {
    let finish!: (value: { text: string }) => void;
    snapshot.mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
    const pending = expect(observeScreen(agent, 'click')).rejects.toThrow('timed out');
    await vi.advanceTimersByTimeAsync(SCREEN_READ_TIMEOUT_MS);
    await pending;
    finish({ text: 'late' });
    await vi.advanceTimersByTimeAsync(0);
    snapshot.mockResolvedValue({ text: 'now' });
    const next = observeScreen(agent, 'click');
    await vi.advanceTimersByTimeAsync(SCREEN_READ_TIMEOUT_MS);
    expect(await next).toBe('Screen:\nnow');
  });

  it('does not snapshot a read that timed out while the page was settling', async () => {
    let settled!: (source: string) => void;
    getPageSource.mockReturnValueOnce(new Promise<string>((resolve) => { settled = resolve; }));
    const pending = expect(observeScreen(agent, 'click')).rejects.toThrow('timed out');
    await vi.advanceTimersByTimeAsync(SCREEN_READ_TIMEOUT_MS);
    await pending;
    settled('late');
    await vi.runAllTimersAsync();
    expect(snapshot).not.toHaveBeenCalled();
  });

  it('keeps a newer read\'s baseline when an older overlapping read times out', async () => {
    snapshot.mockReturnValueOnce(new Promise(() => {})).mockResolvedValue({ text: 'a' });
    const older = expect(observeScreen(agent, 'click')).rejects.toThrow('timed out');
    await vi.advanceTimersByTimeAsync(SCREEN_READ_TIMEOUT_MS / 2);
    const newer = observeScreen(agent, 'click');
    await vi.advanceTimersByTimeAsync(SCREEN_READ_TIMEOUT_MS);
    await older;
    expect(await newer).toBe('Screen:\na');
    const next = observeScreen(agent, 'click');
    await vi.runAllTimersAsync();
    expect(await next).toBe('Screen unchanged after click.');
  });

  it('screenAfter reports the hung read as Screen not read', async () => {
    const native = { ...agent, session: { isWeb: false } } as unknown as AgentSession;
    const pending = screenAfter(native, 'click');
    const resolved = expect(pending).resolves.toBe('Screen not read: timed out');
    await vi.advanceTimersByTimeAsync(SCREEN_READ_TIMEOUT_MS);
    await resolved;
  });
});
