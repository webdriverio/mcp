import type { ToolCallback, CallToolResult } from '@modelcontextprotocol/server';
import type { ToolDefinition } from '../types/tool';
import { z } from 'zod';
import { getBrowser } from '../session/state';
import { agentFor, errorResult, selectorForRef, withScreen, redactRemembered } from '../session/agent';
import { refsNamed } from '../session/native-observe';
import { nameOf, resolveNativeName, resolvedPrefix, runNativeAction } from '../session/native-name';
import { isSnapshotRef } from '../utils/snapshot-ref';
import type { AgentSession } from '@wdio/session/agent';
import { SCROLLABLE_XPATH, SWIPE_DURATION_MS, SWIPE_ELEMENT_MIN_SHARE, SWIPE_PERCENT, SWIPE_WINDOW_INSET } from '../utils/swipe-defaults';

function missingElementText(agent: AgentSession | undefined, selector: string): string {
  const name = nameOf(selector);
  const refs = agent && name ? refsNamed(agent, name) : [];
  return refs.length
    ? `No element matches ${selector}. Pass a ref from the screen instead: ${redactRemembered(agent!, refs.join(', '))}.`
    : `No element matches ${selector}. Pass a ref from the snapshot, e.g. e12.`;
}

// Every text a gesture returns goes through here, so no remembered fromEnv value is echoed.
const redacted = (agent: AgentSession | undefined, result: CallToolResult): CallToolResult =>
  agent ? { ...result, content: result.content.map((c) => (c.type === 'text' ? { ...c, text: redactRemembered(agent, c.text) } : c)) } : result;

interface FoundElement { element: WebdriverIO.Element; selector: string; resolved?: string; note: string }

// Only non-ref selectors are retried by name, and only after a miss, so a hit costs no extra lookup.
async function findNative(browser: WebdriverIO.Browser, agent: AgentSession | undefined, value: string): Promise<FoundElement> {
  const selector = selectorForRef(agent, value);
  const element = await browser.$(selector);
  if (element.elementId || !agent || agent.session.isWeb || isSnapshotRef(value)) return { element, selector, note: '' };
  const resolved = await resolveNativeName(browser, selector);
  return resolved ? { element: await browser.$(resolved), selector: resolved, resolved, note: resolvedPrefix(agent, value, resolved) } : { element, selector, note: '' };
}

// Tap Tool
export const tapElementToolDefinition: ToolDefinition = {
  name: 'tap_element',
  description: 'Taps an element (ref from snapshot, or selector) or taps at absolute screen coordinates (x, y). A tap reports what changed on the screen after the UI settles. No scroll-into-view — element must already be visible on screen. Use instead of click_element on iOS where element.click() is ignored. Provide selector OR both x and y; pass duration to long-press (ms). Mobile-only.',
  annotations: { title: 'Tap Element', destructiveHint: false },
  inputSchema: {
    selector: z
      .string()
      .optional()
      .describe('Ref from snapshot (e12) or element selector (CSS, XPath, accessibility ID, or UiAutomator)'),
    x: z.number().optional().describe('X coordinate for screen tap (if no selector provided)'),
    y: z.number().optional().describe('Y coordinate for screen tap (if no selector provided)'),
    duration: z.number().int().min(1).max(10000).optional().describe('Hold for this many ms to long-press in a native app (e.g. 1000 opens a context menu)'),
  },
};

const longPressAt = (browser: WebdriverIO.Browser, x: number, y: number, duration: number) =>
  browser.performActions([{
    type: 'pointer',
    id: 'finger1',
    parameters: { pointerType: 'touch' },
    actions: [
      { type: 'pointerMove', duration: 0, x, y },
      { type: 'pointerDown', button: 0 },
      { type: 'pause', duration },
      { type: 'pointerUp', button: 0 },
    ],
  }]);

