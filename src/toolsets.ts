export type ToolPlatform = 'browser' | 'electron' | 'ios' | 'android';

/**
 * Tools that only make sense on some platforms. Everything else is always
 * listed.
 */
const ONLY: Record<string, ToolPlatform[]> = {
  tap_element: ['ios', 'android'],
  swipe: ['ios', 'android'],
  drag_and_drop: ['ios', 'android'],
  switch_context: ['ios', 'android'],
  get_contexts: ['ios', 'android'],
  rotate_device: ['ios', 'android'],
  hide_keyboard: ['ios', 'android'],
  get_app_state: ['ios', 'android'],
  execute_electron_script: ['electron'],
  get_elements: ['ios', 'android', 'electron'],
  get_accessibility_tree: ['electron'],
  select_option: ['browser'],
  press_key: ['browser'],
  trigger_electron_deeplink: ['electron'],
};

/** whether a tool is listed while a session of `platform` (or none) is active */
export function toolAppliesTo(name: string, platform: ToolPlatform | undefined): boolean {
  const only = ONLY[name];
  // before a session starts, list what a browser session gets
  return !only || only.includes(platform ?? 'browser');
}

/**
 * Tools most sessions never call. Their definitions would still be sent with
 * every model request, so they are listed once an agent asks for their
 * group through `enable_tools`.
 */
export const GROUPS = {
  mocks: { tools: ['mock', 'get_mock_calls', 'manage_mock'], desc: 'mock network requests or Electron APIs' },
  cookies: { tools: ['get_cookies', 'set_cookie', 'delete_cookies'], desc: 'read, set and delete cookies' },
  device: { tools: ['emulate_device', 'set_geolocation'], desc: 'emulate a phone or tablet, fake the location' },
  extensions: { tools: ['open_web_extension'], desc: 'install and open a browser extension' },
  attach: { tools: ['launch_chrome', 'attach_session'], desc: 'launch Chrome with remote debugging, attach to a running WebDriver or Appium session' },
  elements: { tools: ['get_elements'], desc: 'accessibility tree with selectors' },
  'cloud-apps': { tools: ['list_apps', 'upload_app'], desc: 'upload and list mobile apps on BrowserStack, Sauce Labs, TestMu, TestingBot, Digital.ai' },
  traces: {
    tools: ['trace_open', 'trace_errors', 'trace_actions', 'trace_action', 'trace_console', 'trace_network', 'trace_network_request', 'trace_snapshot', 'trace_screenshot', 'trace_transcript'],
    desc: 'debug a failed test run from its devtools trace.zip, no browser needed',
  },
} as const;

export type ToolGroup = keyof typeof GROUPS;

export function groupOf(name: string): ToolGroup | undefined {
  return (Object.keys(GROUPS) as ToolGroup[]).find((group) => (GROUPS[group].tools as readonly string[]).includes(name));
}

const OFF_VALUES: readonly string[] = ['', '0', 'false', 'no', 'off'];

/** Groups listed from the start: `WDIO_MCP_TRACING_TOOLS` turns on the trace tools for every client; the rest wait for `enable_tools`. */
export function groupsOnFromStart(env = process.env): ToolGroup[] {
  const tracing = env.WDIO_MCP_TRACING_TOOLS?.trim().toLowerCase();
  return tracing !== undefined && !OFF_VALUES.includes(tracing) ? ['traces'] : [];
}

/** these clients run their own tool search */
export const TOOL_SEARCH_CLIENTS: readonly string[] = ['claude-code'];

/**
 * `WDIO_MCP_TOOLS=all` lists every tool from the start, for clients that ignore tool list changes;
 * `gated` keeps the hidden groups for every client
 */
export function showAllTools(clientName: string | undefined, env = process.env): boolean {
  if (env.WDIO_MCP_TOOLS === 'gated') return false;
  return env.WDIO_MCP_TOOLS === 'all' || (clientName !== undefined && TOOL_SEARCH_CLIENTS.includes(clientName));
}
