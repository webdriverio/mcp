import type { RegisteredTool, ToolCallback } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { ToolDefinition } from './types/tool';
import { getState, getToolSettings, onSessionsChanged, platformOf } from './session/state';
import { groupOf, groupsOnFromStart, GROUPS, toolAppliesTo, type ToolGroup } from './toolsets';
import { enableToolsToolDefinition } from './tools/enable-tools.tool';

const refreshers = new Set<() => void>();
let listening = false;

// one listener for the process, not one per server: HTTP mode builds a server per request
function listenOnce(): void {
  if (listening) return;
  listening = true;
  onSessionsChanged((registered) => {
    if (registered) {
      getToolSettings().platform = platformOf(registered);
    } else if (getState().sessionMetadata.size === 0) {
      getToolSettings().platform = undefined;
    }
    for (const refresh of refreshers) refresh();
  });
}

/**
 * Every tool definition is sent with every model request. Tools that only
 * work on mobile or Electron sessions stay hidden until such a session
 * starts, so a browser session doesn't pay for them on every turn.
 */
export function setupToolVisibility(
  tools: Map<string, RegisteredTool>,
  registerTool: (definition: ToolDefinition, callback: ToolCallback) => RegisteredTool,
  showingAll: boolean,
): { dispose: () => void; showAll: () => void } {
  let showing = showingAll;
  for (const group of groupsOnFromStart()) getToolSettings().enabledGroups.add(group);
  const refresh = () => {
    const { platform, enabledGroups } = getToolSettings();
    const live = [...getState().sessionMetadata.values()].map(platformOf);
    const platforms = live.length ? live : [platform];
    for (const [name, tool] of tools) {
      const group = groupOf(name);
      const listed = showing
        ? name !== enableToolsToolDefinition.name
        : platforms.some((p) => toolAppliesTo(name, p)) && (!group || enabledGroups.has(group));
      if (listed && !tool.enabled) tool.enable();
      if (!listed && tool.enabled) tool.disable();
    }
  };
  registerTool(enableToolsToolDefinition, async ({ groups }: { groups: ToolGroup[] }) => {
    groups.forEach((group) => getToolSettings().enabledGroups.add(group));
    refresh();
    const added = groups.flatMap((group) => GROUPS[group].tools).filter((name) => tools.get(name)?.enabled);
    return { content: [{ type: 'text', text: added.length ? `Added: ${added.join(', ')}` : 'None of these tools apply to the current session.' }] };
  });
  refresh();
  listenOnce();
  refreshers.add(refresh);
  return {
    dispose: () => void refreshers.delete(refresh),
    showAll: () => {
      showing = true;
      refresh();
    },
  };
}
