import type { HintFormatter } from '@wdio/session/agent';

import type { ToolPlatform } from '../toolsets';

type Args = Record<string, unknown>;

const text = (value: unknown) => typeof value === 'string' && value ? value : undefined;

function tool(name: string, args: Args = {}): string {
  const defined = Object.fromEntries(Object.entries(args).filter(([, value]) => value !== undefined));
  return `${name}(${Object.keys(defined).length ? JSON.stringify(defined) : ''})`;
}

/**
 * `@wdio/session` hints name its shell commands; here they are MCP tool calls. `platform` is the session the hint is for, and
 * `open` leaves it out when there is none.
 */
export function mcpHintFor(platform?: ToolPlatform): HintFormatter {
  return (command, args = {}) => {
    switch (command) {
      case 'snapshot':
        return tool('snapshot', { full: args?.interactive === false || args?.all === true ? true : undefined, scope: text(args.scope) });
      case 'find':
        return tool('snapshot', { find: text(args.text) });
      case 'frame':
        return text(args.target) && args.target !== 'top' ? (args.target === 'parent' ? 'frame parent' : tool('switch_frame', { selector: args.target })) : tool('switch_frame');
      case 'tabs': {
        if (!args.sub) return tool('get_tabs');
        if (args.sub !== 'switch') return `tabs ${args.sub}`;
        const arg = text(args.arg);
        return tool('switch_tab', /^\d+$/.test(arg ?? '') ? { index: Number(arg) } : { handle: arg });
      }
      case 'click':
        return tool('click_element', { selector: text(args.target) });
      case 'fill':
        return tool('set_value', { selector: text(args.target), value: text(args.text) });
      case 'select':
        return tool('select_option', { selector: text(args.target), value: text(args.value) });
      case 'press':
        return tool('press_key', { keys: text(args.keys) });
      case 'navigate':
        return tool('navigate', { url: text(args.url) });
      case 'open':
        return tool('start_session', { platform, navigationUrl: text(args.url), headless: args.headed === true ? false : undefined });
      case 'close':
        return tool('close_session');
      case 'exec':
        return tool('execute_script');
      default:
        return `${command}${text(args.sub) ? ` ${args.sub}` : ''}`;
    }

  };
}

const WEB_ONLY_SELECTOR = /^=|^\*=|^\w+\*=/;

export function webOnlySelectorHint(selector: string): string | undefined {
  return WEB_ONLY_SELECTOR.test(selector) ? 'The *=, = and tag*= selector forms are web-only: on this native app, pass a ref from snapshot, ~name, or android=new UiSelector().textContains("...").' : undefined;
}

export const mcpHint = mcpHintFor();

/** @wdio/snapshot hints name the CLI command in backticks; here they name the MCP tool call */
export function mcpHintText(text: string): string {
  return text.replace(/`wdio session (\w+)`/g, (_, command: string) => `\`${mcpHint(command)}\``);
}

/** @wdio/session's find output names CLI flags and offsets; these are the MCP-facing texts */
export function mcpFindText(text: string): string {
  return text
    .replace(' or --regex', '')
    .replace(/(… \d+ more matching lines? not shown)\. .*$/m, '$1: use a longer find text or scope (ref or CSS selector) to narrow it.');
}
