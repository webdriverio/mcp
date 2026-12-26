import { beforeEach, describe, expect, it, vi } from 'vitest';
import { remote } from 'webdriverio';
import { startSessionTool } from '../../src/tools/session.tool';

vi.mock('webdriverio', () => ({
  remote: vi.fn(),
}));

vi.mock('../../src/session/lifecycle', () => ({
  registerSession: vi.fn(),
}));

vi.mock('../../src/session/state', () => ({
  getState: vi.fn(() => ({
    browsers: new Map(),
    currentSession: null,
    sessionMetadata: new Map(),
    sessionHistory: new Map(),
  })),
}));

type ToolFn = (args: Record<string, unknown>) => Promise<{ content: { text: string }[]; isError?: boolean }>;
const callTool = startSessionTool as unknown as ToolFn;
const mockRemote = remote as ReturnType<typeof vi.fn>;

beforeEach(() => {
  vi.clearAllMocks();
  mockRemote.mockResolvedValue({
    sessionId: 'mobilecli-session-id',
    capabilities: {},
    setWindowSize: vi.fn(),
    overwriteCommand: vi.fn(),
  });
});

describe('start_session with driver: mobilecli', () => {
  it('connects through @wdio/mobilecli-driver with the udid and app path', async () => {
    const result = await callTool({
      platform: 'android',
      driver: 'mobilecli',
      udid: 'emulator-5554',
      appPath: '/tmp/app.apk',
    });

    expect(result.isError).toBeUndefined();
    expect(mockRemote).toHaveBeenCalledWith(expect.objectContaining({
      automationProtocol: '@wdio/mobilecli-driver',
      hostname: 'localhost',
      port: 12000,
      capabilities: {
        platformName: 'Android',
        'mobilecli:udid': 'emulator-5554',
        'mobilecli:app': '/tmp/app.apk',
      },
    }));
  });

  it('omits mobilecli:udid and mobilecli:app when they are not given', async () => {
    await callTool({ platform: 'android', driver: 'mobilecli', noReset: true });

    expect(mockRemote).toHaveBeenCalledWith(expect.objectContaining({
      automationProtocol: '@wdio/mobilecli-driver',
      capabilities: { platformName: 'Android' },
    }));
  });

  it('rejects platform ios before connecting, as the converter is Android-only', async () => {
    const result = await callTool({ platform: 'ios', driver: 'mobilecli', noReset: true });

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('supports Android only');
    expect(mockRemote).not.toHaveBeenCalled();
  });

  it('overwrites the page source, find and screenshot commands on Android', async () => {
    const overwriteCommand = vi.fn();
    mockRemote.mockResolvedValue({ sessionId: 'mobilecli-session-id', capabilities: {}, setWindowSize: vi.fn(), overwriteCommand });

    await callTool({ platform: 'android', driver: 'mobilecli', noReset: true });

    expect(overwriteCommand.mock.calls.map(([name]) => name)).toEqual(['getPageSource', 'findElements', 'findElement', 'takeScreenshot']);
  });

  it.each([
    ['app', { app: '/tmp/app.apk' }],
    ['capabilities["appium:app"]', { capabilities: { 'appium:app': '/tmp/app.apk' } }],
  ])('maps %s to mobilecli:app', async (_label, appArgs) => {
    await callTool({ platform: 'android', driver: 'mobilecli', ...appArgs });

    expect(mockRemote).toHaveBeenCalledWith(expect.objectContaining({
      capabilities: { platformName: 'Android', 'mobilecli:app': '/tmp/app.apk' },
    }));
  });

  it('merges mobilecli:* capabilities and rejects any other capability before connecting', async () => {
    await callTool({ platform: 'android', driver: 'mobilecli', noReset: true, capabilities: { 'mobilecli:udid': 'emulator-5554' } });
    expect(mockRemote).toHaveBeenLastCalledWith(expect.objectContaining({
      capabilities: { platformName: 'Android', 'mobilecli:udid': 'emulator-5554' },
    }));

    const result = await callTool({ platform: 'android', driver: 'mobilecli', noReset: true, capabilities: { 'appium:udid': 'emulator-5554' } });
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('rejected: appium:udid');
    expect(mockRemote).toHaveBeenCalledTimes(1);
  });

  it('rejects a non-local provider before connecting', async () => {
    const result = await callTool({
      platform: 'android',
      driver: 'mobilecli',
      provider: 'browserstack',
      appPath: '/tmp/app.apk',
    });

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('needs provider "local"');
    expect(mockRemote).not.toHaveBeenCalled();
  });

  it.each(['browser', 'electron'])('rejects platform %s before connecting, as mobilecli is Android only', async (platform) => {
    const result = await callTool({ platform, driver: 'mobilecli', noReset: true });

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('supports Android only');
    expect(mockRemote).not.toHaveBeenCalled();
  });

  it.each([
    ['browser', { browser: 'chrome' }],
    ['fullReset', { fullReset: true }],
    ['appiumConfig', { appiumConfig: { port: 4723 } }],
  ])('rejects %s before connecting', async (option, extra) => {
    const result = await callTool({ platform: 'android', driver: 'mobilecli', noReset: true, ...extra });

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain(`driver "mobilecli" does not accept: ${option}`);
    expect(mockRemote).not.toHaveBeenCalled();
  });

  it('accepts fullReset: false, since only an explicit true is rejected', async () => {
    const result = await callTool({ platform: 'android', driver: 'mobilecli', noReset: true, fullReset: false });

    expect(result.isError).toBeUndefined();
    expect(mockRemote).toHaveBeenCalledTimes(1);
  });

  it('prints the resolved udid and the mobilecli server in the start result', async () => {
    mockRemote.mockResolvedValue({ sessionId: 'mobilecli-session-id', capabilities: { 'mobilecli:udid': 'emulator-5554' }, setWindowSize: vi.fn(), overwriteCommand: vi.fn() });

    const result = await callTool({ platform: 'android', driver: 'mobilecli', noReset: true });

    expect(result.content[0].text).toContain('Device: emulator-5554');
    expect(result.content[0].text).toContain('mobilecli server: localhost:12000/');
    expect(result.content[0].text).not.toContain('Appium Server');
    expect(result.content[0].text).toContain('there is no Appium session to end');
  });
});
