import { z } from 'zod';
import type { ToolDefinition } from '../types/tool';
import { ALL_GROUPS_KEYWORD, GROUPS, type ToolGroup } from '../toolsets';

const groups = Object.keys(GROUPS) as [ToolGroup, ...ToolGroup[]];

export const enableToolsToolDefinition: ToolDefinition = {
  name: 'enable_tools',
  description: `Adds more tools: ${groups.map((group) => `${group} (${GROUPS[group].desc})`).join('; ')}. Pass '${ALL_GROUPS_KEYWORD}' to add every group.`,
  annotations: { title: 'Enable Tools', readOnlyHint: true, idempotentHint: true },
  sessionless: true,
  inputSchema: {
    groups: z.array(z.enum([ALL_GROUPS_KEYWORD, ...groups])).min(1),
  },
};
