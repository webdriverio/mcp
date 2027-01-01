// tests/recording/code-generator.test.ts
import { describe, expect, it } from 'vitest';
import { parse } from 'acorn';
import { browserMockKey, generateCode } from '../../src/recording/code-generator';
import type { SessionHistory, RecordedStep } from '../../src/types/recording';
import { hoistRunCodeBody, hoistRunCodeSteps } from '../../src/recording/run-code-hoist';
import { RUN_CODE_OMITTED } from '../../src/recording/redact-params';

const START_BROWSER_STEP: RecordedStep = {
  index: 1,
  tool: 'start_session',
  params: { platform: 'browser', browser: 'chrome', headless: true, windowWidth: 1920, windowHeight: 1080 },
  status: 'ok',
  durationMs: 0,
  timestamp: '2026-01-01T00:00:00.000Z',
};

function makeHistory(steps: Partial<RecordedStep>[]): SessionHistory {
  const extraSteps = steps.map((s, i) => ({
    index: i + 2,
    tool: 'navigate',
    params: {},
    status: 'ok' as const,
    durationMs: 10,
    timestamp: '2026-01-01T00:00:00.000Z',
    ...s,
  }));
  return {
    sessionId: 'test-123',
    type: 'browser',
    startedAt: '2026-01-01T00:00:00.000Z',
    capabilities: {
      browserName: 'chrome',
      'goog:chromeOptions': { args: ['--window-size=1920,1080', '--headless=new'] },
    },
    steps: [START_BROWSER_STEP, ...extraSteps],
  };
}

