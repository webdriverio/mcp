import type { ToolCallback } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import type { ToolDefinition } from '../types/tool';
import { z } from 'zod';
import { getBrowser } from '../session/state';
import { agentFor, errorResult } from '../session/agent';
import { escapeStr, executeScriptCode, indentJson } from '../recording/code-generator';
import { scriptBody } from '../recording/script-body';
import { recordCode } from '../recording/step-recorder';
import { SNAPSHOT_MAX_CHARS, truncateSnapshot } from '../utils/snapshot-text';

export const executeScriptToolDefinition: ToolDefinition = {
  name: 'execute_script',
  description: 'Runs JavaScript in the page (`return` a value; string args that match a selector are passed as elements) or, on Appium, a "mobile: <command>" with args. Prefer the dedicated tools for clicks and typing. Output over ' + SNAPSHOT_MAX_CHARS + ' chars is cut.',
  annotations: { title: 'Execute Script', destructiveHint: false },
  inputSchema: {
    script: z.string().describe('JavaScript, or "mobile: <command>" on Appium'),
    args: z.array(z.any()).optional().describe('Script arguments, or the mobile command\'s parameters'),
  },
};

export const executeScriptTool: ToolCallback = async (args: {
  script: string;
  args?: unknown[];
}): Promise<CallToolResult> => {
  try {
    const agent = await agentFor();
    const browser = agent?.scope ?? getBrowser();
    const { script, args: scriptArgs = [] } = args;

    const isBrowserScript = !script.startsWith('mobile:');

    // For browser scripts with selector arguments, resolve them to elements
    const resolvedArgs = await Promise.all(
      scriptArgs.map(async (arg): Promise<{ value: unknown; replay: string }> => {
        // If it's a string that looks like a selector and we're in browser context, try to resolve it
        if (typeof arg === 'string' && isBrowserScript) {
          try {
            const element = await browser.$(arg);
            if (await element.isExisting()) {
              return { value: element, replay: `await browser.$('${escapeStr(arg)}')` };
            }
          } catch {
            // Not a valid selector, pass as-is
          }
        }
        return { value: arg, replay: indentJson(arg) };
      })
    );

    const body = scriptBody(script);
    const result = await browser.execute(body, ...resolvedArgs.map(({ value }) => value));
    recordCode(executeScriptCode(body, resolvedArgs.map(({ replay }) => replay)));

    // Format result for display
    let resultText: string;
    if (result === undefined || result === null) {
      resultText = 'Script executed successfully (no return value)';
    } else if (typeof result === 'object') {
      try {
        resultText = `Result: ${JSON.stringify(result, null, 2)}`;
      } catch {
        resultText = `Result: ${String(result)}`;
      }
    } else {
      resultText = `Result: ${result}`;
    }

    return {
      content: [{ type: 'text', text: truncateSnapshot(resultText, 'return only the fields you need from the script.') }],
    };
  } catch (e) {
    return errorResult(e, 'Error executing script');
  }
};
