import type { AgentSession } from '@wdio/session/agent';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { agentFor } from '../../src/session/agent';
import { snapshotTool } from '../../src/tools/snapshot.tool';
import { refsNamed } from '../../src/session/native-observe';

vi.mock('../../src/session/agent', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  agentFor: vi.fn(),
}));

const run = vi.fn();
const snapshot = vi.fn();
const call = snapshotTool as unknown as (args: Record<string, unknown>) => Promise<{ content: { text: string }[] }>;

beforeEach(() => {
  run.mockReset().mockResolvedValue({ text: 'Found "Save"' });
  snapshot.mockReset().mockResolvedValue({ text: 'button "Save" [ref=e1]' });
  vi.mocked(agentFor).mockResolvedValue({
    run,
    snapshot,
    session: { isWeb: false },
    browser: { getPageSource: vi.fn(async () => '<page/>') },
  } as unknown as AgentSession);
});

describe('snapshot on a native session', () => {
  it('names the refs of the screen it returned', async () => {
    snapshot.mockResolvedValue({ text: '- group "Carousel" [ref=e12]' });
    await call({});
    expect(refsNamed(await agentFor() as AgentSession, 'Carousel')).toEqual(['group "Carousel" [ref=e12]']);
  });
});

describe('snapshot find on an app session', () => {
  it('does not read the screen', async () => {
    const result = await call({ find: 'Save' });
    expect(run).toHaveBeenCalledWith('find', { text: 'Save' });
    expect(snapshot).not.toHaveBeenCalled();
    expect(result.content[0].text).toContain('Found "Save"');
  });

  it('runs find and notes that selectors is ignored', async () => {
    const result = await call({ find: 'Save', selectors: true });
    expect(run).toHaveBeenCalledWith('find', { text: 'Save' });
    expect(result.content[0].text).toBe('Found "Save"\nselectors is ignored with find.');
  });

  it('still refuses viewport with find', async () => {
    const result = await call({ find: 'Save', viewport: true }) as unknown as { isError?: boolean };
    expect(result.isError).toBe(true);
    expect(run).not.toHaveBeenCalled();
  });
});
