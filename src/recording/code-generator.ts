// src/recording/code-generator.ts
import type { RecordedStep, SessionHistory } from '../types/recording';
import { normalizeBrowserMethod, respondParams } from '../utils/browser-mock';
import { isSnapshotRef } from '../utils/snapshot-ref';
import { SCROLLABLE_XPATH, SWIPE_DURATION_MS, SWIPE_ELEMENT_MIN_SHARE, SWIPE_PERCENT, SWIPE_WINDOW_INSET } from '../utils/swipe-defaults';
import { scriptBody } from './script-body';

/** Escape single quotes so generated JS string literals are valid. */
export function escapeStr(value: unknown): string {
  return String(value).replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\n/g, '\\n').replace(/\r/g, '\\r');
}

/** A `fromEnv` value is typed from the server environment, so the generated code never holds it. */
function typedValue(params: Record<string, unknown>): string {
  return params.fromEnv ? `process.env.${String(params.fromEnv)}` : `'${escapeStr(params.value)}'`;
}

function formatParams(params: Record<string, unknown>): string {
  return Object.entries(params)
    .map(([k, v]) => `${k}="${v}"`)
    .join(' ');
}

export function indentJson(value: unknown): string {
  return JSON.stringify(value, null, 2)
    .split('\n')
    .map((line, i) => (i > 0 ? `  ${line}` : line))
    .join('\n');
}

function inferExtensionScheme(history: SessionHistory): 'chrome-extension' | 'moz-extension' {
  const browserName = String(history.capabilities.browserName ?? '').toLowerCase();
  return browserName.includes('firefox') ? 'moz-extension' : 'chrome-extension';
}

function getElectronDeeplinkScheme(history: SessionHistory): string | undefined {
  const startStep = history.steps.find(step => step.tool === 'start_session' && step.params.platform === 'electron');
  const scheme = startStep?.params.electronDeeplinkScheme;
  return typeof scheme === 'string' ? scheme.toLowerCase() : undefined;
}

export function executeScriptCode(body: string, argExprs: string[]): string {
  return `await browser.execute('${escapeStr(body)}'${argExprs.map(arg => `, ${arg}`).join('')});`;
}

const MOCK_TOOLS = new Set(['mock', 'get_mock_calls', 'manage_mock']);

// Only the leading session-start declaration; recorded script text may contain the same string.
const assignSessionStart = (steps: string): string => steps.replace('const browser = await remote(', 'browser = await remote(');

export function browserMockKey(p: Record<string, unknown>): string {
  return JSON.stringify(JSON.stringify([p.url, normalizeBrowserMethod(p.method)]));
}

function generateAttachSessionStep(params: Record<string, unknown>, history: SessionHistory): string {
  const provider = (params.provider as string | undefined) ?? 'local';
  const platform = params.platform as string;
  const sessionId = (params.sessionId as string | undefined) ?? history.sessionId;
  const capabilities = indentJson(history.capabilities).replace(
    /("(?:digitalai:)?accessKey":\s*)"(?:[^"\\]|\\.)*"/g,
    '$1process.env.DIGITALAI_ACCESS_KEY',
  );

  const connectionLines: string[] = [];
  if (provider === 'browserstack') {
    connectionLines.push(
      "  protocol: 'https',",
      `  hostname: '${platform === 'browser' ? 'hub.browserstack.com' : 'hub-cloud.browserstack.com'}',`,
      '  port: 443,',
      "  path: '/wd/hub',",
      '  user: process.env.BROWSERSTACK_USERNAME,',
      '  key: process.env.BROWSERSTACK_ACCESS_KEY,',
    );
  } else if (provider === 'saucelabs') {
    const region = (params.region as string | undefined) ?? 'eu-central-1';
    connectionLines.push(
      "  protocol: 'https',",
      `  hostname: 'ondemand.${escapeStr(region)}.saucelabs.com',`,
      '  port: 443,',
      "  path: '/wd/hub',",
      '  user: process.env.SAUCE_USERNAME,',
      '  key: process.env.SAUCE_ACCESS_KEY,',
    );
  } else if (provider === 'testmu') {
    connectionLines.push(
      "  protocol: 'https',",
      `  hostname: '${platform === 'browser' ? 'hub.lambdatest.com' : 'mobile-hub.lambdatest.com'}',`,
      '  port: 443,',
      "  path: '/wd/hub',",
      '  user: process.env.TESTMU_USERNAME,',
      '  key: process.env.TESTMU_ACCESS_KEY,',
    );
  } else if (provider === 'testingbot') {
    connectionLines.push(
      "  protocol: 'https',",
      "  hostname: 'hub.testingbot.com',",
      '  port: 443,',
      "  path: '/wd/hub',",
      '  user: process.env.TESTINGBOT_KEY,',
      '  key: process.env.TESTINGBOT_SECRET,',
    );
  } else if (provider === 'digitalai') {
    connectionLines.push(
      "  protocol: 'https',",
      "  hostname: (process.env.DIGITALAI_CLOUD_URL ?? '').replace(/^https?:\\/\\//, '').replace(/\\/wd\\/hub\\/?$/, '').replace(/\\/+$/, ''),",
      '  port: 443,',
      "  path: '/wd/hub',",
    );
  } else {
    const rawConfig = provider === 'external'
      ? (params.webdriverConfig as Record<string, unknown> | undefined)
      : (params.appiumConfig as Record<string, unknown> | undefined);
    if (rawConfig) {
      const config = {
        protocol: rawConfig.protocol,
        hostname: rawConfig.hostname ?? rawConfig.host,
        port: rawConfig.port,
        path: rawConfig.path,
      };
      for (const [key, value] of Object.entries(config)) {
        if (value !== undefined) connectionLines.push(`  ${key}: ${JSON.stringify(value)},`);
      }
    }
  }

  const indentedCapabilities = capabilities.split('\n').map(line => `  ${line}`).join('\n');
  return [
    'const browser = await attach({',
    ...connectionLines,
    `  sessionId: '${escapeStr(sessionId)}',`,
    `  capabilities: ${indentedCapabilities.trimStart()},`,
    `  requestedCapabilities: ${indentedCapabilities.trimStart()},`,
    '});',
  ].join('\n');
}

