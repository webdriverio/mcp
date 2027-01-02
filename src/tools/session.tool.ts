import { attach, remote } from 'webdriverio';
import type { ToolCallback, CallToolResult } from '@modelcontextprotocol/server';
import type { ToolDefinition } from '../types/tool';
import { z } from 'zod';
import type { NetworkLogsMode, SessionMetadata } from '../session/state';
import { getBrowser, getState } from '../session/state';
import { closeSession, registerSession } from '../session/lifecycle';
import { captureDriverRoots, driverTree, killPids } from '../session/driver-tree';
import { activeSessionId, assertNameAvailable, resolveSession, runInSessionQueue, sessionLabel } from '../session/routing';
import { withRecording } from '../recording/step-recorder';
import { getProvider } from '../providers/registry';
import { hasAppCapability } from '../config/appium.config';
import { assertDisplayAvailable, matchHeadedUserAgent, tracksDriverTree } from '../providers/local-browser.provider';
import { coerceBoolean } from '../utils/zod-helpers';
import { startTrace, recordInitialNavigation } from '../trace/recorder.js';
import { cleanupSessionRuntime, getElectronService } from '../electron/runtime.js';
import { SessionError } from '@wdio/session/agent';
import { RpcClient } from '@wdio/mobilecli-driver';
import { MOBILECLI_AUTOMATION_PROTOCOL, MOBILECLI_RPC_TIMEOUT_MS, MOBILECLI_SERVER } from '../mobilecli/config';
import { mobilecliToAndroidXml } from '../mobilecli/page-source';
import { findMobilecliNodes, isPageSourceStrategy } from '../mobilecli/selectors';
import { pageReport, agentFor, withActionTimeout, errorResult } from '../session/agent';

const TRACE_V5_NOTE = ' Format, location, player change in v5.';

const platformEnum = z.enum(['browser', 'electron', 'ios', 'android']);
const attachPlatformEnum = z.enum(['browser', 'ios', 'android']);
const browserEnum = z.enum(['chrome', 'firefox', 'edge', 'safari']);
const automationEnum = z.enum(['XCUITest', 'UiAutomator2']);
const networkLogsEnum = z.enum(['none', 'failures', 'all']);
const uriScheme = z.string().regex(/^[A-Za-z][A-Za-z0-9+.-]*$/, 'Must be a URI scheme without ":" (for example, "myapp")').transform(value => value.toLowerCase());

export const startSessionToolDefinition: ToolDefinition = {
  name: 'start_session',
  description: 'Starts a browser, Electron or mobile session. Browsers run headless at 1280x800 by default; attach: true connects to a running Chrome via CDP.',
  annotations: { title: 'Start Session', destructiveHint: false },
  sessionless: true,
  inputSchema: {
    name: z.string().min(1).optional().describe('Unique name for this live session; target it with session: <name>.'),
    onExisting: z.enum(['close', 'keep']).optional().default('close').describe('close (default) replaces the active session. keep runs alongside it, not made the default; target it with session: <name>.'),
    provider: z.enum(['local', 'browserstack', 'saucelabs', 'testmu', 'testingbot', 'digitalai', 'external']).optional().default('local').describe('Default local; cloud providers read env credentials; external connects to a W3C WebDriver endpoint in webdriverConfig.'),
    platform: platformEnum,
    browser: browserEnum.optional().describe('Required for platform browser'),
    browserVersion: z.string().optional().describe('Cloud only'),
    electronRootDir: z.string().min(1).optional().describe('Electron: project root for Builder/Forge discovery'),
    electronDeeplinkScheme: uriScheme.optional().describe('Electron: URI scheme without ":", for trigger_electron_deeplink.'),
    os: z.string().optional().describe('Cloud browser OS, provider-native: BrowserStack "OS X"/"Windows", Sauce/TestMu "macOS"/"Windows", TestingBot "SEQUOIA"/"WIN11".'),
    osVersion: z.string().optional().describe('Cloud OS version, provider-native: BrowserStack/TestMu "Sequoia", Sauce "15", Windows "11"; omit for TestingBot.'),
    app: z.string().optional().describe('Cloud app URL from upload_app (bs://, storage:filename=, lt://, tb://, cloud:<name>)'),
    reporting: z.object({
      project: z.string().optional(),
      build: z.string().optional(),
      session: z.string().optional(),
    }).optional().describe('Cloud reporting labels'),
    headless: coerceBoolean.optional().default(true).describe('false: visible; needs display'),
    windowWidth: z.number().min(400).max(3840).optional().default(1280),
    windowHeight: z.number().min(400).max(2160).optional().default(800),
    deviceName: z.string().optional().describe('Mobile: device, emulator or simulator name (required)'),
    deviceQuery: z.string().optional().describe('Digital.ai device query'),
    platformVersion: z.string().optional().describe('Mobile OS version, e.g. "17.0"'),
    appPath: z.string().optional().describe('Mobile: local .app/.apk/.ipa'),
    automationName: automationEnum.optional(),
    driver: z.enum(['appium', 'mobilecli']).optional().describe('appium (default) or mobilecli (Android, local)'),
    autoGrantPermissions: coerceBoolean.optional().describe('Mobile, default true'),
    autoAcceptAlerts: coerceBoolean.optional().describe('Mobile, default true'),
    autoDismissAlerts: coerceBoolean.optional(),
    appWaitActivity: z.string().optional().describe('Android activity to wait for'),
    udid: z.string().optional().describe('iOS real device UDID; Android device for mobilecli'),
    noReset: coerceBoolean.optional(),
    fullReset: coerceBoolean.optional(),
    newCommandTimeout: z.number().min(0).optional().default(300).describe('Appium, seconds'),
    trace: coerceBoolean.optional().default(false).describe('Playwright-compatible trace zip saved to .trace/ on close_session.' + TRACE_V5_NOTE),
    attach: coerceBoolean.optional().default(false).describe('Attach to a running Chrome via CDP (attachConfig, default localhost:9222)'),
    attachConfig: z.object({
      port: z.number().optional().default(9222),
      host: z.string().optional().default('localhost'),
    }).optional(),
    webdriverConfig: z.object({
      protocol: z.string().optional().default('http'),
      hostname: z.string().optional().default('127.0.0.1'),
      port: z.number().optional().default(4445),
      path: z.string().optional().default('/'),
    }).optional().describe('provider external only'),
    appiumConfig: z.object({
      host: z.string().optional(),
      port: z.number().optional(),
      path: z.string().optional(),
      protocol: z.string().optional(),
    }).optional().describe('Local Appium server'),
    region: z.enum(['us-west-1', 'eu-central-1', 'apac-southeast-1']).optional().default('eu-central-1').describe('Sauce Labs only'),
    tunnel: z.union([z.literal('external'), coerceBoolean]).optional().default(false).describe('Cloud: true starts a tunnel; "external" uses a running one.'),
    tunnelName: z.string().optional(),
    navigationUrl: z.string().optional().describe('URL to open after starting'),
    networkLogs: networkLogsEnum.optional().describe('Local Chromium perf-log capture; default from WDIO_MCP_NETWORK_LOGS, else "none".'),
    capabilities: z.record(z.string(), z.unknown()).optional().describe('Capabilities to merge, e.g. "wdio:electronServiceOptions".'),
  },
};

