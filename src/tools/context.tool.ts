import type { ToolCallback, CallToolResult } from '@modelcontextprotocol/server';
import type { ToolDefinition } from '../types/tool';
import { z } from 'zod';
import { getBrowser } from '../session/state';
import { agentFor, errorResult } from '../session/agent';
import { forgetScreen } from '../session/native-observe';

export const switchContextToolDefinition: ToolDefinition = {
  name: 'switch_context',
  description: 'Switches between native and webview automation contexts in a hybrid mobile app. In NATIVE_APP context, use accessibility IDs; in WEBVIEW_* context, use CSS/XPath. Changes persist for all subsequent commands. Accepts context name or 1-based index. Use get_contexts to discover available targets. Mobile-only.',
  annotations: { title: 'Switch Context', destructiveHint: false, idempotentHint: true },
  inputSchema: {
    context: z
      .string()
      .describe(
        'Context name to switch to (e.g., "NATIVE_APP", "WEBVIEW_com.example.app", or use index from wdio://session/current/contexts resource)',
      ),
  },
};

export const switchContextTool: ToolCallback = async (args: {
  context: string;
}): Promise<CallToolResult> => {
  try {
    const browser = getBrowser();
    const { context } = args;

    let target = context;
    if (/^\d+$/.test(context)) {
      const contexts = await browser.getContexts();
      const index = Number.parseInt(context, 10) - 1;
      if (index < 0 || index >= contexts.length) {
        throw new Error(`Error: Invalid context index ${context}. Available contexts: ${contexts.length}`);
      }
      target = contexts[index] as string;
    }

    await browser.switchContext(target);
    const agent = await agentFor();
    if (agent) forgetScreen(agent);

    return {
      content: [{ type: 'text', text: `Switched to context: ${target}` }],
    };
  } catch (e) {
    return errorResult(e, 'Error switching context');
  }
};