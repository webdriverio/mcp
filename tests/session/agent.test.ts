import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getState } from '../../src/session/state';

const run = vi.fn();
const snapshot = vi.fn();
const dispose = vi.fn().mockResolvedValue(undefined);
const session = { isWeb: true, abandon: vi.fn() };
let actions: { name: string }[] = [];
const ALL_STEPS = ['click', 'fill', 'select', 'check', 'uncheck', 'press'].map((name) => ({ name }));
const createAgentSession = vi.fn(async (browser: unknown) => ({ browser, run, snapshot, dispose, session, get actions() { return actions; } }));
vi.mock('@wdio/session/agent', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  createAgentSession: (...args: unknown[]) => createAgentSession(...(args as [unknown])),
}));

const { SessionError } = await import('@wdio/session/agent');
const { agentFor, disposeAgent, errorResult, pageReport, runAction, APP_CHANGES_HINT } = await import('../../src/session/agent');
const { performActionsTool, pressKeyTool, selectOptionTool } = await import('../../src/tools/page-input.tool');
const { clickTool } = await import('../../src/tools/click.tool');
const { snapshotTool, snapshotToolDefinition } = await import('../../src/tools/snapshot.tool');
const { tapElementTool } = await import('../../src/tools/gestures.tool');

type Result = { content: { type: string; text: string }[]; isError?: boolean };
const call = (tool: unknown, args: Record<string, unknown>) => (tool as (a: Record<string, unknown>) => Promise<Result>)(args);

function startSession(type: 'browser' | 'android' | 'ios', runtime?: 'electron') {
  const state = getState();
  state.browsers.set('s1', { getUrl: vi.fn() } as unknown as WebdriverIO.Browser);
  state.currentSession = 's1';
  session.isWeb = type === 'browser';
  state.sessionMetadata.set('s1', { type, ...(runtime ? { runtime } : {}), capabilities: {}, isAttached: false });
}

beforeEach(() => {
  const state = getState();
  state.browsers.clear();
  state.sessionMetadata.clear();
  state.currentSession = null;
  run.mockReset();
  session.abandon.mockReset();
  snapshot.mockReset();
  dispose.mockReset().mockResolvedValue(undefined);
  createAgentSession.mockClear();
  actions = ALL_STEPS;
  session.isWeb = true;
});

describe('agentFor', () => {
  it('creates one agent session per browser with the MCP hints, recording the page', async () => {
    startSession('browser');
    const first = await agentFor();
    const second = await agentFor();
    expect(first).toBe(second);
    expect(createAgentSession).toHaveBeenCalledTimes(1);
    expect(createAgentSession).toHaveBeenCalledWith(expect.anything(), { name: 'mcp', hint: expect.any(Function), recordPage: true });
  });

  it('creates an agent session for app sessions without recording the page', async () => {
    startSession('android');
    expect(await agentFor()).toBeDefined();
    expect(createAgentSession).toHaveBeenCalledWith(expect.anything(), { name: 'mcp', hint: expect.any(Function), recordPage: false });
  });

  it.each([
    ['ios', undefined, 'start_session({"platform":"ios"})'],
    ['android', undefined, 'start_session({"platform":"android"})'],
    ['browser', 'electron', 'start_session({"platform":"electron"})'],
  ] as const)('names the %s platform in hints (runtime %s)', async (type, runtime, expected) => {
    startSession(type, runtime);
    await agentFor();
    const [, options] = createAgentSession.mock.calls[0] as unknown as [unknown, { hint: (command: string) => string }];
    expect(options.hint('open')).toBe(expected);
  });

  it('has none before a session starts', () => {
    expect(agentFor()).toBeUndefined();
  });

  it('disposeAgent disposes the cached agent, clears the cache, and ignores failures', async () => {
    startSession('browser');
    const browser = getState().browsers.get('s1')!;
    await disposeAgent(browser);
    expect(dispose).not.toHaveBeenCalled();

    await agentFor();
    await disposeAgent(browser);
    expect(session.abandon).toHaveBeenCalledTimes(1);
    expect(dispose).toHaveBeenCalledTimes(1);
    expect(session.abandon.mock.invocationCallOrder[0]).toBeLessThan(dispose.mock.invocationCallOrder[0]);

    session.abandon.mockImplementationOnce(() => { throw new Error('abandon error'); });
    await agentFor();
    await expect(disposeAgent(browser)).resolves.toBeUndefined();
    expect(dispose).toHaveBeenCalledTimes(2);

    await agentFor();
    expect(createAgentSession).toHaveBeenCalledTimes(3);

    dispose.mockRejectedValueOnce(new Error('cleanup error'));
    await expect(disposeAgent(browser)).resolves.toBeUndefined();

    createAgentSession.mockRejectedValueOnce(new Error('init failed'));
    const failed = agentFor();
    await expect(disposeAgent(browser)).resolves.toBeUndefined();
    await expect(failed).rejects.toThrow('init failed');
  });
});

