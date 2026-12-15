import type { SessionProvider, ConnectionConfig } from './types';
import { buildIOSCapabilities, buildAndroidCapabilities, getAppiumServerConfig, hasAppCapability } from '../config/appium.config';

export type LocalAppiumOptions = {
  platform: 'ios' | 'android';
  browser?: string;
  appPath?: string;
  deviceName: string;
  platformVersion?: string;
  automationName?: string;
  appiumConfig?: { host?: string; port?: number; path?: string; protocol?: string };
  autoGrantPermissions?: boolean;
  autoAcceptAlerts?: boolean;
  autoDismissAlerts?: boolean;
  appWaitActivity?: string;
  udid?: string;
  noReset?: boolean;
  fullReset?: boolean;
  newCommandTimeout?: number;
  capabilities?: Record<string, unknown>;
};

export class LocalAppiumProvider implements SessionProvider {
  name = 'local-appium';

  getConnectionConfig(options: Record<string, unknown>): ConnectionConfig {
    const appiumConfig = options.appiumConfig as { host?: string; port?: number; path?: string; protocol?: string } | undefined;
    return getAppiumServerConfig({
      hostname: appiumConfig?.host,
      port: appiumConfig?.port,
      path: appiumConfig?.path,
      protocol: appiumConfig?.protocol,
    });
  }

  buildCapabilities(options: Record<string, unknown>): Record<string, unknown> {
    const platform = options.platform as string;
    const browser = options.browser as string | undefined;
    const appPath = browser ? undefined : (options.appPath as string | undefined);
    const deviceName = options.deviceName as string;
    const platformVersion = options.platformVersion as string | undefined;
    const autoGrantPermissions = options.autoGrantPermissions as boolean | undefined;
    const autoAcceptAlerts = options.autoAcceptAlerts as boolean | undefined;
    const autoDismissAlerts = options.autoDismissAlerts as boolean | undefined;
    const udid = options.udid as string | undefined;
    const noReset = options.noReset as boolean | undefined;
    const fullReset = options.fullReset as boolean | undefined;
    const newCommandTimeout = options.newCommandTimeout as number | undefined;
    const appWaitActivity = browser ? undefined : (options.appWaitActivity as string | undefined);
    const userCapabilities = (options.capabilities as Record<string, unknown> | undefined) ?? {};

    const capabilities: Record<string, any> = platform.toLowerCase() === 'ios'
      ? buildIOSCapabilities(appPath, {
        deviceName,
        platformVersion,
        automationName: (options.automationName as 'XCUITest') || 'XCUITest',
        autoGrantPermissions,
        autoAcceptAlerts,
        autoDismissAlerts,
        udid,
        noReset,
        fullReset,
        newCommandTimeout,
      })
      : buildAndroidCapabilities(appPath, {
        deviceName,
        platformVersion,
        automationName: (options.automationName as 'UiAutomator2' | 'Espresso') || 'UiAutomator2',
        autoGrantPermissions,
        autoAcceptAlerts,
        autoDismissAlerts,
        appWaitActivity,
        noReset,
        fullReset,
        newCommandTimeout,
      });

    const mergedCapabilities = {
      ...capabilities,
      ...(browser ? { browserName: browser } : {}),
      ...userCapabilities,
    };

    for (const [key, value] of Object.entries(mergedCapabilities)) {
      if (value === undefined) {
        delete mergedCapabilities[key];
      }
    }

    return mergedCapabilities;
  }

  getSessionType(options: Record<string, unknown>): 'ios' | 'android' {
    const platform = options.platform as string;
    return platform.toLowerCase() as 'ios' | 'android';
  }

  shouldAutoDetach(options: Record<string, unknown>): boolean {
    const capabilities = options.capabilities as Record<string, unknown> | undefined;
    const hasBrowser = Boolean(options.browser || capabilities?.browserName);
    return options.noReset === true || (!options.appPath && !hasBrowser && !hasAppCapability(capabilities));
  }
}

export const localAppiumProvider = new LocalAppiumProvider();