export const attachSessionToolDefinition: ToolDefinition = {
  name: 'attach_session',
  description: 'Attaches to an existing remote WebDriver or Appium session by ID without creating a new session. Closes the active session unless onExisting: "keep". A name registers the session under it; names are scoped to this server process. With only a name (no sessionId), looks up an already live named session. The externally managed session is detached, not terminated, by default on close.',
  annotations: { title: 'Attach Session', destructiveHint: false },
  sessionless: true,
  inputSchema: {
    sessionId: z.string().min(1).optional().describe('Existing remote WebDriver/Appium session ID. Required unless only looking up a live session by name.'),
    name: z.string().min(1).optional().describe('Name to register the attached session under, unique among live sessions, or, without sessionId, the name of a live session to look up. Names are scoped to this server process.'),
    onExisting: z.enum(['close', 'keep']).optional().default('close').describe('close (default) replaces the active session. keep is an explicit opt-in to run this session alongside the existing ones; the new session is NOT made the default when one exists, so target it with session: <name>.'),
    provider: z.enum(['local', 'browserstack', 'saucelabs', 'testmu', 'testingbot', 'digitalai', 'external']).optional().default('local').describe('Provider hosting the existing session (default: local). Use "external" for a custom W3C WebDriver endpoint.'),
    platform: attachPlatformEnum.optional().describe('Existing session platform type (browser, ios, or android; Electron attachment is unsupported). Required with sessionId.'),
    browser: browserEnum.optional().describe('Browser for local command registration (browser platform only, default: chrome)'),
    automationName: automationEnum.optional().describe('Appium automation driver for local command registration (mobile platforms only)'),
    webdriverConfig: z.object({
      protocol: z.string().optional().default('http'),
      hostname: z.string().optional().default('127.0.0.1'),
      port: z.number().optional().default(4445),
      path: z.string().optional().default('/'),
    }).optional().describe('Existing W3C WebDriver endpoint connection (provider: "external" only). Defaults to 127.0.0.1:4445/.'),
    appiumConfig: z.object({
      host: z.string().optional(),
      port: z.number().optional(),
      path: z.string().optional(),
      protocol: z.string().optional(),
    }).optional().describe('Appium server connection (local provider only)'),
    region: z.enum(['us-west-1', 'eu-central-1', 'apac-southeast-1']).optional().default('eu-central-1').describe('Sauce Labs region (default: eu-central-1). Only used with provider: "saucelabs".'),
    trace: coerceBoolean.optional().default(false).describe('Enable trace recording for subsequent commands — produces a Playwright-compatible zip saved to .trace/ on close_session.' + TRACE_V5_NOTE),
    capabilities: z.record(z.string(), z.unknown()).optional().describe('Capabilities used to register the correct browser or Appium command surface locally; they are not sent to the remote endpoint'),
  },
};