/** Mirrors swipeAction: Android swipes go through mobile: swipeGesture, which ignores duration */
function androidSwipeCode(p: Record<string, unknown>): string {
  const direction = escapeStr(p.direction);
  const percent = p.percent ?? SWIPE_PERCENT;
  const area = `left: Math.round(width * ${SWIPE_WINDOW_INSET.left}), top: Math.round(height * ${SWIPE_WINDOW_INSET.top}), width: Math.round(width * ${SWIPE_WINDOW_INSET.width}), height: Math.round(height * ${SWIPE_WINDOW_INSET.height})`;
  const windowSwipe = `{ const { width, height } = await browser.getWindowRect(); await browser.execute('mobile: swipeGesture', { ${area}, direction: '${direction}', percent: ${percent} }); }`;
  if (p.selector === undefined) return windowSwipe;
  const axis = p.direction === 'left' || p.direction === 'right' ? 'width' : 'height';
  const lookup = `const el = await browser.$('${escapeStr(p.selector)}'); await el.waitForExist(); const { width, height } = await browser.getWindowRect(); const box = await browser.getElementRect(el.elementId); let area; if (box.${axis} >= ${axis} * ${SWIPE_ELEMENT_MIN_SHARE}) area = { elementId: el.elementId }; else { try { const cx = box.x + box.width / 2; const cy = box.y + box.height / 2; const rects = await Promise.all(Array.from(await browser.$$('${SCROLLABLE_XPATH}')).map(async (s) => ({ id: s.elementId, ...(await browser.getElementRect(s.elementId)) }))); let least = Infinity; for (const r of rects) { if (r.x <= cx && cx <= r.x + r.width && r.y <= cy && cy <= r.y + r.height && r.width * r.height < least) { area = { elementId: r.id }; least = r.width * r.height; } } } catch {} }`;
  return `{ ${lookup} await browser.execute('mobile: swipeGesture', { ...(area ?? { ${area} }), direction: '${direction}', percent: ${percent} }); }`;
}

/** refs only exist in the live page model, so they cannot be replayed as selectors */
function unreplayableRef(step: RecordedStep): string {
  return `// [not replayable: snapshot ref] ${step.tool}: ${formatParams(step.params)}`;
}

