import type { ResourceDefinition } from '../types/resource';
import { getBrowser } from '../session/state';
import { redactCredentials } from '../utils/credentials';

export const capabilitiesResource: ResourceDefinition = {
  name: 'session-current-capabilities',
  uri: 'wdio://session/current/capabilities',
  description: 'Session capabilities as returned by the WebDriver/Appium server for the current session. Use for debugging — shows the actual values the driver accepted, including defaults applied by BrowserStack or Appium. Access keys read from the server env vars are redacted.',
  handler: async () => {
    try {
      const browser = getBrowser();
      return {
        contents: [{
          uri: 'wdio://session/current/capabilities',
          mimeType: 'application/json',
          text: redactCredentials(JSON.stringify(browser.capabilities, null, 2), process.env),
        }],
      };
    } catch (e) {
      return {
        contents: [{
          uri: 'wdio://session/current/capabilities',
          mimeType: 'application/json',
          text: JSON.stringify({ error: redactCredentials(String(e), process.env) }),
        }],
      };
    }
  },
};