type StartSessionArgs = {
  name?: string;
  onExisting?: 'close' | 'keep';
  provider?: 'local' | 'browserstack' | 'saucelabs' | 'testmu' | 'testingbot' | 'digitalai' | 'external';
  platform: 'browser' | 'electron' | 'ios' | 'android';
  browser?: 'chrome' | 'firefox' | 'edge' | 'safari';
  browserVersion?: string;
  electronRootDir?: string;
  electronDeeplinkScheme?: string;
  os?: string;
  osVersion?: string;
  app?: string;
  reporting?: { project?: string; build?: string; session?: string };
  headless?: boolean;
  windowWidth?: number;
  windowHeight?: number;
  deviceName?: string;
  deviceQuery?: string;
  platformVersion?: string;
  appPath?: string;
  automationName?: 'XCUITest' | 'UiAutomator2';
  driver?: 'appium' | 'mobilecli';
  autoGrantPermissions?: boolean;
  autoAcceptAlerts?: boolean;
  autoDismissAlerts?: boolean;
  appWaitActivity?: string;
  udid?: string;
  noReset?: boolean;
  fullReset?: boolean;
  newCommandTimeout?: number;
  trace?: boolean;
  attach?: boolean;
  attachConfig?: { port?: number; host?: string };
  webdriverConfig?: { protocol?: string; hostname?: string; port?: number; path?: string };
  appiumConfig?: { host?: string; port?: number; path?: string; protocol?: string };
  region?: 'us-west-1' | 'eu-central-1' | 'apac-southeast-1';
  tunnel?: boolean | 'external';
  tunnelName?: string;
  navigationUrl?: string;
  networkLogs?: NetworkLogsMode;
  capabilities?: Record<string, unknown>;
};

type AttachSessionArgs = {
  sessionId?: string;
  name?: string;
  onExisting?: 'close' | 'keep';
  provider?: 'local' | 'browserstack' | 'saucelabs' | 'testmu' | 'testingbot' | 'digitalai' | 'external';
  platform?: 'browser' | 'ios' | 'android';
  browser?: 'chrome' | 'firefox' | 'edge' | 'safari';
  automationName?: 'XCUITest' | 'UiAutomator2';
  webdriverConfig?: { protocol?: string; hostname?: string; port?: number; path?: string };
  appiumConfig?: { host?: string; port?: number; path?: string; protocol?: string };
  region?: 'us-west-1' | 'eu-central-1' | 'apac-southeast-1';
  trace?: boolean;
  capabilities?: Record<string, unknown>;
};

export const closeSessionToolDefinition: ToolDefinition = {
  name: 'close_session',
  description: 'Closes the session, or with detach: true disconnects and leaves it running. Sessions from attach_session or provider "external" are detached unless detach: false; every other session, including Appium sessions with noReset, is closed.',
  annotations: { title: 'Close Session', destructiveHint: true },
  unqueued: true,
  inputSchema: {
    detach: coerceBoolean.optional(),
  },
};

function replacedSessionId({ onExisting }: { onExisting?: 'close' | 'keep' }): string | undefined {
  return onExisting === 'keep' ? undefined : getState().currentSession ?? undefined;
}

// startup joins the session queue synchronously with registration, so no targeted call can run before it
async function registerOrDispose<T>(
  sessionId: string,
  register: () => void,
  disposers: Array<() => Promise<unknown>>,
  startup?: () => Promise<T>,
): Promise<T | undefined> {
  try {
    register();
  } catch (e) {
    for (const dispose of disposers) {
      try {
        await dispose();
      } catch (disposeError) {
        console.error('[WARN] Failed to dispose new session:', disposeError);
      }
    }
    throw e;
  }
  if (!startup) return undefined;
  return runInSessionQueue(sessionId, async () => {
    try {
      return await startup();
    } catch (e) {
      try {
        await closeSession(sessionId, false, Boolean(getState().sessionMetadata.get(sessionId)?.isAttached), false, { status: 'failed', reason: e instanceof Error ? e.message : String(e) });
      } catch (closeError) {
        console.error('[WARN] Failed to close session after failed startup:', closeError);
      }
      throw e;
    }
  });
}

type TabSnapshot = { activeTabUrl: string | undefined; allTabUrls: string[] };

async function closeStaleMappers(host: string, port: number): Promise<TabSnapshot> {
  try {
    const res = await fetch(`http://${host}:${port}/json`);
    const targets = await res.json() as { id: string; title: string; type: string; url: string }[];
    const mappers = targets.filter((t) => t.title?.includes('BiDi'));
    await Promise.all(mappers.map((t) => fetch(`http://${host}:${port}/json/close/${t.id}`)));
    const pages = targets.filter((t) => t.type === 'page' && !t.title?.includes('BiDi'));
    return { activeTabUrl: pages[0]?.url, allTabUrls: pages.map((t) => t.url) };
  } catch {
    return { activeTabUrl: undefined, allTabUrls: [] };
  }
}

async function restoreAndSwitchToActiveTab(browser: WebdriverIO.Browser, activeTabUrl: string, allTabUrls: string[]): Promise<void> {
  const handles = await browser.getWindowHandles();
  const currentUrls: string[] = [];
  for (const handle of handles) {
    await browser.switchToWindow(handle);
    currentUrls.push(await browser.getUrl());
  }

  const missingUrls = allTabUrls.filter((u) => !currentUrls.includes(u));
  let missingIdx = 0;
  for (let i = 0; i < handles.length; i++) {
    if (currentUrls[i] === 'about:blank' && missingIdx < missingUrls.length) {
      await browser.switchToWindow(handles[i]);
      await browser.url(missingUrls[missingIdx]);
      currentUrls[i] = missingUrls[missingIdx++];
    }
  }

  for (let i = 0; i < handles.length; i++) {
    if (currentUrls[i] === activeTabUrl) {
      await browser.switchToWindow(handles[i]);
      break;
    }
  }
}

async function waitForCDP(host: string, port: number, timeoutMs = 10000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`http://${host}:${port}/json/version`);
      if (res.ok) return;
    } catch {
      // not ready yet
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`Chrome did not expose CDP on ${host}:${port} within ${timeoutMs}ms`);
}

