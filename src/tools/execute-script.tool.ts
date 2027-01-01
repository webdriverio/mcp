import type { ToolCallback, CallToolResult } from '@modelcontextprotocol/server';
import type { ToolDefinition } from '../types/tool';
import { z } from 'zod';
import { getBrowser } from '../session/state';
import { agentFor, errorResult } from '../session/agent';
import { isSelectorArg } from '../utils/selector-arg';
import { escapeStr, executeScriptCode, indentJson } from '../recording/code-generator';
import { scriptBody } from '../recording/script-body';
import { recordCode } from '../recording/step-recorder';
import { SNAPSHOT_MAX_CHARS, truncateSnapshot } from '../utils/snapshot-text';

function selectorNotFoundError(error: unknown, selector: string): Error {
  if (error instanceof Error) {
    return error;
  }
  if (typeof error === 'string' && error.length > 0) {
    return new Error(error);
  }
  if (typeof error === 'object' && error !== null) {
    const { message, error: code } = error as { message?: unknown; error?: unknown };
    if (typeof message === 'string' && message.length > 0) {
      return new Error(message);
    }
    if (typeof code === 'string' && code.length > 0) {
      return new Error(`${code}: ${selector}`);
    }
  }
  return new Error(`Element not found for selector "${selector}"`);
}

export const executeScriptToolDefinition: ToolDefinition = {
  name: 'execute_script',
  description: 'Runs JavaScript in the page (`return` a value; pass `{ selector: "..." }` in args to resolve an element, plain strings stay strings) or, on Appium, a "mobile: <command>" with args. Prefer the dedicated tools for clicks and typing. Output over ' + SNAPSHOT_MAX_CHARS + ' chars is cut.',
  annotations: { title: 'Execute Script', destructiveHint: false },
  inputSchema: {
    script: z.string().describe('JavaScript, or "mobile: <command>" on Appium'),
    args: z.array(z.unknown()).optional().describe('Script arguments (use `{ selector: "..." }` to pass an element; plain strings stay strings), or the mobile command\'s parameters'),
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
    const isMobile = script.startsWith('mobile:');

    if (!isMobile && scriptArgs.some((arg) => isSelectorArg(arg) && !arg.selector.trim())) {
      throw new Error('Element selector must be a non-empty string');
    }

    // Resolve explicit `{ selector: "..." }` objects to elements in browser context; plain strings stay strings
    const resolvedArgs = await Promise.all(
      scriptArgs.map(async (arg): Promise<{ value: unknown; replay: string }> => {
        if (!isMobile && isSelectorArg(arg)) {
          const element = await browser.$(arg.selector);
          if (element?.error) {
            throw selectorNotFoundError(element.error, arg.selector);
          }
          return { value: element, replay: `await browser.$('${escapeStr(arg.selector)}')` };
        }
        return { value: arg, replay: arg === undefined ? 'undefined' : indentJson(arg) };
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