describe('generateCode - header', () => {
  it('wraps output in remote() setup with try/finally and deleteSession', () => {
    const code = generateCode(makeHistory([]));
    expect(code).toContain("import { remote } from 'webdriverio';");
    expect(code).toContain('browserName');
    expect(code).toContain('try {');
    expect(code).toContain('} finally {');
    expect(code).toContain('  await browser.deleteSession();');
    expect(code).toContain('}');
  });

  it('declares browser before try so the local finally can tear it down', () => {
    const code = generateCode(makeHistory([]));
    const tryIdx = code.indexOf('try {');
    expect(code.indexOf('let browser;')).toBeLessThan(tryIdx);
    expect(code.indexOf('  browser = await remote(')).toBeGreaterThan(tryIdx);
    expect(code).not.toContain('const browser');
  });

  it('leaves recorded script text that mentions the session declaration unchanged', () => {
    const script = "editor.setValue('const browser = await remote({})')";
    const code = generateCode(makeHistory([{ tool: 'execute_script', params: { script } }]));
    expect(code).toContain('const browser = await remote({})');
    expect(code.match(/^ {2}browser = await remote\(/gm)).toHaveLength(1);
  });

  it('generates start_session (browser) using history.capabilities', () => {
    const history: SessionHistory = {
      sessionId: 'caps-123',
      type: 'browser',
      startedAt: '2026-01-01T00:00:00.000Z',
      capabilities: {
        browserName: 'chrome',
        acceptInsecureCerts: true,
        'goog:chromeOptions': { args: ['--headless=new', '--custom-flag'] },
      },
      steps: [{
        index: 1,
        tool: 'start_session',
        params: { platform: 'browser', browser: 'chrome', headless: true },
        status: 'ok',
        durationMs: 100,
        timestamp: '2026-01-01T00:00:00.000Z',
      }],
    };
    const code = generateCode(history);
    expect(code).toContain('  browser = await remote(');
    expect(code).toContain('"browserName": "chrome"');
    expect(code).toContain('--custom-flag');
  });

  it('generates start_session (attach mode) using history.capabilities', () => {
    const history: SessionHistory = {
      sessionId: 'attach-123',
      type: 'browser',
      startedAt: '2026-01-01T00:00:00.000Z',
      capabilities: {
        browserName: 'chrome',
        'goog:chromeOptions': { debuggerAddress: 'localhost:9222', args: ['--user-data-dir=/tmp/chrome-debug'] },
      },
      steps: [{
        index: 1,
        tool: 'start_session',
        params: { platform: 'browser', attach: true, port: 9222, host: 'localhost', userDataDir: '/tmp/chrome-debug' },
        status: 'ok',
        durationMs: 100,
        timestamp: '2026-01-01T00:00:00.000Z',
      }],
    };
    const code = generateCode(history);
    expect(code).toContain('  browser = await remote(');
    expect(code).toContain('"debuggerAddress": "localhost:9222"');
    expect(code).toContain('--user-data-dir=/tmp/chrome-debug');
  });

  it('appends browser.url() when navigationUrl is set on start_session (browser)', () => {
    const history: SessionHistory = {
      sessionId: 'nav-123',
      type: 'browser',
      startedAt: '2026-01-01T00:00:00.000Z',
      capabilities: { browserName: 'chrome' },
      steps: [{
        index: 1,
        tool: 'start_session',
        params: { platform: 'browser', browser: 'chrome', headless: false, windowWidth: 1920, windowHeight: 1080, navigationUrl: 'https://github.com/login' },
        status: 'ok',
        durationMs: 0,
        timestamp: '2026-01-01T00:00:00.000Z',
      }],
    };
    const code = generateCode(history);
    expect(code).toContain("await browser.url('https://github.com/login');");
  });

  it('generates start_session (Digital.ai) with the cloud hub connection and no basic auth', () => {
    const history: SessionHistory = {
      sessionId: 'dai-123',
      type: 'browser',
      startedAt: '2026-01-01T00:00:00.000Z',
      capabilities: {
        browserName: 'chrome',
        'digitalai:accessKey': 'super-secret-key',
        'digitalai:osName': 'Windows 10',
      },
      steps: [{
        index: 1,
        tool: 'start_session',
        params: { platform: 'browser', browser: 'chrome', provider: 'digitalai', navigationUrl: 'https://example.com' },
        status: 'ok',
        durationMs: 100,
        timestamp: '2026-01-01T00:00:00.000Z',
      }],
    };
    const code = generateCode(history);
    // hostname must strip the scheme/path from DIGITALAI_CLOUD_URL (remote() wants a bare host).
    expect(code).toContain("hostname: (process.env.DIGITALAI_CLOUD_URL ?? '').replace(/^https?:\\/\\//, '').replace(/\\/.*/, ''),");
    expect(code).not.toContain('hostname: process.env.DIGITALAI_CLOUD_URL,');
    expect(code).toContain("path: '/wd/hub',");
    expect(code).toContain('"digitalai:osName"');
    expect(code).not.toContain('user: process.env');
    // The flat access key must be referenced via env, never baked in as a literal.
    expect(code).toContain('"digitalai:accessKey": process.env.DIGITALAI_ACCESS_KEY');
    expect(code).not.toContain('super-secret-key');
    expect(code).toContain("await browser.url('https://example.com');");
    // Pass/fail wrapper, like the other cloud providers.
    expect(code).toContain("let daiStatus = 'passed';");
    expect(code).toContain("await browser.execute('seetest:client.setReportStatus'");
    expect(code).toContain('} finally {');
  });

  it('generates start_session (mobile) using history.appiumConfig for connection config', () => {
    const history: SessionHistory = {
      sessionId: 'app-123',
      type: 'android',
      startedAt: '2026-01-01T00:00:00.000Z',
      capabilities: {
        platformName: 'Android',
        'appium:deviceName': 'emulator-5554',
        'appium:app': '/app/MyApp.apk',
      },
      appiumConfig: { hostname: '127.0.0.1', port: 4723, path: '/' },
      steps: [{
        index: 1,
        tool: 'start_session',
        params: { platform: 'android', deviceName: 'emulator-5554' },
        status: 'ok',
        durationMs: 100,
        timestamp: '2026-01-01T00:00:00.000Z',
      }],
    };
    const code = generateCode(history);
    expect(code).toContain('"hostname": "127.0.0.1"');
    expect(code).toContain('"port": 4723');
    expect(code).toContain('"platformName": "Android"');
  });

  it('generates attach_session with attach() and preserves the external session', () => {
    const history: SessionHistory = {
      sessionId: 'existing-bs-session',
      type: 'ios',
      startedAt: '2026-01-01T00:00:00.000Z',
      capabilities: {
        platformName: 'iOS',
        'appium:automationName': 'XCUITest',
      },
      steps: [{
        index: 1,
        tool: 'attach_session',
        params: { sessionId: 'existing-bs-session', provider: 'browserstack', platform: 'ios' },
        status: 'ok',
        durationMs: 100,
        timestamp: '2026-01-01T00:00:00.000Z',
      }],
    };

    const code = generateCode(history);
    expect(code).toContain("import { attach } from 'webdriverio';");
    expect(code).toContain('const browser = await attach({');
    expect(code).toContain("hostname: 'hub-cloud.browserstack.com'");
    expect(code).toContain("sessionId: 'existing-bs-session'");
    expect(code).not.toContain('remote(');
    expect(code).not.toContain('deleteSession');
  });
});

describe('generateCode - run_code bodies', () => {
  const parseAsModule = (code: string) => parse(code, { ecmaVersion: 'latest', sourceType: 'module', allowAwaitOutsideFunction: true });

  it('a top-level return in a recorded body still compiles as the module script', () => {
    const code = generateCode(makeHistory([{ tool: 'run_code', params: {}, code: ['const x = 1;\nif (x) return;\nconsole.log(x);'] }]));
    expect(() => parseAsModule(code)).not.toThrow();
  });

  it('hoists a top-level declaration so a later step sees it', () => {
    const code = generateCode(makeHistory([
      { tool: 'run_code', params: {}, code: ['const rows = 3'] },
      { tool: 'run_code', params: {}, code: ['console.log(rows)'] },
    ]));
    expect(code.match(/^ *let rows;$/gm)).toHaveLength(1);
    expect(code).toContain('rows = 3;');
    expect(() => parseAsModule(code)).not.toThrow();
  });

  it('hoists destructured bindings', () => {
    const code = generateCode(makeHistory([{ tool: 'run_code', params: {}, code: ['const { a, b } = obj'] }]));
    expect(code).toMatch(/^ *let a, b;$/m);
    expect(code).toContain('({ a, b } = obj);');
  });

  describe('execution', () => {
    const AsyncFunction = Object.getPrototypeOf(async () => {}).constructor as new (...args: string[]) => (out: unknown[]) => Promise<void>;
    const runBodies = async (bodies: string[]): Promise<unknown[]> => {
      const out: unknown[] = [];
      const hoisted = hoistRunCodeSteps(makeHistory(bodies.map(code => ({ tool: 'run_code', params: {}, code: [code] }))).steps);
      const prelude = hoisted.names.length ? `let ${hoisted.names.join(', ')};\n` : '';
      await new AsyncFunction('out', prelude + hoisted.steps.flatMap(step => step.code ?? []).join('\n'))(out);
      return out;
    };

    it('declares every declarator of a multi-declarator const', async () => {
      expect(await runBodies(['const a = 1, b = 2', 'out.push(a + b)'])).toEqual([3]);
    });

    it('treats init-less var as already hoisted and init-less let as undefined', async () => {
      const code = generateCode(makeHistory([{ tool: 'run_code', params: {}, code: ['var x; let y;'] }]));
      expect(code).toContain('y = undefined;');
      expect(code).not.toContain('x = undefined');
      expect(await runBodies(['var x; let y; out.push(x, y)'])).toEqual([undefined, undefined]);
    });

    it('calls a function declared later in the same step', async () => {
      expect(await runBodies(['out.push(f()); function f() { return 1 }'])).toEqual([1]);
    });

    it('keeps async function modifiers when hoisting', async () => {
      expect(await runBodies(['out.push(g() instanceof Promise); async function g() { return 1 }'])).toEqual([true]);
    });

    it('calls a function declared in an earlier step from a later step', async () => {
      expect(await runBodies(['function f() { return 2 }', 'out.push(f())'])).toEqual([2]);
    });

    it('shares a class declared in one step with a later step', async () => {
      expect(await runBodies(['class C { m() { return 2 } }', 'out.push(new C().m())'])).toEqual([2]);
    });

    it('keeps a var inside a block local to its step', async () => {
      expect(await runBodies(['if (true) { var y = 1 }', 'out.push(typeof y)'])).toEqual(['undefined']);
      expect(await runBodies(['if (true) { var y = 1; out.push(y) }'])).toEqual([1]);
    });
  });

  it('emits a body that fails to parse unwrapped', () => {
    expect(hoistRunCodeBody('const = ;')).toEqual({ names: [], code: 'const = ;' });
  });
});

describe('generateCode - tool mappings', () => {
  it('navigate → browser.url()', () => {
    const code = generateCode(makeHistory([{ tool: 'navigate', params: { url: 'https://example.com' } }]));
    expect(code).toContain("await browser.url('https://example.com');");
  });

  it('click_element → $().click()', () => {
    const code = generateCode(makeHistory([{ tool: 'click_element', params: { selector: '#btn' } }]));
    expect(code).toContain("await browser.$('#btn').click();");
  });

  it('set_value → $().setValue()', () => {
    const code = generateCode(makeHistory([{ tool: 'set_value', params: { selector: '#input', value: 'hello' } }]));
    expect(code).toContain("await browser.$('#input').setValue('hello');");
  });

  it('a failed perform_actions fromEnv step prints no value', () => {
    const code = generateCode(makeHistory([{ tool: 'perform_actions', params: { actions: [{ action: 'fill', selector: 'e1', value: 'hunter2', fromEnv: 'APP_PASSWORD' }] }, status: 'error', error: 'boom' }]));
    expect(code).toContain('// [error] perform_actions:');
    expect(code).not.toContain('hunter2');
  });

  it('set_value with fromEnv → setValue(process.env.NAME), never a literal', () => {
    const code = generateCode(makeHistory([{ tool: 'set_value', params: { selector: '#input', fromEnv: 'APP_PASSWORD' } }]));
    expect(code).toContain('await browser.$(\'#input\').setValue(process.env.APP_PASSWORD);');
  });

  it('switch_tab by handle in a fresh start_session → not-replayable comment instead of stale handle', () => {
    const code = generateCode(makeHistory([{ tool: 'switch_tab', params: { handle: 'CDwindow-1' } }]));
    expect(code).toContain("// [not replayable: session-specific window handle] switch_tab: 'CDwindow-1'");
    expect(code).not.toContain("switchToWindow('CDwindow-1')");
    expect(code).not.toContain('[unknown tool]');
  });

  it('switch_tab by handle in an attach_session → browser.switchToWindow() with handle', () => {
    const history: SessionHistory = {
      sessionId: 'attached-1',
      type: 'browser',
      startedAt: '2026-01-01T00:00:00.000Z',
      capabilities: { browserName: 'chrome' },
      steps: [
        {
          index: 1,
          tool: 'attach_session',
          params: { sessionId: 'attached-1', provider: 'external', platform: 'browser' },
          status: 'ok',
          durationMs: 0,
          timestamp: '2026-01-01T00:00:00.000Z',
        },
        {
          index: 2,
          tool: 'switch_tab',
          params: { handle: 'CDwindow-1' },
          status: 'ok',
          durationMs: 10,
          timestamp: '2026-01-01T00:00:00.000Z',
        },
      ],
    };
    const code = generateCode(history);
    expect(code).toContain("await browser.switchToWindow('CDwindow-1');");
    expect(code).not.toContain('[unknown tool]');
  });

  it('switch_tab by index (including 0) → browser.switchToWindow((await browser.getWindowHandles())[index])', () => {
    const code = generateCode(makeHistory([
      { tool: 'switch_tab', params: { index: 0 } },
      { tool: 'switch_tab', params: { index: 2 } },
    ]));
    expect(code).toContain('await browser.switchToWindow((await browser.getWindowHandles())[0]);');
    expect(code).toContain('await browser.switchToWindow((await browser.getWindowHandles())[2]);');
    expect(code).not.toContain('[unknown tool]');
  });

  it('switch_tab preserves handle precedence in attach_session even when index is also present', () => {
    const history: SessionHistory = {
      sessionId: 'attached-2',
      type: 'browser',
      startedAt: '2026-01-01T00:00:00.000Z',
      capabilities: { browserName: 'chrome' },
      steps: [
        {
          index: 1,
          tool: 'attach_session',
          params: { sessionId: 'attached-2', provider: 'external', platform: 'browser' },
          status: 'ok',
          durationMs: 0,
          timestamp: '2026-01-01T00:00:00.000Z',
        },
        {
          index: 2,
          tool: 'switch_tab',
          params: { handle: 'h-1', index: 1 },
          status: 'ok',
          durationMs: 10,
          timestamp: '2026-01-01T00:00:00.000Z',
        },
      ],
    };
    const code = generateCode(history);
    expect(code).toContain("await browser.switchToWindow('h-1');");
    expect(code).not.toContain('getWindowHandles())[1]');
  });

  it('switch_tab marks replay as unavailable instead of using ignored index when both handle and index are present in fresh start_session', () => {
    const code = generateCode(makeHistory([{ tool: 'switch_tab', params: { handle: 'h-1', index: 1 } }]));
    expect(code).toContain("// [not replayable: session-specific window handle] switch_tab: 'h-1'");
    expect(code).not.toContain('getWindowHandles())[1]');
    expect(code).not.toContain("switchToWindow('h-1')");
  });

  it('switch_context by name → browser.switchContext()', () => {
    const code = generateCode(makeHistory([{ tool: 'switch_context', params: { context: 'WEBVIEW_com.example.app' } }]));
    expect(code).toContain("await browser.switchContext('WEBVIEW_com.example.app');");
    expect(code).not.toContain('[unknown tool]');
  });

  it('switch_context by 1-based numeric index → browser.switchContext((await browser.getContexts())[index - 1])', () => {
    const code = generateCode(makeHistory([{ tool: 'switch_context', params: { context: '2' } }]));
    expect(code).toContain('await browser.switchContext((await browser.getContexts())[1]);');
    expect(code).not.toContain('[unknown tool]');
  });

  it('rotate_device → browser.setOrientation()', () => {
    const code = generateCode(makeHistory([
      { tool: 'rotate_device', params: { orientation: 'LANDSCAPE' } },
      { tool: 'rotate_device', params: { orientation: 'PORTRAIT' } },
    ]));
    expect(code).toContain("await browser.setOrientation('LANDSCAPE');");
    expect(code).toContain("await browser.setOrientation('PORTRAIT');");
    expect(code).not.toContain('[unknown tool]');
  });

  it('hide_keyboard → browser.hideKeyboard()', () => {
    const code = generateCode(makeHistory([{ tool: 'hide_keyboard', params: {} }]));
    expect(code).toContain('await browser.hideKeyboard();');
    expect(code).not.toContain('[unknown tool]');
  });

  it('emulate_device with device name → browser.emulate() without restore variable when not reset', () => {
    const code = generateCode(makeHistory([{ tool: 'emulate_device', params: { device: 'iPhone 15' } }]));
    expect(code).toContain("await browser.emulate('device', 'iPhone 15');");
    expect(code).not.toContain('restoreDeviceEmulation');
    expect(code).not.toContain('[unknown tool]');
  });

  it('emulate_device with no device (preset listing) → comment without calling browser.emulate()', () => {
    const code = generateCode(makeHistory([{ tool: 'emulate_device', params: {} }]));
    expect(code).toContain('// emulate_device: listed available devices');
    expect(code).not.toContain('browser.emulate(');
    expect(code).not.toContain('[unknown tool]');
  });

  it('emulate_device with reset captures and invokes restore function', async () => {
    const code = generateCode(makeHistory([
      { tool: 'emulate_device', params: { device: 'iPhone 15' } },
      { tool: 'emulate_device', params: { device: 'Pixel 7' } },
      { tool: 'emulate_device', params: { device: 'reset' } },
      { tool: 'emulate_device', params: { device: 'reset' } },
    ]));
    expect(code).toContain('let restoreDeviceEmulation;');
    expect(code).toContain("restoreDeviceEmulation = await browser.emulate('device', 'iPhone 15');");
    expect(code).toContain("restoreDeviceEmulation = await browser.emulate('device', 'Pixel 7');");
    expect(code).toContain('await restoreDeviceEmulation?.();');
    expect(code).not.toContain('[unknown tool]');

    const events: unknown[] = [];
    const browser = {
      emulate: async (type: string, name: string) => {
        events.push(['emulate', type, name]);
        return async () => { events.push(['restore', name]); };
      },
      deleteSession: async () => { events.push('delete'); },
    };
    const runnable = code.replace(/^import .*;\n/m, '');
    const AsyncFunction = Object.getPrototypeOf(async () => {}).constructor;
    await new AsyncFunction('remote', runnable)(async () => browser);
    expect(events).toEqual([
      ['emulate', 'device', 'iPhone 15'],
      ['emulate', 'device', 'Pixel 7'],
      ['restore', 'Pixel 7'],
      'delete',
    ]);
  });

  it('does not declare restoreDeviceEmulation when a reset step failed', () => {
    const code = generateCode(makeHistory([
      { tool: 'emulate_device', params: { device: 'reset' }, status: 'error', error: 'BiDi required' },
    ]));
    expect(code).not.toContain('restoreDeviceEmulation');
    expect(code).toContain('// [error] emulate_device:');
  });

  it('switch_frame with a selector and no recorded code → not-replayable comment, no switchFrame call', () => {
    const code = generateCode(makeHistory([{ tool: 'switch_frame', params: { selector: '#frame' } }]));
    expect(code).toContain("// [not replayable: no recorded code] switch_frame: '#frame'");
    expect(code).not.toContain('browser.switchFrame(');
  });

  it('switch_frame without a selector → back-to-top comment, no switchFrame call', () => {
    const code = generateCode(makeHistory([{ tool: 'switch_frame', params: {} }]));
    expect(code).toContain('// switch_frame: back to the top document');
    expect(code).not.toContain('browser.switchFrame(');
  });

  it('switch_frame with a snapshot ref and no recorded code → unreplayable-ref comment', () => {
    const code = generateCode(makeHistory([{ tool: 'switch_frame', params: { selector: 'e12' } }]));
    expect(code).toContain('[not replayable: snapshot ref] switch_frame');
    expect(code).not.toContain('browser.switchFrame(');
  });

  it('set_geolocation → setGeoLocation() without altitude', () => {
    const code = generateCode(makeHistory([{ tool: 'set_geolocation', params: { latitude: 52.5, longitude: 13.4 } }]));
    expect(code).toContain('await browser.setGeoLocation({ latitude: 52.5, longitude: 13.4 });');
  });

  it('set_geolocation → setGeoLocation() with altitude', () => {
    const code = generateCode(makeHistory([{ tool: 'set_geolocation', params: { latitude: 52.5, longitude: 13.4, altitude: 35 } }]));
    expect(code).toContain('await browser.setGeoLocation({ latitude: 52.5, longitude: 13.4, altitude: 35 });');
  });

  it('scroll down → positive scrollBy', () => {
    const code = generateCode(makeHistory([{ tool: 'scroll', params: { direction: 'down', pixels: 300 } }]));
    expect(code).toContain('window.scrollBy(0, 300)');
  });

  it('scroll up → negative scrollBy', () => {
    const code = generateCode(makeHistory([{ tool: 'scroll', params: { direction: 'up', pixels: 300 } }]));
    expect(code).toContain('window.scrollBy(0, -300)');
  });

  it('tap_element (selector form) → $().click()', () => {
    const code = generateCode(makeHistory([{ tool: 'tap_element', params: { selector: '~btn' } }]));
    expect(code).toContain("await browser.$('~btn').click();");
  });

  it('tap_element (coordinate form) → browser.tap()', () => {
    const code = generateCode(makeHistory([{ tool: 'tap_element', params: { x: 100, y: 200 } }]));
    expect(code).toContain('await browser.tap({ x: 100, y: 200 });');
  });

  it('swipe → mobile: swipe execute', () => {
    const code = generateCode(makeHistory([{ tool: 'swipe', params: { direction: 'up' } }]));
    expect(code).toContain("await browser.execute('mobile: swipe', { direction: 'up' });");
  });

  it('execute_script → browser.execute with single-quoted script string', () => {
    const code = generateCode(makeHistory([{
      tool: 'execute_script',
      params: { script: 'return document.title' },
    }]));
    expect(code).toContain("await browser.execute('return document.title');");
  });

  it('execute_script escapes backslashes in script string', () => {
    const code = generateCode(makeHistory([{
      tool: 'execute_script',
      params: { script: "return document.querySelector('[data-\\\\x]')" },
    }]));
    expect(code).toContain("await browser.execute('return document.querySelector(\\'[data-\\\\\\\\x]\\')');");
  });

  it('execute_script escapes CR/LF in multi-line scripts and selectors', () => {
    const code = generateCode(makeHistory([{
      tool: 'execute_script',
      params: {
        script: 'const el = arguments[0];\r\nreturn el.textContent;',
        args: [{ selector: 'div\n.item' }],
      },
    }]));
    expect(code).toContain("await browser.execute('const el = arguments[0];\\r\\nreturn el.textContent;', await browser.$('div\\n.item'));");
    expect(code).not.toContain("'const el = arguments[0];\n");
  });

  it('execute_script with await emits the async-wrapped body, newlines escaped', () => {
    const code = generateCode(makeHistory([{
      tool: 'execute_script',
      params: { script: 'const r = await fetch("/a");\nreturn r.status' },
    }]));
    expect(code).toContain(String.raw`await browser.execute('return (async () => {\nconst r = await fetch("/a");\nreturn r.status\n})()');`);
  });

  it('execute_script with args → browser.execute with args array', () => {
    const code = generateCode(makeHistory([{
      tool: 'execute_script',
      params: { script: 'arguments[0].click()', args: ['#btn'] },
    }]));
    expect(code).toContain("await browser.execute('arguments[0].click()',");
    expect(code).toContain('"#btn"');
  });

  it('execute_script resolves explicit { selector } args to browser.$() in exported scripts', () => {
    const code = generateCode(makeHistory([{
      tool: 'execute_script',
      params: {
        script: 'arguments[0].dataset.label = arguments[1]',
        args: [{ selector: '#submit' }, 'main', 42, { selector: '.card', extra: true }],
      },
    }]));
    expect(code).toContain("await browser.execute('arguments[0].dataset.label = arguments[1]', await browser.$('#submit'), \"main\", 42,");
    expect(code).not.toContain("browser.$('main')");
    expect(code).not.toContain("browser.$('.card')");
  });

  it('execute_script preserves { selector } args verbatim for mobile: commands', () => {
    const code = generateCode(makeHistory([{
      tool: 'execute_script',
      params: { script: 'mobile: tap', args: [{ selector: '#submit' }] },
    }]));
    expect(code).toContain("await browser.execute('mobile: tap',");
    expect(code).toContain('"selector": "#submit"');
    expect(code).not.toContain("browser.$('#submit')");
  });

  it('execute_script marks snapshot ref { selector } args as unreplayable', () => {
    const code = generateCode(makeHistory([{
      tool: 'execute_script',
      params: { script: 'arguments[0].click()', args: [{ selector: 'e12' }] },
    }]));
    expect(code).toContain('// [not replayable: snapshot ref] execute_script:');
  });

  it('execute_script comments every line of multiline unreplayable snapshot-ref scripts', () => {
    const code = generateCode(makeHistory([{
      tool: 'execute_script',
      params: {
        script: 'const el = arguments[0];\nel.focus();\r\nel.click();\rel.blur();\u2028el.remove();',
        args: [{ selector: 'e12' }],
      },
    }]));
    const lines = code.split('\n');
    expect(lines.some((line) => line.trim().startsWith('// [not replayable: snapshot ref] execute_script:'))).toBe(true);
    expect(lines.some((line) => line.trim() === '// el.focus();')).toBe(true);
    expect(lines.some((line) => line.trim() === '// el.click();')).toBe(true);
    expect(lines.some((line) => line.trim() === '// el.blur();')).toBe(true);
    expect(lines.some((line) => line.trim().startsWith('// el.remove();'))).toBe(true);
    expect(lines.some((line) => line.trim().startsWith('el.focus()'))).toBe(false);
    expect(lines.some((line) => line.trim().startsWith('el.click()'))).toBe(false);
    expect(lines.some((line) => line.trim().startsWith('el.blur()'))).toBe(false);
    expect(lines.some((line) => line.trim().startsWith('el.remove()'))).toBe(false);
    expect(() => parse(code, { ecmaVersion: 'latest', sourceType: 'module', allowAwaitOutsideFunction: true })).not.toThrow();
  });

  it('drag_and_drop (selector form) → $().dragAndDrop($())', () => {
    const code = generateCode(makeHistory([{
      tool: 'drag_and_drop',
      params: { sourceSelector: '#from', targetSelector: '#to' },
    }]));
    expect(code).toContain("await browser.$('#from').dragAndDrop(browser.$('#to'));");
  });

  it('drag_and_drop (coordinate form) → $().dragAndDrop({ x, y })', () => {
    const code = generateCode(makeHistory([{
      tool: 'drag_and_drop',
      params: { sourceSelector: '#from', x: 50, y: 75 },
    }]));
    expect(code).toContain("await browser.$('#from').dragAndDrop({ x: 50, y: 75 });");
  });

  it('open_web_extension → browser.webExtensionInstall() and browser.url()', () => {
    const code = generateCode(makeHistory([{
      tool: 'open_web_extension',
      params: { extensionData: { type: 'path', path: '/tmp/ext' }, path: 'options.html', scheme: 'chrome-extension' },
    }]));

    expect(code).toContain('const { extension } = await browser.webExtensionInstall({ extensionData:');
    expect(code).toContain('"type": "path"');
    expect(code).toContain('/tmp/ext');
    expect(code).toContain('await browser.url(`chrome-extension://${extension}/options.html`);');
  });

  it('open_web_extension strips leading slashes in generated navigation URL', () => {
    const code = generateCode(makeHistory([{
      tool: 'open_web_extension',
      params: { extensionData: { type: 'path', path: '/tmp/ext' }, path: '/options.html', scheme: 'chrome-extension' },
    }]));

    expect(code).toContain('await browser.url(`chrome-extension://${extension}/options.html`);');
  });

  it('open_web_extension infers moz-extension for recordings without scheme', () => {
    const history = makeHistory([{
      tool: 'open_web_extension',
      params: { extensionData: { type: 'path', path: '/tmp/firefox-ext' }, path: 'popup.html' },
    }]);
    history.capabilities = { browserName: 'firefox' };

    const code = generateCode(history);

    expect(code).toContain('await browser.url(`moz-extension://${extension}/popup.html`);');
  });
});

describe('generateCode - BrowserStack Local tunnel', () => {
  function makeBrowserstackLocalHistory(): SessionHistory {
    return {
      sessionId: 'bs-local-123',
      type: 'browser',
      startedAt: '2026-01-01T00:00:00.000Z',
      capabilities: {
        browserName: 'chrome',
        'bstack:options': {
          local: true,
          os: 'Windows',
          osVersion: '11',
        },
      },
      steps: [
        {
          index: 1,
          tool: 'start_session',
          params: { platform: 'browser', browser: 'chrome', tunnel: true },
          status: 'ok',
          durationMs: 100,
          timestamp: '2026-01-01T00:00:00.000Z',
        },
        {
          index: 2,
          tool: 'navigate',
          params: { url: 'http://localhost:3000' },
          status: 'ok',
          durationMs: 50,
          timestamp: '2026-01-01T00:00:00.000Z',
        },
      ],
    };
  }

  it('imports browserstack-local and node:util when bstack:options.local is true', () => {
    const code = generateCode(makeBrowserstackLocalHistory());
    expect(code).toContain("import { Local as BrowserstackTunnel } from 'browserstack-local';");
    expect(code).toContain("import { promisify } from 'node:util';");
  });

  it('emits tunnel setup before the try block', () => {
    const code = generateCode(makeBrowserstackLocalHistory());
    const tunnelSetupIdx = code.indexOf('await startTunnel(');
    const tryIdx = code.indexOf('try {');
    expect(tunnelSetupIdx).toBeGreaterThan(-1);
    expect(tunnelSetupIdx).toBeLessThan(tryIdx);
  });

  it('emits tunnel teardown in the finally block after deleteSession', () => {
    const code = generateCode(makeBrowserstackLocalHistory());
    const deleteSessionIdx = code.indexOf('await browser.deleteSession()');
    const stopTunnelIdx = code.indexOf('await stopTunnel()');
    expect(stopTunnelIdx).toBeGreaterThan(-1);
    expect(stopTunnelIdx).toBeGreaterThan(deleteSessionIdx);
  });

  it('does NOT emit tunnel code when bstack:options.local is absent', () => {
    const history: SessionHistory = {
      sessionId: 'bs-123',
      type: 'browser',
      startedAt: '2026-01-01T00:00:00.000Z',
      capabilities: { browserName: 'chrome', 'bstack:options': { os: 'Windows' } },
      steps: [{
        index: 1,
        tool: 'start_session',
        params: { platform: 'browser', browser: 'chrome' },
        status: 'ok',
        durationMs: 0,
        timestamp: '2026-01-01T00:00:00.000Z',
      }],
    };
    const code = generateCode(history);
    expect(code).not.toContain('BrowserstackTunnel');
    expect(code).not.toContain('stopTunnel');
  });
});

describe('generateCode - error and sentinel steps', () => {
  it('emits error step as a JS comment', () => {
    const code = generateCode(makeHistory([{
      tool: 'click_element',
      params: { selector: '#missing' },
      status: 'error',
      error: 'Element not found',
    }]));
    expect(code).toContain('// [error] click_element:');
    expect(code).toContain('Element not found');
  });

  it('says a run_code step omitted its code when the code held a remembered secret', () => {
    const code = generateCode(makeHistory([{ tool: 'run_code', params: { code: RUN_CODE_OMITTED } }]));
    expect(code).toContain('// run_code: code omitted, it contains a remembered secret');
    expect(code).not.toContain('read only');
  });

  it('keeps the read-only comment for a run_code read', () => {
    const code = generateCode(makeHistory([{ tool: 'run_code', params: { code: 'console.log(1)' } }]));
    expect(code).toContain('// run_code: read only, nothing to replay');
  });

  it('comments every line of a multiline error', () => {
    const code = generateCode(makeHistory([{
      tool: 'run_code',
      params: { code: 'x' },
      status: 'error',
      error: 'row 5\nis missing',
    }]));
    expect(code).toMatch(/^ *\/\/ \[error\] run_code: code="x" — row 5\n *\/\/ is missing$/m);
  });

  it('comments every line of a multiline error after the recorded code', () => {
    const code = generateCode(makeHistory([{
      tool: 'run_code',
      params: { code: 'x' },
      status: 'error',
      error: 'row 5\nis missing',
      code: ['const a = 1'],
    }]));
    expect(code).toMatch(/^ *\}\)\(\);\n *\/\/ \[error\] run_code: code="x" — row 5\n *\/\/ is missing$/m);
  });

  it('emits session transition as a comment block', () => {
    const code = generateCode(makeHistory([{
      tool: '__session_transition__',
      params: { newSessionId: 'new-abc' },
    }]));
    expect(code).toContain('// --- new session: new-abc');
  });
});