async function startBrowserSession(args: StartSessionArgs, defaultNetworkLogs: NetworkLogsMode = 'none'): Promise<CallToolResult> {
  const {
    browser = 'chrome',
    headless = true,
    windowWidth = 1280,
    windowHeight = 800,
    navigationUrl,
    capabilities: userCapabilities = {},
  } = args;
  const networkLogs: NetworkLogsMode = args.networkLogs ?? defaultNetworkLogs;

  const browserDisplayNames: Record<string, string> = {
    chrome: 'Chrome',
    firefox: 'Firefox',
    edge: 'Edge',
    safari: 'Safari',
  };

  const headlessSupported = browser !== 'safari';
  const effectiveHeadless = headless && headlessSupported;
  const providerName = args.provider ?? 'local';
  if (providerName === 'local') assertDisplayAvailable(effectiveHeadless, process.env, process.platform);

  const provider = getProvider(providerName, 'browser');
  const connectionConfig = provider.getConnectionConfig(args as Record<string, unknown>);

  // MUST compute tunnelName BEFORE buildCapabilities so it is available in the capabilities
  const tunnelEnabled = args.tunnel === true;
  const tunnelName = tunnelEnabled && !args.tunnelName ? `wdio-mcp-${Date.now()}` : args.tunnelName;

  const mergedCapabilities = provider.buildCapabilities({
    ...args as Record<string, unknown>,
    browser,
    headless,
    windowWidth,
    windowHeight,
    capabilities: userCapabilities,
    tunnelName,
    networkLogs,
  });

  const tunnelHandle = tunnelEnabled
    ? await provider.startTunnel?.({ ...args as Record<string, unknown>, tunnelName })
    : undefined;

  const wdioBrowser = await remote({ ...connectionConfig, capabilities: mergedCapabilities });
  let userAgentNote = '';
  if (effectiveHeadless && providerName === 'local' && (browser === 'chrome' || browser === 'edge')) {
    try {
      await matchHeadedUserAgent(wdioBrowser);
    } catch (e) {
      const reason = e instanceof Error ? e.message : String(e);
      console.error(`[WARN] Headless user agent not overridden: ${reason}`);
      userAgentNote = `\nNote: Headless user agent not overridden: ${reason}`;
    }
  }
  const { sessionId } = wdioBrowser;
  const shouldAutoDetach = provider.shouldAutoDetach(args as Record<string, unknown>);

  const isLocalChrome = providerName === 'local' && tracksDriverTree(browser);
  const sessionMetadata: SessionMetadata = {
    type: 'browser',
    capabilities: mergedCapabilities,
    isAttached: shouldAutoDetach,
    provider: providerName,
    region: args.region,
    tunnelName,
    tunnelHandle,
    driverRoots: isLocalChrome ? captureDriverRoots((wdioBrowser.capabilities as Record<string, unknown>)['wdio:driverPID'] as number | undefined) : undefined,
    trace: args.trace ?? false,
    networkLogs,
  };

  const { sizeNote, page, navigationTimedOut } = (await registerOrDispose(sessionId, () => registerSession(sessionId, wdioBrowser, sessionMetadata, {
    sessionId,
    type: 'browser',
    startedAt: new Date().toISOString(),
    capabilities: mergedCapabilities,
    steps: [],
  }, { keep: args.onExisting === 'keep', name: args.name }), [
    () => wdioBrowser.deleteSession(),
    async () => { if (tunnelHandle) await provider.stopTunnel?.(tunnelHandle); },
  ], async () => {
    if (args.trace) {
      startTrace(sessionId, mergedCapabilities, 'browser', { width: windowWidth, height: windowHeight });
    }

    let sizeNote = '';
    try {
      await wdioBrowser.setWindowSize(windowWidth, windowHeight);
    } catch (e) {
      sizeNote = `\nNote: Unable to set window size (${windowWidth}x${windowHeight}). ${e}`;
    }

    // set up before the first page loads, so it records that page too
    const agent = await agentFor();
    let page = '';
    if (navigationUrl) {
      try {
        await withActionTimeout(wdioBrowser.url(navigationUrl), 'navigate');
      } catch (e) {
        if (!(e instanceof SessionError && e.code === 'TIMEOUT')) throw e;
        return { sizeNote, page: [e.message, e.hint].filter(Boolean).join('\n'), navigationTimedOut: true };
      }
      if (args.trace) {
        await recordInitialNavigation(sessionId, navigationUrl);
      }
      page = agent ? await pageReport(agent) : '';
    }
    return { sizeNote, page, navigationTimedOut: false };
  }))!;

  const modeText = effectiveHeadless ? 'headless' : 'headed';
  const urlText = !navigationUrl ? '' : navigationTimedOut ? ` and started loading ${navigationUrl}` : ` and navigated to ${navigationUrl}`;
  const headlessNote = headless && !headlessSupported
    ? '\nNote: Safari does not support headless mode. Started in headed mode.'
    : '';
  const networkLogsSupported = providerName === 'local' && (browser === 'chrome' || browser === 'edge');
  const networkLogsNote = networkLogs !== 'none' && !networkLogsSupported
    ? '\nNote: networkLogs is only supported for local Chrome and Edge sessions and has no effect for this session.'
    : '';
  const reportNote = provider.getStartNote?.(wdioBrowser) ?? '';
  const startMessage = args.provider === 'external'
    ? [
      `Connected to externally managed WebDriver endpoint with sessionId: ${sessionId}`,
      `Endpoint: ${connectionConfig.protocol ?? 'http'}://${connectionConfig.hostname ?? '127.0.0.1'}:${connectionConfig.port ?? 4445}${connectionConfig.path ?? '/'}`,
      `Capabilities: ${JSON.stringify(mergedCapabilities)}`,
      sizeNote.trim(),
      networkLogsNote.trim(),
      reportNote.trim(),
    ].filter(Boolean).join('\n')
    : `${browserDisplayNames[browser]} browser started in ${modeText} mode with sessionId: ${sessionId} (${windowWidth}x${windowHeight})${urlText}${headlessNote}${sizeNote}${userAgentNote}${networkLogsNote}${reportNote}`;

  const text = page ? `${startMessage}\n${page}` : startMessage;

  return {
    content: [{
      type: 'text',
      text,
    }],
  };
}

