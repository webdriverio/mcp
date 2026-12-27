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

describe('snapshot scope on a native session', () => {
  const missing = (scope: string) => new Error(`Scope ${scope} is not in this snapshot.`);

  it('retries a bare name that is not in the snapshot as id=', async () => {
    snapshot.mockRejectedValueOnce(missing('dir_list')).mockResolvedValueOnce({ text: 'list "dir_list" [ref=e9]' });
    const result = await call({ scope: 'dir_list' });
    expect(snapshot).toHaveBeenLastCalledWith(expect.objectContaining({ scope: 'id=dir_list' }));
    expect(result.content[0].text).toBe('list "dir_list" [ref=e9]');
  });

  it('retries as ~ when id= is not in the snapshot either', async () => {
    snapshot.mockRejectedValueOnce(missing('dir_list')).mockRejectedValueOnce(missing('id=dir_list')).mockResolvedValueOnce({ text: 'list [ref=e9]' });
    await call({ scope: 'dir_list' });
    expect(snapshot).toHaveBeenLastCalledWith(expect.objectContaining({ scope: '~dir_list' }));
    expect(snapshot).toHaveBeenCalledTimes(3);
  });

  it('returns the original error when every form fails', async () => {
    snapshot.mockRejectedValue(missing('dir_list'));
    const result = await call({ scope: 'dir_list' }) as unknown as { isError?: boolean; content: { text: string }[] };
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toBe('Scope dir_list is not in this snapshot.');
    expect(snapshot).toHaveBeenCalledTimes(3);
  });

  it('surfaces a retry error that is not a missing scope', async () => {
    snapshot.mockRejectedValueOnce(missing('dir_list')).mockRejectedValueOnce(new Error('Scope id=dir_list matches 2 elements.'));
    const result = await call({ scope: 'dir_list' }) as unknown as { isError?: boolean; content: { text: string }[] };
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toBe('Scope id=dir_list matches 2 elements.');
    expect(snapshot).toHaveBeenCalledTimes(2);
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
