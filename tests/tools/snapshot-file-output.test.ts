import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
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
const { parseOutputMode, pruneStaleOutputFiles } = await import('../../src/utils/file-output');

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
    expect(result.content[0].text).toContain('1 interactive element');
  });

  it('writes untruncated snapshot to a file with owner-only permissions when outputMode is "file"', async () => {
    const sampleTree = [
      '- document "Checkout"',
      '  - button "Pay now" [ref=e1]',
      '  - textbox "Card number" [ref=e2]',
    ].join('\n');
    snapshotFn.mockResolvedValue({
      text: sampleTree,
      notes: ['Note: full page'],
    });

    const routedSnapshot = withSessionTarget('snapshot', snapshotTool);
    const result = await call(routedSnapshot, { outputMode: 'file' });

    expect(snapshotFn).toHaveBeenCalledWith({
      interactive: true,
      scope: undefined,
      viewport: false,
      selectors: undefined,
    });
    const message = result.content[0].text;
    expect(message).toContain('Snapshot written to ');
    expect(message).toContain('root: document "Checkout"');
    expect(message).toContain('2 refs');
    expect(message).toContain('4 lines');

    const match = message.match(/Snapshot written to ([^\s]+) \(/);
    expect(match).not.toBeNull();
    const filePath = match![1];
    expect(existsSync(filePath)).toBe(true);
    expect(readFileSync(filePath, 'utf8')).toBe(`${sampleTree}\nNote: full page`);
    if (process.platform !== 'win32') {
      expect(statSync(filePath).mode & 0o777).toBe(0o600);
      expect(statSync(dirname(filePath)).mode & 0o777).toBe(0o700);
    }
    await closeSession('sess-11112222-3333', false, false);
  });

  it('respects WDIO_MCP_OUTPUT_MODE=file and WDIO_MCP_OUTPUT_DIR env vars, and allows inline override', async () => {
    process.env.WDIO_MCP_OUTPUT_MODE = 'file';
    process.env.WDIO_MCP_OUTPUT_DIR = tempDir;
    snapshotFn.mockResolvedValue({
      text: '- main\n  - link "Docs" [ref=e4]',
    });

    const envSnapshotTool = withSessionTarget(
      'snapshot',
      createSnapshotTool(parseOutputMode(process.env.WDIO_MCP_OUTPUT_MODE)),
    );
    const fileResult = await call(envSnapshotTool, {});
    expect(fileResult.content[0].text).toContain(`Snapshot written to ${tempDir}`);
    expect(fileResult.content[0].text).toContain('1 refs');

    const inlineResult = await call(envSnapshotTool, { outputMode: 'inline' });
    expect(inlineResult.content[0].text).toBe('- main\n  - link "Docs" [ref=e4]');
  });

  it('writes find results to a file when outputMode is "file"', async () => {
    runFn.mockResolvedValue({
      text: '- form [ref=e1]\n  - button "Submit" [ref=e2]',
    });

    const routedSnapshot = withSessionTarget('snapshot', snapshotTool);
    const result = await call(routedSnapshot, {
      find: 'Submit',
      outputMode: 'file',
      outputDir: tempDir,
    });

    expect(result.content[0].text).toContain('Snapshot written to ');
    expect(result.content[0].text).toContain('2 refs');
    const match = result.content[0].text.match(/Snapshot written to ([^\s]+) \(/);
    expect(match).not.toBeNull();
    expect(readFileSync(match![1], 'utf8')).toContain('button "Submit" [ref=e2]');
  });

  it('writes get_elements output to a file when outputMode is "file"', async () => {
    mockGetSnapshot.mockResolvedValue({
      text: [
        '- main',
        '  - button "Save" [ref=e1] -> #save',
        '  - button "Cancel" [ref=e2] -> #cancel',
      ].join('\n'),
    });

    const result = await sessionContext.run({ sessionId: 'sess-11112222-3333' }, () =>
      call(getElementsTool, { outputMode: 'file', outputDir: tempDir }),
    );

    expect(result.content[0].text).toContain('Elements written to ');
    expect(result.content[0].text).toContain('root: main, 2 refs, 3 lines,');
    const match = result.content[0].text.match(/Elements written to ([^\s]+) \(/);
    expect(match).not.toBeNull();
    expect(readFileSync(match![1], 'utf8')).toContain('#save');
  });

  it('names files per session and cleans them up when closeSession runs', async () => {
    registerSession(
      'aaaa1111-0000',
      makeFakeBrowser('aaaa1111-0000'),
      { type: 'browser', capabilities: {}, isAttached: false, provider: 'local' },
      {
        sessionId: 'aaaa1111-0000',
        type: 'browser',
        startedAt: new Date().toISOString(),
        capabilities: {},
        steps: [],
      },
      { name: 'alpha' },
    );
    registerSession(
      'bbbb2222-0000',
      makeFakeBrowser('bbbb2222-0000'),
      { type: 'browser', capabilities: {}, isAttached: false, provider: 'local' },
      {
        sessionId: 'bbbb2222-0000',
        type: 'browser',
        startedAt: new Date().toISOString(),
        capabilities: {},
        steps: [],
      },
      { keep: true, name: 'beta' },
    );

    snapshotFn.mockResolvedValue({ text: '- main\n  - button "Go" [ref=e1]' });
    const routedSnapshot = withSessionTarget('snapshot', snapshotTool);

    const alphaRes = await call(routedSnapshot, {
      session: 'alpha',
      outputMode: 'file',
      outputDir: tempDir,
    });
    const betaRes = await call(routedSnapshot, {
      session: 'beta',
      outputMode: 'file',
      outputDir: tempDir,
    });

    expect(alphaRes.content[0].text).toBe('[session: alpha (aaaa1111)]');
    expect(betaRes.content[0].text).toBe('[session: beta (bbbb2222)]');

    const alphaPath = alphaRes.content[1].text.match(/Snapshot written to ([^\s]+) \(/)![1];
    const betaPath = betaRes.content[1].text.match(/Snapshot written to ([^\s]+) \(/)![1];

    expect(alphaPath).toContain('alpha-aaaa1111-snapshot-');
    expect(betaPath).toContain('beta-bbbb2222-snapshot-');
    expect(existsSync(alphaPath)).toBe(true);
    expect(existsSync(betaPath)).toBe(true);

    await closeSession('aaaa1111-0000', false, false);
    expect(existsSync(alphaPath)).toBe(false);
    expect(existsSync(betaPath)).toBe(true);

    await closeSession('bbbb2222-0000', false, false);
    expect(existsSync(betaPath)).toBe(false);
  });

  it('rejects late file writes when a session was already closed or replaced', async () => {
    snapshotFn.mockImplementation(async () => {
      await closeSession('sess-11112222-3333', false, false);
      return { text: '- main\n  - button "Late" [ref=e1]' };
    });

    const routedSnapshot = withSessionTarget('snapshot', snapshotTool);
    const result = await call(routedSnapshot, { outputMode: 'file', outputDir: tempDir });

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('session is already closed or inactive');
    expect(readdirSync(tempDir)).toEqual([]);
  });

  it('rejects invalid WDIO_MCP_OUTPUT_MODE values', () => {
    expect(() => parseOutputMode('invalid')).toThrow(
      'Invalid WDIO_MCP_OUTPUT_MODE value "invalid". Accepted values: inline, file.',
    );
  });

  it('rejects shared writable output directories without the sticky bit', async () => {
    if (process.platform === 'win32') return;
    chmodSync(tempDir, 0o777);
    snapshotFn.mockResolvedValue({ text: '- main\n  - button "Go" [ref=e1]' });

    const routedSnapshot = withSessionTarget('snapshot', snapshotTool);
    const result = await call(routedSnapshot, { outputMode: 'file', outputDir: tempDir });

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('shared writable directories must have the sticky bit set');
  });

  it('creates a private 0700 subdirectory inside a shared 0755 outputDir and notes it in the result', async () => {
    if (process.platform === 'win32') return;
    chmodSync(tempDir, 0o755);
    snapshotFn.mockResolvedValue({ text: '- main\n  - button "Go" [ref=e1]' });

    const routedSnapshot = withSessionTarget('snapshot', snapshotTool);
    const result = await call(routedSnapshot, { outputMode: 'file', outputDir: tempDir });

    expect(result.isError).toBeUndefined();
    const message = result.content[0].text;
    expect(message).toContain('written to private 0700 subdirectory because outputDir is shared');
    const match = message.match(/Snapshot written to ([^\s]+) \(/);
    expect(match).not.toBeNull();
    const filePath = match![1];
    expect(dirname(filePath)).not.toBe(tempDir);
    expect(dirname(filePath).startsWith(join(tempDir, 'wdio-mcp-outputs-'))).toBe(true);
    expect(statSync(tempDir).mode & 0o777).toBe(0o755);
    expect(statSync(dirname(filePath)).mode & 0o777).toBe(0o700);
    await closeSession('sess-11112222-3333', false, false);
    expect(existsSync(dirname(filePath))).toBe(false);
  });

  it('prunes orphaned wdio-mcp-outputs-* directories and stale output files on startup while keeping active files', async () => {
    const staleSubdir = join(tempDir, 'wdio-mcp-outputs-999999999-stale');
    mkdirSync(staleSubdir, { mode: 0o700 });
    chmodSync(staleSubdir, 0o700);
    const staleSubdirFile = join(staleSubdir, 'old-sess-snapshot-1700000000000-999999999-deadbeef.txt');
    writeFileSync(staleSubdirFile, 'orphaned snapshot', { mode: 0o600 });

    const staleDirectFile = join(tempDir, 'old-sess-elements-1700000000000-999999999-cafebabe.toon');
    writeFileSync(staleDirectFile, 'orphaned elements', { mode: 0o600 });
    const unrelatedUserFile = join(tempDir, 'notes.txt');
    writeFileSync(unrelatedUserFile, 'keep me');

    snapshotFn.mockResolvedValue({ text: '- main\n  - button "Active" [ref=e1]' });
    const routedSnapshot = withSessionTarget('snapshot', snapshotTool);
    const activeResult = await call(routedSnapshot, { outputMode: 'file', outputDir: tempDir });
    const activeFile = activeResult.content[0].text.match(/Snapshot written to ([^\s]+) \(/)![1];

    pruneStaleOutputFiles(tempDir);

    expect(existsSync(staleSubdirFile)).toBe(false);
    expect(existsSync(staleSubdir)).toBe(false);
    expect(existsSync(staleDirectFile)).toBe(false);
    expect(existsSync(unrelatedUserFile)).toBe(true);
    expect(existsSync(activeFile)).toBe(true);
  });
});
