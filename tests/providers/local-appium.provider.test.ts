import { describe, it, expect } from 'vitest';
import { localAppiumProvider } from '../../src/providers/local-appium.provider';

describe('LocalAppiumProvider', () => {
  it('builds iOS capabilities with bundleId', () => {
    const caps = localAppiumProvider.buildCapabilities({
      platform: 'iOS',
      deviceName: 'iPhone 15',
      appPath: '/path/to/app.app',
    });
    expect(caps.platformName).toBe('iOS');
    expect(caps['appium:app']).toBe('/path/to/app.app');
  });

  it('builds Android capabilities', () => {
    const caps = localAppiumProvider.buildCapabilities({
      platform: 'Android',
      deviceName: 'Pixel 7',
      appPath: '/path/to/app.apk',
    });
    expect(caps.platformName).toBe('Android');
  });

  it('builds iOS capabilities for lowercase schema value', () => {
    const caps = localAppiumProvider.buildCapabilities({
      platform: 'ios',
      deviceName: 'iPhone 15',
      appPath: '/path/to/app.app',
    });
    expect(caps.platformName).toBe('iOS');
  });

  it('builds Android capabilities for lowercase schema value', () => {
    const caps = localAppiumProvider.buildCapabilities({
      platform: 'android',
      deviceName: 'Pixel 7',
      appPath: '/path/to/app.apk',
    });
    expect(caps.platformName).toBe('Android');
  });

  it('getSessionType returns ios for iOS', () => {
    expect(localAppiumProvider.getSessionType({ platform: 'iOS' })).toBe('ios');
  });

  it('shouldAutoDetach true when noReset', () => {
    expect(localAppiumProvider.shouldAutoDetach({ noReset: true })).toBe(true);
  });

  it('shouldAutoDetach true when no appPath', () => {
    expect(localAppiumProvider.shouldAutoDetach({})).toBe(true);
  });

  it('shouldAutoDetach false when appPath provided', () => {
    expect(localAppiumProvider.shouldAutoDetach({ appPath: '/app.apk' })).toBe(false);
  });

  it('shouldAutoDetach false when app comes from capabilities', () => {
    expect(localAppiumProvider.shouldAutoDetach({ capabilities: { 'appium:app': 'x' } })).toBe(false);
  });

  it('sets browserName and omits app capabilities for Android mobile browser', () => {
    const caps = localAppiumProvider.buildCapabilities({
      platform: 'android',
      deviceName: 'Pixel 7',
      browser: 'chrome',
      appPath: '/path/to/app.apk',
      appWaitActivity: '.MainActivity',
    });
    expect(caps.platformName).toBe('Android');
    expect(caps.browserName).toBe('chrome');
    expect(caps['appium:app']).toBeUndefined();
    expect(caps['appium:appWaitActivity']).toBeUndefined();
  });

  it('sets browserName and omits appPath for iOS mobile browser', () => {
    const caps = localAppiumProvider.buildCapabilities({
      platform: 'ios',
      deviceName: 'iPhone 15',
      browser: 'safari',
      appPath: '/path/to/app.app',
    });
    expect(caps.platformName).toBe('iOS');
    expect(caps.browserName).toBe('safari');
    expect(caps['appium:app']).toBeUndefined();
  });

  it('allows user capabilities to override browserName', () => {
    const caps = localAppiumProvider.buildCapabilities({
      platform: 'android',
      deviceName: 'Pixel 7',
      browser: 'chrome',
      capabilities: { browserName: 'Chrome' },
    });
    expect(caps.browserName).toBe('Chrome');
  });

  it('shouldAutoDetach false for mobile browser sessions unless noReset is set', () => {
    expect(localAppiumProvider.shouldAutoDetach({ browser: 'chrome' })).toBe(false);
    expect(localAppiumProvider.shouldAutoDetach({ capabilities: { browserName: 'safari' } })).toBe(false);
    expect(localAppiumProvider.shouldAutoDetach({ browser: 'chrome', noReset: true })).toBe(true);
  });
});