describe('generateCode - Electron', () => {
  it('replays Electron startup, main-process scripts, deeplinks, and standalone cleanup', () => {
    const history: SessionHistory = {
      sessionId: 'electron-123', type: 'browser', runtime: 'electron', startedAt: '2026-01-01T00:00:00.000Z',
      capabilities: { browserName: 'electron', browserVersion: '33.2.1', 'wdio:electronServiceOptions': { appBinaryPath: '/Applications/MyApp' } },
      steps: [
        { index: 1, tool: 'start_session', params: { platform: 'electron', electronRootDir: '/project', electronDeeplinkScheme: 'MyApp' }, status: 'ok', durationMs: 0, timestamp: '2026-01-01T00:00:00.000Z' },
        { index: 2, tool: 'execute_electron_script', params: { script: 'return electron.app.getName()', args: [] }, status: 'ok', durationMs: 0, timestamp: '2026-01-01T00:00:00.000Z' },
        { index: 3, tool: 'trigger_electron_deeplink', params: { url: 'myapp://open' }, status: 'ok', durationMs: 0, timestamp: '2026-01-01T00:00:00.000Z' },
      ],
    };
    const code = generateCode(history);
    expect(code).toContain("import { startWdioSession, cleanupWdioSession } from '@wdio/electron-service';");
    expect(code).toContain('browser = await startWdioSession({');
    expect(code).toContain('rootDir: "/project"');
    expect(code).toContain('browser.electron.execute');
    expect(code).toContain('const electronDeeplinkScheme = "myapp";');
    expect(code).toContain('new URL("myapp://open").protocol !== `${electronDeeplinkScheme}:`');
    expect(code).toContain('browser.electron.triggerDeeplink("myapp://open")');
    expect(code).toContain('await cleanupWdioSession(browser);');
    expect(code).not.toContain('[unknown tool]');
  });

  it('fails replay clearly when a recorded deeplink has no configured scheme', () => {
    const history: SessionHistory = {
      sessionId: 'electron-no-scheme', type: 'browser', runtime: 'electron', startedAt: '2026-01-01T00:00:00.000Z',
      capabilities: { browserName: 'electron', 'wdio:electronServiceOptions': { appBinaryPath: '/Applications/MyApp' } },
      steps: [
        { index: 1, tool: 'start_session', params: { platform: 'electron' }, status: 'ok', durationMs: 0, timestamp: '2026-01-01T00:00:00.000Z' },
        { index: 2, tool: 'trigger_electron_deeplink', params: { url: 'myapp://open' }, status: 'ok', durationMs: 0, timestamp: '2026-01-01T00:00:00.000Z' },
      ],
    };

    const code = generateCode(history);
    expect(code).toContain('const electronDeeplinkScheme = undefined;');
    expect(code).toContain('Recorded Electron deeplink is missing electronDeeplinkScheme.');
  });

  it('guards a recorded deeplink against the configured scheme', () => {
    const history: SessionHistory = {
      sessionId: 'electron-scheme-mismatch', type: 'browser', runtime: 'electron', startedAt: '2026-01-01T00:00:00.000Z',
      capabilities: { browserName: 'electron', 'wdio:electronServiceOptions': { appBinaryPath: '/Applications/MyApp' } },
      steps: [
        { index: 1, tool: 'start_session', params: { platform: 'electron', electronDeeplinkScheme: 'myapp' }, status: 'ok', durationMs: 0, timestamp: '2026-01-01T00:00:00.000Z' },
        { index: 2, tool: 'trigger_electron_deeplink', params: { url: 'otherapp://open' }, status: 'ok', durationMs: 0, timestamp: '2026-01-01T00:00:00.000Z' },
      ],
    };

    const code = generateCode(history);
    expect(code).toContain('new URL("otherapp://open").protocol !== `${electronDeeplinkScheme}:`');
    expect(code).toContain('Recorded Electron deeplink must use "${electronDeeplinkScheme}:".');
  });
});

