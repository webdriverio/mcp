import type { ToolCallback, CallToolResult } from '@modelcontextprotocol/server';
import type { ToolDefinition } from '../types/tool';
import { z } from 'zod';
import { getBrowser } from '../session/state';
import { agentFor, runAction, errorResult, selectorForRef, withScreen, redactRemembered } from '../session/agent';
import { refsNamed } from '../session/native-observe';
import { isSnapshotRef } from '../utils/snapshot-ref';
import type { AgentSession } from '@wdio/session/agent';
import { SWIPE_DURATION_MS, SWIPE_PERCENT } from '../utils/swipe-defaults';

function missingElementText(agent: AgentSession | undefined, selector: string): string {
  const name = selector.replace(/^(~|id=)/, '').replace(/^(["'])(.*)\1$/, '$2');
  const refs = agent ? refsNamed(agent, name) : [];
  return refs.length
    ? `No element matches ${selector}. Pass a ref from the screen instead: ${redactRemembered(agent!, refs.join(', '))}.`
    : `No element matches ${selector}. Pass a ref from the snapshot, e.g. e12.`;
}

// Tap Tool
export const tapElementToolDefinition: ToolDefinition = {
  name: 'tap_element',
  description: 'Taps an element (ref from snapshot, or selector) or taps at absolute screen coordinates (x, y). A tap reports what changed on the screen after the UI settles. No scroll-into-view — element must already be visible on screen. Use instead of click_element on iOS where element.click() is ignored. Provide selector OR both x and y. Mobile-only.',
  annotations: { title: 'Tap Element', destructiveHint: false },
  inputSchema: {
    selector: z
      .string()
      .optional()
      .describe('Ref from snapshot (e12) or element selector (CSS, XPath, accessibility ID, or UiAutomator)'),
    x: z.number().optional().describe('X coordinate for screen tap (if no selector provided)'),
    y: z.number().optional().describe('Y coordinate for screen tap (if no selector provided)'),
  },
};

export const tapAction = async (args: {
  selector?: string;
  x?: number;
  y?: number;
}): Promise<CallToolResult> => {
  try {
    const browser = getBrowser();
    const { selector, x, y } = args;

    if (selector) {
      const agent = await agentFor();
      if (agent) return await runAction(agent, 'tap', { target: selector }, `Tapped ${selector}.`);
      const element = await browser.$(selector);
      await element.tap();
      return {
        content: [{ type: 'text', text: `Tapped element: ${selector}` }],
      };
    } else if (x !== undefined && y !== undefined) {
      await browser.tap({ x, y });
      return {
        content: [{ type: 'text', text: await withScreen(await agentFor(), `Tapped at coordinates: (${x}, ${y})`, 'tap') }],
      };
    }

    return {
      isError: true,
      content: [{ type: 'text', text: 'Error: Must provide either selector or x,y coordinates' }],
    };
  } catch (e) {
    return errorResult(e, 'Error tapping');
  }
};

export const tapElementTool: ToolCallback = async (args: {
  selector?: string;
  x?: number;
  y?: number;
}): Promise<CallToolResult> => tapAction(args);

// Swipe Tool
export const swipeToolDefinition: ToolDefinition = {
  name: 'swipe',
  description: 'Swipes in the first scrollable view (Android ScrollView) when no selector is given; pass a ref or selector for lists, pagers or carousels. direction is the finger movement: "left" drags right to left (next carousel card), "up" drags bottom to top (scrolls down). Mobile-only.',
  annotations: { title: 'Swipe Screen', destructiveHint: false },
  inputSchema: {
    direction: z.enum(['up', 'down', 'left', 'right']).describe('Direction the finger moves'),
    duration: z
      .number()
      .min(100)
      .max(5000)
      .optional()
      .describe(`Swipe duration in milliseconds (default: ${SWIPE_DURATION_MS})`),
    percent: z
      .number()
      .min(0)
      .max(1)
      .optional()
      .describe(`Share of the screen or element to swipe (0-1, default: ${SWIPE_PERCENT})`),
    selector: z
      .string()
      .optional()
      .describe('Ref from snapshot (e12) or element selector to swipe inside, e.g. ~name, id, xpath'),
  },
};

export const swipeAction = async (args: {
  direction: 'up' | 'down' | 'left' | 'right';
  duration?: number;
  percent?: number;
  selector?: string;
}): Promise<CallToolResult> => {
  try {
    const browser = getBrowser();
    const { direction, duration, percent, selector: target } = args;
    const agent = await agentFor();
    const selector = target && selectorForRef(agent, target);

    const scrollableElement = selector ? await browser.$(selector) : undefined;
    if (scrollableElement && !scrollableElement.elementId) {
      const text = target && !isSnapshotRef(target) ? missingElementText(agent, target) : `No element matches ${selector}.`;
      return { isError: true, content: [{ type: 'text', text }] };
    }
    await browser.swipe({ direction, duration: duration ?? SWIPE_DURATION_MS, percent: percent ?? SWIPE_PERCENT, scrollableElement });
    return {
      content: [{ type: 'text', text: await withScreen(agent, `Swiped ${direction}`, 'swipe') }],
    };
  } catch (e) {
    return errorResult(e, 'Error swiping');
  }
};

export const swipeTool: ToolCallback = async (args: {
  direction: 'up' | 'down' | 'left' | 'right';
  duration?: number;
  percent?: number;
  selector?: string;
}): Promise<CallToolResult> => swipeAction(args);

// Drag and Drop Tool
export const dragAndDropToolDefinition: ToolDefinition = {
  name: 'drag_and_drop',
  description: 'Drags an element (ref or selector) to another element (ref or selector) or to relative x/y offsets. x and y are offsets from the source element, not absolute screen coordinates (unlike tap_element). Provide targetSelector OR both x and y. Mobile-only.',
  annotations: { title: 'Drag and Drop', destructiveHint: false },
  inputSchema: {
    sourceSelector: z.string().describe('Ref from snapshot (e12) or source element selector to drag'),
    targetSelector: z.string().optional().describe('Ref from snapshot (e12) or target element selector to drop onto'),
    x: z.number().optional().describe('Target X offset (if no targetSelector)'),
    y: z.number().optional().describe('Target Y offset (if no targetSelector)'),
    duration: z.number().min(100).max(5000).optional().describe('Drag duration in milliseconds'),
  },
};

export const dragAndDropAction = async (args: {
  sourceSelector: string;
  targetSelector?: string;
  x?: number;
  y?: number;
  duration?: number;
}): Promise<CallToolResult> => {
  try {
    const browser = getBrowser();
    const { sourceSelector, targetSelector, x, y, duration } = args;

    const agent = await agentFor();
    const sourceElement = await browser.$(selectorForRef(agent, sourceSelector));
    const options = duration === undefined ? {} : { duration };

    if (targetSelector) {
      const targetElement = await browser.$(selectorForRef(agent, targetSelector));
      await sourceElement.dragAndDrop(targetElement, options);
      return {
        content: [{ type: 'text', text: await withScreen(agent, `Dragged ${sourceSelector} to ${targetSelector}`, 'drag_and_drop') }],
      };
    } else if (x !== undefined && y !== undefined) {
      await sourceElement.dragAndDrop({ x, y }, options);
      return {
        content: [{ type: 'text', text: await withScreen(agent, `Dragged ${sourceSelector} by (${x}, ${y})`, 'drag_and_drop') }],
      };
    }

    return {
      isError: true,
      content: [{ type: 'text', text: 'Error: Must provide either targetSelector or x,y coordinates' }],
    };
  } catch (e) {
    return errorResult(e, 'Error dragging');
  }
};

export const dragAndDropTool: ToolCallback = async (args: {
  sourceSelector: string;
  targetSelector?: string;
  x?: number;
  y?: number;
  duration?: number;
}): Promise<CallToolResult> => dragAndDropAction(args);