import { activeSessionId } from './context';
import type { SessionHistory } from '../types/recording';
import type { ToolGroup, ToolPlatform } from '../toolsets';
import type { ProcessIdentity } from './driver-tree';

export type NetworkLogsMode = 'none' | 'failures' | 'all';

export interface SessionMetadata {
  type: 'browser' | 'ios' | 'android';
  /** Browser sessions can have a specialised lifecycle while retaining renderer semantics. */
  runtime?: 'webdriver' | 'electron' | 'ui5';
  /** Normalized URI scheme explicitly allowed for Electron deeplink dispatch. */
  electronDeeplinkScheme?: string;
  capabilities: Record<string, unknown>;
  isAttached: boolean;
  provider?: 'local' | 'browserstack' | 'saucelabs' | 'testmu' | 'testingbot' | 'digitalai' | 'external';
  region?: string;
  tunnelName?: string;
  tunnelHandle?: unknown;
  driverRoots?: ProcessIdentity[];
  trace?: boolean;
  networkLogs?: NetworkLogsMode;
  /** The remote session lifecycle is owned outside this MCP process. */
  externallyManaged?: boolean;
  name?: string;
}

const state = {
  browsers: new Map<string, WebdriverIO.Browser>(),
  currentSession: null as string | null,
  sessionMetadata: new Map<string, SessionMetadata>(),
  sessionHistory: new Map<string, SessionHistory>(),
};

export function getBrowser(): WebdriverIO.Browser {
  const browser = state.browsers.get(activeSessionId());
  if (!browser) {
    throw new Error('No active browser session');
  }
  return browser;
}

type SessionListener = () => void;
const sessionListeners = new Set<SessionListener>();

/** Called whenever sessions are registered or closed. */
export function onSessionsChanged(listener: SessionListener): () => void {
  sessionListeners.add(listener);
  return () => sessionListeners.delete(listener);
}

export function notifySessionsChanged(): void {
  for (const listener of sessionListeners) listener();
}

export interface ToolSettings {
  enabledGroups: Set<ToolGroup>;
}

// shared by every server of the process: HTTP mode builds a new server per request
const toolSettings: ToolSettings = { enabledGroups: new Set() };

export function platformOf(metadata: SessionMetadata): ToolPlatform {
  if (metadata.runtime === 'electron' || metadata.runtime === 'ui5') return metadata.runtime;
  return metadata.type;
}

export function getToolSettings(): ToolSettings {
  return toolSettings;
}

export function getState() {
  return state;
}

export function isUi5Session(): boolean {
  return state.sessionMetadata.get(activeSessionId())?.runtime === 'ui5';
}