/** the agent's code calls the bare `$` and `$$` globals */
const BARE_SELECTOR_GLOBAL = /(?<![.\w$])\$\$?\(/;

function generateStep(step: RecordedStep, history: SessionHistory, hasDeviceReset = false): string {
  if (step.tool === '__session_transition__') {
    const newId = (step.params.newSessionId as string) ?? 'unknown';
    return `// --- new session: ${newId} started at ${step.timestamp} ---`;
  }

  if (step.code?.length) {
    const lines = [...step.code];
    if (step.status === 'error') lines.push(`// [error] ${step.tool}: ${formatParams(step.params)} — ${step.error ?? 'unknown error'}`);
    return lines.join('\n');
  }

  if (step.status === 'error') {
    return `// [error] ${step.tool}: ${formatParams(step.params)} — ${step.error ?? 'unknown error'}`;
  }

  const p = step.params;
  switch (step.tool) {
    case 'attach_session':
      return generateAttachSessionStep(p, history);
    case 'start_session': {
      const platform = p.platform as string;
      const isBrowserStack = 'bstack:options' in history.capabilities;
      const isSauceLabs = 'sauce:options' in history.capabilities;
      const isLambdaTest = 'lt:options' in history.capabilities;
      const isTestingBot = 'tb:options' in history.capabilities;
      // Digital.ai uses flat digitalai:* caps for web (digitalai:accessKey/osName) and a
      // nested digitalai:options object for mobile — match either.
      const isDigitalAi = Object.keys(history.capabilities).some((k) => k.startsWith('digitalai:'));
      const capJson = indentJson(history.capabilities)
        .split('\n')
        .map((line, i) => (i > 0 ? `  ${line}` : line))
        .join('\n');

      if (isBrowserStack) {
        const nav =
          platform === 'browser' && p.navigationUrl
            ? `\nawait browser.url('${escapeStr(p.navigationUrl)}');`
            : '';
        return [
          'const browser = await remote({',
          "  protocol: 'https',",
          "  hostname: 'hub.browserstack.com',",
          '  port: 443,',
          "  path: '/wd/hub',",
          '  user: process.env.BS_USER,',
          '  key: process.env.BS_KEY,',
          `  capabilities: ${capJson}`,
          `});${nav}`,
        ].join('\n');
      }

      if (isSauceLabs) {
        const region = ((history.capabilities['sauce:options'] as Record<string, unknown> | undefined)?.region as string) ?? 'eu-central-1';
        const nav =
          platform === 'browser' && p.navigationUrl
            ? `\nawait browser.url('${escapeStr(p.navigationUrl)}');`
            : '';
        return [
          'const browser = await remote({',
          "  protocol: 'https',",
          `  hostname: 'ondemand.${region}.saucelabs.com',`,
          '  port: 443,',
          "  path: '/wd/hub',",
          '  user: process.env.SAUCE_USERNAME,',
          '  key: process.env.SAUCE_ACCESS_KEY,',
          `  capabilities: ${capJson}`,
          `});${nav}`,
        ].join('\n');
      }

      if (isLambdaTest) {
        const isBrowser = platform === 'browser';
        const hostname = isBrowser ? 'hub.lambdatest.com' : 'mobile-hub.lambdatest.com';
        const nav =
          platform === 'browser' && p.navigationUrl
            ? `\nawait browser.url('${escapeStr(p.navigationUrl)}');`
            : '';
        return [
          'const browser = await remote({',
          "  protocol: 'https',",
          `  hostname: '${hostname}',`,
          '  port: 443,',
          "  path: '/wd/hub',",
          '  user: process.env.TESTMU_USERNAME,',
          '  key: process.env.TESTMU_ACCESS_KEY,',
          `  capabilities: ${capJson}`,
          `});${nav}`,
        ].join('\n');
      }

      if (isTestingBot) {
        const nav =
          platform === 'browser' && p.navigationUrl
            ? `\nawait browser.url('${escapeStr(p.navigationUrl)}');`
            : '';
        return [
          'const browser = await remote({',
          "  protocol: 'https',",
          "  hostname: 'hub.testingbot.com',",
          '  port: 443,',
          "  path: '/wd/hub',",
          '  user: process.env.TESTINGBOT_KEY,',
          '  key: process.env.TESTINGBOT_SECRET,',
          `  capabilities: ${capJson}`,
          `});${nav}`,
        ].join('\n');
      }

      if (isDigitalAi) {
        // Digital.ai uses a single hub for browser + mobile; the access key rides in the
        // capabilities (flat digitalai:accessKey for web, nested digitalai:options for mobile).
        const nav =
          platform === 'browser' && p.navigationUrl
            ? `\nawait browser.url('${escapeStr(p.navigationUrl)}');`
            : '';
        // Scrub the resolved key to a process.env reference so the secret is not baked in.
        const daiCaps = capJson.replace(
          /("(?:digitalai:)?accessKey":\s*)"(?:[^"\\]|\\.)*"/g,
          '$1process.env.DIGITALAI_ACCESS_KEY',
        );
        return [
          'const browser = await remote({',
          "  protocol: 'https',",
          // DIGITALAI_CLOUD_URL is a full URL; remote() wants a bare hostname (strip scheme + path).
          "  hostname: (process.env.DIGITALAI_CLOUD_URL ?? '').replace(/^https?:\\/\\//, '').replace(/\\/.*/, ''),",
          '  port: 443,',
          "  path: '/wd/hub',",
          `  capabilities: ${daiCaps}`,
          `});${nav}`,
        ].join('\n');
      }

      if (platform === 'electron') {
        const rootDir = p.electronRootDir;
        return `browser = await startWdioSession([${indentJson(history.capabilities)}]${rootDir ? `, { rootDir: ${JSON.stringify(rootDir)} }` : ''});`;
      }
      if (platform === 'browser') {
        const nav = p.navigationUrl ? `\nawait browser.url('${escapeStr(p.navigationUrl)}');` : '';
        return `const browser = await remote({\n  capabilities: ${indentJson(history.capabilities)}\n});${nav}`;
      }
      // Mobile (ios/android)
      const config: Record<string, unknown> = {
        protocol: 'http',
        hostname: history.appiumConfig?.hostname ?? 'localhost',
        port: history.appiumConfig?.port ?? 4723,
        path: history.appiumConfig?.path ?? '/',
        capabilities: history.capabilities,
      };
      return `const browser = await remote(${indentJson(config)});`;
    }
    case 'close_session':
      return '// Session closed';
    case 'navigate':
      return `await browser.url('${escapeStr(p.url)}');`;
    case 'click_element':
      if (isSnapshotRef(p.selector)) return unreplayableRef(step);
      return `await browser.$('${escapeStr(p.selector)}').click();`;
    case 'set_value':
      if (isSnapshotRef(p.selector)) return unreplayableRef(step);
      return `await browser.$('${escapeStr(p.selector)}').setValue(${typedValue(p)});`;
    case 'switch_tab':
      if (p.handle) {
        if (history.steps.some(s => s.tool === 'attach_session')) {
          return `await browser.switchToWindow('${escapeStr(p.handle)}');`;
        }
        return `// [not replayable: session-specific window handle] switch_tab: '${escapeStr(p.handle)}'`;
      }
      if (p.index !== undefined) {
        return `await browser.switchToWindow((await browser.getWindowHandles())[${p.index}]);`;
      }
      return '// [not replayable] switch_tab: missing handle and index';
    // BiDi sessions reject browser.switchFrame; the agent's frame code is variable-based and back-to-top needs none
    case 'switch_frame':
      if (!p.selector) return '// switch_frame: back to the top document';
      if (isSnapshotRef(p.selector)) return unreplayableRef(step);
      return `// [not replayable: no recorded code] switch_frame: '${escapeStr(p.selector)}'`;
    case 'emulate_device': {
      if (!p.device) return '// emulate_device: listed available devices';
      if (p.device === 'reset') {
        return 'await restoreDeviceEmulation?.();\nrestoreDeviceEmulation = undefined;';
      }
      const call = `await browser.emulate('device', '${escapeStr(p.device)}');`;
      return hasDeviceReset ? `restoreDeviceEmulation = ${call}` : call;
    }
    case 'switch_context': {
      const ctx = String(p.context);
      if (/^\d+$/.test(ctx)) {
        const index = Number.parseInt(ctx, 10) - 1;
        if (index >= 0) {
          return `await browser.switchContext((await browser.getContexts())[${index}]);`;
        }
      }
      return `await browser.switchContext('${escapeStr(ctx)}');`;
    }
    case 'rotate_device':
      return `await browser.setOrientation('${escapeStr(p.orientation)}');`;
    case 'hide_keyboard':
      return 'await browser.hideKeyboard();';
    case 'set_geolocation':
      return `await browser.setGeoLocation({ latitude: ${p.latitude}, longitude: ${p.longitude}${p.altitude !== undefined ? `, altitude: ${p.altitude}` : ''} });`;
    case 'scroll': {
      const scrollAmount = (p.direction as string) === 'down' ? (p.pixels as number) : -(p.pixels as number);
      return `await browser.execute(() => window.scrollBy(0, ${scrollAmount}));`;
    }
    case 'tap_element':
      if (p.selector !== undefined) {
        return p.duration === undefined
          ? `await browser.$('${escapeStr(p.selector)}').click();`
          : `await browser.$('${escapeStr(p.selector)}').longPress({ duration: ${p.duration} });`;
      }
      if (p.duration !== undefined) {
        return `await browser.performActions([{ type: 'pointer', id: 'finger1', parameters: { pointerType: 'touch' }, actions: [{ type: 'pointerMove', duration: 0, x: ${p.x}, y: ${p.y} }, { type: 'pointerDown', button: 0 }, { type: 'pause', duration: ${p.duration} }, { type: 'pointerUp', button: 0 }] }]);`;
      }
      return `await browser.tap({ x: ${p.x}, y: ${p.y} });`;
    case 'swipe': {
      if (isSnapshotRef(p.selector)) return unreplayableRef(step);
      if (history.type === 'android') return androidSwipeCode(p);
      const scrollable = p.selector !== undefined ? `, scrollableElement: await browser.$('${escapeStr(p.selector)}')` : '';
      return `await browser.swipe({ direction: '${escapeStr(p.direction)}', duration: ${p.duration ?? SWIPE_DURATION_MS}, percent: ${p.percent ?? SWIPE_PERCENT}${scrollable} });`;
    }
    case 'drag_and_drop':
      if (isSnapshotRef(p.sourceSelector) || isSnapshotRef(p.targetSelector)) return unreplayableRef(step);
      if (p.targetSelector !== undefined) {
        return `await browser.$('${escapeStr(p.sourceSelector)}').dragAndDrop(browser.$('${escapeStr(p.targetSelector)}'));`;
      }
      return `await browser.$('${escapeStr(p.sourceSelector)}').dragAndDrop({ x: ${p.x}, y: ${p.y} });`;
    case 'execute_script':
      return executeScriptCode(scriptBody(p.script as string), ((p.args as unknown[] | undefined) ?? []).map(arg => indentJson(arg)));
    case 'execute_electron_script': {
      const script = JSON.stringify(p.script);
      const values = indentJson(p.args ?? []);
      return `await browser.electron.execute((electron, source, args) => new Function('electron', 'args', source)(electron, args), ${script}, ${values});`;
    }
    case 'mock': {
      if (p.mockType !== 'electron') {
        const key = browserMockKey(p);
        const method = normalizeBrowserMethod(p.method);
        const methodFilter = method !== undefined ? `, ${JSON.stringify({ method })}` : '';
        const create = `if (!browserMocks.has(${key})) browserMocks.set(${key}, await browser.mock(${JSON.stringify(p.url)}${methodFilter}));`;
        if (p.behavior === undefined) return create;
        const behavior = String(p.behavior);
        const args = behavior.startsWith('abort') ? '' : JSON.stringify(p.value);
        const params = behavior.startsWith('respond') ? respondParams(p as { statusCode?: number; headers?: Record<string, string> }) : undefined;
        return `${create}\nawait browserMocks.get(${key}).${behavior}(${args}${params !== undefined ? `, ${JSON.stringify(params)}` : ''});`;
      }
      const key = JSON.stringify(JSON.stringify([p.apiName, p.funcName]));
      const behavior = JSON.stringify(p.behavior ?? 'mockReturnValue');
      return `if (!electronMocks.has(${key})) electronMocks.set(${key}, await browser.electron.mock(${JSON.stringify(p.apiName)}, ${JSON.stringify(p.funcName)}));\nawait electronMocks.get(${key})[${behavior}](${JSON.stringify(p.value) ?? 'undefined'});`;
    }
    case 'get_mock_calls': {
      if (p.mockType !== 'electron') {
        const key = browserMockKey(p);
        return `console.log(browserMocks.get(${key}).calls);`;
      }
      const key = JSON.stringify(JSON.stringify([p.apiName, p.funcName]));
      return `await electronMocks.get(${key}).update();\nconsole.log(electronMocks.get(${key}).mock.calls);`;
    }
    case 'manage_mock': {
      if (p.mockType !== 'electron') {
        const key = browserMockKey(p);
        const action = String(p.action);
        return `await browserMocks.get(${key}).${action}();${action === 'restore' ? `\nbrowserMocks.delete(${key});` : ''}`;
      }
      const key = JSON.stringify(JSON.stringify([p.apiName, p.funcName]));
      const method = { clear: 'mockClear', reset: 'mockReset', restore: 'mockRestore' }[String(p.action)];
      return `await electronMocks.get(${key}).${method}();${p.action === 'restore' ? `\nelectronMocks.delete(${key});` : ''}`;
    }
    case 'trigger_electron_deeplink': {
      const url = JSON.stringify(p.url);
      return [
        'if (!electronDeeplinkScheme) {',
        "  throw new Error('Recorded Electron deeplink is missing electronDeeplinkScheme.');",
        '}',
        `if (new URL(${url}).protocol !== \`${'${electronDeeplinkScheme}'}:\`) {`,
        `  throw new Error(\`Recorded Electron deeplink must use "${'${electronDeeplinkScheme}'}:".\`);`,
        '}',
        `await browser.electron.triggerDeeplink(${url});`,
      ].join('\n');
    }
    case 'open_web_extension': {
      const scheme = p.scheme ?? inferExtensionScheme(history);
      const extensionPath = String(p.path).replace(/^\/+/, '');
      return [
        `const { extension } = await browser.webExtensionInstall({ extensionData: ${indentJson(p.extensionData)} });`,
        `await browser.url(\`${escapeStr(scheme)}://\${extension}/${escapeStr(extensionPath)}\`);`,
      ].join('\n');
    }
    default:
      return `// [unknown tool] ${step.tool}`;
  }
}