describe('generateCode - Electron mocks', () => {
  it.each([
    ['mock', 'await browser.mock("**/api/todos")'],
    ['get_mock_calls', '.calls'],
    ['manage_mock', '.restore();'],
  ] as const)('routes recorded %s without an electron mockType to the browser branch', (tool, emitted) => {
    const history = makeHistory([{ tool, params: { url: '**/api/todos', action: 'restore' } }]);
    const code = generateCode(history);
    expect(code).toContain('const browserMocks = new Map();');
    expect(code).toContain(emitted);
  });

  it('normalizes recorded method casing in the browser mock key', () => {
    const history = makeHistory([
      { tool: 'mock', params: { mockType: 'browser', url: '**/api/todos', method: 'GET', behavior: 'respond', value: 'x' } },
      { tool: 'get_mock_calls', params: { mockType: 'browser', url: '**/api/todos', method: 'get' } },
    ]);
    const code = generateCode(history);
    const key = browserMockKey({ url: '**/api/todos', method: 'get' });
    expect(code).toContain(`browserMocks.has(${key})`);
    expect(code).toContain(`browserMocks.get(${key}).respond`);
    expect(code).toContain(`browserMocks.get(${key}).calls`);
  });

  it('treats a recorded empty method filter as omitted in the key', () => {
    const history = makeHistory([
      { tool: 'mock', params: { mockType: 'browser', url: '**/api/todos', method: '', value: 'x' } },
      { tool: 'get_mock_calls', params: { mockType: 'browser', url: '**/api/todos' } },
    ]);
    const code = generateCode(history);
    const key = browserMockKey({ url: '**/api/todos' });
    expect(code).toContain(`browserMocks.has(${key})`);
    expect(code).toContain(`browserMocks.get(${key}).calls`);
  });

  it('executes repeated configuration, inspection, reset, restore, and recreation in order', async () => {
    const target = { mockType: 'electron', apiName: 'app', funcName: 'getName' };
    const history = makeHistory([
      { tool: 'mock', params: { ...target, value: 'default' } },
      { tool: 'mock', params: { ...target, behavior: 'mockReturnValueOnce', value: 'once' } },
      { tool: 'get_mock_calls', params: target },
      { tool: 'manage_mock', params: { ...target, action: 'clear' } },
      { tool: 'manage_mock', params: { ...target, action: 'reset' } },
      { tool: 'manage_mock', params: { ...target, action: 'restore' } },
      { tool: 'mock', params: target },
    ]);
    history.runtime = 'electron';
    history.steps[0].params = { platform: 'electron' };
    const events: unknown[] = [];
    const mock = {
      mockReturnValue: async (value: unknown) => { events.push(['return', value]); },
      mockReturnValueOnce: async (value: unknown) => { events.push(['once', value]); },
      update: async () => { events.push('update'); },
      mockClear: async () => { events.push('clear'); },
      mockReset: async () => { events.push('reset'); },
      mockRestore: async () => { events.push('restore'); },
      mock: { calls: [['argument']] },
    };
    const browser = {
      electron: { mock: async (...args: unknown[]) => { events.push(args); return mock; } },
      deleteSession: async () => { events.push('delete'); },
    };
    const code = generateCode(history).replace(/^import .*;\n/m, '');
    const AsyncFunction = Object.getPrototypeOf(async () => {}).constructor;
    await new AsyncFunction('startWdioSession', 'cleanupWdioSession', 'console', code)(
      async () => browser,
      async () => { events.push('cleanup'); },
      { log: (value: unknown) => events.push(value) },
    );
    expect(events).toEqual([
      ['app', 'getName'], ['return', 'default'], ['once', 'once'], 'update', [['argument']],
      'clear', 'reset', 'restore', ['app', 'getName'], ['return', undefined], 'cleanup', 'delete',
    ]);
  });
});

