import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { SessionError } from '@wdio/session/agent';
import { SNAPSHOT_MAX_CHARS } from '../../src/utils/snapshot-text';

const run = vi.fn();
const scope = { execute: vi.fn(), $: vi.fn() };
const browser = { isMobile: false, execute: vi.fn(), setGeoLocation: vi.fn(), $: vi.fn() };
const freshAgent = () => ({ run, scope, session: { isWeb: true }, actions: ['click', 'fill', 'select', 'check', 'uncheck', 'press'].map((name) => ({ name })) });
let agent = freshAgent();

vi.mock('../../src/session/agent', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  agentFor: vi.fn(async () => agent),
}));
vi.mock('../../src/session/state', () => ({ getBrowser: () => browser, getState: () => ({ sessionMetadata: new Map() }) }));
vi.mock('../../src/recording/step-recorder', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  recordCode: vi.fn(),
}));

const { setGeolocationTool } = await import('../../src/tools/device.tool');
const { executeScriptTool } = await import('../../src/tools/execute-script.tool');
const { pressKeyTool, performActionsTool, performActionsToolDefinition } = await import('../../src/tools/page-input.tool');
const { setValueTool } = await import('../../src/tools/set-value.tool');
const { clickTool } = await import('../../src/tools/click.tool');
const { agentFor, pageReport } = await import('../../src/session/agent');
const { recordCode } = await import('../../src/recording/step-recorder');

type Result = { content: { type: string; text: string }[]; isError?: boolean };
const call = (tool: unknown, args: Record<string, unknown>) => (tool as (a: Record<string, unknown>) => Promise<Result>)(args);

