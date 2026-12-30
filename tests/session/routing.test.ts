import { beforeEach, describe, expect, it, vi } from 'vitest';
import { inputRequired, isInputRequiredResult, type ToolCallback } from '@modelcontextprotocol/server';
import { getState } from '../../src/session/state';
import { resolveSession, withSessionTarget, sessionContext, activeSessionId } from '../../src/session/routing';
import { getTabsTool } from '../../src/tools/get-tabs.tool';

const { existingAgentMock, agentForMock, createAgentSessionMock } = vi.hoisted(() => ({
  existingAgentMock: vi.fn(),
  agentForMock: vi.fn(),
  createAgentSessionMock: vi.fn(),
}));
vi.mock('../../src/session/agent', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  existingAgent: existingAgentMock,
  agentFor: agentForMock,
}));
vi.mock('@wdio/session/agent', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  createAgentSession: createAgentSessionMock,
}));

const extra = {} as Parameters<ToolCallback>[1];
type Fn = (args: Record<string, unknown>, extra: unknown) => Promise<{ isError?: boolean; content: { text: string }[] }>;

function addSession(id: string, name?: string) {
  const state = getState();
  state.browsers.set(id, {} as WebdriverIO.Browser);
  state.sessionMetadata.set(id, { type: 'browser', capabilities: {}, isAttached: false, ...(name && { name }) });
}

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((r) => { resolve = r; });
  return { promise, resolve };
}

const tick = () => new Promise((r) => setTimeout(r, 0));

beforeEach(() => {
  const state = getState();
  state.browsers.clear();
  state.sessionMetadata.clear();
  state.sessionHistory.clear();
  state.currentSession = null;
});

describe('resolveSession', () => {
  it('prefers an exact sessionId over a name', () => {
    addSession('abc', 'xyz');
    addSession('xyz', 'abc');
    expect(resolveSession('abc')).toBe('abc');
  });

  it('resolves by name', () => {
    addSession('abcdefghijkl', 'b');
    expect(resolveSession('b')).toBe('abcdefghijkl');
  });

  it('lists live sessions for an unknown target', () => {
    addSession('abcdefghijkl', 'b');
    expect(() => resolveSession('nope')).toThrow('Unknown session "nope". Live sessions: b (abcdefgh)');
  });

  it('says none when no session is live', () => {
    expect(() => resolveSession('nope')).toThrow('Live sessions: none');
  });
});

