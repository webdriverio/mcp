import { describe, expect, it } from 'vitest';
import { mcpFindText, mcpHint, mcpHintFor, webOnlySelectorHint } from '../../src/session/hints';
import type { ToolPlatform } from '../../src/toolsets';

describe('mcpFindText', () => {
  it('drops the CLI regex advice from the no-match hint', () => {
    expect(mcpFindText('No match for "x".\nTry a shorter text or --regex; elements that only appear after a click (menus, popovers) are not on the page yet.')).toBe('No match for "x".\nTry a shorter text; elements that only appear after a click (menus, popovers) are not on the page yet.');
  });

  it('replaces the next-page and --scope advice of a long find', () => {
    expect(mcpFindText('… 37 more matching lines not shown. `snapshot({"find":"x"})` shows the next ones, or search for a longer text, or narrow it with --scope.')).toBe('… 37 more matching lines not shown: use a longer find text or scope (ref or CSS selector) to narrow it.');
  });
});

describe('webOnlySelectorHint', () => {
  it.each(['*=History', '=History', 'button*=Save'])('flags the web-only form %s', (selector) => {
    expect(webOnlySelectorHint(selector)).toContain('web-only');
  });

  it.each(['e12', '~Save', 'id=Save', 'android=new UiSelector().text("Save")', '//button'])('does not flag %s', (selector) => {
    expect(webOnlySelectorHint(selector)).toBeUndefined();
  });
});

describe('mcpHint', () => {
  it.each([
    ['snapshot', { interactive: true }, 'snapshot()'],
    ['snapshot', undefined, 'snapshot()'],
    ['snapshot', { interactive: false }, 'snapshot({"full":true})'],
    ['snapshot', { all: true }, 'snapshot({"full":true})'],
    ['snapshot', { interactive: true, scope: 'e3' }, 'snapshot({"scope":"e3"})'],
    ['snapshot', { scope: 'e3' }, 'snapshot({"scope":"e3"})'],
    ['snapshot', { interactive: false, scope: 'e3' }, 'snapshot({"full":true,"scope":"e3"})'],
    ['snapshot', { interactive: true, maxChars: 500, offset: 20, depth: 2 }, 'snapshot()'],
    ['find', { text: '<text>' }, 'snapshot({"find":"<text>"})'],
    ['frame', { target: '#pay' }, 'switch_frame({"selector":"#pay"})'],
    ['frame', { target: 'top' }, 'switch_frame()'],
    ['tabs', undefined, 'get_tabs()'],
    ['tabs', { sub: 'switch', arg: '1' }, 'switch_tab({"index":1})'],
    ['tabs', { sub: 'switch', arg: 'CDwindow-1' }, 'switch_tab({"handle":"CDwindow-1"})'],
    ['click', { target: 'aria/<name>' }, 'click_element({"selector":"aria/<name>"})'],
    ['fill', { target: 'e2', text: 'x' }, 'set_value({"selector":"e2","value":"x"})'],
    ['select', { target: 'e2', value: 'A' }, 'select_option({"selector":"e2","value":"A"})'],
    ['press', { keys: 'Enter' }, 'press_key({"keys":"Enter"})'],
    ['navigate', { url: 'https://a.test' }, 'navigate({"url":"https://a.test"})'],
    ['close', undefined, 'close_session()'],
    ['exec', undefined, 'execute_script()'],
  ])('%s %j -> %s', (command, args, expected) => {
    expect(mcpHint(command, args)).toBe(expected);
  });

  it.each<[ToolPlatform | undefined, Record<string, unknown>, string]>([
    ['browser', { target: 'chrome' }, 'start_session({"platform":"browser"})'],
    ['browser', { target: 'chrome', headed: true }, 'start_session({"platform":"browser","headless":false})'],
    ['browser', { target: 'chrome', url: 'https://a.test', headed: true }, 'start_session({"platform":"browser","navigationUrl":"https://a.test","headless":false})'],
    ['ios', { target: 'simulator' }, 'start_session({"platform":"ios"})'],
    ['electron', { url: 'https://a.test' }, 'start_session({"platform":"electron","navigationUrl":"https://a.test"})'],
    [undefined, { target: 'chrome', url: 'https://a.test', headed: true }, 'start_session({"navigationUrl":"https://a.test","headless":false})'],
    [undefined, {}, 'start_session()'],
  ])('mcpHintFor(%s) open %j -> %s', (platform, args, expected) => {
    expect(mcpHintFor(platform)('open', args)).toBe(expected);
  });

  describe('gaps', () => {
    it('keeps the bare command for actions without a tool', () => {
      expect(mcpHint('wait')).toBe('wait');
      expect(mcpHint('dialog', { sub: 'accept' })).toBe('dialog accept');
      expect(mcpHint('emulate', { sub: 'device' })).toBe('emulate device');
      expect(mcpHint('tabs', { sub: 'new' })).toBe('tabs new');
    });

    it('has no tool for the parent frame', () => {
      expect(mcpHint('frame', { target: 'parent' })).toBe('frame parent');
    });

    it('never prefixes commands with wdio session', () => {
      for (const command of ['snapshot', 'find', 'frame', 'tabs', 'click', 'wait', 'doctor', 'help']) {
        expect(mcpHint(command)).not.toContain('wdio session');
      }
    });
  });
});