async function startElectronSession(args: StartSessionArgs): Promise<CallToolResult> {
  if ((args.provider ?? 'local') !== 'local') {
    return { isError: true, content: [{ type: 'text', text: 'Error starting session: Electron sessions currently support provider "local" only.' }] };
  }
  if (args.attach) {
    return { isError: true, content: [{ type: 'text', text: 'Error starting session: attaching to an existing Electron session is not supported.' }] };
  }

  const userCapabilities = args.capabilities ?? {};
  const configuredServiceOptions = userCapabilities['wdio:electronServiceOptions'];
  const capabilityOptions = configuredServiceOptions && typeof configuredServiceOptions === 'object' && !Array.isArray(configuredServiceOptions)
    ? configuredServiceOptions as Record<string, unknown>
    : {};
  const hasApplication = Boolean(
    args.electronRootDir || capabilityOptions.appBinaryPath || capabilityOptions.appEntryPoint,
  );
  if (!hasApplication) {
    return { isError: true, content: [{ type: 'text', text: 'Error starting session: Electron requires capabilities["wdio:electronServiceOptions"].appBinaryPath, capabilities["wdio:electronServiceOptions"].appEntryPoint, or electronRootDir.' }] };
  }
  if ((capabilityOptions.captureMainProcessLogs || capabilityOptions.captureRendererLogs) && !capabilityOptions.logDir) {
    return { isError: true, content: [{ type: 'text', text: 'Error starting session: Electron log capture in standalone mode requires capabilities["wdio:electronServiceOptions"].logDir.' }] };
  }

  // A replacement Electron app must be fully torn down before the service starts
  // another app because the standalone service tracks launcher state by browser.
  const state = getState();
  if (args.onExisting !== 'keep' && state.currentSession) {
    const oldMetadata = state.sessionMetadata.get(state.currentSession);
    if (oldMetadata?.runtime === 'electron') {
      const oldId = state.currentSession;
      await closeSession(oldId, false, Boolean(oldMetadata.isAttached), true);
    }
  }

  const { startWdioSession } = await getElectronService();
  const capabilities: Record<string, unknown> = {
    ...userCapabilities,
    browserName: 'electron',
    ...(args.browserVersion ? { browserVersion: args.browserVersion } : {}),
  };
  // The standalone Electron service mutates its input capabilities while it
  // prepares Chromedriver. Keep the caller's Electron capabilities for
  // recording and replay rather than retaining that runtime-only mutation.
  const recordedCapabilities = structuredClone(capabilities);

  const browser = await startWdioSession([capabilities as never], args.electronRootDir ? { rootDir: args.electronRootDir } : undefined);
  const sessionId = browser.sessionId;
  const metadata: SessionMetadata = {
    type: 'browser', runtime: 'electron', capabilities: recordedCapabilities, isAttached: false,
    provider: 'local', trace: args.trace ?? false,
    driverRoots: captureDriverRoots((browser.capabilities as Record<string, unknown>)['wdio:driverPID'] as number | undefined),
    ...(args.electronDeeplinkScheme ? { electronDeeplinkScheme: args.electronDeeplinkScheme } : {}),
  };
  await registerOrDispose(sessionId, () => registerSession(sessionId, browser, metadata, {
    sessionId, type: 'browser', runtime: 'electron', startedAt: new Date().toISOString(), capabilities: recordedCapabilities, steps: [],
  }, { keep: args.onExisting === 'keep', name: args.name }), [
    async () => {
      const ended = await cleanupSessionRuntime('electron', browser).catch((e) => {
        console.error('[WARN] Failed to clean up session runtime:', e);
        return false;
      });
      if (ended) {
        killPids(driverTree(metadata.driverRoots));
      } else {
        await browser.deleteSession();
      }
    },
  ]);
  if (args.trace) startTrace(sessionId, recordedCapabilities, 'browser', { width: args.windowWidth ?? 1280, height: args.windowHeight ?? 800 });

  return { content: [{ type: 'text', text: [
    `Electron application started with sessionId: ${sessionId}`,
    capabilityOptions.appBinaryPath ? `App binary: ${capabilityOptions.appBinaryPath}` : capabilityOptions.appEntryPoint ? `App entry point: ${capabilityOptions.appEntryPoint}` : `Project root: ${args.electronRootDir}`,
    args.browserVersion ? `Electron version: ${args.browserVersion}` : undefined,
  ].filter(Boolean).join('\n') }] };
}

