import { z } from 'zod';
import type { ToolCallback, CallToolResult } from '@modelcontextprotocol/server';
import type { ToolDefinition } from '../types/tool';
import { agentFor, noSession } from '../session/agent';
import { getBrowser } from '../session/state';
import { runNativeAction } from '../session/native-name';

export const clickToolDefinition: ToolDefinition = {
  name: 'click_element',
  description: 'Clicks an element. On web pages the result lists what changed (new elements with refs, or the new page). In apps the result reports the screen, or its changes, after it settles. Several steps in a row: perform_actions.',
  annotations: { title: 'Click Element', destructiveHint: false },
  inputSchema: {
    selector: z.string().describe('Ref from snapshot (e12) or selector: CSS, XPath, or web-only "button=Exact text", "a*=Partial text"'),
  },
};

export const clickTool: ToolCallback = async (args: { selector: string }): Promise<CallToolResult> => {
  const agent = await agentFor();
  if (!agent) return noSession();
  const { result, resolved } = await runNativeAction(agent, getBrowser(), 'click', { target: args.selector }, 'Clicked.');
  if (resolved) { args.selector = resolved; }
  return result;
};
