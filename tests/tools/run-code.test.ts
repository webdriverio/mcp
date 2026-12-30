import fs from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SessionError } from '@wdio/session/agent';
import { getState } from '../../src/session/state';
import { agentFor, rememberSecrets } from '../../src/session/agent';
import { withRecording } from '../../src/recording/step-recorder';
import { RUN_CODE_OMITTED } from '../../src/recording/redact-params';
import { withTrace } from '../../src/trace/recorder';
import { createTraceSession, getTraceSession } from '../../src/trace/state';
import { generateCode } from '../../src/recording/code-generator';
import { RUN_CODE_TIMEOUT_MS, registerRunCodeTool, runCodeTool, runCodeToolDefinition } from '../../src/tools/run-code.tool';
import { SNAPSHOT_MAX_CHARS } from '../../src/utils/snapshot-text';

type Result = { content: { type: string; text: string }[]; isError?: boolean };
const run = (code: string) => (runCodeTool as unknown as (a: { code: string }) => Promise<Result>)({ code });
const recorded = withRecording('run_code', runCodeTool) as unknown as (a: { code: string }) => Promise<Result>;
const text = (result: Result) => result.content.map((c) => c.text).join('\n');

/** enough of a browser for the real @wdio/session engine to run `exec` code that does not touch the page */
const stubBrowser = () => new Proxy({
  options: {}, capabilities: { browserName: 'chrome' }, sessionId: 'stub', isBidi: false, isMobile: false,
  getUrl: async () => 'about:blank', getTitle: async () => '', execute: async () => undefined, getWindowHandles: async () => ['main'],
} as Record<string, unknown>, {
  get: (target, key) => key in target ? target[key as string] : typeof key === 'string' && key !== 'then' ? async () => undefined : undefined,
}) as unknown as WebdriverIO.Browser;

beforeEach(() => {
  const state = getState();
  state.browsers.clear();
  state.sessionMetadata.clear();
  state.sessionHistory.clear();
  state.browsers.set('s1', stubBrowser());
  state.currentSession = 's1';
  state.sessionMetadata.set('s1', { type: 'browser', capabilities: {}, isAttached: false });
  state.sessionHistory.set('s1', { sessionId: 's1', type: 'browser', startedAt: new Date().toISOString(), capabilities: {}, steps: [] });
});

describe('run_code', () => {
  it('needs a session', async () => {
    getState().currentSession = null;
    const result = await run('console.log(1)');
    expect(result.isError).toBe(true);
    expect(text(result)).toContain('No active session');
  });

  it('runs the code through exec, bounded, and returns what it printed', async () => {
    const agent = await agentFor();
    const runAction = vi.spyOn(agent!, 'runAction');
    const result = await run('const total = [1, 2, 3].reduce((a, b) => a + b); console.log("total", total)');
    expect(result.isError).toBeUndefined();
    expect(text(result)).toBe('total 6');
    expect(runAction).toHaveBeenCalledWith('exec', { code: expect.any(String), $timeout: RUN_CODE_TIMEOUT_MS });
  });

  it('keeps top-level variables between calls', async () => {
    await run('const rows = ["a", "b"]');
    expect(text(await run('rows.length'))).toBe('2');
  });

  it('records the code it ran, and nothing for code that only reads', async () => {
    await recorded({ code: 'const picked = 3' });
    await recorded({ code: 'picked' });
    const steps = getState().sessionHistory.get('s1')!.steps;
    expect(steps.map((step) => step.code)).toEqual([['const picked = 3'], undefined]);
    const code = generateCode(getState().sessionHistory.get('s1')!);
    expect(code).toContain('picked = 3;');
    expect(code).toContain('// run_code: read only, nothing to replay');
    expect(code).not.toContain('[unknown tool]');
  });

  it('reports a failure with what the code printed before it', async () => {
    const result = await run('console.log("checked 4 rows"); throw new Error("row 5 is missing")');
    expect(result.isError).toBe(true);
    expect(text(result)).toContain('row 5 is missing');
    expect(text(result)).toContain('checked 4 rows');
  });

  it('reports an engine timeout as an error', async () => {
    const agent = await agentFor();
    vi.spyOn(agent!, 'runAction').mockRejectedValueOnce(new SessionError('TIMEOUT', '"exec" did not finish within 60000ms; the code may still be running.'));
    const result = await run('await new Promise(() => {})');
    expect(result.isError).toBe(true);
    expect(text(result)).toContain('did not finish within 60000ms');
  });

  it('caps a long error message', async () => {
    const result = await run('throw new Error("x".repeat(30000))');
    expect(result.isError).toBe(true);
    expect(text(result).length).toBeLessThanOrEqual(SNAPSHOT_MAX_CHARS);
  });

  it('caps long output and writes the whole of it to a file', async () => {
    const result = await run('console.log("x".repeat(30000))');
    const output = text(result);
    expect(output.length).toBeLessThanOrEqual(SNAPSHOT_MAX_CHARS);
    const file = output.match(/Full output: (\S+)\./)?.[1];
    expect(file).toBeDefined();
    expect(fs.readFileSync(file!, 'utf8')).toBe('x'.repeat(30000));
  });

  it('still returns the capped output when the artifact cannot be written', async () => {
    const agent = await agentFor();
    const artifact = vi.spyOn(agent!.session, 'artifact').mockReturnValue('/nonexistent-dir/run-code.txt');
    const result = await run('console.log("x".repeat(30000))');
    artifact.mockRestore();
    expect(result.isError).toBeUndefined();
    const output = text(result);
    expect(output.length).toBeLessThanOrEqual(SNAPSHOT_MAX_CHARS);
    expect(output).toContain('showing the start');
    expect(output).not.toContain('Full output');
  });
});

