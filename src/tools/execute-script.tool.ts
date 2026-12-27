import type { ToolCallback, CallToolResult } from '@modelcontextprotocol/server';
import type { ToolDefinition } from '../types/tool';
import { z } from 'zod';
import { getBrowser } from '../session/state';
import { agentFor, errorResult, withScreen } from '../session/agent';
import { escapeStr, executeScriptCode, indentJson } from '../recording/code-generator';
import { scriptBody } from '../recording/script-body';
import { recordCode } from '../recording/step-recorder';
import { SNAPSHOT_MAX_CHARS, truncateSnapshot } from '../utils/snapshot-text';

const NATIVE_JS_HINT = 'In a native app context only "mobile: <command>" scripts run; JavaScript needs a webview context.';

export const executeScriptToolDefinition: ToolDefinition = {
  name: 'execute_script',
  description: 'Runs JavaScript in the page (`return` a value; string args that match a selector are passed as elements) or, on Appium, a "mobile: <command>" with args. ' + NATIVE_JS_HINT + ' Prefer the dedicated tools for clicks and typing. Output over ' + SNAPSHOT_MAX_CHARS + ' chars is cut.',
  annotations: { title: 'Execute Script', destructiveHint: false },
  inputSchema: {
    script: z.string().describe('JavaScript, or "mobile: <command>" on Appium'),
    args: z.array(z.any()).optional().describe('Script arguments, or the mobile command\'s parameters'),
  },
};

const isW3cError = (value: unknown): value is { error: string; message: string } =>
  typeof value === 'object' && value !== null && typeof (value as { error?: unknown }).error === 'string' && typeof (value as { message?: unknown }).message === 'string';

export const executeScriptTool: ToolCallback = async (args: {
  script: string;
  args?: unknown[];
}): Promise<CallToolResult> => {
  try {
    const { script, args: scriptArgs = [] } = args;
    const isBrowserScript = !script.startsWith('mobile:');
    const agent = await agentFor();
    const browser = agent?.scope ?? getBrowser();
    if (isBrowserScript && browser.isNativeContext === true) {
      return {
        isError: true,
        content: [{ type: 'text', text: 'JavaScript runs only in web contexts. In native apps use mobile: commands, e.g. mobile: swipeGesture, mobile: scrollGesture, mobile: dragGesture, mobile: clickGesture, mobile: pressKey, mobile: queryAppState (UiAutomator2).' }],
      };
    }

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

    if (!isBrowserScript && isW3cError(result)) {
      return { isError: true, content: [{ type: 'text', text: `Error executing script: ${result.error}: ${result.message}` }] };
    }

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

    const text = truncateSnapshot(resultText, 'return only the fields you need from the script.');
    const nativeCommand = !isBrowserScript && browser.isNativeContext === true;
    return {
      content: [{ type: 'text', text: nativeCommand ? await withScreen(agent, text, 'execute_script') : text }],
    };
  } catch (e) {
    return errorResult(e, 'Error executing script');
  }
};
