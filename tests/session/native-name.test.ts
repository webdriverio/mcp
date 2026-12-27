import { describe, expect, it, vi } from 'vitest';
import { nameOf, resolveNativeName } from '../../src/session/native-name';

function browserOf(platform: 'android' | 'ios' | 'web', matching: string[] = [], throwing: string[] = []) {
  const $$ = vi.fn(async (selector: string) => {
    if (throwing.includes(selector)) throw new Error('driver error');
    return matching.includes(selector) ? [{}] : [];
  });
  const browser = { isAndroid: platform === 'android', isIOS: platform === 'ios', $$ } as unknown as WebdriverIO.Browser;
  return { browser, $$ };
}

describe('nameOf', () => {
  it('strips the ~ and id= prefixes and surrounding quotes', () => {
    expect(nameOf('~Carousel')).toBe('Carousel');
    expect(nameOf('id=Carousel')).toBe('Carousel');
    expect(nameOf('"Display & touch"')).toBe('Display & touch');
    expect(nameOf("'Swipe-screen'")).toBe('Swipe-screen');
    expect(nameOf('Carousel')).toBe('Carousel');
  });

  it('returns undefined for refs, UiAutomator, predicate, XPath and other selectors that are not names', () => {
    for (const selector of ['e12', 'android=new UiSelector().text("x")', '-ios predicate string:name == "x"', '//button', '(//button)', 'xpath=//a', 'button=Save', '~a=b', 'id=a=b', '']) {
      expect(nameOf(selector)).toBeUndefined();
    }
  });
});

describe('resolveNativeName', () => {
  it('tries the Android candidates in order and returns the first match', async () => {
    const { browser, $$ } = browserOf('android', ['android=new UiSelector().resourceId("Carousel")']);
    expect(await resolveNativeName(browser, 'Carousel')).toBe('android=new UiSelector().resourceId("Carousel")');
    expect($$.mock.calls.map(([s]) => s)).toEqual(['~Carousel', 'android=new UiSelector().resourceId("Carousel")']);
  });

  it('reaches the text candidate last on Android', async () => {
    const { browser, $$ } = browserOf('android', ['android=new UiSelector().text("Display & touch")']);
    expect(await resolveNativeName(browser, 'Display & touch')).toBe('android=new UiSelector().text("Display & touch")');
    expect($$).toHaveBeenCalledTimes(4);
  });

  it('matches the resource-id suffix with a regex on Android', async () => {
    const { browser, $$ } = browserOf('android', ['android=new UiSelector().resourceIdMatches(".*:id/swipe\\.screen")']);
    expect(await resolveNativeName(browser, 'swipe.screen')).toBe('android=new UiSelector().resourceIdMatches(".*:id/swipe\\.screen")');
    expect($$.mock.calls.at(-1)?.[0]).toBe('android=new UiSelector().resourceIdMatches(".*:id/swipe\\.screen")');
  });

  it('tries the iOS accessibility id, then the name-or-label predicate', async () => {
    const { browser, $$ } = browserOf('ios', ['-ios predicate string:name == "Carousel" OR label == "Carousel"']);
    expect(await resolveNativeName(browser, 'Carousel')).toBe('-ios predicate string:name == "Carousel" OR label == "Carousel"');
    expect($$.mock.calls.map(([s]) => s)).toEqual(['~Carousel', '-ios predicate string:name == "Carousel" OR label == "Carousel"']);
  });

  it('escapes double quotes in the name for UiSelector and predicate literals', async () => {
    const android = browserOf('android');
    await resolveNativeName(android.browser, 'Say "hi"');
    expect(android.$$.mock.calls.map(([s]) => s)).toContain('android=new UiSelector().text("Say \\"hi\\"")');
    const ios = browserOf('ios');
    await resolveNativeName(ios.browser, 'Say "hi"');
    expect(ios.$$.mock.calls.at(-1)?.[0]).toBe('-ios predicate string:name == "Say \\"hi\\"" OR label == "Say \\"hi\\""');
  });

  it('escapes a backslash before a double quote in the iOS predicate, but only the double quote for UiSelector', async () => {
    const name = 'a\\b "c"';
    const ios = browserOf('ios');
    await resolveNativeName(ios.browser, name);
    expect(ios.$$.mock.calls.at(-1)?.[0]).toBe('-ios predicate string:name == "a\\\\b \\"c\\"" OR label == "a\\\\b \\"c\\""');
    const android = browserOf('android');
    await resolveNativeName(android.browser, name);
    expect(android.$$.mock.calls.map(([s]) => s)).toContain('android=new UiSelector().text("a\\b \\"c\\"")');
  });

  it('escapes regex metacharacters in the resource-id pattern, but not backslashes for UiSelector', async () => {
    const { browser, $$ } = browserOf('android');
    await resolveNativeName(browser, 'a.b');
    expect($$.mock.calls.map(([s]) => s)).toContain('android=new UiSelector().resourceIdMatches(".*:id/a\\.b")');
  });

  it('never looks up the original selector itself', async () => {
    const { browser, $$ } = browserOf('android', ['~Carousel']);
    expect(await resolveNativeName(browser, '~Carousel')).toBeUndefined();
    expect($$.mock.calls.map(([s]) => s)).not.toContain('~Carousel');
  });

  it('returns undefined without a lookup for refs and selector forms that are not names', async () => {
    for (const selector of ['e12', 'android=new UiSelector().text("x")', '-ios predicate string:name == "x"', '//button', '(//button)', 'xpath=//a', 'a=b']) {
      const { browser, $$ } = browserOf('android', [selector]);
      expect(await resolveNativeName(browser, selector)).toBeUndefined();
      expect($$).not.toHaveBeenCalled();
    }
  });

  it('returns undefined without a lookup on a platform that is neither Android nor iOS', async () => {
    const { browser, $$ } = browserOf('web', ['~Carousel']);
    expect(await resolveNativeName(browser, 'Carousel')).toBeUndefined();
    expect($$).not.toHaveBeenCalled();
  });

  it('treats a candidate that throws as no match and tries the next one', async () => {
    const { browser } = browserOf('android', ['android=new UiSelector().text("Carousel")'], ['~Carousel', 'android=new UiSelector().resourceId("Carousel")']);
    expect(await resolveNativeName(browser, 'Carousel')).toBe('android=new UiSelector().text("Carousel")');
  });

  it('returns undefined when every candidate throws or matches nothing', async () => {
    const { browser } = browserOf('ios', [], ['~Carousel']);
    expect(await resolveNativeName(browser, 'Carousel')).toBeUndefined();
  });
});