function bsStatusUpdateLines(sessionType: 'browser' | 'ios' | 'android'): string[] {
  const apiUrl = sessionType === 'browser'
    ? 'https://api.browserstack.com/automate/sessions/'
    : 'https://api-cloud.browserstack.com/app-automate/sessions/';
  return [
    "    const bsAuth = Buffer.from(`${process.env.BS_USER}:${process.env.BS_KEY}`).toString('base64');",
    `    await fetch('${apiUrl}' + browser.sessionId + '.json', {`,
    "      method: 'PUT',",
    "      headers: { Authorization: 'Basic ' + bsAuth, 'Content-Type': 'application/json' },",
    '      body: JSON.stringify({ status: bsStatus, ...(bsReason ? { reason: bsReason } : {}) })',
    '    });',
  ];
}

export function generateCode(history: SessionHistory): string {
  const bstackOptions = history.capabilities['bstack:options'] as Record<string, unknown> | undefined;
  const sauceOptions = history.capabilities['sauce:options'] as Record<string, unknown> | undefined;
  const ltOptions = history.capabilities['lt:options'] as Record<string, unknown> | undefined;
  const tbOptions = history.capabilities['tb:options'] as Record<string, unknown> | undefined;
  const isBrowserStack = bstackOptions !== undefined;
  const isSauceLabs = sauceOptions !== undefined;
  const isLambdaTest = ltOptions !== undefined;
  const isTestingBot = tbOptions !== undefined;
  // Digital.ai uses flat digitalai:* caps (web) or a nested digitalai:options object (mobile).
  const isDigitalAi = Object.keys(history.capabilities).some((k) => k.startsWith('digitalai:'));
  const usesLocalTunnel = isBrowserStack ? bstackOptions?.local === true
    : isSauceLabs ? (sauceOptions?.tunnelName !== undefined)
      : isLambdaTest ? (ltOptions?.tunnel === true)
        : (tbOptions?.tunnel === true);

  const hasDeviceReset = history.steps.some(
    step => step.tool === 'emulate_device' && step.params.device === 'reset' && step.status !== 'error' && !step.code?.length,
  );

  const stepLines = history.steps.map(step => generateStep(step, history, hasDeviceReset));
  if (history.steps.some(step => step.code?.some(line => BARE_SELECTOR_GLOBAL.test(line)))) {
    stepLines.unshift('const $ = (...args) => browser.$(...args);', 'const $$ = (...args) => browser.$$(...args);');
  }
  if (hasDeviceReset) {
    stepLines.unshift('let restoreDeviceEmulation;');
  }
  // Failed mock steps emit only an error comment, so they must not pull in the declaration either.
  if (history.steps.some(step => MOCK_TOOLS.has(step.tool) && step.params.mockType !== 'electron' && step.status !== 'error')) {
    stepLines.unshift('const browserMocks = new Map();');
  }

  const steps = stepLines
    .join('\n')
    .split('\n')
    .map(line => `  ${line}`)
    .join('\n');

  if (history.runtime === 'electron') {
    const deeplinkScheme = getElectronDeeplinkScheme(history);
    return [
      "import { startWdioSession, cleanupWdioSession } from '@wdio/electron-service';",
      '',
      `const electronDeeplinkScheme = ${JSON.stringify(deeplinkScheme)};`,
      '',
      'const electronMocks = new Map();',
      'let browser;',
      'try {',
      steps,
      '} finally {',
      '  if (browser) {',
      '    await cleanupWdioSession(browser);',
      '    await browser.deleteSession();',
      '  }',
      '}',
    ].join('\n');
  }

  if (history.steps.some(step => step.tool === 'attach_session')) {
    return [
      "import { attach } from 'webdriverio';",
      '',
      steps.replace(/^ {2}/gm, ''),
      '',
      '// The externally managed session is intentionally left running.',
    ].join('\n');
  }

  if (isBrowserStack) {
    const bsSteps = assignSessionStart(steps);
    const statusUpdate = bsStatusUpdateLines(history.type).join('\n');
    const preamble = 'let browser;\nlet bsStatus = \'passed\';\nlet bsReason;';
    const catchBlock = '} catch (e) {\n  bsStatus = \'failed\';\n  bsReason = String(e);\n  throw e;';
    const finallyBody = `  if (browser) {\n${statusUpdate}\n    await browser.deleteSession();\n  }`;

    if (usesLocalTunnel) {
      const tunnelSetup = [
        '',
        'const tunnel = new BrowserstackTunnel();',
        'const startTunnel = promisify(tunnel.start.bind(tunnel));',
        'const stopTunnel = promisify(tunnel.stop.bind(tunnel));',
        'await startTunnel({ key: process.env.BROWSERSTACK_ACCESS_KEY });',
        '',
      ].join('\n');

      return [
        "import { remote } from 'webdriverio';",
        "import { Local as BrowserstackTunnel } from 'browserstack-local';",
        "import { promisify } from 'node:util';",
        tunnelSetup,
        preamble,
        'try {',
        bsSteps,
        catchBlock,
        '} finally {',
        finallyBody,
        '  await stopTunnel();',
        '}',
      ].join('\n');
    }

    return [
      "import { remote } from 'webdriverio';",
      '',
      preamble,
      'try {',
      bsSteps,
      catchBlock,
      '} finally {',
      finallyBody,
      '}',
    ].join('\n');
  }

  if (isSauceLabs) {
    const slSteps = assignSessionStart(steps);
    const preamble = 'let browser;\nlet slStatus = \'passed\';\nlet slReason;';
    const catchBlock = '} catch (e) {\n  slStatus = \'failed\';\n  slReason = String(e);\n  throw e;';
    const slRegion = (sauceOptions?.region as string) ?? 'eu-central-1';
    const statusUpdate = [
      "    const slAuth = Buffer.from(`${process.env.SAUCE_USERNAME}:${process.env.SAUCE_ACCESS_KEY}`).toString('base64');",
      `    await fetch(\`https://api.${slRegion}.saucelabs.com/rest/v1/\${process.env.SAUCE_USERNAME}/jobs/\` + browser.sessionId, {`,
      "      method: 'PUT',",
      "      headers: { Authorization: 'Basic ' + slAuth, 'Content-Type': 'application/json' },",
      '      body: JSON.stringify({ passed: slStatus === \'passed\' })',
      '    });',
    ].join('\n');
    const finallyLines = [
      '  if (browser) {',
      statusUpdate,
      '    await browser.deleteSession();',
      '  }',
    ];

    if (usesLocalTunnel) {
      const tunnelSetup = [
        '',
        "import SauceLabs from 'saucelabs';",
        '',
        'const sl = new SauceLabs({',
        '  user: process.env.SAUCE_USERNAME,',
        '  key: process.env.SAUCE_ACCESS_KEY,',
        `  region: '${slRegion}',`,
        '});',
        "const sc = await sl.startSauceConnect({ tunnelName: 'wdio-mcp-tunnel' });",
        'const stopTunnel = () => sc.close();',
        '',
      ].join('\n');

      return [
        "import { remote } from 'webdriverio';",
        tunnelSetup,
        preamble,
        'try {',
        slSteps,
        catchBlock,
        '} finally {',
        ...finallyLines,
        '  await stopTunnel();',
        '}',
      ].join('\n');
    }

    return [
      "import { remote } from 'webdriverio';",
      '',
      preamble,
      'try {',
      slSteps,
      catchBlock,
      '} finally {',
      ...finallyLines,
      '}',
    ].join('\n');
  }

  if (isLambdaTest) {
    const ltSteps = assignSessionStart(steps);
    const preamble = 'let browser;\nlet ltStatus = \'passed\';';
    const catchBlock = '} catch (e) {\n  ltStatus = \'failed\';\n  throw e;';
    const isMobile = history.type !== 'browser';
    const statusUpdate = isMobile
      ? "    await browser.execute('lambda-status=' + ltStatus);"
      : [
        "    const ltAuth = Buffer.from(`${process.env.TESTMU_USERNAME}:${process.env.TESTMU_ACCESS_KEY}`).toString('base64');",
        "    await fetch('https://api.lambdatest.com/automation/api/v1/sessions/' + browser.sessionId, {",
        "      method: 'PATCH',",
        "      headers: { Authorization: 'Basic ' + ltAuth, 'Content-Type': 'application/json' },",
        '      body: JSON.stringify({ status_ind: ltStatus })',
        '    });',
      ].join('\n');
    const finallyLines = [
      '  if (browser) {',
      statusUpdate,
      '    await browser.deleteSession();',
      '  }',
    ];

    if (usesLocalTunnel) {
      const tunnelName = (ltOptions?.tunnelName as string) ?? 'wdio-mcp-tunnel';
      const tunnelSetup = [
        '',
        "import LambdaTunnel from '@lambdatest/node-tunnel';",
        '',
        'const tunnel = new LambdaTunnel();',
        `await tunnel.start({ user: process.env.TESTMU_USERNAME, key: process.env.TESTMU_ACCESS_KEY, tunnelName: '${escapeStr(tunnelName)}' });`,
        'const stopTunnel = () => tunnel.stop();',
        '',
      ].join('\n');

      return [
        "import { remote } from 'webdriverio';",
        tunnelSetup,
        preamble,
        'try {',
        ltSteps,
        catchBlock,
        '} finally {',
        ...finallyLines,
        '  await stopTunnel();',
        '}',
      ].join('\n');
    }

    return [
      "import { remote } from 'webdriverio';",
      '',
      preamble,
      'try {',
      ltSteps,
      catchBlock,
      '} finally {',
      ...finallyLines,
      '}',
    ].join('\n');
  }

  if (isTestingBot) {
    const tbSteps = assignSessionStart(steps);
    const preamble = 'let browser;\nlet tbStatus = \'passed\';';
    const catchBlock = '} catch (e) {\n  tbStatus = \'failed\';\n  throw e;';
    const statusUpdate = [
      "    const tbAuth = Buffer.from(`${process.env.TESTINGBOT_KEY}:${process.env.TESTINGBOT_SECRET}`).toString('base64');",
      "    await fetch('https://api.testingbot.com/v1/tests/' + browser.sessionId, {",
      "      method: 'PUT',",
      "      headers: { Authorization: 'Basic ' + tbAuth, 'Content-Type': 'application/x-www-form-urlencoded' },",
      "      body: 'test[success]=' + (tbStatus === 'passed' ? '1' : '0')",
      '    });',
    ].join('\n');
    const finallyLines = [
      '  if (browser) {',
      statusUpdate,
      '    await browser.deleteSession();',
      '  }',
    ];

    if (usesLocalTunnel) {
      const tunnelName = (tbOptions?.tunnelIdentifier as string) ?? 'wdio-mcp-tunnel';
      const tunnelSetup = [
        '',
        "import testingbotTunnel from 'testingbot-tunnel-launcher';",
        '',
        `const tunnel = await testingbotTunnel.downloadAndRunAsync({ apiKey: process.env.TESTINGBOT_KEY, apiSecret: process.env.TESTINGBOT_SECRET, tunnelIdentifier: '${escapeStr(tunnelName)}' });`,
        'const stopTunnel = () => testingbotTunnel.killAsync();',
        '',
      ].join('\n');

      return [
        "import { remote } from 'webdriverio';",
        tunnelSetup,
        preamble,
        'try {',
        tbSteps,
        catchBlock,
        '} finally {',
        ...finallyLines,
        '  await stopTunnel();',
        '}',
      ].join('\n');
    }

    return [
      "import { remote } from 'webdriverio';",
      '',
      preamble,
      'try {',
      tbSteps,
      catchBlock,
      '} finally {',
      ...finallyLines,
      '}',
    ].join('\n');
  }

  if (isDigitalAi) {
    const daiSteps = assignSessionStart(steps);
    const preamble = 'let browser;\nlet daiStatus = \'passed\';';
    const catchBlock = '} catch (e) {\n  daiStatus = \'failed\';\n  throw e;';
    // seetest:client.setReportStatus(status, message) — marks the cloud report pass/fail.
    const statusUpdate = "    await browser.execute('seetest:client.setReportStatus', daiStatus === 'passed' ? 'Passed' : 'Failed', daiStatus === 'passed' ? 'Test passed' : 'Test failed');";
    const finallyLines = [
      '  if (browser) {',
      statusUpdate,
      '    await browser.deleteSession();',
      '  }',
    ];

    return [
      "import { remote } from 'webdriverio';",
      '',
      preamble,
      'try {',
      daiSteps,
      catchBlock,
      '} finally {',
      ...finallyLines,
      '}',
    ].join('\n');
  }

  const localSteps = assignSessionStart(steps);
  return [
    "import { remote } from 'webdriverio';",
    '',
    'let browser;',
    'try {',
    localSteps,
    '} finally {',
    '  if (browser) {',
    '    await browser.deleteSession();',
    '  }',
    '}',
  ].join('\n');
}
