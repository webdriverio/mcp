import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { mkdtempSync, readdirSync, rmSync, existsSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { SessionMetadata } from '../../src/session/state';
import { getState } from '../../src/session/state';
import { closeSession, killAllDriverTrees, registerSession } from '../../src/session/lifecycle';
import { agentFor } from '../../src/session/agent';
import { runInSessionQueue } from '../../src/session/routing';
import { driverTree, killPids, type ProcessIdentity } from '../../src/session/driver-tree';
import type { SessionHistory } from '../../src/types/recording';
import type { SessionResult } from '../../src/providers/types';
import { createTraceSession, getTraceSession } from '../../src/trace/state';

// Mock the provider registry so lifecycle tests don't depend on real providers
const { mockOnSessionClose, mockStopTunnel, mockCleanupSessionRuntime } = vi.hoisted(() => ({
  mockOnSessionClose: vi.fn().mockResolvedValue(undefined),
  mockStopTunnel: vi.fn().mockResolvedValue(undefined),
  mockCleanupSessionRuntime: vi.fn().mockResolvedValue(false),
}));
vi.mock('../../src/providers/registry', () => ({
  getProvider: vi.fn(() => ({ onSessionClose: mockOnSessionClose, stopTunnel: mockStopTunnel })),
}));
vi.mock('../../src/electron/runtime', () => ({
  cleanupSessionRuntime: mockCleanupSessionRuntime,
}));
vi.mock('../../src/session/driver-tree', async (importOriginal) => {
  const actual = await importOriginal<{ killPids: typeof killPids }>();
  return {
    ...actual,
    driverTree: vi.fn((roots?: ProcessIdentity[]) => roots ?? []),
    killPids: vi.fn(),
  };
});

const DRIVER_ROOTS: ProcessIdentity[] = [{ pid: 4321, started: 'Thu Oct 30 10:00:00 2026' }];
const CHILD_TREE: ProcessIdentity[] = [{ pid: 10, started: 'x' }, { pid: 11, started: 'x' }];

const TINY_PNG ='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

function makeBrowser(overrides: Record<string, unknown> = {}) {
  return { deleteSession: vi.fn().mockResolvedValue(undefined), ...overrides } as unknown as WebdriverIO.Browser;
}

function setupTracedSession(sessionId: string) {
  const state = getState();
  const browser = makeBrowser({ takeScreenshot: vi.fn().mockResolvedValue(TINY_PNG) });
  state.browsers.set(sessionId, browser);
  state.currentSession = sessionId;
  state.sessionMetadata.set(sessionId, { type: 'browser', capabilities: {}, isAttached: false, trace: true });
  state.sessionHistory.set(sessionId, { sessionId, type: 'browser', startedAt: new Date().toISOString(), capabilities: {}, steps: [] });
  createTraceSession(sessionId, 'chromium', { width: 1920, height: 1080 }, 'test');
  return browser;
}

function makeTunnel(overrides: Partial<{ stop: ReturnType<typeof vi.fn> }> = {}) {
  return {
    stop: vi.fn((cb: () => void) => cb()),
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  const state = getState();
  state.browsers.clear();
  state.sessionMetadata.clear();
  state.sessionHistory.clear();
  state.currentSession = null;
  mockOnSessionClose.mockResolvedValue(undefined);
  mockStopTunnel.mockResolvedValue(undefined);
  mockCleanupSessionRuntime.mockResolvedValue(false);
  vi.mocked(driverTree).mockImplementation((roots) => roots ?? []);
});

describe('registerSession', () => {
  const hist = (id: string): SessionHistory => ({ sessionId: id, type: 'browser', startedAt: new Date().toISOString(), capabilities: {}, steps: [] });
  const meta = (): SessionMetadata => ({ type: 'browser', capabilities: {}, isAttached: false });

  it('keep leaves the old session alive and the default unchanged', () => {
    const b1 = makeBrowser();
    const b2 = makeBrowser();
    registerSession('s1', b1, meta(), hist('s1'));
    registerSession('s2', b2, meta(), hist('s2'), { keep: true, name: 'b' });
    const state = getState();
    expect(state.currentSession).toBe('s1');
    expect(state.browsers.get('s1')).toBe(b1);
    expect(state.browsers.get('s2')).toBe(b2);
    expect(state.sessionMetadata.get('s2')?.name).toBe('b');
    expect(b1.deleteSession).not.toHaveBeenCalled();
    expect(state.sessionHistory.get('s1')?.steps).toHaveLength(0);
  });

  it('kills the replaced Electron session tree when its runtime cleanup ends it', async () => {
    const old = makeBrowser();
    registerSession('old', old, { ...meta(), runtime: 'electron', driverRoots: DRIVER_ROOTS }, hist('old'));
    vi.mocked(driverTree).mockReturnValueOnce(CHILD_TREE);
    mockCleanupSessionRuntime.mockResolvedValueOnce(true);

    registerSession('new', makeBrowser(), meta(), hist('new'));

    await vi.waitFor(() => expect(killPids).toHaveBeenCalledWith(CHILD_TREE));
    expect(old.deleteSession).not.toHaveBeenCalled();
  });

  it('deletes the replaced Electron session when its runtime cleanup rejects', async () => {
    const old = makeBrowser();
    registerSession('old', old, { ...meta(), runtime: 'electron', driverRoots: DRIVER_ROOTS }, hist('old'));
    mockCleanupSessionRuntime.mockRejectedValueOnce(new Error('cleanup failed'));

    registerSession('new', makeBrowser(), meta(), hist('new'));

    await vi.waitFor(() => expect(old.deleteSession).toHaveBeenCalled());
    expect(killPids).not.toHaveBeenCalled();
  });

  it('keep becomes the default when none exists', () => {
    registerSession('s1', makeBrowser(), meta(), hist('s1'), { keep: true });
    expect(getState().currentSession).toBe('s1');
  });

  it('throws on a duplicate live session name', () => {
    registerSession('s1', makeBrowser(), meta(), hist('s1'), { name: 'a' });
    expect(() => registerSession('s2', makeBrowser(), meta(), hist('s2'), { keep: true, name: 'a' }))
      .toThrow('Session name "a" is already in use');
  });

  it('sets currentSession', () => {
    const browser = makeBrowser();
    const meta: SessionMetadata = { type: 'browser', capabilities: {}, isAttached: false };
    const history: SessionHistory = {
      sessionId: 's1',
      type: 'browser',
      startedAt: new Date().toISOString(),
      capabilities: {},
      steps: []
    };
    void registerSession('s1', browser, meta, history);
    expect(getState().currentSession).toBe('s1');
  });

  it('calls onSessionClose for the orphaned previous session', async () => {
    const state = getState();
    const tunnel = makeTunnel();
    const oldMeta: SessionMetadata = { type: 'browser', capabilities: {}, isAttached: false, provider: 'browserstack', tunnelHandle: tunnel };
    const h1: SessionHistory = { sessionId: 's1', type: 'browser', startedAt: new Date().toISOString(), capabilities: {}, steps: [] };
    state.browsers.set('s1', makeBrowser());
    state.sessionMetadata.set('s1', oldMeta);
    state.sessionHistory.set('s1', h1);
    state.currentSession = 's1';

    const newMeta: SessionMetadata = { type: 'browser', capabilities: {}, isAttached: false };
    const h2: SessionHistory = { sessionId: 's2', type: 'browser', startedAt: new Date().toISOString(), capabilities: {}, steps: [] };
    void registerSession('s2', makeBrowser(), newMeta, h2);

    // Allow fire-and-forget to complete
    await new Promise(resolve => setTimeout(resolve, 10));

    expect(mockOnSessionClose).toHaveBeenCalledWith('s1', 'browser', { status: 'passed' }, tunnel, expect.any(Object), undefined);
  });

  it('logs a warning when onSessionClose fails for the orphaned previous session', async () => {
    const state = getState();
    const error = new Error('mark failed');
    mockOnSessionClose.mockRejectedValueOnce(error);
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    state.browsers.set('s1', makeBrowser());
    state.sessionMetadata.set('s1', { type: 'browser', capabilities: {}, isAttached: false, provider: 'browserstack' });
    state.sessionHistory.set('s1', { sessionId: 's1', type: 'browser', startedAt: new Date().toISOString(), capabilities: {}, steps: [] });
    state.currentSession = 's1';

    void registerSession('s2', makeBrowser(), { type: 'browser', capabilities: {}, isAttached: false }, { sessionId: 's2', type: 'browser', startedAt: new Date().toISOString(), capabilities: {}, steps: [] });

    await vi.waitFor(() => expect(errorSpy).toHaveBeenCalledWith('[WARN] Failed to run provider onSessionClose:', error));
    errorSpy.mockRestore();
  });

  it('stops an orphaned managed tunnel when WebDriver deletion fails', async () => {
    const state = getState();
    const tunnel = makeTunnel();
    const oldBrowser = makeBrowser({ deleteSession: vi.fn().mockRejectedValue(new Error('grid unavailable')) });
    state.browsers.set('s1', oldBrowser);
    state.sessionMetadata.set('s1', {
      type: 'browser', capabilities: {}, isAttached: false, provider: 'saucelabs', tunnelHandle: tunnel,
    });
    state.sessionHistory.set('s1', { sessionId: 's1', type: 'browser', startedAt: new Date().toISOString(), capabilities: {}, steps: [] });
    state.currentSession = 's1';

    registerSession('s2', makeBrowser(), { type: 'browser', capabilities: {}, isAttached: false }, {
      sessionId: 's2', type: 'browser', startedAt: new Date().toISOString(), capabilities: {}, steps: [],
    });

    await vi.waitFor(() => expect(mockStopTunnel).toHaveBeenCalledWith(tunnel));
    expect(getState().currentSession).toBe('s2');
  });

  it('tears down a replaced session promptly even when a queued command on it is hung', async () => {
    const state = getState();
    const oldBrowser = makeBrowser();
    state.browsers.set('s1', oldBrowser);
    state.sessionMetadata.set('s1', { type: 'browser', capabilities: {}, isAttached: false });
    state.sessionHistory.set('s1', { sessionId: 's1', type: 'browser', startedAt: new Date().toISOString(), capabilities: {}, steps: [] });
    state.currentSession = 's1';
    void runInSessionQueue('s1', () => new Promise<never>(() => {}));

    registerSession('s2', makeBrowser(), { type: 'browser', capabilities: {}, isAttached: false }, {
      sessionId: 's2', type: 'browser', startedAt: new Date().toISOString(), capabilities: {}, steps: [],
    });

    await vi.waitFor(() => expect(oldBrowser.deleteSession).toHaveBeenCalledOnce());
  });

  it('does not delete an auto-detached previous session during session transition', async () => {
    const state = getState();
    const oldBrowser = makeBrowser();
    const oldMeta: SessionMetadata = { type: 'browser', capabilities: {}, isAttached: true, provider: 'external' };
    const h1: SessionHistory = { sessionId: 's1', type: 'browser', startedAt: new Date().toISOString(), capabilities: {}, steps: [] };
    state.browsers.set('s1', oldBrowser);
    state.sessionMetadata.set('s1', oldMeta);
    state.sessionHistory.set('s1', h1);
    state.currentSession = 's1';

    const newMeta: SessionMetadata = { type: 'browser', capabilities: {}, isAttached: false };
    const h2: SessionHistory = { sessionId: 's2', type: 'browser', startedAt: new Date().toISOString(), capabilities: {}, steps: [] };
    void registerSession('s2', makeBrowser(), newMeta, h2);

    // Allow fire-and-forget cleanup to complete
    await new Promise(resolve => setTimeout(resolve, 10));

    expect(oldBrowser.deleteSession).not.toHaveBeenCalled();
  });

  it('does not report, delete, or stop resources for an externally managed previous session', async () => {
    const state = getState();
    const tunnel = makeTunnel();
    const oldBrowser = makeBrowser();
    const oldMeta: SessionMetadata = {
      type: 'ios',
      capabilities: {},
      isAttached: true,
      externallyManaged: true,
      provider: 'browserstack',
      tunnelHandle: tunnel,
    };
    state.browsers.set('external-session', oldBrowser);
    state.sessionMetadata.set('external-session', oldMeta);
    state.sessionHistory.set('external-session', {
      sessionId: 'external-session',
      type: 'ios',
      startedAt: new Date().toISOString(),
      capabilities: {},
      steps: [],
    });
    state.currentSession = 'external-session';

    void registerSession('new-session', makeBrowser(), {
      type: 'browser',
      capabilities: {},
      isAttached: false,
    }, {
      sessionId: 'new-session',
      type: 'browser',
      startedAt: new Date().toISOString(),
      capabilities: {},
      steps: [],
    });

    await new Promise(resolve => setTimeout(resolve, 10));

    expect(mockOnSessionClose).not.toHaveBeenCalled();
    expect(oldBrowser.deleteSession).not.toHaveBeenCalled();
    expect(tunnel.stop).not.toHaveBeenCalled();
  });

  it('appends session_transition to previous session', () => {
    const state = getState();
    const meta: SessionMetadata = { type: 'browser', capabilities: {}, isAttached: false };
    const h1: SessionHistory = {
      sessionId: 's1',
      type: 'browser',
      startedAt: new Date().toISOString(),
      capabilities: {},
      steps: []
    };
    state.browsers.set('s1', makeBrowser());
    state.sessionMetadata.set('s1', meta);
    state.sessionHistory.set('s1', h1);
    state.currentSession = 's1';

    const h2: SessionHistory = {
      sessionId: 's2',
      type: 'browser',
      startedAt: new Date().toISOString(),
      capabilities: {},
      steps: []
    };
    void registerSession('s2', makeBrowser(), meta, h2);

    expect(h1.steps.length).toBe(1);
    expect(h1.steps[0].tool).toBe('__session_transition__');
    expect(h1.endedAt).toBeDefined();
    expect(getState().currentSession).toBe('s2');
  });
});

describe('closeSession', () => {
  it('calls deleteSession when not detached and not attached', async () => {
    const browser = makeBrowser();
    const state = getState();
    const meta: SessionMetadata = { type: 'browser', capabilities: {}, isAttached: false };
    const h: SessionHistory = {
      sessionId: 's1',
      type: 'browser',
      startedAt: new Date().toISOString(),
      capabilities: {},
      steps: []
    };
    state.browsers.set('s1', browser);
    state.sessionMetadata.set('s1', meta);
    state.sessionHistory.set('s1', h);
    state.currentSession = 's1';

    await closeSession('s1', false, false);
    expect(browser.deleteSession).toHaveBeenCalled();
    expect(state.currentSession).toBeNull();
  });

  it('skips deleteSession when detach=true', async () => {
    const browser = makeBrowser();
    const state = getState();
    const meta: SessionMetadata = { type: 'browser', capabilities: {}, isAttached: false };
    const h: SessionHistory = {
      sessionId: 's1',
      type: 'browser',
      startedAt: new Date().toISOString(),
      capabilities: {},
      steps: []
    };
    state.browsers.set('s1', browser);
    state.sessionMetadata.set('s1', meta);
    state.sessionHistory.set('s1', h);
    state.currentSession = 's1';

    await closeSession('s1', true, false);
    expect(browser.deleteSession).not.toHaveBeenCalled();
  });

  it('calls onSessionClose when provider is set on normal close', async () => {
    const browser = makeBrowser();
    const tunnel = makeTunnel();
    const state = getState();
    const meta: SessionMetadata = { type: 'browser', capabilities: {}, isAttached: false, provider: 'browserstack', tunnelHandle: tunnel };
    const h: SessionHistory = { sessionId: 's1', type: 'browser', startedAt: new Date().toISOString(), capabilities: {}, steps: [] };
    state.browsers.set('s1', browser);
    state.sessionMetadata.set('s1', meta);
    state.sessionHistory.set('s1', h);
    state.currentSession = 's1';

    await closeSession('s1', false, false);

    expect(mockOnSessionClose).toHaveBeenCalledWith('s1', 'browser', { status: 'passed' }, tunnel, browser, undefined);
    expect(browser.deleteSession).toHaveBeenCalled();
  });

  it('calls onSessionClose before deleteSession', async () => {
    const callOrder: string[] = [];
    const browser = makeBrowser();
    (browser.deleteSession as ReturnType<typeof vi.fn>).mockImplementation(async () => { callOrder.push('deleteSession'); });
    mockOnSessionClose.mockImplementation(async (_id: string, _type: string, _result: SessionResult) => { callOrder.push('onSessionClose'); });
    const state = getState();
    const meta: SessionMetadata = { type: 'browser', capabilities: {}, isAttached: false, provider: 'browserstack' };
    const h: SessionHistory = { sessionId: 's2', type: 'browser', startedAt: new Date().toISOString(), capabilities: {}, steps: [] };
    state.browsers.set('s2', browser);
    state.sessionMetadata.set('s2', meta);
    state.sessionHistory.set('s2', h);
    state.currentSession = 's2';

    await closeSession('s2', false, false);

    expect(callOrder).toEqual(['onSessionClose', 'deleteSession']);
  });

  it('still stops the tunnel when deleteSession fails while clearing state', async () => {
    const browser = makeBrowser({ deleteSession: vi.fn().mockRejectedValue(new Error('delete failed')) });
    const tunnel = makeTunnel();
    const state = getState();
    state.browsers.set('delete-failure', browser);
    state.sessionMetadata.set('delete-failure', { type: 'browser', capabilities: {}, isAttached: false, provider: 'browserstack', tunnelHandle: tunnel });
    state.sessionHistory.set('delete-failure', { sessionId: 'delete-failure', type: 'browser', startedAt: new Date().toISOString(), capabilities: {}, steps: [] });
    state.currentSession = 'delete-failure';

    await expect(closeSession('delete-failure', false, false)).rejects.toThrow('delete failed');

    expect(mockStopTunnel).toHaveBeenCalledWith(tunnel);
    expect(mockStopTunnel).toHaveBeenCalledTimes(1);
    expect(state.browsers.has('delete-failure')).toBe(false);
    expect(state.sessionMetadata.has('delete-failure')).toBe(false);
    expect(state.currentSession).toBeNull();
  });

  it('still closes the session when onSessionClose fails', async () => {
    const browser = makeBrowser();
    mockOnSessionClose.mockRejectedValue(new Error('close failed'));
    const state = getState();
    const meta: SessionMetadata = { type: 'browser', capabilities: {}, isAttached: false, provider: 'browserstack' };
    const h: SessionHistory = { sessionId: 's3', type: 'browser', startedAt: new Date().toISOString(), capabilities: {}, steps: [] };
    state.browsers.set('s3', browser);
    state.sessionMetadata.set('s3', meta);
    state.sessionHistory.set('s3', h);
    state.currentSession = 's3';

    await closeSession('s3', false, false);

    expect(browser.deleteSession).toHaveBeenCalled();
    expect(state.currentSession).toBeNull();
  });

  it('SIGKILLs the chromedriver process tree when deleteSession fails', async () => {
    const browser = makeBrowser({ deleteSession: vi.fn().mockRejectedValue(new Error('hung page')) });
    const state = getState();
    state.browsers.set('hung', browser);
    state.sessionMetadata.set('hung', { type: 'browser', capabilities: {}, isAttached: false, driverRoots: DRIVER_ROOTS });
    state.sessionHistory.set('hung', { sessionId: 'hung', type: 'browser', startedAt: new Date().toISOString(), capabilities: {}, steps: [] });
    state.currentSession = 'hung';

    await expect(closeSession('hung', false, false)).rejects.toThrow('hung page');
    expect(killPids).toHaveBeenCalledWith(DRIVER_ROOTS);
  });

  it('kills the tree captured by an in-flight close even after driverTree would return nothing', async () => {
    let finishDelete: () => void = () => {};
    const browser = makeBrowser({ deleteSession: vi.fn(() => new Promise<void>((resolve) => { finishDelete = resolve; })) });
    const state = getState();
    state.browsers.set('in-flight', browser);
    state.sessionMetadata.set('in-flight', { type: 'browser', capabilities: {}, isAttached: false, driverRoots: DRIVER_ROOTS });
    state.sessionHistory.set('in-flight', { sessionId: 'in-flight', type: 'browser', startedAt: new Date().toISOString(), capabilities: {}, steps: [] });
    state.currentSession = 'in-flight';
    vi.mocked(driverTree).mockReturnValueOnce(CHILD_TREE);

    const closed = closeSession('in-flight', false, false);
    await vi.waitFor(() => expect(browser.deleteSession).toHaveBeenCalled());
    vi.mocked(driverTree).mockReturnValue([]);

    killAllDriverTrees();
    expect(killPids).toHaveBeenCalledWith(CHILD_TREE);

    finishDelete();
    await closed;
  });

  it('forgets the captured tree once deleteSession succeeds, before the tunnel stop', async () => {
    let finishStop: () => void = () => {};
    const browser = makeBrowser();
    const state = getState();
    state.browsers.set('clean', browser);
    state.sessionMetadata.set('clean', { type: 'browser', capabilities: {}, isAttached: false, driverRoots: DRIVER_ROOTS, provider: 'browserstack', tunnelHandle: {} });
    state.sessionHistory.set('clean', { sessionId: 'clean', type: 'browser', startedAt: new Date().toISOString(), capabilities: {}, steps: [] });
    vi.mocked(driverTree).mockReturnValueOnce(CHILD_TREE).mockReturnValue([]);
    mockStopTunnel.mockImplementationOnce(() => new Promise<void>((resolve) => { finishStop = resolve; }));

    const closed = closeSession('clean', false, false);
    await vi.waitFor(() => expect(mockStopTunnel).toHaveBeenCalled());

    killAllDriverTrees();
    expect(killPids).not.toHaveBeenCalledWith(CHILD_TREE);

    finishStop();
    await closed;
  });

  it('does not re-kill the captured tree during a pending tunnel stop after deleteSession fails', async () => {
    let finishStop: () => void = () => {};
    const browser = makeBrowser({ deleteSession: vi.fn().mockRejectedValue(new Error('hung page')) });
    const state = getState();
    state.browsers.set('failed-tree', browser);
    state.sessionMetadata.set('failed-tree', { type: 'browser', capabilities: {}, isAttached: false, driverRoots: DRIVER_ROOTS, provider: 'browserstack', tunnelHandle: makeTunnel() });
    state.sessionHistory.set('failed-tree', { sessionId: 'failed-tree', type: 'browser', startedAt: new Date().toISOString(), capabilities: {}, steps: [] });
    state.currentSession = 'failed-tree';
    vi.mocked(driverTree).mockReturnValueOnce(CHILD_TREE);
    mockStopTunnel.mockImplementationOnce(() => new Promise<void>((resolve) => { finishStop = resolve; }));

    const closed = expect(closeSession('failed-tree', false, false)).rejects.toThrow('hung page');
    await vi.waitFor(() => expect(mockStopTunnel).toHaveBeenCalled());
    expect(killPids).toHaveBeenCalledWith(CHILD_TREE);
    vi.mocked(killPids).mockClear();

    killAllDriverTrees();
    expect(vi.mocked(killPids).mock.calls.every(([tree]) => tree.length === 0)).toBe(true);

    finishStop();
    await closed;
  });

  it('forgets the driver pid once deleteSession succeeds, so a later group kill cannot hit a reused pid', async () => {
    const metadata: SessionMetadata = { type: 'browser', capabilities: {}, isAttached: false, driverRoots: DRIVER_ROOTS };
    const state = getState();
    state.browsers.set('clean', makeBrowser());
    state.sessionMetadata.set('clean', metadata);
    state.sessionHistory.set('clean', { sessionId: 'clean', type: 'browser', startedAt: new Date().toISOString(), capabilities: {}, steps: [] });
    state.currentSession = 'clean';

    await closeSession('clean', false, false);
    expect(metadata.driverRoots).toBeUndefined();
    expect(killPids).not.toHaveBeenCalled();
  });

  it('skips deleteSession and kills the captured tree when the Electron runtime cleanup ends the session', async () => {
    const browser = makeBrowser();
    const state = getState();
    state.browsers.set('electron', browser);
    state.sessionMetadata.set('electron', { type: 'browser', runtime: 'electron', capabilities: {}, isAttached: false, driverRoots: DRIVER_ROOTS });
    state.sessionHistory.set('electron', { sessionId: 'electron', type: 'browser', startedAt: new Date().toISOString(), capabilities: {}, steps: [] });
    state.currentSession = 'electron';
    vi.mocked(driverTree).mockReturnValueOnce(CHILD_TREE);
    mockCleanupSessionRuntime.mockResolvedValueOnce(true);

    await closeSession('electron', false, false);

    expect(mockCleanupSessionRuntime).toHaveBeenCalledWith('electron', browser);
    expect(browser.deleteSession).not.toHaveBeenCalled();
    expect(killPids).toHaveBeenCalledWith(CHILD_TREE);
  });

  it('falls back to deleteSession when the Electron runtime cleanup rejects', async () => {
    const browser = makeBrowser();
    const state = getState();
    state.browsers.set('electron-fail', browser);
    state.sessionMetadata.set('electron-fail', { type: 'browser', runtime: 'electron', capabilities: {}, isAttached: false, driverRoots: DRIVER_ROOTS });
    state.sessionHistory.set('electron-fail', { sessionId: 'electron-fail', type: 'browser', startedAt: new Date().toISOString(), capabilities: {}, steps: [] });
    state.currentSession = 'electron-fail';
    mockCleanupSessionRuntime.mockRejectedValueOnce(new Error('cleanup failed'));

    await closeSession('electron-fail', false, false);

    expect(browser.deleteSession).toHaveBeenCalled();
    expect(killPids).not.toHaveBeenCalled();
  });

  it('rejects and removes the session when deleteSession hangs past 90s', async () => {
    vi.useFakeTimers();
    try {
      const browser = makeBrowser({ deleteSession: vi.fn(() => new Promise<void>(() => {})) });
      const state = getState();
      state.browsers.set('hung-delete', browser);
      state.sessionMetadata.set('hung-delete', { type: 'browser', capabilities: {}, isAttached: false });
      state.sessionHistory.set('hung-delete', { sessionId: 'hung-delete', type: 'browser', startedAt: new Date().toISOString(), capabilities: {}, steps: [] });
      state.currentSession = 'hung-delete';

      const closed = closeSession('hung-delete', false, false);
      const assertion = expect(closed).rejects.toThrow(/did not finish within 90s/);
      await vi.advanceTimersByTimeAsync(90_000);
      await assertion;

      expect(state.browsers.has('hung-delete')).toBe(false);
      expect(state.sessionMetadata.has('hung-delete')).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it('continues Electron teardown when runtime cleanup fails', async () => {
    const browser = makeBrowser();
    const tunnel = makeTunnel();
    const state = getState();
    mockCleanupSessionRuntime.mockRejectedValueOnce(new Error('Electron cleanup failed'));
    state.browsers.set('electron-session', browser);
    state.sessionMetadata.set('electron-session', {
      type: 'browser', runtime: 'electron', capabilities: {}, isAttached: false,
      provider: 'browserstack', tunnelHandle: tunnel,
    });
    state.sessionHistory.set('electron-session', {
      sessionId: 'electron-session', type: 'browser', startedAt: new Date().toISOString(), capabilities: {}, steps: [],
    });
    state.currentSession = 'electron-session';
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    await closeSession('electron-session', false, false);

    expect(error).toHaveBeenCalledWith('[WARN] Failed to clean up session runtime:', expect.any(Error));
    expect(browser.deleteSession).toHaveBeenCalledOnce();
    expect(mockStopTunnel).toHaveBeenCalledWith(tunnel);
    expect(state.browsers.has('electron-session')).toBe(false);
    expect(state.sessionMetadata.has('electron-session')).toBe(false);
    expect(state.currentSession).toBeNull();
    error.mockRestore();
  });

  it('does not call onSessionClose when detach=true', async () => {
    const browser = makeBrowser();
    const state = getState();
    const meta: SessionMetadata = { type: 'browser', capabilities: {}, isAttached: false, provider: 'browserstack' };
    const h: SessionHistory = { sessionId: 's4', type: 'browser', startedAt: new Date().toISOString(), capabilities: {}, steps: [] };
    state.browsers.set('s4', browser);
    state.sessionMetadata.set('s4', meta);
    state.sessionHistory.set('s4', h);
    state.currentSession = 's4';

    await closeSession('s4', true, false);

    expect(mockOnSessionClose).not.toHaveBeenCalled();
  });

  it('passes failed status when session has error steps', async () => {
    const browser = makeBrowser();
    const state = getState();
    const meta: SessionMetadata = { type: 'browser', capabilities: {}, isAttached: false, provider: 'browserstack' };
    const h: SessionHistory = {
      sessionId: 's5', type: 'browser', startedAt: new Date().toISOString(), capabilities: {},
      steps: [{ index: 1, tool: 'navigate', params: {}, status: 'error', error: 'page not found', durationMs: 0, timestamp: new Date().toISOString() }]
    };
    state.browsers.set('s5', browser);
    state.sessionMetadata.set('s5', meta);
    state.sessionHistory.set('s5', h);
    state.currentSession = 's5';

    await closeSession('s5', false, false);

    expect(mockOnSessionClose).toHaveBeenCalledWith('s5', 'browser', { status: 'failed', reason: 'page not found' }, undefined, browser, undefined);
  });
});

describe('closeSession trace lifecycle', () => {
  let tempDir: string;

  beforeEach(() => {
    tempDir = mkdtempSync(join(tmpdir(), 'trace-test-'));
    vi.spyOn(process, 'cwd').mockReturnValue(tempDir);
  });

  afterEach(() => {
    rmSync(tempDir, { recursive: true, force: true });
  });

  it('writes a non-empty zip to .trace/ and removes the trace session from memory', async () => {
    setupTracedSession('s-trace-close');
    await closeSession('s-trace-close', false, false);

    const traceDir = join(tempDir, '.trace');
    const files = readdirSync(traceDir);
    expect(files).toHaveLength(1);
    expect(files[0]).toMatch(/\.zip$/);
    expect(statSync(join(traceDir, files[0])).size).toBeGreaterThan(0);
    expect(getTraceSession('s-trace-close')).toBeUndefined();
  });

  it('does not create .trace/ when trace is disabled', async () => {
    const state = getState();
    state.browsers.set('s-no-trace', makeBrowser());
    state.currentSession = 's-no-trace';
    state.sessionMetadata.set('s-no-trace', { type: 'browser', capabilities: {}, isAttached: false });
    state.sessionHistory.set('s-no-trace', { sessionId: 's-no-trace', type: 'browser', startedAt: new Date().toISOString(), capabilities: {}, steps: [] });

    await closeSession('s-no-trace', false, false);

    expect(existsSync(join(tempDir, '.trace'))).toBe(false);
  });
});

describe('registerSession orphaned trace cleanup', () => {
  let tempDir: string;

  beforeEach(() => {
    tempDir = mkdtempSync(join(tmpdir(), 'trace-orphan-'));
    vi.spyOn(process, 'cwd').mockReturnValue(tempDir);
  });

  afterEach(() => {
    rmSync(tempDir, { recursive: true, force: true });
  });

  it('finalizes trace zip for an orphaned session when a new session starts', async () => {
    setupTracedSession('s-orphan');

    const newMeta: SessionMetadata = { type: 'browser', capabilities: {}, isAttached: false };
    const newHistory: SessionHistory = { sessionId: 's-new', type: 'browser', startedAt: new Date().toISOString(), capabilities: {}, steps: [] };
    void registerSession('s-new', makeBrowser(), newMeta, newHistory);

    // The orphan cleanup is fire-and-forget; wait for it to settle
    await vi.waitFor(() => {
      expect(getTraceSession('s-orphan')).toBeUndefined();
    });

    const files = readdirSync(join(tempDir, '.trace'));
    expect(files).toHaveLength(1);
    expect(files[0]).toMatch(/\.zip$/);
  });
});

describe('closeSession overlap', () => {
  it('shares one teardown between overlapping closes', async () => {
    const { closeSession } = await import('../../src/session/lifecycle');
    const { getState } = await import('../../src/session/state');
    const deleteSession = vi.fn(() => new Promise<void>((r) => setTimeout(r, 10)));
    const state = getState();
    state.browsers.set('overlap1', { deleteSession } as unknown as WebdriverIO.Browser);
    state.sessionMetadata.set('overlap1', { type: 'browser', capabilities: {}, isAttached: false });
    await Promise.all([closeSession('overlap1', false, false), closeSession('overlap1', false, false)]);
    expect(deleteSession).toHaveBeenCalledTimes(1);
    expect(state.browsers.has('overlap1')).toBe(false);
  });
});

describe('agent artifactsDir disposal', () => {
  const createdDirs: string[] = [];
  const hist = (id: string): SessionHistory => ({ sessionId: id, type: 'browser', startedAt: new Date().toISOString(), capabilities: {}, steps: [] });
  const meta = (): SessionMetadata => ({ type: 'browser', capabilities: {}, isAttached: false });
  const makeAgentBrowser = (overrides: Record<string, unknown> = {}) => makeBrowser({
    options: {},
    capabilities: { browserName: 'chrome' },
    sessionId: 'agent-stub',
    isBidi: false,
    isMobile: false,
    getUrl: vi.fn().mockResolvedValue('about:blank'),
    getTitle: vi.fn().mockResolvedValue(''),
    execute: vi.fn().mockResolvedValue(undefined),
    getWindowHandles: vi.fn().mockResolvedValue(['main']),
    ...overrides,
  });

  afterEach(() => {
    while (createdDirs.length) rmSync(createdDirs.pop()!, { recursive: true, force: true });
  });

  it.each([
    ['closes normally', false, false, undefined],
    ['detaches', true, false, undefined],
    ['fails deleteSession', false, false, new Error('gone')],
  ] as const)('removes the temp wdio-agent dir when a session %s', async (_label, detach, isAttached, deleteErr) => {
    const browser = makeAgentBrowser(deleteErr ? { deleteSession: vi.fn().mockRejectedValue(deleteErr) } : {});
    registerSession('s-agent', browser, meta(), hist('s-agent'));
    const agent = (await agentFor())!;
    const dir = agent.session.artifactsDir;
    createdDirs.push(dir);
    expect(existsSync(dir)).toBe(true);

    await (deleteErr ? expect(closeSession('s-agent', detach, isAttached)).rejects.toThrow(deleteErr.message) : closeSession('s-agent', detach, isAttached));
    expect(existsSync(dir)).toBe(false);
  });

  it.each([
    ['another session', 's-new'],
    ['a new handle for the same sessionId', 's-old'],
  ] as const)('removes the temp wdio-agent dir when a session is replaced by %s', async (_label, nextId) => {
    registerSession('s-old', makeAgentBrowser(), meta(), hist('s-old'));
    const agent = (await agentFor())!;
    const dir = agent.session.artifactsDir;
    createdDirs.push(dir);
    expect(existsSync(dir)).toBe(true);

    registerSession(nextId, makeBrowser(), meta(), hist(nextId));
    await vi.waitFor(() => expect(existsSync(dir)).toBe(false));
  });
});
