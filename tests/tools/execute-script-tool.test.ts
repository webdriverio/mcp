import type { AgentSession } from '@wdio/session/agent';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { agentFor } from '../../src/session/agent';
import { getState } from '../../src/session/state';
import { executeScriptTool, executeScriptToolDefinition } from '../../src/tools/execute-script.tool';
import type * as Agent from '../../src/session/agent';

vi.mock('../../src/session/agent', async (importOriginal) => ({
  ...(await importOriginal<typeof Agent>()),
  agentFor: vi.fn(async () => undefined),
}));

type Result = { content: { text: string }[]; isError?: boolean };
const call = (args: Record<string, unknown>) => (executeScriptTool as unknown as (a: Record<string, unknown>) => Promise<Result>)(args);

const execute = vi.fn();
const $ = vi.fn();
const NATIVE_JS_ERROR = 'JavaScript runs only in web contexts. In native apps use mobile: commands, e.g. mobile: swipeGesture, mobile: scrollGesture, mobile: dragGesture, mobile: clickGesture, mobile: pressKey, mobile: queryAppState (UiAutomator2).';
const NATIVE_JS_HINT = 'In a native app context only "mobile: <command>" scripts run; JavaScript needs a webview context.';

beforeEach(() => {
  execute.mockReset().mockResolvedValue('ok');
  $.mockReset();
  const state = getState();
  state.browsers.clear();
  state.sessionMetadata.clear();
  state.browsers.set('s1', { execute, $ } as unknown as WebdriverIO.Browser);
  state.currentSession = 's1';
});

describe('execute_script on native sessions', () => {
  it('fails fast on plain JavaScript in a native context without calling the driver', async () => {
    getState().sessionMetadata.set('s1', { type: 'android', capabilities: {}, isAttached: false });
    getState().browsers.set('s1', { execute, $, isNativeContext: true } as unknown as WebdriverIO.Browser);
    const result = await call({ script: 'return document.title' });
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toBe(NATIVE_JS_ERROR);
    expect(execute).not.toHaveBeenCalled();
    expect($).not.toHaveBeenCalled();
  });

  it.each(['ios', 'android'] as const)('runs plain JavaScript on a %s session that is in a webview context', async (type) => {
    getState().sessionMetadata.set('s1', { type, capabilities: {}, isAttached: false });
    getState().browsers.set('s1', { execute, $, isNativeContext: false } as unknown as WebdriverIO.Browser);
    const result = await call({ script: 'return document.title' });
    expect(result.isError).toBeUndefined();
    expect(execute).toHaveBeenCalledTimes(1);
  });

  it('runs mobile: commands and keeps the driver error for missing parameters', async () => {
    getState().sessionMetadata.set('s1', { type: 'ios', capabilities: {}, isAttached: false });
    expect((await call({ script: 'mobile: pressKey' })).isError).toBeUndefined();
    expect(execute).toHaveBeenCalledTimes(1);

    execute.mockRejectedValueOnce(new Error('Parameter "keycode" is required'));
    const result = await call({ script: 'mobile: pressKey' });
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('Parameter "keycode" is required');
  });

  it('reports a W3C error returned by a mobile: command as an error, without its stacktrace', async () => {
    getState().sessionMetadata.set('s1', { type: 'android', capabilities: {}, isAttached: false });
    execute.mockResolvedValueOnce({ error: 'no such element', message: 'An element could not be located.', stacktrace: 'at Object.<anonymous>' });
    const result = await call({ script: 'mobile: longClickGesture', args: [{ elementId: 'e12' }] });
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toBe('Error executing script: no such element: An element could not be located.');
  });

  it('appends the screen after a mobile: command on a native session', async () => {
    getState().sessionMetadata.set('s1', { type: 'android', capabilities: {}, isAttached: false });
    const scope = { execute, $, isNativeContext: true } as unknown as WebdriverIO.Browser;
    const agent = { scope, session: { isWeb: false }, browser: { getPageSource: vi.fn(async () => '<page/>') }, snapshot: vi.fn(async () => ({ text: 'button "Go" [ref=e2]' })) } as unknown as AgentSession;
    vi.mocked(agentFor).mockReturnValueOnce(Promise.resolve(agent));
    const result = await call({ script: 'mobile: swipeGesture', args: [{ direction: 'up' }] });
    expect(result.content[0].text).toBe('Result: ok\nScreen:\nbutton "Go" [ref=e2]');
  });

  it('describes the native JavaScript limit in the tool description', () => {
    expect(executeScriptToolDefinition.description).toContain(NATIVE_JS_HINT);
  });

  it('runs plain JavaScript on web sessions', async () => {
    getState().sessionMetadata.set('s1', { type: 'browser', capabilities: {}, isAttached: false });
    const result = await call({ script: 'return document.title' });
    expect(result.isError).toBeUndefined();
    expect(execute).toHaveBeenCalledTimes(1);
  });
});