export const tapAction = async (args: {
  selector?: string;
  x?: number;
  y?: number;
  duration?: number;
}): Promise<CallToolResult> => {
  let agent: AgentSession | undefined;
  try {
    const browser = getBrowser();
    const { selector, x, y, duration } = args;
    agent = await agentFor();

    if (selector) {
      if (agent) {
        const { result, resolved } = duration === undefined
          ? await runNativeAction(agent, browser, 'tap', { target: selector }, `Tapped ${selector}.`)
          : await runNativeAction(agent, browser, 'long-press', { target: selector, duration }, `Long-pressed ${selector}.`);
        if (resolved) { args.selector = resolved; }
        return redacted(agent, result);
      }
      const element = await browser.$(selector);
      await (duration === undefined ? element.tap() : element.longPress({ duration }));
      return {
        content: [{ type: 'text', text: `${duration === undefined ? 'Tapped' : 'Long-pressed'} element: ${selector}` }],
      };
    } else if (x !== undefined && y !== undefined) {
      await (duration === undefined ? browser.tap({ x, y }) : longPressAt(browser, x, y, duration));
      const done = duration === undefined ? `Tapped at coordinates: (${x}, ${y})` : `Long-pressed at coordinates: (${x}, ${y}) for ${duration} ms`;
      return redacted(agent, {
        content: [{ type: 'text', text: await withScreen(agent, done, 'tap') }],
      });
    }

    return redacted(agent, {
      isError: true,
      content: [{ type: 'text', text: 'Error: Must provide either selector or x,y coordinates' }],
    });
  } catch (e) {
    return redacted(agent, errorResult(e, 'Error tapping'));
  }
};

export const tapElementTool: ToolCallback = async (args: {
  selector?: string;
  x?: number;
  y?: number;
  duration?: number;
}): Promise<CallToolResult> => tapAction(args);

