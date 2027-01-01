import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { browserstackLocalBinaryResource } from '../../src/resources/browserstack-local.resource';
import { saucelabsLocalBinaryResource } from '../../src/resources/saucelabs-local.resource';
import { testmuLocalBinaryResource } from '../../src/resources/testmu-local.resource';
import { testingbotLocalBinaryResource } from '../../src/resources/testingbot-local.resource';

type TextContent = { uri: string; mimeType?: string; text: string };
type StaticResource = { handler: () => Promise<{ contents: TextContent[] }> };

const SECRETS = {
  BROWSERSTACK_ACCESS_KEY: 'fake-bs-access-key',
  SAUCE_USERNAME: 'fake-sauce-user',
  SAUCE_ACCESS_KEY: 'fake-sauce-access-key',
  TESTMU_USERNAME: 'fake-testmu-user',
  TESTMU_ACCESS_KEY: 'fake-testmu-access-key',
  TESTINGBOT_KEY: 'fake-testingbot-key',
  TESTINGBOT_SECRET: 'fake-testingbot-secret',
} as const;

const CASES = [
  { name: 'browserstack', resource: browserstackLocalBinaryResource as StaticResource, vars: ['BROWSERSTACK_ACCESS_KEY'] },
  { name: 'saucelabs', resource: saucelabsLocalBinaryResource as StaticResource, vars: ['SAUCE_USERNAME', 'SAUCE_ACCESS_KEY'] },
  { name: 'testmu', resource: testmuLocalBinaryResource as StaticResource, vars: ['TESTMU_USERNAME', 'TESTMU_ACCESS_KEY'] },
  { name: 'testingbot', resource: testingbotLocalBinaryResource as StaticResource, vars: ['TESTINGBOT_KEY', 'TESTINGBOT_SECRET'] },
];

const originalPlatform = Object.getOwnPropertyDescriptor(process, 'platform')!;

function setPlatform(platform: NodeJS.Platform): void {
  Object.defineProperty(process, 'platform', { value: platform, configurable: true });
}

afterEach(() => {
  Object.defineProperty(process, 'platform', originalPlatform);
  vi.unstubAllEnvs();
});

describe.each(['linux', 'win32'] as const)('local-binary resources on %s', (platform) => {
  beforeEach(() => {
    setPlatform(platform);
    for (const [name, value] of Object.entries(SECRETS)) vi.stubEnv(name, value);
  });

  it.each(CASES)('$name emits shell references instead of env values', async ({ resource, vars }) => {
    const text = (await resource.handler()).contents[0].text;

    for (const name of vars) {
      expect(text).not.toContain(SECRETS[name as keyof typeof SECRETS]);
      expect(text).toContain(platform === 'win32' ? `$env:${name}` : `$${name}`);
    }
    expect(text).toContain(platform === 'win32' ? 'Run these in PowerShell' : 'Export the variable in the shell that runs this');
  });
});

describe('testmu tunnel wiring', () => {
  it('names the daemon tunnel and tells start_session to use that name as external', async () => {
    const content = JSON.parse((await (testmuLocalBinaryResource as StaticResource).handler()).contents[0].text);
    const name = /--tunnelName (\S+)/.exec(content.commands.start)?.[1];

    expect(name).toBeDefined();
    expect(content.afterDaemonIsRunning).toContain('tunnel: "external"');
    expect(content.afterDaemonIsRunning).toContain(`tunnelName: "${name}"`);
  });
});