function buildMobilecliCapabilities(args: StartSessionArgs): Record<string, unknown> {
  const userCapabilities = args.capabilities ?? {};
  const rejected = Object.keys(userCapabilities).filter((key) => key !== 'appium:app' && !key.startsWith('mobilecli:'));
  if (rejected.length) {
    throw new Error(`driver "mobilecli" accepts only "mobilecli:*" capabilities and "appium:app"; rejected: ${rejected.join(', ')}`);
  }
  const userMobilecliCapabilities = Object.fromEntries(Object.entries(userCapabilities).filter(([key]) => key.startsWith('mobilecli:')));
  const app = args.appPath ?? args.app ?? userCapabilities['appium:app'] as string | undefined;
  return {
    ...userMobilecliCapabilities,
    platformName: 'Android',
    ...(args.udid ? { 'mobilecli:udid': args.udid } : {}),
    ...(app ? { 'mobilecli:app': app } : {}),
  };
}

type OverwriteCommand = (
  name: string,
  fn: (originalCommand: (...args: string[]) => Promise<unknown>, ...args: string[]) => Promise<unknown>
) => void;

async function takeMobilecliScreenshot(rpc: RpcClient, deviceId: string): Promise<string> {
  const { data } = await rpc.call<{ data: string }>('device.screenshot', { deviceId });
  return data.replace(/^data:image\/png;base64,/, '');
}

async function startMobileSession(args: StartSessionArgs): Promise<CallToolResult> {
  const { platform, appPath, app, deviceName, noReset } = args;

  // Mobile browser/emulator mode (e.g. Chrome on Android emulator) — no app required
  const isMobileBrowser = args.browser !== undefined;

  if (!isMobileBrowser && !appPath && !app && noReset !== true && !hasAppCapability(args.capabilities)) {
    return {
      content: [{
        type: 'text',
        text: 'Error: Provide "appPath" or "app" (or capabilities["appium:app"]) to install an app, or set "noReset: true" to connect to an already-running app.',
      }],
    };
  }

  const isMobilecli = args.driver === 'mobilecli';
  if (isMobilecli && (args.provider ?? 'local') !== 'local') {
    throw new Error('driver "mobilecli" needs provider "local": it connects to a mobilecli server on localhost.');
  }
  const unsupportedOptions = isMobilecli ? (['browser', 'fullReset', 'appiumConfig'] as const).filter((key) => (key === 'fullReset' ? args.fullReset === true : args[key] !== undefined)) : [];
  if (unsupportedOptions.length) throw new Error(`driver "mobilecli" does not accept: ${unsupportedOptions.join(', ')}`);

  const provider = getProvider(args.provider ?? 'local', args.platform);
  const serverConfig = isMobilecli
    ? MOBILECLI_SERVER
    : provider.getConnectionConfig(args as Record<string, unknown>);

  // MUST compute tunnelName BEFORE buildCapabilities so it is available in the capabilities
  const tunnelEnabled = args.tunnel === true;
  const tunnelName = tunnelEnabled && !args.tunnelName ? `wdio-mcp-${Date.now()}` : args.tunnelName;

  const mergedCapabilities = isMobilecli
    ? buildMobilecliCapabilities(args)
    : provider.buildCapabilities({ ...args as Record<string, unknown>, tunnelName });

  const tunnelHandle = tunnelEnabled
    ? await provider.startTunnel?.({ ...args as Record<string, unknown>, tunnelName })
    : undefined;

  const browser = await remote({
    ...serverConfig,
    ...(isMobilecli ? { automationProtocol: MOBILECLI_AUTOMATION_PROTOCOL } : {}),
    capabilities: mergedCapabilities,
  });
  // Workaround for webdriverio/webdriverio#16664: @wdio/mobilecli-driver serves JSON page source, locates only by accessibility id, id and class name, and has no takeScreenshot. Remove these overrides once it does.
  if (isMobilecli) {
    const rpc = new RpcClient(`http://${MOBILECLI_SERVER.hostname}:${MOBILECLI_SERVER.port}${MOBILECLI_SERVER.path}rpc`, MOBILECLI_RPC_TIMEOUT_MS);
    // the installed typings leave getPageSource out of the browser command names overwriteCommand accepts
    const overwriteCommand = browser.overwriteCommand as unknown as OverwriteCommand;
    overwriteCommand('getPageSource', async (originalCommand) => mobilecliToAndroidXml(await originalCommand() as string));
    overwriteCommand('findElements', async (originalCommand, using, value) => {
      if (!isPageSourceStrategy(using)) return originalCommand(using, value);
      const matches = findMobilecliNodes(using, value, await browser.getPageSource());
      const refsByType = new Map<string, unknown[]>();
      for (const type of new Set(matches.map((match) => match.type))) {
        refsByType.set(type, await originalCommand('class name', type) as unknown[]);
      }
      return matches.map(({ type, index }) => {
        const ref = refsByType.get(type)?.[index];
        if (!ref) throw new Error(`mobilecli lists no ${type} at index ${index}: the page source and the device tree disagree`);
        return ref;
      });
    });
    overwriteCommand('findElement', async (originalCommand, using, value) => {
      if (!isPageSourceStrategy(using)) return originalCommand(using, value);
      const [element] = await browser.findElements(using, value);
      return element ?? { error: 'no such element', message: `No element on the screen matches the selector "${value}" (${using})`, stacktrace: '' };
    });
    overwriteCommand('takeScreenshot', () => takeMobilecliScreenshot(rpc, browser.capabilities['mobilecli:udid'] as string));
  }

  const { sessionId } = browser;
  const shouldAutoDetach = provider.shouldAutoDetach(args as Record<string, unknown>);
  const sessionType = provider.getSessionType(args as Record<string, unknown>);

  const metadata: SessionMetadata = {
    type: sessionType,
    capabilities: mergedCapabilities,
    isAttached: shouldAutoDetach,
    provider: args.provider ?? 'local',
    region: args.region,
    tunnelName,
    tunnelHandle,
    trace: args.trace ?? false,
    driver: isMobilecli ? 'mobilecli' : undefined,
  };

  await registerOrDispose(sessionId, () => registerSession(sessionId, browser, metadata, {
    sessionId,
    type: sessionType,
    startedAt: new Date().toISOString(),
    capabilities: mergedCapabilities,
    appiumConfig: { hostname: serverConfig.hostname, port: serverConfig.port, path: serverConfig.path },
    steps: [],
  }, { keep: args.onExisting === 'keep', name: args.name }), [
    () => browser.deleteSession(),
    async () => { if (tunnelHandle) await provider.stopTunnel?.(tunnelHandle); },
  ]);

  if (args.trace) {
    startTrace(sessionId, mergedCapabilities, sessionType);
  }

  const sessionKind = isMobileBrowser ? 'mobile browser' : 'app';
  const appSource = appPath ?? app ?? args.capabilities?.['appium:app'] ?? args.capabilities?.app ?? (args.capabilities?.['appium:options'] as { app?: unknown } | undefined)?.app;
  const appInfo = isMobileBrowser
    ? `\nBrowser: ${args.browser}`
    : `\nApp: ${appSource ?? '(connected to running app)'}`;
  const device = isMobilecli ? browser.capabilities['mobilecli:udid'] : deviceName;
  const serverLabel = isMobilecli ? 'mobilecli server' : 'Appium Server';
  const detachNote = isMobilecli
    ? '\n\n(mobilecli: there is no Appium session to end. close_session only ends the local session; the app stays on the device.)'
    : noReset === true
      ? '\n\n(noReset: app data is kept. close_session ends the Appium session; close_session({ detach: true }) leaves it running.)'
      : '';

  const reportNote = provider.getStartNote?.(browser) ?? '';

  return {
    content: [
      {
        type: 'text',
        text: `${platform} ${sessionKind} session started with sessionId: ${sessionId}\nDevice: ${device}${appInfo}\n${serverLabel}: ${serverConfig.hostname}:${serverConfig.port}${serverConfig.path}${detachNote}${reportNote}`,
      },
    ],
  };
}

