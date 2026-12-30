import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { isInputRequiredResult, type ServerContext } from '@modelcontextprotocol/server';
import { SessionError } from '@wdio/session/agent';
import { getState } from '../../src/session/state';
import { agentFor, rememberSecrets } from '../../src/session/agent';
import { withRecording } from '../../src/recording/step-recorder';
import { RUN_CODE_OMITTED } from '../../src/recording/redact-params';
import { withTrace } from '../../src/trace/recorder';
import { createTraceSession, getTraceSession } from '../../src/trace/state';
import { generateCode } from '../../src/recording/code-generator';
import { RUN_CODE_TIMEOUT_MS, registerRunCodeTool, runCodeApprovalCodec, runCodeTool, runCodeToolDefinition, withRunCodeApproval } from '../../src/tools/run-code.tool';
import type { RunCodeConfirm } from '../../src/utils/parse-args';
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

describe('run_code approval', () => {
  const ctxWith = (inputResponses?: Record<string, unknown>, requestState?: unknown) => ({ mcpReq: { inputResponses, requestState: () => requestState } }) as unknown as ServerContext;
  const bound = (code: string, session = 's1') => ({ session, codeSha: createHash('sha256').update(code).digest('hex') });
  const accept = { approve: { action: 'accept', content: { approve: true } } };
  const decline = { approve: { action: 'decline' } };
  const gated = (confirm: RunCodeConfirm, elicits = true) => withRunCodeApproval(confirm, () => elicits, withRecording('run_code', runCodeTool)) as unknown as (a: { code: string }, ctx: ServerContext) => Promise<Result>;
  const steps = () => getState().sessionHistory.get('s1')!.steps;

  it('asks for approval on the first call, without running or recording the code', async () => {
    const result = await gated('always')({ code: 'console.log("picked")' }, ctxWith());
    expect(isInputRequiredResult(result)).toBe(true);
    expect(JSON.parse(JSON.stringify(result)).inputRequests.approve.params.message).toContain('console.log("picked")');
    expect(JSON.stringify(result)).toContain('about:blank');
    expect(steps()).toHaveLength(0);
  });

  it('runs and records the code once approved', async () => {
    const result = await gated('always')({ code: 'console.log("picked")' }, ctxWith(accept, bound('console.log("picked")')));
    expect(text(result)).toBe('picked');
    expect(steps()).toHaveLength(1);
  });

  it('returns an error without running when the user declines', async () => {
    const result = await gated('always')({ code: 'console.log("picked")' }, ctxWith(decline, bound('console.log("picked")')));
    expect(result.isError).toBe(true);
    expect(text(result)).toContain('declined');
    expect(text(result)).toContain('Do not retry the same code unchanged');
    expect(steps()).toHaveLength(0);
  });

  it('prompts once per session under the session policy', async () => {
    const run = gated('session');
    expect(isInputRequiredResult(await run({ code: 'console.log("first")' }, ctxWith()))).toBe(true);
    expect(text(await run({ code: 'console.log("first")' }, ctxWith(accept, bound('console.log("first")'))))).toBe('first');
    expect(text(await run({ code: 'console.log("second")' }, ctxWith()))).toBe('second');
  });

  it('prompts on every call under the always policy', async () => {
    const run = gated('always');
    expect(text(await run({ code: 'console.log("first")' }, ctxWith(accept, bound('console.log("first")'))))).toBe('first');
    expect(isInputRequiredResult(await run({ code: 'console.log("second")' }, ctxWith()))).toBe(true);
  });

  it('runs directly when the policy is off or the client cannot elicit', async () => {
    expect(text(await gated('off')({ code: 'console.log("direct")' }, ctxWith()))).toBe('direct');
    expect(text(await gated('always', false)({ code: 'console.log("direct")' }, ctxWith()))).toBe('direct');
  });

  it('binds the prompt to its session and code', async () => {
    const result = await gated('always')({ code: 'console.log("picked")' }, ctxWith());
    const wire = (result as unknown as { requestState: string }).requestState;
    expect(await runCodeApprovalCodec.verify(wire, {} as ServerContext)).toEqual(bound('console.log("picked")'));
  });

  it('prompts again when the approval is for other code or another session', async () => {
    const run = gated('always');
    expect(isInputRequiredResult(await run({ code: 'console.log("other")' }, ctxWith(accept, bound('console.log("picked")'))))).toBe(true);
    expect(isInputRequiredResult(await run({ code: 'console.log("picked")' }, ctxWith(accept, bound('console.log("picked")', 's2'))))).toBe(true);
    expect(steps()).toHaveLength(0);
  });

  it('starts a session unapproved and marks it approved under the session policy', async () => {
    const run = gated('session');
    expect(getState().sessionMetadata.get('s1')!.runCodeApproved).toBeUndefined();
    expect(text(await run({ code: 'console.log("first")' }, ctxWith(accept, bound('console.log("first")'))))).toBe('first');
    expect(getState().sessionMetadata.get('s1')!.runCodeApproved).toBe(true);
    getState().sessionMetadata.set('s1', { type: 'browser', capabilities: {}, isAttached: false });
    expect(isInputRequiredResult(await run({ code: 'console.log("second")' }, ctxWith()))).toBe(true);
  });

  it('shows the URL with remembered secrets redacted', async () => {
    rememberSecrets((await agentFor())!, [{ name: 'APP_PASSWORD', value: 'hunter2!' }]);
    (getState().browsers.get('s1') as unknown as { getUrl: () => Promise<string> }).getUrl = async () => 'https://app.test/login?pw=hunter2!';
    const result = await gated('always')({ code: 'console.log("x")' }, ctxWith());
    expect(JSON.stringify(result)).not.toContain('hunter2!');
    expect(JSON.stringify(result)).toContain('at https://app.test?');
    expect(JSON.stringify(result)).not.toContain('/login');
  });

  it('keeps remembered secrets out of the approval prompt', async () => {
    rememberSecrets((await agentFor())!, [{ name: 'APP_USER', value: 'hunter2' }]);
    const result = await gated('always')({ code: 'console.log("hunter2")' }, ctxWith());
    expect(JSON.stringify(result)).not.toContain('hunter2');
    expect(JSON.stringify(result)).toContain('process.env.APP_USER');
  });

  it('shows the code masked and runs it when redaction cannot rewrite it', async () => {
    rememberSecrets((await agentFor())!, [{ name: 'APP_USER', value: 'admin' }]);
    const code = 'console.log(Object.keys({"admin": true}).length)';
    const prompt = await gated('always')({ code }, ctxWith());
    expect(isInputRequiredResult(prompt)).toBe(true);
    const message = JSON.parse(JSON.stringify(prompt)).inputRequests.approve.params.message as string;
    expect(message).not.toContain('admin');
    expect(message).toContain('process.env.APP_USER');
    expect(text(await gated('always')({ code }, ctxWith(accept, bound(code))))).toBe('1');
  });

  it('masks quote-escaped spellings of a remembered secret when redaction cannot rewrite the code', async () => {
    rememberSecrets((await agentFor())!, [{ name: 'APP_PW', value: "it's-pw" }]);
    const code = "console.log(Object.keys({'it\\'s-pw': true}).length)";
    const prompt = await gated('always')({ code }, ctxWith());
    expect(isInputRequiredResult(prompt)).toBe(true);
    const message = JSON.parse(JSON.stringify(prompt)).inputRequests.approve.params.message as string;
    expect(message).not.toContain("it's-pw");
    expect(message).not.toContain("it\\'s-pw");
    expect(message).toContain('process.env.APP_PW');
  });

  it('masks a quote-escaped secret in a double-quoted literal', async () => {
    rememberSecrets((await agentFor())!, [{ name: 'APP_PW', value: "it's-pw" }]);
    const prompt = await gated('always')({ code: String.raw`console.log(Object.keys({"it\'s-pw": true}).length)` }, ctxWith());
    expect(isInputRequiredResult(prompt)).toBe(true);
    const message = JSON.parse(JSON.stringify(prompt)).inputRequests.approve.params.message as string;
    expect(message).not.toContain("it's-pw");
    expect(message).not.toContain("it\\'s-pw");
    expect(message).toContain('process.env.APP_PW');
  });

  it('shows only the origin when the decoded URL holds a remembered secret', async () => {
    rememberSecrets((await agentFor())!, [{ name: 'APP_PW', value: "it's pw" }]);
    (getState().browsers.get('s1') as unknown as { getUrl: () => Promise<string> }).getUrl = async () => 'https://app.test/login?q=it%27s%20pw';
    const prompt = await gated('always')({ code: 'console.log("x")' }, ctxWith());
    const message = JSON.parse(JSON.stringify(prompt)).inputRequests.approve.params.message as string;
    expect(message).toContain('at https://app.test?');
    expect(message).not.toContain('/login');
    expect(message).not.toContain('it%27s');
  });

  it('masks a remembered secret in the session name', async () => {
    rememberSecrets((await agentFor())!, [{ name: 'APP_PASSWORD', value: 'hunter2!' }]);
    getState().sessionMetadata.get('s1')!.name = 'deploy hunter2!';
    const prompt = await gated('always')({ code: 'console.log("x")' }, ctxWith());
    const message = JSON.parse(JSON.stringify(prompt)).inputRequests.approve.params.message as string;
    expect(message).not.toContain('hunter2!');
    expect(message).toContain('deploy process.env.APP_PASSWORD');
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