describe('pageReport', () => {
  it('returns the url and the snapshot text', async () => {
    snapshot.mockResolvedValue({ text: 'button "Go" [ref=e1]', refs: 1, tooBig: false, page: { url: 'https://a.test', title: 'A' } });
    expect(await pageReport({ snapshot } as never)).toBe('Page: https://a.test\nbutton "Go" [ref=e1]');
    expect(snapshot).toHaveBeenCalledWith({ interactive: true, maxChars: 1500 });
  });

  it('summarizes a big page', async () => {
    snapshot.mockResolvedValue({ text: 'Snapshot: …', refs: 42, tooBig: true, page: { url: 'https://a.test', title: 'A' } });
    expect(await pageReport({ snapshot } as never)).toBe('Page: https://a.test · "A" · 42 interactive elements. `snapshot({"find":"<text>"})` gets the ones you need with their refs.');
  });
});

describe('runAction', () => {
  it('returns the change report', async () => {
    run.mockResolvedValue({ text: 'Clicked e3\nChanges:\n+ status "Saved"' });
    const result = await runAction({ run, session } as never, 'click', { target: 'e3' }, 'Clicked.');
    expect(result.content[0]).toEqual({ type: 'text', text: 'Clicked e3\nChanges:\n+ status "Saved"' });
  });

  it('turns errors into tool errors with the hint, unchanged', async () => {
    run.mockRejectedValue(new SessionError('REF_STALE', 'e9 no longer exists on the page.', { hint: 'Run `snapshot()` to get fresh refs.' }));
    const result = await runAction({ run, session } as never, 'click', { target: 'e9' }, 'Clicked.');
    expect(result.isError).toBe(true);
    expect(result.content[0]).toEqual({ type: 'text', text: 'e9 no longer exists on the page.\nRun `snapshot()` to get fresh refs.' });
  });
});

describe('errorResult', () => {
  const endedWith = (platform: string) => `This session has ended. If you did not close it, start a new one with \`start_session({"platform":"${platform}"})\`.`;
  const ENDED = endedWith('browser');
  const CLOSED_MESSAGE = 'WebDriver Bidi command "script.callFunction" with id 7 got no result: the browser or the driver closed the connection';
  const closed = () => Object.assign(new Error(CLOSED_MESSAGE), { name: 'session ended' });

  beforeEach(() => startSession('browser'));

  it.each([['ios', undefined, 'ios'], ['browser', 'electron', 'electron']] as const)('names the %s session platform when it has ended', (type, runtime, platform) => {
    startSession(type, runtime);
    expect(errorResult(closed())).toEqual({ isError: true, content: [{ type: 'text', text: `${CLOSED_MESSAGE}\n${endedWith(platform)}` }] });
  });

  it('reports an ended session wrapped by SessionError', () => {
    const wrapped = new SessionError('INTERNAL', 'got no result', { cause: closed() });
    expect(errorResult(wrapped)).toEqual({ isError: true, content: [{ type: 'text', text: `got no result\n${ENDED}` }] });
  });

  it('reports an ended session thrown by webdriver directly', () => {
    expect(errorResult(closed()).content[0]).toEqual({ type: 'text', text: `${CLOSED_MESSAGE}\n${ENDED}` });
  });

  it('keeps the message of a SESSION_DIED SessionError and adds the ended-session note', () => {
    expect(errorResult(new SessionError('SESSION_DIED', 'gone')).content[0]).toEqual({ type: 'text', text: `gone\n${ENDED}` });
  });

  it('leaves out the ended-session note when asked, as start and attach do', () => {
    expect(errorResult(closed(), 'Error starting session', { ended: false }).content[0]).toEqual({ type: 'text', text: `Error starting session: ${CLOSED_MESSAGE}` });
  });

  it('keeps a distinctive error name and adds the context prefix', () => {
    const stale = Object.assign(new Error('element is gone'), { name: 'stale element reference' });
    expect(errorResult(stale, 'Error clicking').content[0]).toEqual({ type: 'text', text: 'Error clicking: stale element reference: element is gone' });
  });

  it('keeps the message of any other error', () => {
    expect(errorResult(new Error('boom'))).toEqual({ isError: true, content: [{ type: 'text', text: 'boom' }] });
  });
});