async function attachExistingSession(args: AttachSessionArgs & { sessionId: string; platform: 'browser' | 'ios' | 'android' }): Promise<CallToolResult> {
  const { sessionId, platform } = args;

  const providerName = args.provider ?? 'local';
  const provider = getProvider(providerName, platform);
  const connectionConfig = provider.getConnectionConfig(args as Record<string, unknown>);
  const mergedCapabilities = provider.buildCapabilities(args as Record<string, unknown>);

  // Capabilities are not sent to the server while attaching, but WebdriverIO uses them
  // to register the correct platform-specific command surface on the local client.
  if (platform === 'ios' || platform === 'android') {
    mergedCapabilities.platformName = platform === 'ios' ? 'iOS' : 'Android';
    mergedCapabilities['appium:automationName'] = args.automationName
      ?? (platform === 'ios' ? 'XCUITest' : 'UiAutomator2');
  }

  const browser = await attach({
    ...connectionConfig,
    sessionId,
    capabilities: mergedCapabilities,
    requestedCapabilities: mergedCapabilities,
  });
  const sessionType = provider.getSessionType(args as Record<string, unknown>);

  const metadata: SessionMetadata = {
    type: sessionType,
    capabilities: mergedCapabilities,
    isAttached: true,
    externallyManaged: true,
    provider: providerName,
    region: args.region,
    trace: args.trace ?? false,
  };

  // externally managed: a failed registration must not delete someone else's session
  registerSession(sessionId, browser, metadata, {
    sessionId,
    type: sessionType,
    startedAt: new Date().toISOString(),
    capabilities: mergedCapabilities,
    ...(platform === 'browser' ? {} : {
      appiumConfig: {
        hostname: connectionConfig.hostname,
        port: connectionConfig.port,
        path: connectionConfig.path,
      },
    }),
    steps: [],
  }, { keep: args.onExisting === 'keep', name: args.name });

  if (args.trace) {
    const viewport = platform === 'browser'
      ? { width: 1920, height: 1080 }
      : undefined;
    startTrace(sessionId, mergedCapabilities, sessionType, viewport);
  }

  const protocol = connectionConfig.protocol ?? 'http';
  const hostname = connectionConfig.hostname ?? '127.0.0.1';
  const port = connectionConfig.port ?? (protocol === 'https' ? 443 : 4444);
  const path = connectionConfig.path ?? '/';
  const reportNote = provider.getStartNote?.(browser) ?? '';

  return {
    content: [{
      type: 'text',
      text: [
        `Attached to existing ${platform} session with sessionId: ${sessionId}`,
        `Provider: ${providerName}`,
        `Endpoint: ${protocol}://${hostname}:${port}${path}`,
        'The externally managed session will be detached by default on close.',
        reportNote.trim(),
      ].filter(Boolean).join('\n'),
    }],
  };
}

