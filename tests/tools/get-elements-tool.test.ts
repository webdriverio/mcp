import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getSnapshot } from '@wdio/elements';
import { getBrowser, getState } from '../../src/session/state';
import { getElementsTool } from '../../src/tools/get-elements.tool';
import { SNAPSHOT_MAX_CHARS } from '../../src/utils/snapshot-text';

vi.mock('@wdio/elements', () => ({
  getSnapshot: vi.fn(),
}));

vi.mock('../../src/session/state', () => ({
  getBrowser: vi.fn(),
  getState: vi.fn(),
}));

type ToolFn = (args: Record<string, unknown>) => Promise<{
  content: { type: string; text: string }[];
  isError?: boolean
}>;
const callTool = getElementsTool as unknown as ToolFn;

const mockGetSnapshot = getSnapshot as ReturnType<typeof vi.fn>;
const mockGetBrowser = getBrowser as ReturnType<typeof vi.fn>;
const mockGetState = getState as ReturnType<typeof vi.fn>;

const snapshotText = '[Page: Login — https://example.com]\n  e1  button "Save"  →  #save';

beforeEach(() => {
  vi.clearAllMocks();
  mockGetBrowser.mockReturnValue({ isAndroid: false, isIOS: false });
  mockGetState.mockReturnValue({ browsers: new Map(), currentSession: null, sessionMetadata: new Map(), sessionHistory: new Map() });
  mockGetSnapshot.mockResolvedValue({ format: 'legacy', text: snapshotText, elements: {} });
});

describe('get_elements tool', () => {
  it('forwards inViewportOnly to getSnapshot', async () => {
    await callTool({ inViewportOnly: true });
    expect(mockGetSnapshot).toHaveBeenCalledWith(expect.anything(), { inViewportOnly: true });
  });

  it('covers the whole page when inViewportOnly is omitted', async () => {
    await callTool({});
    expect(mockGetSnapshot).toHaveBeenCalledWith(expect.anything(), { inViewportOnly: false });
  });

  it('returns the snapshot text verbatim', async () => {
    const result = await callTool({});
    expect(result.isError).toBeFalsy();
    expect(result.content).toEqual([{ type: 'text', text: snapshotText }]);
  });

  it('applies the snapshot cap to oversized text', async () => {
    const text = 'x'.repeat(SNAPSHOT_MAX_CHARS + 1);
    mockGetSnapshot.mockResolvedValue({ format: 'legacy', text, elements: {} });
    const result = await callTool({});
    expect(result.content[0].text.length).toBeLessThanOrEqual(SNAPSHOT_MAX_CHARS);
    expect(result.content[0].text).toContain('… truncated: showing');
  });

  it('rejects inViewportOnly on a mobilecli session without reading the page', async () => {
    mockGetState.mockReturnValue({
      browsers: new Map(),
      currentSession: 'mobilecli',
      sessionMetadata: new Map([['mobilecli', { driver: 'mobilecli' }]]),
      sessionHistory: new Map(),
    });
    const result = await callTool({ inViewportOnly: true });
    expect(result.isError).toBe(true);
    expect(result.content).toEqual([{ type: 'text', text: 'inViewportOnly is not supported with driver mobilecli' }]);
    expect(mockGetSnapshot).not.toHaveBeenCalled();
  });

  it('returns isError true on failure', async () => {
    mockGetSnapshot.mockRejectedValue(new Error('browser disconnected'));
    const result = await callTool({});
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('browser disconnected');
  });
});
