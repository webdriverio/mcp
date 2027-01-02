import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getSnapshot } from '@wdio/elements';
import { getBrowser } from '../../src/session/state';
import { elementsResource } from '../../src/resources/elements.resource';
import type { StaticResourceDefinition } from '../../src/types/resource';
import { SNAPSHOT_MAX_CHARS } from '../../src/utils/snapshot-text';
import { isMobilecliSession } from '../../src/session/agent';

vi.mock('@wdio/elements', () => ({
  getSnapshot: vi.fn(),
}));

vi.mock('../../src/session/state', () => ({
  getBrowser: vi.fn(),
}));

vi.mock('../../src/session/agent', () => ({
  isMobilecliSession: vi.fn(),
}));

const mockGetSnapshot = getSnapshot as ReturnType<typeof vi.fn>;
const mockGetBrowser = getBrowser as ReturnType<typeof vi.fn>;
const mockIsMobilecliSession = isMobilecliSession as ReturnType<typeof vi.fn>;
const handler = (elementsResource as StaticResourceDefinition).handler;

const uri = 'wdio://session/current/elements';
const snapshotText = '[Page: Login — https://example.com]\n  e1  button "Save"  →  #save';

beforeEach(() => {
  vi.clearAllMocks();
  mockGetBrowser.mockReturnValue({});
  mockIsMobilecliSession.mockReturnValue(false);
});

describe('elements resource', () => {
  it('returns the snapshot text verbatim as text/plain', async () => {
    mockGetSnapshot.mockResolvedValue({ format: 'legacy', text: snapshotText, elements: {} });

    const result = await handler();

    expect(result).toEqual({ contents: [{ uri, mimeType: 'text/plain', text: snapshotText }] });
  });

  it('passes inViewportOnly: true to getSnapshot', async () => {
    mockGetSnapshot.mockResolvedValue({ format: 'legacy', text: snapshotText, elements: {} });

    await handler();

    expect(mockGetSnapshot).toHaveBeenCalledWith(expect.anything(), { inViewportOnly: true });
  });

  it('fetches the whole page and says so on mobilecli sessions', async () => {
    mockIsMobilecliSession.mockReturnValue(true);
    mockGetSnapshot.mockResolvedValue({ format: 'legacy', text: snapshotText, elements: {} });

    const result = await handler();

    expect(mockGetSnapshot).toHaveBeenCalledWith(expect.anything(), { inViewportOnly: false });
    expect(result).toEqual({ contents: [{ uri, mimeType: 'text/plain', text: `all elements (viewport filtering not supported with driver mobilecli)\n${snapshotText}` }] });
  });

  it('applies the snapshot cap to oversized text', async () => {
    mockGetSnapshot.mockResolvedValue({ format: 'legacy', text: 'x'.repeat(SNAPSHOT_MAX_CHARS + 1), elements: {} });

    const result = await handler();
    const [content] = result.contents as { text: string }[];

    expect(content.text.length).toBeLessThanOrEqual(SNAPSHOT_MAX_CHARS);
    expect(content.text).toContain('… truncated: showing');
  });

  it('returns an error text when getSnapshot fails', async () => {
    mockGetSnapshot.mockRejectedValue(new Error('browser disconnected'));

    const result = await handler();
    const [content] = result.contents as { text: string }[];

    expect(content.text).toContain('Error getting elements');
    expect(content.text).toContain('browser disconnected');
  });
});