describe('browser tools', () => {
  it('click_element clicks refs through the agent session', async () => {
    startSession('browser');
    run.mockResolvedValue({ text: 'Clicked e4 (button "Login")' });
    const result = await call(clickTool, { selector: 'e4' });
    expect(run).toHaveBeenCalledWith('click', { target: 'e4' });
    expect(result.content[0].text).toBe('Clicked e4 (button "Login")');
  });

  it('perform_actions runs actions in order and stops at the first failure', async () => {
    startSession('browser');
    run
      .mockResolvedValueOnce({ text: 'Filled e2' })
      .mockRejectedValueOnce(new Error('e99 was never assigned in this session.'));
    const result = await call(performActionsTool, {
      actions: [
        { action: 'fill', selector: 'e2', value: 'Ada' },
        { action: 'click', selector: 'e99' },
        { action: 'press', value: 'Enter' },
      ],
    });
    expect(run.mock.calls).toEqual([
      ['fill', { target: 'e2', text: 'Ada' }],
      ['click', { target: 'e99' }],
    ]);
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toBe('Filled e2\n✖ click e99: e99 was never assigned in this session.\n1 later action skipped.');
  });

  it('perform_actions keeps going when a step opens a listbox or dialog', async () => {
    startSession('browser');
    run
      .mockResolvedValueOnce({ text: 'Clicked e2', changes: { kind: 'changed', added: ['listbox "Country" [ref=e9]', 'option "Austria" [ref=e10]'], omitted: 0 } })
      .mockResolvedValueOnce({ text: 'Clicked e10', changes: { kind: 'changed', added: ['Opened dialog "Choose Date" [ref=e40]'], omitted: 0 } })
      .mockResolvedValueOnce({ text: 'Clicked e41' });
    const result = await call(performActionsTool, {
      actions: [{ action: 'click', selector: 'e2' }, { action: 'click', selector: 'e10' }, { action: 'click', selector: 'e41' }],
    });
    expect(run).toHaveBeenCalledTimes(3);
    expect(result.content[0].text).not.toContain('skipped');
  });

  it('perform_actions stops before a key press when a click changed the page', async () => {
    startSession('browser');
    run.mockResolvedValueOnce({ text: 'Clicked e2', changes: { kind: 'changed', added: ['dialog "Confirm" [ref=e8]'], omitted: 0 } });
    const result = await call(performActionsTool, { actions: [{ action: 'click', selector: 'e2' }, { action: 'press', value: 'Enter' }] });
    expect(run).toHaveBeenCalledTimes(1);
    expect(result.isError).toBeUndefined();
    expect(result.content[0].text).toBe('Clicked e2\n1 later action skipped: the page changed before a key press, so focus may not be where you expected. Check it (or click the element), then continue.');
  });

  it('perform_actions stops before a key press when a click removed elements', async () => {
    startSession('browser');
    run.mockResolvedValueOnce({ text: 'Clicked e2', changes: { kind: 'removed', removed: 3 } });
    const result = await call(performActionsTool, { actions: [{ action: 'click', selector: 'e2' }, { action: 'press', value: 'Enter' }] });
    expect(run).toHaveBeenCalledTimes(1);
    expect(result.content[0].text).toContain('1 later action skipped: the page changed before a key press');
  });

  it.each([
    ['fill', { action: 'fill', selector: 'e2', value: 'Ada' }, { kind: 'changed', added: ['listbox "Suggestions" [ref=e9]'], omitted: 0 }],
    ['press', { action: 'press', value: 'ArrowDown' }, { kind: 'changed', added: ['option "Ada" [ref=e10]'], omitted: 0 }],
    ['click without changes', { action: 'click', selector: 'e2' }, undefined],
  ])('perform_actions presses after a %s', async (_name, first, changes) => {
    startSession('browser');
    run
      .mockResolvedValueOnce({ text: 'Step 1', changes })
      .mockResolvedValueOnce({ text: 'Pressed Enter' });
    const result = await call(performActionsTool, { actions: [first, { action: 'press', value: 'Enter' }] });
    expect(run).toHaveBeenCalledTimes(2);
    expect(result.content[0].text).toBe('Step 1\nPressed Enter');
  });

  it('perform_actions stops after a step that loads a new page', async () => {
    startSession('browser');
    run.mockResolvedValueOnce({ text: 'Clicked e2', changes: { kind: 'page', frame: false, url: 'https://x.test/next', refs: 3 } });
    const result = await call(performActionsTool, {
      actions: [{ action: 'click', selector: 'e2' }, { action: 'click', selector: 'e10' }, { action: 'press', value: 'Enter' }],
    });
    expect(run).toHaveBeenCalledTimes(1);
    expect(result.isError).toBeUndefined();
    expect(result.content[0].text).toBe('Clicked e2\n2 later actions skipped: a new page loaded (https://x.test/next). Continue with the new refs.');
  });

  it('perform_actions stops after a fill that loads a new page, without a url', async () => {
    startSession('browser');
    run.mockResolvedValueOnce({ text: 'Filled e9', changes: { kind: 'page', frame: true, refs: 2 } });
    const result = await call(performActionsTool, {
      actions: [{ action: 'fill', selector: 'e9', value: 'x' }, { action: 'click', selector: 'e10' }],
    });
    expect(run).toHaveBeenCalledTimes(1);
    expect(result.content[0].text).toBe('Filled e9\n1 later action skipped: a new page loaded. Continue with the new refs.');
  });

  it('perform_actions completes when only the last step opens a dialog', async () => {
    startSession('browser');
    run
      .mockResolvedValueOnce({ text: 'Filled e2' })
      .mockResolvedValueOnce({ text: 'Clicked e3', changes: { kind: 'changed', added: ['dialog "Confirm" [ref=e8]'], omitted: 0 } });
    const result = await call(performActionsTool, { actions: [{ action: 'fill', selector: 'e2', value: 'Ada' }, { action: 'click', selector: 'e3' }] });
    expect(run).toHaveBeenCalledTimes(2);
    expect(result.isError).toBeUndefined();
    expect(result.content[0].text).toBe('Filled e2\nClicked e3');
  });

  it('perform_actions runs on app sessions and surfaces NOT_SUPPORTED from the agent', async () => {
    startSession('android');
    run.mockRejectedValue(new SessionError('NOT_SUPPORTED', '"check" is not supported for Android sessions.'));
    const result = await call(performActionsTool, { actions: [{ action: 'check', selector: 'e2' }] });
    expect(run).toHaveBeenCalledWith('check', { target: 'e2' });
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('is not supported for Android sessions.');
  });
});

