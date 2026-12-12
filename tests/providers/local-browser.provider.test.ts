import { describe, it, expect, vi } from 'vitest';
import { assertDisplayAvailable, localBrowserProvider, matchHeadedUserAgent } from '../../src/providers/local-browser.provider';
import { ACTION_TIMEOUT_MS } from '../../src/session/agent';

describe('assertDisplayAvailable', () => {
  it('throws for a visible Linux window without DISPLAY or WAYLAND_DISPLAY', () => {
    expect(() => assertDisplayAvailable(false, {}, 'linux')).toThrow('No display: DISPLAY and WAYLAND_DISPLAY are unset, so a visible browser cannot open. Start with headless: true, or set DISPLAY.');
  });

  it('allows a visible Linux window with X or Wayland', () => {
    expect(() => assertDisplayAvailable(false, { DISPLAY: ':0' }, 'linux')).not.toThrow();
    expect(() => assertDisplayAvailable(false, { WAYLAND_DISPLAY: 'wayland-0' }, 'linux')).not.toThrow();
  });

  it('allows headless sessions and other platforms without a display', () => {
    expect(() => assertDisplayAvailable(true, {}, 'linux')).not.toThrow();
    expect(() => assertDisplayAvailable(false, {}, 'darwin')).not.toThrow();
  });
});

describe('LocalBrowserProvider', () => {
  it('fails BiDi commands after 30s instead of the 180s default', () => {
    expect(localBrowserProvider.getConnectionConfig({})).toEqual({
      bidiResponseTimeout: 30_000,
      connectionRetryTimeout: 45_000,
      connectionRetryCount: 0,
    });
  });

  it.each(['chrome', 'edge'] as const)('buildCapabilities: headless %s hides navigator.webdriver', (browser) => {
    const caps = localBrowserProvider.buildCapabilities({ browser, headless: true });
    const key = browser === 'chrome' ? 'goog:chromeOptions' : 'ms:edgeOptions';
    expect((caps[key] as any).args).toContain('--disable-blink-features=AutomationControlled');
  });

  it.each(['chrome', 'edge'] as const)('buildCapabilities: headed %s keeps navigator.webdriver', (browser) => {
    const caps = localBrowserProvider.buildCapabilities({ browser, headless: false });
    const key = browser === 'chrome' ? 'goog:chromeOptions' : 'ms:edgeOptions';
    expect((caps[key] as any).args).not.toContain('--disable-blink-features=AutomationControlled');
  });

  it('buildCapabilities: chrome headless includes --headless=new arg', () => {
    const caps = localBrowserProvider.buildCapabilities({ browser: 'chrome', headless: true });
    const args = (caps['goog:chromeOptions'] as any)?.args ?? [];
    expect(args).toContain('--headless=new');
  });

  it('buildCapabilities: safari headless ignored (headless not supported)', () => {
    const caps = localBrowserProvider.buildCapabilities({ browser: 'safari', headless: true });
    expect(caps.browserName).toBe('safari');
    expect(caps['goog:chromeOptions']).toBeUndefined();
  });

  it('buildCapabilities: caps pageLoad at the action timeout', () => {
    const caps = localBrowserProvider.buildCapabilities({ browser: 'chrome', headless: false });
    expect(caps.timeouts).toEqual({ pageLoad: ACTION_TIMEOUT_MS });
  });

  it('buildCapabilities: keeps pageLoad when the user sets another timeout', () => {
    const caps = localBrowserProvider.buildCapabilities({ browser: 'chrome', headless: false, capabilities: { timeouts: { script: 5_000 } } });
    expect(caps.timeouts).toEqual({ pageLoad: ACTION_TIMEOUT_MS, script: 5_000 });
  });

  it('buildCapabilities: keeps a user timeouts capability', () => {
    const caps = localBrowserProvider.buildCapabilities({ browser: 'chrome', headless: false, capabilities: { timeouts: { pageLoad: 120_000 } } });
    expect(caps.timeouts).toEqual({ pageLoad: 120_000 });
  });

  it('buildCapabilities: merges user capabilities', () => {
    const caps = localBrowserProvider.buildCapabilities({
      browser: 'chrome',
      headless: false,
      capabilities: { 'goog:chromeOptions': { args: ['--custom-flag'] } },
    });
    const args = (caps['goog:chromeOptions'] as any)?.args ?? [];
    expect(args).toContain('--custom-flag');
  });

  it.each([
    ['chrome', 'goog:loggingPrefs'],
    ['edge', 'ms:loggingPrefs'],
  ] as const)('buildCapabilities: %s sets no loggingPrefs when networkLogs is none or omitted', (browser, prefKey) => {
    expect(localBrowserProvider.buildCapabilities({ browser })[prefKey]).toBeUndefined();
    expect(localBrowserProvider.buildCapabilities({ browser, networkLogs: 'none' })[prefKey]).toBeUndefined();
  });

  it.each([
    ['chrome', 'goog:loggingPrefs', 'failures'],
    ['chrome', 'goog:loggingPrefs', 'all'],
    ['edge', 'ms:loggingPrefs', 'failures'],
    ['edge', 'ms:loggingPrefs', 'all'],
  ] as const)('buildCapabilities: %s enables only performance loggingPrefs when networkLogs is %s', (browser, prefKey, networkLogs) => {
    const caps = localBrowserProvider.buildCapabilities({ browser, networkLogs });
    expect(caps[prefKey]).toEqual({ performance: 'ALL' });
  });

  it('buildCapabilities: passes user chromedriver options through unchanged and adds none by default', () => {
    expect(localBrowserProvider.buildCapabilities({ browser: 'chrome' })['wdio:chromedriverOptions']).toBeUndefined();
    const chromedriverOptions = { port: 9515, spawnOpts: { cwd: '/tmp/driver' } };
    const caps = localBrowserProvider.buildCapabilities({
      browser: 'chrome',
      capabilities: { 'wdio:chromedriverOptions': chromedriverOptions },
    });
    expect(caps['wdio:chromedriverOptions']).toEqual(chromedriverOptions);
  });

  it('getSessionType returns browser', () => {
    expect(localBrowserProvider.getSessionType({})).toBe('browser');
  });

  it('shouldAutoDetach returns false', () => {
    expect(localBrowserProvider.shouldAutoDetach({})).toBe(false);
  });

  describe('matchHeadedUserAgent', () => {
    const browserWith = (ua: unknown, isBidi = true) => ({
      isBidi,
      execute: vi.fn().mockResolvedValue(ua),
      emulationSetUserAgentOverride: vi.fn(),
    }) as unknown as WebdriverIO.Browser & { emulationSetUserAgentOverride: ReturnType<typeof vi.fn> };

    it('replaces the headless token', async () => {
      const browser = browserWith('Mozilla/5.0 HeadlessChrome/150.0.1.2 Safari/537.36');
      await matchHeadedUserAgent(browser);
      expect(browser.emulationSetUserAgentOverride).toHaveBeenCalledWith({ userAgent: 'Mozilla/5.0 Chrome/150.0.1.2 Safari/537.36' });
    });

    it('leaves a headed user agent and classic sessions alone', async () => {
      const headed = browserWith('Mozilla/5.0 Chrome/150.0.1.2 Safari/537.36');
      await matchHeadedUserAgent(headed);
      const classic = browserWith('HeadlessChrome/1', false);
      await matchHeadedUserAgent(classic);
      expect(headed.emulationSetUserAgentOverride).not.toHaveBeenCalled();
      expect(classic.emulationSetUserAgentOverride).not.toHaveBeenCalled();
    });
  });
});