// Swipe Tool
export const swipeToolDefinition: ToolDefinition = {
  name: 'swipe',
  description: 'Swipes across the middle of the screen when no selector is given; pass a ref or selector for lists, pagers or carousels; in Android native apps a selector shorter than a third of the screen along the swipe swipes the smallest scrollable containing it (the screen area if none), otherwise the element itself. direction is the finger movement: "left" drags right to left (next carousel card), "up" drags bottom to top (scrolls down). Mobile-only. On native apps the result shows the screen or its changes.',
  annotations: { title: 'Swipe Screen', destructiveHint: false },
  inputSchema: {
    direction: z.enum(['up', 'down', 'left', 'right']).describe('Direction the finger moves'),
    duration: z
      .number()
      .min(100)
      .max(5000)
      .optional()
      .describe(`Swipe duration in milliseconds, applied to iOS and W3C swipes only; Android ignores it (default: ${SWIPE_DURATION_MS})`),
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

// Android's swipeGesture takes its area from a rect, so a swipe without a selector stays off the system gesture zones and bars.
function swipeArea({ width, height }: { width: number; height: number }): { left: number; top: number; width: number; height: number } {
  return {
    left: Math.round(width * SWIPE_WINDOW_INSET.left),
    top: Math.round(height * SWIPE_WINDOW_INSET.top),
    width: Math.round(width * SWIPE_WINDOW_INSET.width),
    height: Math.round(height * SWIPE_WINDOW_INSET.height),
  };
}

type Rect = { x: number; y: number; width: number; height: number };

// UiAutomator2 scopes an element XPath to the element itself, so the scrollables are queried from the root and matched by rect.
async function containingScrollable(browser: WebdriverIO.Browser, rect: Rect): Promise<WebdriverIO.Element | undefined> {
  try {
    const centerX = rect.x + rect.width / 2;
    const centerY = rect.y + rect.height / 2;
    const elements = Array.from(await browser.$$(SCROLLABLE_XPATH));
    const candidates = await Promise.all(elements.map(async (element) => ({ element, ...(await browser.getElementRect(element.elementId)) })));
    let smallest: { element: WebdriverIO.Element; area: number } | undefined;
    for (const { element, x, y, width, height } of candidates) {
      const area = width * height;
      const holds = x <= centerX && centerX <= x + width && y <= centerY && centerY <= y + height;
      if (holds && (!smallest || area < smallest.area)) {
        smallest = { element, area };
      }
    }
    return smallest?.element;
  } catch {
    return undefined;
  }
}

// a swipe inside a thin row registers as a tap, so it moves to the row's container; one at least a third of the screen keeps the element
const isShortAlong = (direction: 'up' | 'down' | 'left' | 'right', rect: Rect, windowRect: { width: number; height: number }) =>
  direction === 'left' || direction === 'right'
    ? rect.width < windowRect.width * SWIPE_ELEMENT_MIN_SHARE
    : rect.height < windowRect.height * SWIPE_ELEMENT_MIN_SHARE;

async function androidSwipeArea(browser: WebdriverIO.Browser, direction: 'up' | 'down' | 'left' | 'right', element?: WebdriverIO.Element) {
  const windowRect = await browser.getWindowRect();
  if (!element) return swipeArea(windowRect);
  const rect = await browser.getElementRect(element.elementId);
  if (!isShortAlong(direction, rect, windowRect)) return { elementId: element.elementId };
  const scrollable = await containingScrollable(browser, rect);
  return scrollable ? { elementId: scrollable.elementId } : swipeArea(windowRect);
}

export const swipeAction = async (args: {
  direction: 'up' | 'down' | 'left' | 'right';
  duration?: number;
  percent?: number;
  selector?: string;
}): Promise<CallToolResult> => {
  let agent: AgentSession | undefined;
  try {
    const browser = getBrowser();
    const { direction, duration, percent, selector: target } = args;
    agent = await agentFor();
    const found = target ? await findNative(browser, agent, target) : undefined;
    if (found && !found.element.elementId) {
      const text = target && !isSnapshotRef(target) ? missingElementText(agent, target) : `No element matches ${found.selector}.`;
      return redacted(agent, { isError: true, content: [{ type: 'text', text }] });
    }
    if (found?.resolved) { args.selector = found.resolved; }
    const swipePercent = percent ?? SWIPE_PERCENT;
    if (browser.isAndroid && browser.isNativeContext) {
      const area = await androidSwipeArea(browser, direction, found?.element);
      await browser.execute('mobile: swipeGesture', { ...area, direction, percent: swipePercent });
    } else {
      await browser.swipe({ direction, duration: duration ?? SWIPE_DURATION_MS, percent: swipePercent, scrollableElement: found?.element });
    }
    const text = await withScreen(agent, `Swiped ${direction}`, 'swipe');
    return redacted(agent, { content: [{ type: 'text', text: (found?.note ?? '') + text }] });
  } catch (e) {
    return redacted(agent, errorResult(e, 'Error swiping'));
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
  let agent: AgentSession | undefined;
  try {
    const browser = getBrowser();
    const { sourceSelector, targetSelector, x, y, duration } = args;

    agent = await agentFor();
    const source = await findNative(browser, agent, sourceSelector);
    const options = duration === undefined ? {} : { duration };
    const sourceNote = source.note;
    if (source.resolved) { args.sourceSelector = source.selector; }

    if (targetSelector) {
      const target = await findNative(browser, agent, targetSelector);
      await source.element.dragAndDrop(target.element, options);
      if (target.resolved) { args.targetSelector = target.selector; }
      const targetNote = target.note;
      return redacted(agent, {
        content: [{ type: 'text', text: sourceNote + targetNote + (await withScreen(agent, `Dragged ${sourceSelector} to ${targetSelector}`, 'drag_and_drop')) }],
      });
    } else if (x !== undefined && y !== undefined) {
      await source.element.dragAndDrop({ x, y }, options);
      return redacted(agent, {
        content: [{ type: 'text', text: sourceNote + (await withScreen(agent, `Dragged ${sourceSelector} by (${x}, ${y})`, 'drag_and_drop')) }],
      });
    }

    return redacted(agent, {
      isError: true,
      content: [{ type: 'text', text: 'Error: Must provide either targetSelector or x,y coordinates' }],
    });
  } catch (e) {
    return redacted(agent, errorResult(e, 'Error dragging'));
  }
};

export const dragAndDropTool: ToolCallback = async (args: {
  sourceSelector: string;
  targetSelector?: string;
  x?: number;
  y?: number;
  duration?: number;
}): Promise<CallToolResult> => dragAndDropAction(args);