import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { SessionError } from '@wdio/session/agent';

const run = vi.fn();
const scope = { execute: vi.fn(), $: vi.fn() };
const browser = { isMobile: false, execute: vi.fn(), setGeoLocation: vi.fn(), $: vi.fn() };
const agent = { run, scope, session: { isWeb: true }, actions: ['click', 'fill', 'select', 'check', 'uncheck', 'press'].map((name) => ({ name })) };

vi.mock('../../src/session/agent', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  agentFor: vi.fn(async () => agent),
}));
vi.mock('../../src/session/state', () => ({ getBrowser: () => browser }));
vi.mock('../../src/recording/step-recorder', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  recordCode: vi.fn(),
}));

const { setGeolocationTool } = await import('../../src/tools/device.tool');
const { executeScriptTool } = await import('../../src/tools/execute-script.tool');
const { pressKeyTool, performActionsTool, performActionsToolDefinition } = await import('../../src/tools/page-input.tool');
const { setValueTool } = await import('../../src/tools/set-value.tool');
const { agentFor } = await import('../../src/session/agent');
const { recordCode } = await import('../../src/recording/step-recorder');

type Result = { content: { type: string; text: string }[]; isError?: boolean };
const call = (tool: unknown, args: Record<string, unknown>) => (tool as (a: Record<string, unknown>) => Promise<Result>)(args);

beforeEach(() => {
  vi.clearAllMocks();
  browser.isMobile = false;
  run.mockResolvedValue({ text: '' });
});

describe('set_geolocation', () => {
  it('goes through the geolocation action on web', async () => {
    const result = await call(setGeolocationTool, { latitude: 52.52, longitude: 13.405 });
    expect(run).toHaveBeenCalledWith('geolocation', { lat: '52.52', lon: '13.405' });
    expect(browser.setGeoLocation).not.toHaveBeenCalled();
    expect(result.isError).toBeUndefined();
  });

  it('calls setGeoLocation directly on web when an altitude is given', async () => {
    const result = await call(setGeolocationTool, { latitude: 52.52, longitude: 13.405, altitude: 34 });
    expect(browser.setGeoLocation).toHaveBeenCalledWith({ latitude: 52.52, longitude: 13.405, altitude: 34 });
    expect(run).not.toHaveBeenCalled();
    expect(result.content[0].text).toContain('Altitude: 34m');
  });

  it('keeps setGeoLocation on mobile', async () => {
    browser.isMobile = true;
    await call(setGeolocationTool, { latitude: 1, longitude: 2, altitude: 3 });
    expect(browser.setGeoLocation).toHaveBeenCalledWith({ latitude: 1, longitude: 2, altitude: 3 });
    expect(run).not.toHaveBeenCalled();
  });
});

describe('execute_script', () => {
  it('runs in the frame the agent holds', async () => {
    scope.execute.mockResolvedValue('inside');
    const result = await call(executeScriptTool, { script: 'return document.title' });
    expect(scope.execute).toHaveBeenCalledWith('return document.title');
    expect(browser.execute).not.toHaveBeenCalled();
    expect(result.content[0].text).toBe('Result: inside');
  });

  describe('await wrapping', () => {
    const wrapped = (script: string) => `return (async () => {\n${script}\n})()`;
    const ranAs = async (script: string) => {
      scope.execute.mockResolvedValue(1);
      await call(executeScriptTool, { script });
      return scope.execute.mock.calls[0][0];
    };

    it('wraps a statement script that has a parenthesized await expression', async () => {
      const script = '(window.r = await Promise.resolve(1)); return window.r;';
      expect(await ranAs(script)).toBe(wrapped(script));
    });

    it('wraps statements after a function declaration', async () => {
      const script = 'function f(){}; await f(); return 1';
      expect(await ranAs(script)).toBe(wrapped(script));
    });

    it('wraps a plain top-level await', async () => {
      expect(await ranAs('return await fetch("/a")')).toBe(wrapped('return await fetch("/a")'));
    });

    it.each([
      'async () => { await fetch("/a"); return 1; }',
      'async function f() { return await x(); }',
      'async x => await x',
    ])('passes %s through unchanged', async (script) => {
      expect(await ranAs(script)).toBe(script);
    });

    it('leaves scripts without await alone', async () => {
      expect(await ranAs('return 1')).toBe('return 1');
    });
  });

  it('falls back to the browser without an agent', async () => {
    vi.mocked(agentFor).mockReturnValueOnce(undefined);
    browser.execute.mockResolvedValue(1);
    await call(executeScriptTool, { script: 'return 1' });
    expect(browser.execute).toHaveBeenCalledWith('return 1');
  });
});

