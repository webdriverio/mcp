import type { CallToolResult, ToolCallback } from '@modelcontextprotocol/server';
import type { ToolDefinition } from '../types/tool';
import { coerceBoolean } from '../utils/zod-helpers';
import { agentFor, errorResult, noSession, withActionTimeout } from '../session/agent';
import { forgetScreen } from '../session/native-observe';
import { SNAPSHOT_MAX_CHARS, truncateSnapshot } from '../utils/snapshot-text';

export const getElementsToolDefinition: ToolDefinition = {
  name: 'get_elements',
  description: `Mobile and Electron sessions; on web use snapshot with selectors:true. Accessibility tree of the current page or screen with an eN ref and a ready-to-use selector on each actionable line. Use the selectors when writing test code; the eN refs work in every tool. inViewportOnly: false covers the whole page up to ${SNAPSHOT_MAX_CHARS} chars; longer pages are cut at the end.`,
  annotations: { title: 'Get Elements With Selectors', readOnlyHint: true, idempotentHint: true },
  inputSchema: {
    inViewportOnly: coerceBoolean.optional().default(false).describe('Only include elements visible in the current viewport (default: false).'),
  },
};

export const getElementsTool: ToolCallback = async ({ inViewportOnly = false }: { inViewportOnly?: boolean }): Promise<CallToolResult> => {
  try {
    const agent = await agentFor();
    if (!agent) return noSession();
    const snapshot = await withActionTimeout(agent.snapshot({ interactive: false, selectors: true, viewport: inViewportOnly }), 'snapshot', agent);
    forgetScreen(agent, snapshot.text);
    return { content: [{ type: 'text', text: [truncateSnapshot(snapshot.text), ...(snapshot.notes ?? [])].join('\n') }] };
  } catch (e) {
    return errorResult(e, 'Error getting elements');
  }
};