describe('withSessionTarget', () => {
  const echo = (): ToolCallback => (async () => ({
    content: [{ type: 'text', text: String(activeSessionId()) }],
  })) as unknown as ToolCallback;

  it('returns an error result for an unknown target', async () => {
    addSession('s1');
    const result = await (withSessionTarget('navigate', echo()) as unknown as Fn)({ session: 'nope' }, extra);
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('Unknown session "nope"');
  });

  it('rejects a tool that does not apply to the target platform', async () => {
    addSession('s1');
    getState().sessionMetadata.get('s1')!.type = 'android';
    const result = await (withSessionTarget('press_key', echo()) as unknown as Fn)({ session: 's1' }, extra);
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('press_key');
  });

  it('rejects a mobile-only tool on a browser session', async () => {
    addSession('s1');
    const result = await (withSessionTarget('tap_element', echo()) as unknown as Fn)({ session: 's1' }, extra);
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('tap_element');
  });

  it('leaves single-session untargeted output unprefixed', async () => {
    addSession('s1');
    getState().currentSession = 's1';
    const result = await (withSessionTarget('navigate', echo()) as unknown as Fn)({}, extra);
    expect(result.content).toEqual([{ type: 'text', text: 's1' }]);
  });

  it('prefixes the result and routes to the target without changing the default', async () => {
    addSession('s1');
    addSession('s2-long-identifier', 'b');
    getState().currentSession = 's1';
    const result = await (withSessionTarget('navigate', echo()) as unknown as Fn)({ session: 'b' }, extra);
    expect(result.content).toEqual([
      { type: 'text', text: '[session: b (s2-long-)]' },
      { type: 'text', text: 's2-long-identifier' },
    ]);
    expect(getState().currentSession).toBe('s1');
  });

  it('strips the session arg before calling the tool', async () => {
    addSession('s1');
    let seen: unknown;
    const cb = (async (args: unknown) => { seen = args; return { content: [] }; }) as unknown as ToolCallback;
    await (withSessionTarget('navigate', cb) as unknown as Fn)({ session: 's1', url: 'u' }, extra);
    expect(seen).toEqual({ url: 'u' });
  });

  it('serializes calls to the same session', async () => {
    addSession('s1');
    const gate = deferred();
    const log: string[] = [];
    const cb = (async (args: { n: number }) => {
      log.push(`start${args.n}`);
      if (args.n === 1) await gate.promise;
      log.push(`end${args.n}`);
      return { content: [] };
    }) as unknown as ToolCallback;
    const wrapped = withSessionTarget('navigate', cb) as unknown as Fn;
    const p1 = wrapped({ session: 's1', n: 1 }, extra);
    const p2 = wrapped({ session: 's1', n: 2 }, extra);
    await tick();
    expect(log).toEqual(['start1']);
    gate.resolve();
    await Promise.all([p1, p2]);
    expect(log).toEqual(['start1', 'end1', 'start2', 'end2']);
  });

  it('does not queue unqueued tools behind a hung call on the same session', async () => {
    addSession('hung1');
    const hung = (async () => new Promise(() => {})) as unknown as ToolCallback;
    void (withSessionTarget('navigate', hung) as unknown as Fn)({ session: 'hung1' }, extra);
    await tick();
    const result = await (withSessionTarget('close_session', echo(), true) as unknown as Fn)({ session: 'hung1' }, extra);
    expect(result.content.at(-1)?.text).toBe('hung1');
  });

  it('times out a hung queued call so later calls on the session still run', async () => {
    vi.useFakeTimers();
    try {
      addSession('hung2');
      const hung = (async () => new Promise(() => {})) as unknown as ToolCallback;
      const p1 = (withSessionTarget('get_screenshot', hung) as unknown as Fn)({ session: 'hung2' }, extra);
      const p2 = (withSessionTarget('navigate', echo()) as unknown as Fn)({ session: 'hung2' }, extra);
      await vi.advanceTimersByTimeAsync(90_000);
      const first = await p1;
      expect(first.isError).toBe(true);
      expect(first.content.at(-1)?.text).toContain('did not finish within 90s');
      const second = await p2;
      expect(second.content.at(-1)?.text).toBe('hung2');
    } finally {
      vi.useRealTimers();
    }
  });

  it('runs calls to different sessions concurrently', async () => {
    addSession('s1');
    addSession('s2');
    const gate = deferred();
    const log: string[] = [];
    const cb = (async () => {
      log.push(`start-${activeSessionId()}`);
      await gate.promise;
      return { content: [] };
    }) as unknown as ToolCallback;
    const wrapped = withSessionTarget('navigate', cb) as unknown as Fn;
    const p1 = wrapped({ session: 's1' }, extra);
    const p2 = wrapped({ session: 's2' }, extra);
    await tick();
    expect(log.sort()).toEqual(['start-s1', 'start-s2']);
    gate.resolve();
    await Promise.all([p1, p2]);
  });

  it('keeps the chain alive after a rejected call', async () => {
    addSession('s1');
    const failing = (async () => { throw new Error('boom'); }) as unknown as ToolCallback;
    await expect((withSessionTarget('navigate', failing) as unknown as Fn)({ session: 's1' }, extra)).rejects.toThrow('boom');
    const result = await (withSessionTarget('navigate', echo()) as unknown as Fn)({ session: 's1' }, extra);
    expect(result.content.at(-1)?.text).toBe('s1');
  });

  it('runs inside a context object when no session exists', async () => {
    const cb = (async () => ({ content: [{ type: 'text', text: String(sessionContext.getStore() !== undefined) }] })) as unknown as ToolCallback;
    const result = await (withSessionTarget('navigate', cb) as unknown as Fn)({}, extra);
    expect(result.content[0].text).toBe('true');
  });
});

