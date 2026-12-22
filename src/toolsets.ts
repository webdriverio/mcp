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
 * Tools most sessions never call. Groups are hidden until an agent asks for
 * them through `enable_tools`.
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
    tools: ['trace_open', 'trace_errors', 'trace_actions', 'trace_action', 'trace_console', 'trace_network', 'trace_network_request', 'trace_snapshot', 'trace_screenshot', 'trace_transcript', 'trace_list', 'trace_timeline', 'trace_source', 'trace_compare'],
    desc: 'debug a failed test run from its trace.zip, no browser needed',
  },
} as const;

export type ToolGroup = keyof typeof GROUPS;

export const ALL_GROUPS_KEYWORD = 'all';

export function groupOf(name: string): ToolGroup | undefined {
  return (Object.keys(GROUPS) as ToolGroup[]).find((group) => (GROUPS[group].tools as readonly string[]).includes(name));
}

/** The comma-separated values of `WDIO_MCP_TOOLS`, trimmed and lowercased. */
function toolsSetting(env: Record<string, string | undefined>): string[] {
  return (env.WDIO_MCP_TOOLS ?? '').split(',').map((value) => value.trim().toLowerCase()).filter(Boolean);
}

/** Tool listing is gated unless `WDIO_MCP_TOOLS=all` or `--all-tools` lists every tool. */
export function gateTools(env: Record<string, string | undefined>, allTools = false): boolean {
  return !allTools && !toolsSetting(env).includes(ALL_GROUPS_KEYWORD);
}

/**
 * Groups `WDIO_MCP_TOOLS` lists from the start (`traces`, or `traces,mocks`), for a client that
 * never fetches the tool list again after `enable_tools`. Values that name no group come back in `unknown`.
 */
export function groupsListedFromStart(env: Record<string, string | undefined>): { groups: ToolGroup[]; unknown: string[] } {
  const values = toolsSetting(env).filter((value) => value !== ALL_GROUPS_KEYWORD);
  const isGroup = (value: string): value is ToolGroup => Object.hasOwn(GROUPS, value);
  return { groups: values.filter(isGroup), unknown: values.filter((value) => !isGroup(value)) };
}