describe('perform_actions validation and hints', () => {
  it('rejects a batch with unsupported steps before running any', async () => {
    startSession('android');
    actions = [{ name: 'click' }, { name: 'fill' }];
    const result = await call(performActionsTool, { actions: [{ action: 'click', selector: 'e34' }, { action: 'press', value: 'Enter' }] });
    expect(run).not.toHaveBeenCalled();
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toBe('"press" not supported in this session, so no step ran. Steps available here: click, fill.');
  });

  it('runs a fully supported batch unchanged', async () => {
    startSession('android');
    actions = [{ name: 'click' }, { name: 'fill' }];
    run.mockResolvedValue({ text: 'ok' });
    const result = await call(performActionsTool, { actions: [{ action: 'click', selector: 'e1' }, { action: 'fill', selector: 'e2', value: 'x' }] });
    expect(run).toHaveBeenCalledTimes(2);
    expect(result.isError).toBeUndefined();
  });

  it('labels a failing press with its keys and never prints fill text', async () => {
    startSession('browser');
    run.mockRejectedValueOnce(new Error('boom'));
    const press = await call(performActionsTool, { actions: [{ action: 'press', value: 'Enter' }] });
    expect(press.content[0].text).toBe('✖ press Enter: boom');
    run.mockRejectedValueOnce(new Error('boom'));
    const fill = await call(performActionsTool, { actions: [{ action: 'fill', selector: 'e2', value: 'secret' }] });
    expect(fill.content[0].text).toBe('✖ fill e2: boom');
  });

  it.each([['press_key', pressKeyTool, { keys: 'Enter' }], ['select_option', selectOptionTool, { selector: 'e1', value: 'x' }]])('%s answers the no-session error without a session', async (_n, tool, args) => {
    const result = await call(tool, args);
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toBe('No active session. Start one with start_session.');
  });

  it('adds the app hint to a native click and none on web', async () => {
    run.mockResolvedValue({ text: 'Clicked e4' });
    startSession('android');
    expect((await call(clickTool, { selector: 'e4' })).content[0].text).toBe(`Clicked e4\n${APP_CHANGES_HINT}`);
    getState().sessionMetadata.clear();
    startSession('browser');
    expect((await call(clickTool, { selector: 'e4' })).content[0].text).toBe('Clicked e4');
  });

  it('adds the app hint once per perform_actions batch', async () => {
    startSession('android');
    run.mockResolvedValue({ text: 'step' });
    const result = await call(performActionsTool, { actions: [{ action: 'click', selector: 'e1' }, { action: 'click', selector: 'e2' }] });
    expect(result.content[0].text).toBe(`step\nstep\n${APP_CHANGES_HINT}`);
  });
});