describe('press repeat', () => {
  it('press_key passes times', async () => {
    await call(pressKeyTool, { keys: 'ArrowRight', times: 5 });
    expect(run).toHaveBeenCalledWith('press', { keys: 'ArrowRight', times: 5 });
  });

  it('perform_actions passes times to press steps', async () => {
    await call(performActionsTool, { actions: [{ action: 'press', value: 'Tab', times: 3 }] });
    expect(run).toHaveBeenCalledWith('press', { keys: 'Tab', times: 3 });
  });
});

describe('fromEnv secrets', () => {
  const ENV = 'WDIO_MCP_TEST_SECRET';
  const SECRET = 'hunter2-s3cret';
  beforeEach(() => {
    process.env[ENV] = SECRET;
  });
  afterEach(() => {
    delete process.env[ENV];
  });

  it('set_value types the env value, returns and records no secret', async () => {
    run.mockResolvedValue({ text: `Set e1 to ${SECRET}`, code: `await browser.$('e1').setValue('${SECRET}');` });
    const result = await call(setValueTool, { selector: 'e1', fromEnv: ENV });
    expect(run).toHaveBeenCalledWith('fill', { target: 'e1', text: SECRET });
    expect(result.content[0].text).toBe(`Typed process.env.${ENV} into e1.`);
    expect(recordCode).toHaveBeenCalledWith(`await browser.$('e1').setValue(process.env.${ENV});`);
  });

  it('perform_actions fill types the env value, returns and records no secret', async () => {
    run.mockResolvedValue({ text: `Set e1 to ${SECRET}`, code: `await browser.$('e1').setValue('${SECRET}');` });
    const result = await call(performActionsTool, { actions: [{ action: 'fill', selector: 'e1', fromEnv: ENV }] });
    expect(run).toHaveBeenCalledWith('fill', { target: 'e1', text: SECRET });
    expect(result.content[0].text).not.toContain(SECRET);
    expect(recordCode).toHaveBeenCalledWith(`await browser.$('e1').setValue(process.env.${ENV});`);
  });

  it('redacts a value echoed JSON-escaped in an error', async () => {
    process.env[ENV] = 'say "hi"';
    run.mockRejectedValue(new Error('did not take "say \\"hi\\""'));
    const result = await call(setValueTool, { selector: 'e1', fromEnv: ENV });
    expect(result.isError).toBe(true);
    expect(result.content[0].text).not.toContain('say');
  });

  it('does not mangle text for a short value', async () => {
    process.env[ENV] = '1';
    run.mockResolvedValue({ text: 'Filled e1.' });
    const result = await call(setValueTool, { selector: 'e1', fromEnv: ENV });
    expect(result.content[0].text).toBe(`Typed process.env.${ENV} into e1.`);
  });

  it('keeps the value the input took out of the text and the recorded code', async () => {
    run.mockResolvedValue({
      text: 'Set e1 to 50 (it took 50: the nearest allowed value)',
      code: [`await browser.$('e1').setValue('${SECRET}');`, "await browser.$('e1').setValue('50');"].join('\n'),
    });
    const result = await call(setValueTool, { selector: 'e1', fromEnv: ENV });
    expect(result.content[0].text).not.toContain('50');
    expect(recordCode).toHaveBeenCalledWith([`await browser.$('e1').setValue(process.env.${ENV});`, `await browser.$('e1').setValue(process.env.${ENV});`].join('\n'));
  });

  it('reports a failure by its code, without the message', async () => {
    run.mockRejectedValue(new SessionError('TIMEOUT', `e1 did not take "${SECRET}"`));
    const result = await call(setValueTool, { selector: 'e1', fromEnv: ENV });
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toBe(`Could not type process.env.${ENV} into e1: TIMEOUT.`);
  });

  it('keeps the hint of a secret failure and drops a message that names the value', async () => {
    run.mockRejectedValue(new SessionError('USAGE', `e1 did not take "${SECRET}"`, { hint: 'A text input takes values like 12.' }));
    const result = await call(setValueTool, { selector: 'e1', fromEnv: ENV });
    expect(result.content[0].text).toBe(`Could not type process.env.${ENV} into e1: USAGE.\nA text input takes values like 12.`);
  });

  it('redacts the value from a secret failure message that does not name it as a take', async () => {
    run.mockRejectedValue(new SessionError('USAGE', `e1 rejected "${SECRET}"`, { hint: 'Use a shorter value.' }));
    const result = await call(setValueTool, { selector: 'e1', fromEnv: ENV });
    expect(result.content[0].text).toBe(`Could not type process.env.${ENV} into e1: USAGE.\ne1 rejected "process.env.${ENV}"\nUse a shorter value.`);
    expect(result.content[0].text).not.toContain(SECRET);
  });

  it('shows the page title and labels a frame change', async () => {
    run.mockResolvedValue({ text: '', changes: { kind: 'page', frame: true, url: 'https://example.test/login', title: 'Login', refs: 1, snapshot: '- button "Go" [ref=e1]' } });
    const result = await call(setValueTool, { selector: 'e1', fromEnv: ENV });
    expect(result.content[0].text).toBe(`Typed process.env.${ENV} into e1.\nFrame: https://example.test/login · "Login"\n- button "Go" [ref=e1]`);
  });

  it('asks for a snapshot when the page change is not inlined', async () => {
    run.mockResolvedValue({ text: '', changes: { kind: 'page', frame: false, url: 'https://example.test/', refs: 40 } });
    const result = await call(setValueTool, { selector: 'e1', fromEnv: ENV });
    expect(result.content[0].text).toBe(`Typed process.env.${ENV} into e1.\nPage: https://example.test/\n40 interactive elements.\ncall snapshot for refs`);
  });

  it('drops the message and hint of a failure when the value is too short to redact', async () => {
    process.env[ENV] = '12';
    run.mockRejectedValue(new SessionError('USAGE', 'e1 rejected 12', { hint: 'set_value({"selector":"e1","value":"12"})' }));
    const result = await call(setValueTool, { selector: 'e1', fromEnv: ENV });
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toBe(`Could not type process.env.${ENV} into e1: USAGE.`);
  });

  it('does not inline the snapshot or notes when the value is too short to redact', async () => {
    process.env[ENV] = '12';
    run.mockResolvedValue({ text: '', notes: ['it took 12'], changes: { kind: 'page', frame: false, url: 'https://example.test/', refs: 2, snapshot: '- textbox "PIN" value="12" [ref=e1]' } });
    const result = await call(setValueTool, { selector: 'e1', fromEnv: ENV });
    expect(result.content[0].text).toBe(`Typed process.env.${ENV} into e1.\nPage changed.\n2 interactive elements.\ncall snapshot for refs`);
  });

  it('omits the url and title of a new page when the value is too short to redact', async () => {
    process.env[ENV] = '12';
    run.mockResolvedValue({ text: '', changes: { kind: 'page', frame: false, url: 'https://example.test/?pin=12', title: 'Code 12', refs: 2 } });
    const result = await call(setValueTool, { selector: 'e1', fromEnv: ENV });
    expect(result.content[0].text).toBe(`Typed process.env.${ENV} into e1.\nPage changed.\n2 interactive elements.\ncall snapshot for refs`);
  });

  it('redacts a URL-encoded value in the new page url', async () => {
    process.env[ENV] = 'p@ss word';
    run.mockResolvedValue({ text: '', changes: { kind: 'page', frame: false, url: 'https://example.test/?t=p%40ss%20word', refs: 2 } });
    const result = await call(setValueTool, { selector: 'e1', fromEnv: ENV });
    expect(result.content[0].text).toContain(`?t=process.env.${ENV}`);
    expect(result.content[0].text).not.toContain('p%40ss');
  });

  it('collapses changed lines when the value is too short to redact', async () => {
    process.env[ENV] = '12';
    run.mockResolvedValue({ text: '', changes: { kind: 'changed', added: ['- textbox "PIN" value="12" [ref=e1]'], omitted: 1 } });
    const result = await call(setValueTool, { selector: 'e1', fromEnv: ENV });
    expect(result.content[0].text).toBe(`Typed process.env.${ENV} into e1.\nChanges: 2 lines changed.\ncall snapshot for refs`);
  });

  it('names only the variable when it is unset, and runs no step', async () => {
    delete process.env[ENV];
    const single = await call(setValueTool, { selector: 'e1', fromEnv: ENV });
    const batch = await call(performActionsTool, { actions: [{ action: 'fill', selector: 'e1', fromEnv: ENV }] });
    for (const result of [single, batch]) {
      expect(result.isError).toBe(true);
      expect(result.content[0].text).toContain(ENV);
    }
    expect(run).not.toHaveBeenCalled();
  });

  it('rejects value together with fromEnv, and neither', async () => {
    const both = await call(setValueTool, { selector: 'e1', value: 'x', fromEnv: ENV });
    const neither = await call(setValueTool, { selector: 'e1' });
    expect(both.isError).toBe(true);
    expect(neither.isError).toBe(true);
    expect(run).not.toHaveBeenCalled();
  });

  it('perform_actions schema accepts exactly one of value or fromEnv on fill only', () => {
    const schema = z.object(performActionsToolDefinition.inputSchema);
    const parses = (action: Record<string, unknown>) => schema.safeParse({ actions: [action] }).success;
    expect(parses({ action: 'fill', selector: 'e1', value: 'x', fromEnv: ENV })).toBe(false);
    expect(parses({ action: 'fill', selector: 'e1' })).toBe(false);
    expect(parses({ action: 'fill', selector: 'e1', fromEnv: ENV })).toBe(true);
    expect(parses({ action: 'click', selector: 'e1', fromEnv: ENV })).toBe(false);
  });
});