describe('withSessionTarget client cancellation', () => {
  const withSignal = (signal: AbortSignal) => ({ mcpReq: { signal } }) as unknown as Parameters<ToolCallback>[1];
  const routed = (cb: (...a: unknown[]) => Promise<unknown>) => withSessionTarget('navigate', cb as unknown as ToolCallback) as unknown as Fn;

  it('skips the callback when the client aborted before its turn', async () => {
    addSession('s1');
    const callback = vi.fn(async () => ({ content: [{ type: 'text', text: 'ran' }] }));
    const controller = new AbortController();
    controller.abort();
    const result = await routed(callback)({ session: 's1' }, withSignal(controller.signal));
    expect(callback).not.toHaveBeenCalled();
    expect(result.isError).toBe(true);
    expect(result.content.at(-1)?.text).toContain('cancelled by the client before it ran');
  });

  it('resolves a call aborted mid-run and lets the next queued call run', async () => {
    addSession('s1');
    const gate = deferred();
    const first = vi.fn(async () => {
      await gate.promise;
      return { content: [{ type: 'text', text: 'first' }] };
    });
    const second = vi.fn(async () => ({ content: [{ type: 'text', text: 'second' }] }));
    const controller = new AbortController();
    const running = routed(first)({ session: 's1' }, withSignal(controller.signal));
    const queued = routed(second)({ session: 's1' }, extra);
    await tick();
    controller.abort();
    const cancelled = await running;
    expect(cancelled.isError).toBe(true);
    expect(cancelled.content.at(-1)?.text).toContain('cancelled by the client');
    expect((await queued).content.at(-1)?.text).toContain('second');
    expect(second).toHaveBeenCalledTimes(1);
    gate.resolve();
  });

  it('holds the queue until a stopsOnCancel tool finishes restoring its window', async () => {
    addSession('s1');
    const controller = new AbortController();
    const switchToWindow = vi.fn().mockResolvedValue(undefined);
    getState().browsers.set('s1', {
      isBidi: false,
      getWindowHandles: vi.fn().mockResolvedValue(['h0', 'h1', 'h2']),
      getWindowHandle: vi.fn().mockResolvedValue('h2'),
      switchToWindow,
      getTitle: vi.fn(async () => { controller.abort(); return 'A'; }),
      getUrl: vi.fn(() => new Promise((resolve) => setTimeout(() => resolve('https://a.test/'), 0))),
    } as unknown as WebdriverIO.Browser);
    const switchedToAtStart: unknown[] = [];
    const next = vi.fn(async () => {
      switchedToAtStart.push(switchToWindow.mock.calls.at(-1)?.[0]);
      return { content: [{ type: 'text', text: 'next' }] };
    });
    const running = (withSessionTarget('get_tabs', getTabsTool, false, true) as unknown as Fn)({ session: 's1' }, withSignal(controller.signal));
    const queued = routed(next)({ session: 's1' }, extra);
    await Promise.all([running, queued]);
    expect(switchToWindow.mock.calls).toEqual([['h0'], ['h2']]);
    expect(switchedToAtStart).toEqual(['h2']);
  });

  describe('abort mid-run and the agent session', () => {
    beforeEach(() => {
      existingAgentMock.mockReset();
      agentForMock.mockClear();
      createAgentSessionMock.mockClear();
    });

    const abortMidRun = async (controller: AbortController) => {
      const gate = deferred();
      const running = routed(async () => {
        await gate.promise;
        return { content: [{ type: 'text', text: 'late' }] };
      })({ session: 's1' }, withSignal(controller.signal));
      await tick();
      controller.abort();
      const result = await running;
      await tick();
      gate.resolve();
      return result;
    };

    it('abandons the agent session of a call aborted mid-run', async () => {
      addSession('s1');
      const abandon = vi.fn();
      existingAgentMock.mockReturnValue(Promise.resolve({ session: { abandon } }));
      await abortMidRun(new AbortController());
      expect(abandon).toHaveBeenCalledTimes(1);
    });

    it('creates no agent for a call aborted mid-run when none exists', async () => {
      addSession('s1');
      existingAgentMock.mockReturnValue(undefined);
      await abortMidRun(new AbortController());
      expect(agentForMock).not.toHaveBeenCalled();
      expect(createAgentSessionMock).not.toHaveBeenCalled();
    });
  });

  describe('input-required results', () => {
    it('passes through without the session prefix when a session is targeted', async () => {
      addSession('s1');
      const callback = async () => inputRequired({ requestState: 'state' });
      const result = await routed(callback)({ session: 's1' }, extra);
      expect(isInputRequiredResult(result)).toBe(true);
      expect(JSON.stringify(result)).not.toContain('[session:');
    });

    it('passes through without the session prefix when several sessions are live', async () => {
      addSession('s1');
      addSession('s2');
      getState().currentSession = 's1';
      const callback = async () => inputRequired({ requestState: 'state' });
      const result = await routed(callback)({}, extra);
      expect(isInputRequiredResult(result)).toBe(true);
      expect(JSON.stringify(result)).not.toContain('[session:');
    });
  });
});