describe('app tools', () => {
  it('click_element clicks refs through the agent session', async () => {
    startSession('android');
    run.mockResolvedValue({ text: 'Clicked e4' });
    await call(clickTool, { selector: 'e4' });
    expect(run).toHaveBeenCalledWith('click', { target: 'e4' });
  });

  it('tap_element taps a ref through the agent session', async () => {
    startSession('android');
    run.mockResolvedValue({ text: 'Tapped e4' });
    await call(tapElementTool, { selector: 'e4' });
    expect(run).toHaveBeenCalledWith('tap', { target: 'e4' });
  });

  it('snapshot calls agent.snapshot on android and appends notes', async () => {
    startSession('android');
    snapshot.mockResolvedValue({ text: 'button "Go" [ref=e1]', tooBig: false, notes: ['Note: x'] });
    const result = await call(snapshotTool, {});
    expect(snapshot).toHaveBeenCalledWith({ interactive: true, scope: undefined, viewport: false, maxChars: 12000 });
    expect(result.content[0].text).toBe('button "Go" [ref=e1]\nNote: x');
  });

  it('snapshot passes viewport to agent.snapshot', async () => {
    startSession('android');
    snapshot.mockResolvedValue({ text: 'button "Go" [ref=e1]', tooBig: false });
    await call(snapshotTool, { viewport: true });
    expect(snapshot).toHaveBeenCalledWith({ interactive: true, scope: undefined, viewport: true, maxChars: 12000 });
  });

  it('snapshot passes selectors to agent.snapshot', async () => {
    startSession('android');
    snapshot.mockResolvedValue({ text: 'button "Go" [ref=e1]  →  #go', tooBig: false });
    await call(snapshotTool, { selectors: true });
    expect(snapshot).toHaveBeenCalledWith(expect.objectContaining({ selectors: true }));
  });

  it('snapshot returns the summary of a big screen', async () => {
    startSession('android');
    snapshot.mockResolvedValue({ text: 'Snapshot: 900 lines, too big to return.', tooBig: true });
    const result = await call(snapshotTool, { full: true, scope: 'e3' });
    expect(snapshot).toHaveBeenCalledWith({ interactive: false, scope: 'e3', viewport: false, maxChars: 12000 });
    expect(result.isError).toBeUndefined();
    expect(result.content[0].text).toBe('Snapshot: 900 lines, too big to return.');
  });

  it('snapshot find goes through the find action', async () => {
    startSession('android');
    run.mockResolvedValue({ text: 'match' });
    await call(snapshotTool, { find: 'Login' });
    expect(run).toHaveBeenCalledWith('find', { text: 'Login' });
  });

  it('snapshot find with no match is a normal result that says so', async () => {
    startSession('browser');
    run.mockRejectedValue(new SessionError('NO_MATCH', 'No match for "Logout".', { hint: 'Try a shorter text or --regex; elements that only appear after a click (menus, popovers) are not on the page yet.' }));
    const result = await call(snapshotTool, { find: 'Logout' });
    expect(result.isError).toBeUndefined();
    expect(result.content[0].text).toBe('No match for "Logout".\nTry a shorter text; elements that only appear after a click (menus, popovers) are not on the page yet.');
  });

  it('snapshot find keeps other session errors as errors', async () => {
    startSession('browser');
    run.mockRejectedValue(new SessionError('ELEMENT_NOT_FOUND', 'No element e9.'));
    const result = await call(snapshotTool, { find: 'Logout' });
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('No element e9.');
  });

  it('snapshot passes urls to agent.snapshot for whole-page and scoped snapshots', async () => {
    startSession('browser');
    snapshot.mockResolvedValue({ text: '- link "Docs" [ref=e1]', tooBig: false });
    await call(snapshotTool, { urls: true });
    expect(snapshot).toHaveBeenLastCalledWith(expect.objectContaining({ urls: true, scope: undefined }));
    await call(snapshotTool, { urls: true, scope: 'e3' });
    expect(snapshot).toHaveBeenLastCalledWith(expect.objectContaining({ urls: true, scope: 'e3' }));
  });

  it('snapshot rejects find together with viewport', async () => {
    startSession('browser');
    const result = await call(snapshotTool, { find: 'Login', viewport: true });
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('find does not support viewport');
    expect(run).not.toHaveBeenCalled();
    expect(snapshot).not.toHaveBeenCalled();
  });

  it('snapshot rejects find together with urls', async () => {
    startSession('browser');
    const result = await call(snapshotTool, { find: 'Docs', urls: true });
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toBe('find does not support urls. Use find alone to search the whole page, or urls without find.');
    expect(run).not.toHaveBeenCalled();
  });

  it('snapshot passes fileOnly to agent.snapshot and coerces string booleans', async () => {
    startSession('browser');
    snapshot.mockResolvedValue({ text: 'Snapshot: 12 lines, 4 refs, 200 chars → /tmp/wdio-agent-x/snapshots/1.yml', file: '/tmp/wdio-agent-x/snapshots/1.yml', tooBig: false });
    const result = await call(snapshotTool, { fileOnly: true });
    expect(snapshot).toHaveBeenCalledWith(expect.objectContaining({ fileOnly: true, maxChars: 12000 }));
    expect(result.content[0].text).toContain('/tmp/wdio-agent-x/snapshots/1.yml');
    expect(snapshotToolDefinition.inputSchema.fileOnly.parse('true')).toBe(true);
    expect(snapshotToolDefinition.inputSchema.fileOnly.parse(undefined)).toBe(false);
  });

  it('snapshot rejects find together with selectors', async () => {
    startSession('browser');
    const result = await call(snapshotTool, { find: 'Docs', selectors: true });
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toBe('find does not support selectors. Use find alone to search the whole page, or selectors without find.');
    expect(run).not.toHaveBeenCalled();
  });

  it('snapshot rejects find together with fileOnly', async () => {
    startSession('browser');
    const result = await call(snapshotTool, { find: 'Docs', fileOnly: true });
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toBe('find does not support fileOnly. Use find alone to search the whole page, or fileOnly without find.');
    expect(run).not.toHaveBeenCalled();
    expect(snapshot).not.toHaveBeenCalled();
  });
});

