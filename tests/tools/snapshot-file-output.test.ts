import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const snapshotFn = vi.fn();
const runFn = vi.fn();
const mockGetSnapshot = vi.fn();

const fakeAgent = {
  snapshot: snapshotFn,
  run: runFn,
  session: { isWeb: true },
  actions: [],
};

vi.mock('../../src/session/agent', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  agentFor: vi.fn(async () => fakeAgent),
}));

vi.mock('@wdio/elements', () => ({
  getSnapshot: (...args: unknown[]) => mockGetSnapshot(...args),
}));

const { createSnapshotTool, snapshotTool } = await import('../../src/tools/snapshot.tool');
const { getElementsTool } = await import('../../src/tools/get-elements.tool');
const { getState } = await import('../../src/session/state');
const { closeSession, registerSession } = await import('../../src/session/lifecycle');
const { sessionContext, withSessionTarget } = await import('../../src/session/routing');
const { parseOutputMode } = await import('../../src/utils/file-output');

type Result = { content: { type: string; text: string }[]; isError?: boolean };
const call = (tool: unknown, args: Record<string, unknown>) =>
  (tool as (a: Record<string, unknown>) => Promise<Result>)(args);

function makeFakeBrowser(sessionId: string): WebdriverIO.Browser {
  return {
    sessionId,
    deleteSession: vi.fn(async () => {}),
    isAndroid: false,
    isIOS: false,
  } as unknown as WebdriverIO.Browser;
}

describe('snapshot & get_elements file output mode (#178)', () => {
  let tempDir: string;
  const savedOutputMode = process.env.WDIO_MCP_OUTPUT_MODE;
  const savedOutputDir = process.env.WDIO_MCP_OUTPUT_DIR;

  beforeEach(() => {
    vi.clearAllMocks();
    tempDir = mkdtempSync(join(tmpdir(), 'wdio-mcp-test-'));
    delete process.env.WDIO_MCP_OUTPUT_MODE;
    delete process.env.WDIO_MCP_OUTPUT_DIR;

    const state = getState();
    state.browsers.clear();
    state.sessionMetadata.clear();
    state.sessionHistory.clear();
    state.currentSession = null;

    registerSession(
      'sess-11112222-3333',
      makeFakeBrowser('sess-11112222-3333'),
      { type: 'browser', capabilities: {}, isAttached: false, provider: 'local' },
      {
        sessionId: 'sess-11112222-3333',
        type: 'browser',
        startedAt: new Date().toISOString(),
        capabilities: {},
        steps: [],
      },
    );
  });

  afterEach(() => {
    if (savedOutputMode === undefined) {
      delete process.env.WDIO_MCP_OUTPUT_MODE;
    } else {
      process.env.WDIO_MCP_OUTPUT_MODE = savedOutputMode;
    }

    if (savedOutputDir === undefined) {
      delete process.env.WDIO_MCP_OUTPUT_DIR;
    } else {
      process.env.WDIO_MCP_OUTPUT_DIR = savedOutputDir;
    }

    rmSync(tempDir, { recursive: true, force: true });
  });

  it('defaults to inline mode and passes maxChars to agent.snapshot', async () => {
    snapshotFn.mockResolvedValue({
      text: '- main\n  - button "Save" [ref=e1]',
      notes: ['1 interactive element'],
    });

    const routedSnapshot = withSessionTarget('snapshot', snapshotTool);
    const result = await call(routedSnapshot, {});
    expect(snapshotFn).toHaveBeenCalledWith({
      interactive: true,
      scope: undefined,
      viewport: false,
      selectors: undefined,
      maxChars: 12000,
    });
    expect(result.content[0].text).toContain('button "Save" [ref=e1]');
  });

  it('writes untruncated snapshot to a file and cleans up on closeSession', async () => {
    const sampleTree = '- document "Checkout"\n  - button "Pay now" [ref=e1]\n  - textbox "Card" [ref=e2]';
    snapshotFn.mockResolvedValue({ text: sampleTree, notes: ['Note: full page'] });

    const routedSnapshot = withSessionTarget('snapshot', snapshotTool);
    const result = await call(routedSnapshot, { outputMode: 'file', outputDir: tempDir });
    expect(result.isError).toBeUndefined();
    expect(snapshotFn).toHaveBeenCalledWith({
      interactive: true,
      scope: undefined,
      viewport: false,
      selectors: undefined,
    });

    const match = result.content[0].text.match(/^Snapshot written to (.+) \(root: document "Checkout", 2 refs, 4 lines, \d+ bytes\)$/);
    expect(match).not.toBeNull();
    const filePath = match![1];
    expect(dirname(filePath)).toBe(tempDir);
    expect(readFileSync(filePath, 'utf8')).toBe(`${sampleTree}\nNote: full page`);
    if (process.platform !== 'win32') {
      expect(statSync(filePath).mode & 0o777).toBe(0o600);
    }

    await closeSession('sess-11112222-3333', false, false);
    expect(existsSync(filePath)).toBe(false);
  });

  it('supports snapshot find and get_elements in file mode', async () => {
    runFn.mockResolvedValue({ text: '- button "Login" [ref=e5]' });
    mockGetSnapshot.mockResolvedValue({ text: '- link "Home" [ref=e1] selector=a.home' });

    const routedSnapshot = withSessionTarget('snapshot', createSnapshotTool('file'));
    const findResult = await call(routedSnapshot, { find: 'Login', outputDir: tempDir });
    expect(findResult.content[0].text).toMatch(/^Snapshot written to .+ \(root: button "Login", 1 refs,/);

    const elemResult = await sessionContext.run({ sessionId: 'sess-11112222-3333' }, () =>
      call(getElementsTool, { outputMode: 'file', outputDir: tempDir }),
    );
    expect(elemResult.content[0].text).toMatch(/^Elements written to .+ \(root: link "Home", 1 refs,/);
  });

  it('honors WDIO_MCP_OUTPUT_MODE and rejects invalid values', () => {
    expect(parseOutputMode(undefined)).toBe('inline');
    expect(parseOutputMode('FILE')).toBe('file');
    expect(() => parseOutputMode('invalid')).toThrow(/Invalid WDIO_MCP_OUTPUT_MODE/);
  });
});