describe('generateCode - Browser mocks', () => {
  it('creates the mock with a method filter and configures respond with statusCode/headers', () => {
    const code = generateCode(makeHistory([{
      tool: 'mock',
      params: {
        mockType: 'browser',
        url: '**/api/todos',
        method: 'GET',
        behavior: 'respond',
        value: { ok: true },
        statusCode: 200,
        headers: { 'content-type': 'application/json' },
      },
    }]));
    const key = browserMockKey({ url: '**/api/todos', method: 'get' });
    expect(code).toContain(`if (!browserMocks.has(${key})) browserMocks.set(${key}, await browser.mock("**/api/todos", {"method":"get"}));`);
    expect(code).toContain(`await browserMocks.get(${key}).respond({"ok":true}, {"statusCode":200,"headers":{"content-type":"application/json"}});`);
  });

  it('omits the method filter and respond params when absent', () => {
    const code = generateCode(makeHistory([{
      tool: 'mock',
      params: { url: '**/api/todos', behavior: 'respond', value: 'x' },
    }]));
    const key = browserMockKey({ url: '**/api/todos' });
    expect(code).toContain(`browserMocks.set(${key}, await browser.mock("**/api/todos"));`);
    expect(code).toContain(`await browserMocks.get(${key}).respond("x");`);
    expect(code).not.toContain('{"method"');
  });

  it('emits only the creation line for a browser mock without behavior', () => {
    const code = generateCode(makeHistory([{ tool: 'mock', params: { mockType: 'browser', url: '**/api/todos' } }]));
    expect(code).toContain('await browser.mock("**/api/todos")');
    expect(code).not.toContain('.respond');
    expect(code).not.toContain('.abort');
  });

  it('emits abort and redirect behaviors', () => {
    const code = generateCode(makeHistory([
      { tool: 'mock', params: { url: '**/a', behavior: 'abort' } },
      { tool: 'mock', params: { url: '**/b', behavior: 'redirect', value: 'https://example.com' } },
    ]));
    expect(code).toContain('.abort();');
    expect(code).toContain('.redirect("https://example.com");');
  });

  it('reads the calls getter for browser get_mock_calls', () => {
    const code = generateCode(makeHistory([{
      tool: 'get_mock_calls',
      params: { url: '**/api/todos' },
    }]));
    const key = browserMockKey({ url: '**/api/todos' });
    expect(code).toContain(`console.log(browserMocks.get(${key}).calls);`);
    expect(code).not.toContain('.update()');
    expect(code).not.toContain('.calls()');
  });

  it('maps manage_mock actions and deletes the handle on restore', () => {
    const code = generateCode(makeHistory([
      { tool: 'manage_mock', params: { url: '**/a', action: 'clear' } },
      { tool: 'manage_mock', params: { url: '**/b', action: 'reset' } },
      { tool: 'manage_mock', params: { url: '**/c', action: 'restore' } },
    ]));
    const key = (url: string) => browserMockKey({ url });
    expect(code).toContain(`await browserMocks.get(${key('**/a')}).clear();`);
    expect(code).toContain(`await browserMocks.get(${key('**/b')}).reset();`);
    expect(code).toContain(`await browserMocks.get(${key('**/c')}).restore();`);
    expect(code).toContain(`browserMocks.delete(${key('**/c')});`);
    expect(code).not.toContain(`browserMocks.delete(${key('**/a')});`);
  });

  it('declares browserMocks exactly once for repeated browser mock steps', () => {
    const code = generateCode(makeHistory([
      { tool: 'mock', params: { url: '**/a', value: 1 } },
      { tool: 'mock', params: { url: '**/a', value: 2 } },
    ]));
    expect(code.match(/const browserMocks = new Map\(\);/g)).toHaveLength(1);
  });

  it('does not declare browserMocks without browser mock steps', () => {
    const code = generateCode(makeHistory([{ tool: 'navigate', params: { url: 'https://example.com' } }]));
    expect(code).not.toContain('browserMocks');
  });

  it('does not declare browserMocks when every browser mock step failed', () => {
    const code = generateCode(makeHistory([{
      tool: 'mock',
      params: { mockType: 'browser', url: '**/api/todos', behavior: 'respond' },
      status: 'error',
      error: 'respond behaviors require value',
    }]));
    expect(code).not.toContain('const browserMocks = new Map();');
  });

  it('does not declare browserMocks for an electron-only mock history', () => {
    const history = makeHistory([{
      tool: 'mock',
      params: { mockType: 'electron', apiName: 'app', funcName: 'getName', value: 'x' },
    }]);
    history.runtime = 'electron';
    history.steps[0].params = { platform: 'electron' };
    const code = generateCode(history);
    expect(code).toContain('const electronMocks = new Map();');
    expect(code).not.toContain('browserMocks');
  });

  it('declares browserMocks alongside electronMocks when both are recorded', () => {
    const history = makeHistory([
      { tool: 'mock', params: { mockType: 'electron', apiName: 'app', funcName: 'getName', value: 'x' } },
      { tool: 'mock', params: { url: '**/api/todos', value: 'y' } },
    ]);
    history.runtime = 'electron';
    history.steps[0].params = { platform: 'electron' };
    const code = generateCode(history);
    expect(code).toContain('const electronMocks = new Map();');
    expect(code.match(/const browserMocks = new Map\(\);/g)).toHaveLength(1);
  });
});

