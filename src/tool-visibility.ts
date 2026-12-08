import type { RegisteredTool, ToolCallback } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { ToolDefinition } from './types/tool';
import { getState, getToolSettings, onSessionsChanged, platformOf } from './session/state';
import { ALL_GROUPS_KEYWORD, groupOf, GROUPS, toolAppliesTo, type ToolGroup, type ToolPlatform } from './toolsets';
import { enableToolsToolDefinition } from './tools/enable-tools.tool';

const refreshers = new Set<() => void>();
let listening = false;

// one listener for the process, not one per server: HTTP mode builds a server per request
function listenOnce(): void {
  if (listening) return;
  listening = true;
  onSessionsChanged(() => {
    for (const refresh of refreshers) refresh();
  });
}

/**
 * Hides tools outside the live sessions' platforms, and groups until enable_tools
 * adds them. Before a session starts, the browser set is listed.
 */
export function setupToolVisibility(
  tools: Map<string, RegisteredTool>,
  registerTool: (definition: ToolDefinition, callback: ToolCallback) => RegisteredTool,
  { notify }: { notify: () => void },
): { dispose: () => void } {
  const refresh = () => {
    const { enabledGroups } = getToolSettings();
    const live = [...getState().sessionMetadata.values()].map(platformOf);
    const platforms: readonly (ToolPlatform | undefined)[] = live.length ? live : [undefined];
    let changed = false;
    for (const [name, tool] of tools) {
      const group = groupOf(name);
      const listed = platforms.some((p) => toolAppliesTo(name, p)) && (!group || enabledGroups.has(group));
      if (tool.enabled !== listed) {
        tool.enabled = listed;
        changed = true;
      }
    }
    if (changed) notify();
  };
  registerTool(enableToolsToolDefinition, async ({ groups }: { groups: (ToolGroup | typeof ALL_GROUPS_KEYWORD)[] }) => {
    const requested = groups.flatMap((group) => group === ALL_GROUPS_KEYWORD ? Object.keys(GROUPS) as ToolGroup[] : [group]);
    requested.forEach((group) => getToolSettings().enabledGroups.add(group));
    refresh();
    const added = requested.flatMap((group) => GROUPS[group].tools).filter((name) => tools.get(name)?.enabled);
    return { content: [{ type: 'text', text: added.length ? `Added: ${added.join(', ')}` : 'None of these tools apply to the current session.' }] };
  });
  refresh();
  listenOnce();
  refreshers.add(refresh);
  return { dispose: () => void refreshers.delete(refresh) };
}
