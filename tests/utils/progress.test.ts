import { describe, expect, it, vi } from 'vitest';
import type { ServerContext } from '@modelcontextprotocol/server';
import { reportProgress } from '../../src/utils/progress';

const ctxWith = (meta: Record<string, unknown>, notify: (n: unknown) => Promise<void>) =>
  ({ mcpReq: { _meta: meta, notify } }) as unknown as ServerContext;

describe('reportProgress', () => {
  it('does nothing without a context', async () => {
    await expect(reportProgress(undefined, 1, 'Working')).resolves.toBeUndefined();
  });

  it('does nothing without a progress token', async () => {
    const notify = vi.fn((_n: unknown) => Promise.resolve());
    await reportProgress(ctxWith({}, notify), 1, 'Working');
    expect(notify).not.toHaveBeenCalled();
  });

  it('sends a progress notification for the request token', async () => {
    const notify = vi.fn((_n: unknown) => Promise.resolve());
    await reportProgress(ctxWith({ progressToken: 'tok' }, notify), 2, 'Uploading app', 5);
    expect(notify).toHaveBeenCalledWith({
      method: 'notifications/progress',
      params: { progressToken: 'tok', progress: 2, total: 5, message: 'Uploading app' },
    });
  });

  it('accepts a numeric token of zero', async () => {
    const notify = vi.fn((_n: unknown) => Promise.resolve());
    await reportProgress(ctxWith({ progressToken: 0 }, notify), 1, 'Working');
    expect(notify).toHaveBeenCalledTimes(1);
  });

  it('swallows notification failures', async () => {
    const notify = vi.fn((_n: unknown) => Promise.reject(new Error('transport closed')));
    await expect(reportProgress(ctxWith({ progressToken: 'tok' }, notify), 1, 'Working')).resolves.toBeUndefined();
  });
});