describe('run_code redaction', () => {
  const secret = { name: 'APP_PASSWORD', value: 'hunter2!' };

  it('redacts a remembered value from the output', async () => {
    rememberSecrets((await agentFor())!, [secret]);
    expect(text(await run('console.log("typed", "hunter2!")'))).toBe('typed process.env.APP_PASSWORD');
  });

  it('redacts a remembered value from an error', async () => {
    rememberSecrets((await agentFor())!, [secret]);
    const result = await run('throw new Error("rejected hunter2!")');
    expect(result.isError).toBe(true);
    expect(text(result)).toContain('rejected process.env.APP_PASSWORD');
    expect(text(result)).not.toContain('hunter2!');
  });

  it('records a remembered value inside a string literal as a concatenation with process.env.NAME', async () => {
    rememberSecrets((await agentFor())!, [secret]);
    await recorded({ code: 'const pw = "my hunter2!"' });
    expect(getState().sessionHistory.get('s1')!.steps.at(-1)!.code).toEqual(['const pw = ("my " + process.env.APP_PASSWORD)']);
  });

  it('records no code when a remembered value is a quoted object key', async () => {
    rememberSecrets((await agentFor())!, [{ name: 'APP_USER', value: 'admin' }]);
    await recorded({ code: 'const o = {"admin": true}' });
    expect(getState().sessionHistory.get('s1')!.steps.at(-1)!.code).toBeUndefined();
  });

  it('records no code when a remembered value is part of an object key', async () => {
    rememberSecrets((await agentFor())!, [{ name: 'APP_USER', value: 'admin' }]);
    await recorded({ code: 'const o = {"x-admin": true}' });
    expect(getState().sessionHistory.get('s1')!.steps.at(-1)!.code).toBeUndefined();
  });

  it('records no code when a remembered value is a destructuring key', async () => {
    rememberSecrets((await agentFor())!, [{ name: 'APP_USER', value: 'admin' }]);
    await recorded({ code: 'const {"admin": v} = o' });
    expect(getState().sessionHistory.get('s1')!.steps.at(-1)!.code).toBeUndefined();
  });

  it('records no code when a TypeScript body has a remembered value as an object key', async () => {
    rememberSecrets((await agentFor())!, [{ name: 'APP_USER', value: 'admin' }]);
    await recorded({ code: 'const o: object = {"admin": true}' });
    expect(getState().sessionHistory.get('s1')!.steps.at(-1)!.code).toBeUndefined();
  });

  it('still records a TypeScript body with a remembered value assigned from a string literal', async () => {
    rememberSecrets((await agentFor())!, [{ name: 'APP_USER', value: 'admin' }]);
    await recorded({ code: 'const u: string = "admin"' });
    expect(getState().sessionHistory.get('s1')!.steps.at(-1)!.code).toEqual(['const u: string = process.env.APP_USER']);
  });

  it('still records a remembered value assigned from a string literal', async () => {
    rememberSecrets((await agentFor())!, [{ name: 'APP_USER', value: 'admin' }]);
    await recorded({ code: 'const u = "admin"' });
    expect(getState().sessionHistory.get('s1')!.steps.at(-1)!.code).toEqual(['const u = process.env.APP_USER']);
  });

  it('records no code when a remembered value appears outside a literal', async () => {
    rememberSecrets((await agentFor())!, [{ name: 'APP_USER', value: 'hunter2' }]);
    await recorded({ code: 'const hunter2 = 1; console.log(hunter2)' });
    expect(getState().sessionHistory.get('s1')!.steps.at(-1)!.code).toBeUndefined();
  });

  it('records a placeholder for code that cannot be rewritten', async () => {
    rememberSecrets((await agentFor())!, [{ name: 'APP_USER', value: 'hunter2' }]);
    await recorded({ code: 'const hunter2 = 1; console.log(hunter2)' });
    const step = getState().sessionHistory.get('s1')!.steps.at(-1)!;
    expect(step.params.code).toBe(RUN_CODE_OMITTED);
    expect(JSON.stringify(step)).not.toContain('hunter2');
  });

  it('keeps a remembered value out of an error step and its generated comment', async () => {
    rememberSecrets((await agentFor())!, [{ name: 'APP_USER', value: 'hunter2' }]);
    await recorded({ code: 'const hunter2 = 1; throw new Error("boom")' });
    const history = getState().sessionHistory.get('s1')!;
    expect(history.steps.at(-1)!.status).toBe('error');
    const code = generateCode(history);
    expect(code).toContain(RUN_CODE_OMITTED);
    expect(code).not.toContain('hunter2');
  });

  it('keeps a remembered value out of the trace params', async () => {
    getState().sessionMetadata.get('s1')!.trace = true;
    createTraceSession('s1', 'chromium', { width: 1280, height: 720 }, 'test');
    rememberSecrets((await agentFor())!, [{ name: 'APP_USER', value: 'hunter2' }]);
    const traced = withTrace('run_code', runCodeTool) as unknown as (a: { code: string }) => Promise<Result>;
    await traced({ code: 'const hunter2 = 1; console.log(hunter2)' });
    const events = JSON.stringify(getTraceSession('s1')?.events ?? []);
    expect(events).toContain(RUN_CODE_OMITTED);
    expect(events).not.toContain('hunter2');
  });
});

describe('registerRunCodeTool', () => {
  it('registers run_code only when allowCode is on', () => {
    const registerTool = vi.fn();
    registerRunCodeTool(registerTool, false, runCodeTool);
    expect(registerTool).not.toHaveBeenCalled();
    registerRunCodeTool(registerTool, true, runCodeTool);
    expect(registerTool).toHaveBeenCalledWith(runCodeToolDefinition, runCodeTool);
  });
});
