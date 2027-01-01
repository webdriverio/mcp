import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/session/state', () => ({
  getBrowser: vi.fn(),
}));

import { getBrowser } from '../../src/session/state';
import { capabilitiesResource } from '../../src/resources/capabilities.resource';

const mockGetBrowser = getBrowser as ReturnType<typeof vi.fn>;
const readResource = capabilitiesResource.handler as unknown as () => Promise<{ contents: { text: string }[] }>;

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('wdio://session/current/capabilities', () => {
  it('redacts a DIGITALAI_ACCESS_KEY value under digitalai:accessKey', async () => {
    vi.stubEnv('DIGITALAI_ACCESS_KEY', 'live-key-123');
    mockGetBrowser.mockReturnValue({ capabilities: { browserName: 'chrome', 'digitalai:accessKey': 'live-key-123' } });

    const result = await readResource();

    expect(result.contents[0].text).not.toContain('live-key-123');
    expect(JSON.parse(result.contents[0].text)).toEqual({ browserName: 'chrome', 'digitalai:accessKey': '$DIGITALAI_ACCESS_KEY' });
  });

  it('redacts an access key value echoed inside a value under another name', async () => {
    vi.stubEnv('BROWSERSTACK_ACCESS_KEY', 'live-key-456');
    mockGetBrowser.mockReturnValue({ capabilities: { 'appium:app': 'https://user:live-key-456@example.test/app.apk' } });

    const result = await readResource();

    expect(result.contents[0].text).not.toContain('live-key-456');
    expect(result.contents[0].text).toContain('$BROWSERSTACK_ACCESS_KEY');
  });
});
