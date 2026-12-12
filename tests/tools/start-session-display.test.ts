import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { remote } from 'webdriverio';
import { closeSession, registerSession } from '../../src/session/lifecycle';
import { startSessionTool } from '../../src/tools/session.tool';

vi.mock('webdriverio', () => ({ remote: vi.fn() }));
vi.mock('../../src/session/lifecycle', () => ({ registerSession: vi.fn(), closeSession: vi.fn() }));
vi.mock('../../src/session/state', () => ({
  getState: vi.fn(() => ({ browsers: new Map(), currentSession: 'old', sessionMetadata: new Map(), sessionHistory: new Map() })),
}));

type ToolFn = (args: Record<string, unknown>) => Promise<{ content: { text: string }[]; isError?: boolean }>;
const callTool = startSessionTool as unknown as ToolFn;
const mockRemote = remote as ReturnType<typeof vi.fn>;
const originalPlatform = Object.getOwnPropertyDescriptor(process, 'platform')!;

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('DISPLAY', '');
  vi.stubEnv('WAYLAND_DISPLAY', '');
  Object.defineProperty(process, 'platform', { value: 'linux' });
});

afterEach(() => {
  Object.defineProperty(process, 'platform', originalPlatform);
  vi.unstubAllEnvs();
});

describe('start_session without a display', () => {
  it('returns an error before launching and leaves the current session alone', async () => {
    const result = await callTool({ platform: 'browser', provider: 'local', browser: 'chrome', headless: false });
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('No display: DISPLAY and WAYLAND_DISPLAY are unset');
    expect(mockRemote).not.toHaveBeenCalled();
    expect(closeSession).not.toHaveBeenCalled();
    expect(registerSession).not.toHaveBeenCalled();
  });

  it('does not check the display for a remote provider', async () => {
    const result = await callTool({ platform: 'browser', provider: 'external', browser: 'chrome', headless: false });
    expect(result.content[0].text).not.toContain('No display');
    expect(mockRemote).toHaveBeenCalled();
  });
});