describe('perform_actions time budget', () => {
  it('stops before a step that could outlast the session queue deadline', async () => {
    vi.useFakeTimers();
    try {
      run.mockImplementation(async () => {
        vi.advanceTimersByTime(30_000);
        return { text: 'ok' };
      });
      const result = await call(performActionsTool, { actions: Array.from({ length: 5 }, (_, i) => ({ action: 'click', selector: `e${i}` })) });
      expect(run).toHaveBeenCalledTimes(2);
      expect(result.isError).toBeUndefined();
      expect(result.content[0].text).toContain('3 later actions skipped: this call reached its 90s limit');
    } finally {
      vi.useRealTimers();
    }
  });

  it('counts the wait for the agent toward the deadline', async () => {
    vi.useFakeTimers();
    try {
      vi.mocked(agentFor).mockImplementationOnce(async () => {
        vi.advanceTimersByTime(40_000);
        return agent as never;
      });
      run.mockImplementation(async () => {
        vi.advanceTimersByTime(30_000);
        return { text: 'ok' };
      });
      const result = await call(performActionsTool, { actions: Array.from({ length: 3 }, (_, i) => ({ action: 'click', selector: `e${i}` })) });
      expect(run).toHaveBeenCalledTimes(1);
      expect(result.content[0].text).toContain('2 later actions skipped: this call reached its 90s limit');
    } finally {
      vi.useRealTimers();
    }
  });

  it('runs no step when the agent took the whole budget', async () => {
    vi.useFakeTimers();
    try {
      vi.mocked(agentFor).mockImplementationOnce(async () => {
        vi.advanceTimersByTime(60_000);
        return agent as never;
      });
      const result = await call(performActionsTool, { actions: [{ action: 'click', selector: 'e1' }] });
      expect(run).not.toHaveBeenCalled();
      expect(result.isError).toBe(true);
      expect(result.content[0].text).toContain('no step ran');
    } finally {
      vi.useRealTimers();
    }
  });
});