describe('generateCode - recorded agent code', () => {
  it('replays a ref click as the selector code the agent ran', () => {
    const code = generateCode(makeHistory([{
      tool: 'click_element',
      params: { selector: 'e4' },
      code: ["await $('role/button[name=\"Save\"]').click()"],
    }]));
    expect(code).toContain("await $('role/button[name=\"Save\"]').click()");
    expect(code).toContain('const $ = (...args) => browser.$(...args);');
    expect(code).not.toContain("browser.$('e4')");
  });

  it('emits the code of select_option and press_key', () => {
    const code = generateCode(makeHistory([
      { tool: 'select_option', params: { selector: 'e2', value: 'Red' }, code: ["await $('#color').selectByVisibleText('Red')"] },
      { tool: 'press_key', params: { keys: 'Enter' }, code: ["await browser.keys('Enter')"] },
    ]));
    expect(code).toContain("await $('#color').selectByVisibleText('Red')");
    expect(code).toContain("await browser.keys('Enter')");
    expect(code).not.toContain('[unknown tool]');
  });

  it('keeps the code of completed sub-steps before a failure, then the error', () => {
    const code = generateCode(makeHistory([{
      tool: 'perform_actions',
      params: { actions: [] },
      status: 'error',
      error: 'boom',
      code: ["await $('#a').setValue('x')", "await $('#b').click()"],
    }]));
    expect(code).toContain("await $('#a').setValue('x')");
    expect(code).toContain("await $('#b').click()");
    expect(code).toContain('// [error] perform_actions:');
  });

  it('does not emit a snapshot ref as a selector when no code was recorded', () => {
    const code = generateCode(makeHistory([
      { tool: 'click_element', params: { selector: 'e4' } },
      { tool: 'set_value', params: { selector: 'e5', value: 'v' } },
    ]));
    expect(code).not.toContain("$('e4')");
    expect(code).not.toContain("$('e5')");
    expect(code).toContain('[not replayable: snapshot ref] click_element');
  });

  it('still generates selector code for CSS selectors without recorded code', () => {
    const code = generateCode(makeHistory([{ tool: 'click_element', params: { selector: '#btn' } }]));
    expect(code).toContain("await browser.$('#btn').click();");
    expect(code).not.toContain('const $ =');
  });

  it('emits recorded switch_frame code verbatim and skips the fallback comment', () => {
    const code = generateCode(makeHistory([{
      tool: 'switch_frame',
      params: { selector: '#f' },
      code: ["const frame = await page.frame(page.$('#f'))"],
    }]));
    expect(code).toContain("const frame = await page.frame(page.$('#f'))");
    expect(code).not.toContain('[not replayable');
    expect(code).not.toContain('switch_frame:');
  });

  it('emits recorded set_geolocation code verbatim and skips the generated call', () => {
    const code = generateCode(makeHistory([{
      tool: 'set_geolocation',
      params: { latitude: 52.5, longitude: 13.4 },
      code: ['await browser.setGeoLocation({ latitude: 52.5, longitude: 13.4 })'],
    }]));
    expect(code).toContain('await browser.setGeoLocation({ latitude: 52.5, longitude: 13.4 })');
    expect(code.match(/setGeoLocation/g)).toHaveLength(1);
  });
});