async function attachBrowserSession(args: StartSessionArgs): Promise<CallToolResult> {
  const { port = 9222, host = 'localhost' } = args.attachConfig ?? {};
  const { navigationUrl } = args;

  await waitForCDP(host, port);
  const { activeTabUrl, allTabUrls } = await closeStaleMappers(host, port);

  const capabilities = {
    browserName: 'chrome',
    'goog:chromeOptions': {
      debuggerAddress: `${host}:${port}`,
    },
  };

  const browser = await remote({
    connectionRetryTimeout: 30000,
    connectionRetryCount: 3,
    capabilities,
  });

  const { sessionId } = browser;

  const sessionMetadata: SessionMetadata = {
    type: 'browser',
    capabilities,
    isAttached: true,
    provider: 'local',
    trace: args.trace ?? false,
  };

  // attached to a running Chrome: a failed registration must not close the user's browser
  registerSession(sessionId, browser, sessionMetadata, {
    sessionId,
    type: 'browser',
    startedAt: new Date().toISOString(),
    capabilities,
    steps: [],
  }, { keep: args.onExisting === 'keep', name: args.name });

  if (args.trace) {
    startTrace(sessionId, capabilities, 'browser', { width: 1920, height: 1080 });
  }

  if (navigationUrl) {
    await browser.url(navigationUrl);
    if (args.trace) {
      await recordInitialNavigation(sessionId, navigationUrl);
    }
  } else if (activeTabUrl) {
    await restoreAndSwitchToActiveTab(browser, activeTabUrl, allTabUrls);
    if (args.trace) {
      await recordInitialNavigation(sessionId, activeTabUrl);
    }
  }

  const title = await browser.getTitle();
  const url = await browser.getUrl();

  return {
    content: [{
      type: 'text',
      text: `Attached to Chrome on ${host}:${port}\nSession ID: ${sessionId}\nCurrent page: "${title}" (${url})`,
    }],
  };
}

export function parseNetworkLogsMode(value: string | undefined): NetworkLogsMode {
  if (value === undefined || value.trim() === '') return 'none';
  const normalized = value.trim().toLowerCase();
  if (normalized === 'none' || normalized === 'failures' || normalized === 'all') {
    return normalized;
  }
  throw new Error(`Invalid WDIO_MCP_NETWORK_LOGS value "${value}". Accepted values: none, failures, all.`);
}

export function createStartSessionTool(defaultNetworkLogs: NetworkLogsMode = 'none'): ToolCallback {
  return async (args: StartSessionArgs): Promise<CallToolResult> => {
    try {
      if (args.driver === 'mobilecli' && args.platform !== 'android') {
        throw new Error('driver "mobilecli" supports Android only: its page source is converted from UiAutomator2 XML.');
      }
      if (args.provider === 'external' && args.platform !== 'browser') {
        return {
          isError: true,
          content: [{ type: 'text', text: 'Error starting session: provider "external" currently supports browser platform sessions only.' }],
        };
      }

      assertNameAvailable(args.name, replacedSessionId(args));

      if (args.platform === 'electron') return await startElectronSession(args);
      if (args.platform === 'browser') {
        if (args.attach) {
          return await attachBrowserSession(args);
        }
        return await startBrowserSession(args, defaultNetworkLogs);
      }
      return await startMobileSession(args);
    } catch (e) {
      return errorResult(e, 'Error starting session', { ended: false });
    }
  };
}

export const startSessionTool: ToolCallback = createStartSessionTool();

export const attachSessionTool: ToolCallback = async (args: AttachSessionArgs): Promise<CallToolResult> => {
  try {
    const { sessionId, platform, name } = args;
    if (!sessionId) {
      if (!name) return { isError: true, content: [{ type: 'text', text: 'Error attaching to session: provide sessionId, or name of a live session.' }] };
      const id = resolveSession(name);
      return { content: [{ type: 'text', text: `Session ${sessionLabel(id)} is live. Target it with session: "${name}".` }] };
    }
    if (!platform) return { isError: true, content: [{ type: 'text', text: 'Error attaching to session: platform is required with sessionId.' }] };
    assertNameAvailable(name, replacedSessionId(args));
    return await attachExistingSession({ ...args, sessionId, platform });
  } catch (e) {
    return errorResult(e, 'Error attaching to session', { ended: false });
  }
};

export const closeSessionTool: ToolCallback = async (args: { detach?: boolean } = {}): Promise<CallToolResult> => {
  try {
    getBrowser();
    const state = getState();
    const sessionId = activeSessionId() as string;
    const metadata = state.sessionMetadata.get(sessionId);

    const isAttached = !!metadata?.isAttached;
    if (metadata?.runtime === 'electron' && args.detach) {
      return { isError: true, content: [{ type: 'text', text: 'Electron sessions are managed by the MCP server and cannot be detached.' }] };
    }
    const detachByDefault = metadata?.externallyManaged === true || metadata?.provider === 'external';
    const detach = args.detach ?? detachByDefault;

    // Determine if this is a force-close (auto-detached session + explicit close)
    const force = !detach && isAttached;

    const effectiveDetach = detach || isAttached;
    await closeSession(sessionId, detach, isAttached, force);

    const action = effectiveDetach && !force ? 'detached from' : 'closed';
    const note = detach && !isAttached
      ? '\nNote: Session will remain active on Appium server.'
      : '';

    return {
      content: [{ type: 'text', text: `Session ${sessionId} ${action}${note}` }],
    };
  } catch (e) {
    return errorResult(e, 'Error closing session');
  }
};

// Name-only lookup creates no session, so it must not append a step to the default session's history.
const recordedAttachSession = withRecording('attach_session', attachSessionTool);
export const attachSessionRecorded: ToolCallback = ((args: AttachSessionArgs, extra: unknown) =>
  args.sessionId ? recordedAttachSession(args as never, extra as never) : attachSessionTool(args as never, extra as never)) as unknown as ToolCallback;