beforeEach(() => {
  vi.clearAllMocks();
  agent = freshAgent();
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

  it('caps a long result and names the next step', async () => {
    scope.execute.mockResolvedValue('x'.repeat(SNAPSHOT_MAX_CHARS * 2));
    const result = await call(executeScriptTool, { script: 'return big' });
    expect(result.content[0].text.length).toBeLessThanOrEqual(SNAPSHOT_MAX_CHARS);
    expect(result.content[0].text).toContain('… truncated: showing');
    expect(result.content[0].text).toContain('Next: return only the fields you need from the script.');
  });

  it('leaves a short result unchanged', async () => {
    scope.execute.mockResolvedValue('short');
    const result = await call(executeScriptTool, { script: 'return 1' });
    expect(result.content[0].text).toBe('Result: short');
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

  it('names the MCP tool in the hint of a secret failure', async () => {
    run.mockRejectedValue(new SessionError('USAGE', 'e1 is gone', { hint: 'Run `wdio session snapshot` for fresh refs.' }));
    const result = await call(setValueTool, { selector: 'e1', fromEnv: ENV });
    expect(result.content[0].text).toBe(`Could not type process.env.${ENV} into e1: USAGE.\ne1 is gone\nRun \`snapshot()\` for fresh refs.`);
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

  it('redacts the encodeURI and lowercase-hex forms of a value in a page url', async () => {
    process.env[ENV] = 'p@ss/b c';
    run.mockResolvedValue({ text: '', changes: { kind: 'page', frame: false, url: 'https://example.test/?t=p@ss/b%20c&u=p%40ss%2fb%20c', refs: 2 } });
    const result = await call(setValueTool, { selector: 'e1', fromEnv: ENV });
    expect(result.content[0].text).toBe(`Typed process.env.${ENV} into e1.\nPage: https://example.test/?t=process.env.${ENV}&u=process.env.${ENV}\n2 interactive elements.\ncall snapshot for refs`);
  });

  it('redacts a secret that contains another secret of the batch', async () => {
    process.env.WDIO_MCP_TEST_SHORT = 'pass';
    process.env.WDIO_MCP_TEST_LONG = 'password1';
    run.mockResolvedValue({ text: '', changes: { kind: 'page', frame: false, url: 'https://example.test/?a=password1&b=pass', refs: 2 } });
    try {
      const result = await call(performActionsTool, { actions: [{ action: 'fill', selector: 'e1', fromEnv: 'WDIO_MCP_TEST_SHORT' }, { action: 'fill', selector: 'e2', fromEnv: 'WDIO_MCP_TEST_LONG' }] });
      expect(result.content[0].text).not.toMatch(/pass|word1/);
    } finally {
      delete process.env.WDIO_MCP_TEST_SHORT;
      delete process.env.WDIO_MCP_TEST_LONG;
    }
  });

  it('perform_actions collapses the changed lines of a later fill in the call that typed a short value', async () => {
    process.env.WDIO_MCP_TEST_SHORT = '12';
    process.env.WDIO_MCP_TEST_LONG = 'password1';
    run
      .mockResolvedValueOnce({ text: '' })
      .mockResolvedValueOnce({ text: '', changes: { kind: 'changed', added: ['- textbox "PIN" value="12" [ref=e1]'] } });
    try {
      const result = await call(performActionsTool, { actions: [{ action: 'fill', selector: 'e1', fromEnv: 'WDIO_MCP_TEST_SHORT' }, { action: 'fill', selector: 'e2', fromEnv: 'WDIO_MCP_TEST_LONG' }] });
      expect(result.content[0].text).not.toContain('value="12"');
      expect(result.content[0].text).toContain('Changes: 1 lines changed.');
    } finally {
      delete process.env.WDIO_MCP_TEST_SHORT;
      delete process.env.WDIO_MCP_TEST_LONG;
    }
  });

  it('collapses changed lines when the value is too short to redact', async () => {
    process.env[ENV] = '12';
    run.mockResolvedValue({ text: '', changes: { kind: 'changed', added: ['- textbox "PIN" value="12" [ref=e1]'], omitted: 1 } });
    const result = await call(setValueTool, { selector: 'e1', fromEnv: ENV });
    expect(result.content[0].text).toBe(`Typed process.env.${ENV} into e1.\nChanges: 2 lines changed.\ncall snapshot for refs`);
  });

  it('perform_actions redacts the raw and URL-encoded value from a later click', async () => {
    process.env[ENV] = 'p@ss word 42';
    run
      .mockResolvedValueOnce({ text: 'Set e1' })
      .mockResolvedValueOnce({ text: 'Clicked e2 with p@ss word 42', changes: { kind: 'page', frame: false, url: 'https://example.test/?t=p%40ss%20word%2042', refs: 2 } });
    const result = await call(performActionsTool, { actions: [{ action: 'fill', selector: 'e1', fromEnv: ENV }, { action: 'click', selector: 'e2' }, { action: 'click', selector: 'e3' }] });
    const text = result.content[0].text;
    expect(text).not.toContain('p@ss word 42');
    expect(text).not.toContain('p%40ss%20word%2042');
    expect(text).toContain(`?t=process.env.${ENV}`);
    expect(text).toContain(`1 later action skipped: a new page loaded (https://example.test/?t=process.env.${ENV}). Continue with the new refs.`);
  });

  it('perform_actions omits the new page url when its own step typed a short value', async () => {
    process.env[ENV] = '12';
    run.mockResolvedValue({ text: '', changes: { kind: 'page', frame: false, url: 'https://example.test/?pin=12', refs: 2 } });
    const result = await call(performActionsTool, { actions: [{ action: 'fill', selector: 'e1', fromEnv: ENV }, { action: 'click', selector: 'e2' }] });
    expect(result.content[0].text).toContain('1 later action skipped: a new page loaded. Continue with the new refs.');
    expect(result.content[0].text).not.toContain('pin=12');
  });

  it('perform_actions redacts the value from a later click error', async () => {
    process.env[ENV] = 'p@ss word 42';
    run
      .mockResolvedValueOnce({ text: 'Set e1' })
      .mockRejectedValueOnce(new Error('e2 rejected "p@ss word 42" at https://example.test/?t=p%40ss%20word%2042'));
    const result = await call(performActionsTool, { actions: [{ action: 'fill', selector: 'e1', fromEnv: ENV }, { action: 'click', selector: 'e2' }, { action: 'click', selector: 'e3' }] });
    const text = result.content[0].text;
    expect(result.isError).toBe(true);
    expect(text).toContain(`e2 rejected "process.env.${ENV}" at https://example.test/?t=process.env.${ENV}`);
    expect(text).not.toContain('p%40ss');
    expect(text).toContain('1 later action skipped.');
  });

  it('perform_actions keeps a later click text and error when the value is too short to redact', async () => {
    process.env[ENV] = '123';
    run
      .mockResolvedValueOnce({ text: 'Set e1 to 123' })
      .mockResolvedValueOnce({ text: 'library text echoing 123', changes: { kind: 'changed', added: ['- button "Go" [ref=e9]'] } })
      .mockRejectedValueOnce(new SessionError('TIMEOUT', 'e3 is stuck'));
    const result = await call(performActionsTool, { actions: [{ action: 'fill', selector: 'e1', fromEnv: ENV }, { action: 'click', selector: 'e2' }, { action: 'click', selector: 'e3' }] });
    const text = result.content[0].text;
    expect(text).toContain('library text echoing 123');
    expect(text).toContain('✖ click e3: e3 is stuck');
  });

  it('set_value redacts the raw and form-encoded value in the new page url', async () => {
    process.env[ENV] = 'p@ss word';
    run.mockResolvedValue({ text: '', changes: { kind: 'page', frame: false, url: 'https://example.test/?t=p%40ss+word', refs: 2 } });
    const result = await call(setValueTool, { selector: 'e1', fromEnv: ENV });
    expect(result.content[0].text).toBe(`Typed process.env.${ENV} into e1.\nPage: https://example.test/?t=process.env.${ENV}\n2 interactive elements.\ncall snapshot for refs`);
  });

  it('hides a value typed in an earlier call from a later click', async () => {
    process.env[ENV] = 'p@ss word 42';
    run
      .mockResolvedValueOnce({ text: '' })
      .mockResolvedValueOnce({ text: 'Clicked e2 with p@ss word 42', changes: { kind: 'page', frame: false, url: 'https://example.test/?t=p%40ss+word+42', refs: 2 } });
    await call(setValueTool, { selector: 'e1', fromEnv: ENV });
    const result = await call(clickTool, { selector: 'e2' });
    expect(result.content[0].text).toBe(`Clicked e2 with process.env.${ENV}`);
  });

  it('returns a later call its own text with the value redacted', async () => {
    run
      .mockResolvedValueOnce({ text: '' })
      .mockResolvedValueOnce({ text: `Field holds ${SECRET}` });
    await call(setValueTool, { selector: 'e1', fromEnv: ENV });
    const result = await call(pressKeyTool, { keys: 'Enter' });
    expect(result.content[0].text).toBe(`Field holds process.env.${ENV}`);
  });

  it('keeps the full text and error of a later call after a short value', async () => {
    process.env[ENV] = '12';
    run
      .mockResolvedValueOnce({ text: '' })
      .mockResolvedValueOnce({ text: 'Clicked e9, PIN 12 is shown' })
      .mockRejectedValueOnce(new Error('e2 rejected 12'));
    await call(setValueTool, { selector: 'e1', fromEnv: ENV });
    expect((await call(clickTool, { selector: 'e9' })).content[0].text).toBe('Clicked e9, PIN 12 is shown');
    const failed = await call(clickTool, { selector: 'e2' });
    expect(failed.isError).toBe(true);
    expect(failed.content[0].text).toBe('e2 rejected 12');
  });

  it('records a later call without the value of an earlier one', async () => {
    run
      .mockResolvedValueOnce({ text: '' })
      .mockResolvedValueOnce({ text: '', code: `await browser.$('${SECRET}').click();` });
    await call(setValueTool, { selector: 'e1', fromEnv: ENV });
    await call(clickTool, { selector: 'e2' });
    expect(recordCode).toHaveBeenLastCalledWith(`await browser.$(process.env.${ENV}).click();`);
  });

  it('records set_value with the value-named literal left as written', async () => {
    process.env[ENV] = 'Value';
    run.mockResolvedValue({ text: '', code: "await browser.$('#a').setValue('Value');" });
    await call(setValueTool, { selector: 'e1', fromEnv: ENV });
    expect(recordCode).toHaveBeenLastCalledWith(`await browser.$('#a').setValue(process.env.${ENV});`);
  });

  it('records a selector that contains the secret as a concatenation', async () => {
    run.mockResolvedValueOnce({ text: '' }).mockResolvedValueOnce({ text: '', code: `await browser.$('#a${SECRET}').click();` });
    await call(setValueTool, { selector: 'e1', fromEnv: ENV });
    await call(clickTool, { selector: 'e2' });
    expect(recordCode).toHaveBeenLastCalledWith(`await browser.$(('#a' + process.env.${ENV})).click();`);
  });

  it('records double-quoted literals holding the secret, with its escaped quote', async () => {
    process.env[ENV] = 'pa\'ss"w0rd';
    run.mockResolvedValueOnce({ text: '' }).mockResolvedValueOnce({ text: '', code: 'await browser.$("pa\'ss\\"w0rd").click();\nawait browser.$("#a-pa\'ss\\"w0rd").click();' });
    await call(setValueTool, { selector: 'e1', fromEnv: ENV });
    await call(clickTool, { selector: 'e2' });
    expect(recordCode).toHaveBeenLastCalledWith(`await browser.$(process.env.${ENV}).click();\nawait browser.$(("#a-" + process.env.${ENV})).click();`);
  });

  it('records a single-quoted literal holding the secret with its escaped quote', async () => {
    process.env[ENV] = 'pa\'ss"w0rd';
    run.mockResolvedValueOnce({ text: '' }).mockResolvedValueOnce({ text: '', code: "await browser.$('#a\\'pa\\'ss\"w0rd').click();" });
    await call(setValueTool, { selector: 'e1', fromEnv: ENV });
    await call(clickTool, { selector: 'e2' });
    expect(recordCode).toHaveBeenLastCalledWith(`await browser.$(('#a\\'' + process.env.${ENV})).click();`);
  });

  it('records no code when the secret sits in a template with ${}', async () => {
    run.mockResolvedValueOnce({ text: '' }).mockResolvedValueOnce({ text: '', code: 'await browser.$(`${x}-' + SECRET + '`).click();' });
    await call(setValueTool, { selector: 'e1', fromEnv: ENV });
    await call(clickTool, { selector: 'e2' });
    expect(recordCode).toHaveBeenLastCalledWith(undefined);
  });

  it('records no code when a bare number is the secret', async () => {
    process.env[ENV] = '123456';
    run.mockResolvedValueOnce({ text: '' }).mockResolvedValueOnce({ text: '', code: "await browser.$('#a').setValue(123456);" });
    await call(setValueTool, { selector: 'e1', fromEnv: ENV });
    await call(clickTool, { selector: 'e2' });
    expect(recordCode).toHaveBeenLastCalledWith(undefined);
  });

  it('records no code when a literal holds the secret URL-encoded', async () => {
    process.env[ENV] = 'pa ss w0rd';
    run.mockResolvedValueOnce({ text: '' }).mockResolvedValueOnce({ text: '', code: "await browser.url('https://example.test/?pw=pa%20ss%20w0rd');" });
    await call(setValueTool, { selector: 'e1', fromEnv: ENV });
    await call(clickTool, { selector: 'e2' });
    expect(recordCode).toHaveBeenLastCalledWith(undefined);
  });

  it('does not count the inserted process.env reference as a leak for a secret named proc', async () => {
    process.env[ENV] = 'proc';
    run.mockResolvedValue({ text: '', code: "await browser.$('#a').setValue('proc');" });
    await call(setValueTool, { selector: 'e1', fromEnv: ENV });
    expect(recordCode).toHaveBeenLastCalledWith(`await browser.$('#a').setValue(process.env.${ENV});`);
  });

  it('records no code when a value sits next to a word inside a ${} template or splits an escape', async () => {
    process.env[ENV] = 'password';
    run.mockResolvedValueOnce({ text: '', code: "await browser.$('#a').setValue('password');" });
    await call(setValueTool, { selector: 'e1', fromEnv: ENV });
    run.mockResolvedValueOnce({ text: 'Clicked.', code: 'await browser.$(`${x}apassword`).click();' });
    await call(clickTool, { selector: 'e2' });
    expect(recordCode).toHaveBeenLastCalledWith(undefined);
    run.mockResolvedValueOnce({ text: 'Clicked.', code: "await browser.$('\\password').click();" });
    await call(clickTool, { selector: 'e2' });
    expect(recordCode).toHaveBeenLastCalledWith(undefined);
    process.env[ENV] = 'abc\\';
    run.mockResolvedValueOnce({ text: '', code: "await browser.$('#a').setValue('abc\\\\');" });
    await call(setValueTool, { selector: 'e1', fromEnv: ENV });
    run.mockResolvedValueOnce({ text: 'Clicked.', code: "await browser.$('abc\\'def').click();" });
    await call(clickTool, { selector: 'e2' });
    expect(recordCode).toHaveBeenLastCalledWith(undefined);
  });

  it('keeps a value hidden after its name is given a new value', async () => {
    run.mockResolvedValue({ text: `Clicked e2 with ${SECRET}` });
    await call(setValueTool, { selector: 'e1', fromEnv: ENV });
    process.env[ENV] = 'rotated-s3cret';
    const result = await call(clickTool, { selector: 'e2' });
    expect(result.content[0].text).not.toContain(SECRET);
    expect(result.content[0].text).toContain(`process.env.${ENV}`);
  });

  it.each(['proc', 'env.'])('keeps the reference intact when a remembered value %s is part of it', async (fragment) => {
    process.env.WDIO_MCP_TEST_FRAGMENT = fragment;
    try {
      await call(setValueTool, { selector: 'e1', fromEnv: 'WDIO_MCP_TEST_FRAGMENT' });
      const result = await call(setValueTool, { selector: 'e2', fromEnv: ENV });
      expect(result.content[0].text).toBe(`Typed process.env.${ENV} into e2.`);
    } finally {
      delete process.env.WDIO_MCP_TEST_FRAGMENT;
    }
  });

  it('redacts a typed value from the page summary', async () => {
    process.env[ENV] = 'p@ss word 42';
    await call(setValueTool, { selector: 'e1', fromEnv: ENV });
    Object.assign(agent, { snapshot: vi.fn(async () => ({ page: { url: 'https://example.test/?t=p%40ss+word+42' }, text: '- button "Go" [ref=e1]', tooBig: false })) });
    expect(await pageReport(agent as never)).toBe(`Page: https://example.test/?t=process.env.${ENV}\n- button "Go" [ref=e1]`);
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

describe('perform_actions withholds the screen for a short fromEnv secret', () => {
  const ENV = 'WDIO_MCP_TEST_PIN';
  const snapshot = vi.fn();
  beforeEach(() => {
    process.env[ENV] = '123';
    snapshot.mockReset().mockResolvedValue({ text: 'button "Go" [ref=e9]' });
    agent.session = { isWeb: false };
    Object.assign(agent, { snapshot, browser: { getPageSource: vi.fn(async () => '<p/>') } });
  });
  afterEach(() => {
    delete process.env[ENV];
  });

  it('does not report the screen after a successful step', async () => {
    run.mockResolvedValueOnce({ text: 'Set e1' });
    const result = await call(performActionsTool, { actions: [{ action: 'fill', selector: 'e1', fromEnv: ENV }] });
    expect(result.isError).toBeUndefined();
    expect(result.content[0].text).not.toContain('Screen');
    expect(snapshot).not.toHaveBeenCalled();
  });

  it('does not report the screen after a failed later step', async () => {
    run.mockResolvedValueOnce({ text: 'Set e1' }).mockRejectedValueOnce(new Error('e2 stale'));
    const result = await call(performActionsTool, { actions: [{ action: 'fill', selector: 'e1', fromEnv: ENV }, { action: 'click', selector: 'e2' }] });
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('✖ click e2: e2 stale');
    expect(result.content[0].text).not.toContain('Screen');
    expect(snapshot).not.toHaveBeenCalled();
  });
});

describe('set_value withholds the screen only in the call that types a short fromEnv secret', () => {
  const ENV = 'WDIO_MCP_TEST_PIN';
  const snapshot = vi.fn();
  beforeEach(() => {
    process.env[ENV] = '123';
    snapshot.mockReset().mockResolvedValue({ text: 'button "Go" [ref=e9]' });
    agent.session = { isWeb: false };
    Object.assign(agent, { snapshot, browser: { getPageSource: vi.fn(async () => '<p/>') } });
  });
  afterEach(() => {
    delete process.env[ENV];
  });

  it('reports the screen after a later click or set_value that gives no secret', async () => {
    run.mockResolvedValueOnce({ text: 'Set e1' });
    const typed = await call(setValueTool, { selector: 'e1', fromEnv: ENV });
    expect(typed.content[0].text).not.toContain('Screen');
    expect(snapshot).not.toHaveBeenCalled();

    run.mockResolvedValueOnce({ text: 'Clicked e9' });
    const clicked = await call(clickTool, { selector: 'e9' });
    expect(clicked.content[0].text).toContain('Screen:\nbutton "Go" [ref=e9]');

    run.mockResolvedValueOnce({ text: 'Set e2' });
    const later = await call(setValueTool, { selector: 'e2', value: 'x' });
    expect(later.content[0].text).toContain('Screen');
  });
});

describe('perform_actions screen after a failed step', () => {
  const snapshot = vi.fn();
  beforeEach(() => {
    snapshot.mockReset().mockResolvedValue({ text: 'button "Go" [ref=e9]' });
    agent.session = { isWeb: false };
    Object.assign(agent, { snapshot, browser: { getPageSource: vi.fn(async () => '<p/>') } });
  });

  it('appends the screen after the earlier steps when a later one fails', async () => {
    run.mockResolvedValueOnce({ text: 'Clicked e1' }).mockRejectedValueOnce(new Error('e2 stale'));
    const result = await call(performActionsTool, { actions: [{ action: 'click', selector: 'e1' }, { action: 'click', selector: 'e2' }] });
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('✖ click e2: e2 stale');
    expect(result.content[0].text).toContain('Screen:\nbutton "Go" [ref=e9]');
  });
});
