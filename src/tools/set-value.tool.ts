import { z } from 'zod';
import type { ToolCallback } from '@modelcontextprotocol/server';
import type { ToolDefinition } from '../types/tool';
import { agentFor, noSession, fromEnvSchema, secretFromEnv } from '../session/agent';
import { getBrowser } from '../session/state';
import { runNativeAction } from '../session/native-name';

export const setValueToolDefinition: ToolDefinition = {
  name: 'set_value',
  description: 'Replaces the text of an input or textarea. On web pages the result lists what changed (new elements with refs, or the new page). In apps the result reports the screen, or its changes, after it settles. To fill several fields or fill and then click, use one perform_actions call.',
  annotations: { title: 'Set Input Value', destructiveHint: false, idempotentHint: true },
  inputSchema: {
    selector: z.string().describe('Ref from snapshot (e12) or selector: CSS, XPath, or web-only "button=Exact text", "a*=Partial text"'),
    value: z.string().optional().describe('Text to enter into the element'),
    fromEnv: fromEnvSchema.optional(),
  },
};

export const setValueTool: ToolCallback = async (args: { selector: string; value?: string; fromEnv?: string }) => {
  const { selector, value, fromEnv } = args;
  if ((value === undefined) === (fromEnv === undefined)) return { isError: true, content: [{ type: 'text', text: 'Pass exactly one of value or fromEnv.' }] };
  const secret = fromEnv === undefined ? undefined : secretFromEnv(fromEnv);
  if (fromEnv !== undefined && !secret) return { isError: true, content: [{ type: 'text', text: `${fromEnv} is not set or empty on the server.` }] };
  const agent = await agentFor();
  if (!agent) return noSession();
  const { result, resolved } = await runNativeAction(agent, getBrowser(), 'fill', { target: selector, text: secret?.value ?? value ?? '' }, `Filled ${selector}.`, secret);
  if (resolved) { args.selector = resolved; }
  return result;
};