describe('action timeout for snapshots', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('snapshot returns the TIMEOUT error and hint when the page never answers', async () => {
    startSession('browser');
    snapshot.mockReturnValue(new Promise(() => {}));
    const pending = call(snapshotTool, {});
    await vi.advanceTimersByTimeAsync(30_000);
    const result = await pending;
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toBe('"snapshot" did not finish within 30s.\nThe page may still be busy. `snapshot()` shows where it is.');
  });

  it('pageReport reports the timeout instead of hanging', async () => {
    snapshot.mockReturnValue(new Promise(() => {}));
    const pending = pageReport({ snapshot, session } as never);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(await pending).toContain('"snapshot" did not finish within 30s.');
    expect(session.abandon).toHaveBeenCalledTimes(1);
  });

  it('abandons a timed-out snapshot so its late result does not change the session', async () => {
    startSession('browser');
    snapshot.mockReturnValue(new Promise(() => {}));
    const pending = call(snapshotTool, {});
    await vi.advanceTimersByTimeAsync(29_999);
    expect(session.abandon).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    await pending;
    expect(session.abandon).toHaveBeenCalledTimes(1);
  });

  it('abandons a timed-out action and reports TIMEOUT', async () => {
    startSession('browser');
    run.mockReturnValue(new Promise(() => {}));
    const pending = call(clickTool, { selector: 'e3' });
    await vi.advanceTimersByTimeAsync(30_000);
    const result = await pending;
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('"click" did not finish within 30s.');
    expect(session.abandon).toHaveBeenCalledTimes(1);
  });

  it('does not abandon an action that finishes in time', async () => {
    startSession('browser');
    run.mockResolvedValue({ text: 'Clicked' });
    await call(clickTool, { selector: 'e3' });
    await vi.advanceTimersByTimeAsync(30_000);
    expect(session.abandon).not.toHaveBeenCalled();
  });
});
