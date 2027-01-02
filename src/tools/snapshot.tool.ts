import { z } from 'zod';
import { SessionError } from '@wdio/session/agent';
import type { ToolCallback, CallToolResult } from '@modelcontextprotocol/server';
import type { ToolDefinition } from '../types/tool';
import { coerceBoolean } from '../utils/zod-helpers';
import { agentFor, errorResult, noSession, runActionWithChanges, withActionTimeout } from '../session/agent';
import { mcpFindText } from '../session/hints';
import { SNAPSHOT_MAX_CHARS } from '../utils/snapshot-text';

export const snapshotToolDefinition: ToolDefinition = {
  name: 'snapshot',
  description: 'The page or app screen as an accessibility tree with refs, e.g. `button "Save" [ref=e3]`. Pass refs to perform_actions for several steps, or to click_element/set_value/select_option for one. Default: interactive elements only, plain text is dropped; full: true shows it. find returns only the parts of the page that contain the text (with their refs); full: true includes all text; viewport: true limits it to what is on screen; fileOnly: true writes the snapshot to a file and returns only a summary with the path; viewport, urls, selectors and fileOnly do not work with find. Whole-page output is limited to ' + SNAPSHOT_MAX_CHARS + ' chars; a bigger page writes the full snapshot to a file and returns a summary with the path, so you can read the file or use find or scope (a ref or CSS selector) to narrow it.',
  annotations: { title: 'Page Snapshot', readOnlyHint: true, idempotentHint: true },
  inputSchema: {
    find: z.string().optional().describe('Text to look for'),
    full: coerceBoolean.optional().default(false).describe('Include text, not just interactive elements'),
    scope: z.string().optional().describe('Only below this ref or selector'),
    viewport: coerceBoolean.optional().default(false).describe('Only what is on screen'),
    selectors: coerceBoolean.optional().default(false).describe('End each ref line with a selector for test code'),
    urls: coerceBoolean.optional().describe('Include link URLs'),
    fileOnly: coerceBoolean.optional().default(false).describe('Write the snapshot to a file and return a summary with the path'),
  },
};

export const snapshotTool: ToolCallback = async ({ find, full = false, scope, viewport = false, selectors, urls, fileOnly }: { find?: string; full?: boolean; scope?: string; viewport?: boolean; selectors?: boolean; urls?: boolean; fileOnly?: boolean }): Promise<CallToolResult> => {
  const agent = await agentFor();
  if (!agent) return noSession();
  if (find) {
    const unsupported = [viewport && 'viewport', urls && 'urls', selectors && 'selectors', fileOnly && 'fileOnly'].filter(Boolean).join(', ');
    if (unsupported) {
      return { isError: true, content: [{ type: 'text', text: `find does not support ${unsupported}. Use find alone to search the whole page, or ${unsupported} without find.` }] };
    }
    const { result, error } = await runActionWithChanges(agent, 'find', { text: find, ...(scope && { scope }) }, `No match for ${JSON.stringify(find)}.`);
    const content = result.content.map((c) => (c.type === 'text' ? { ...c, text: mcpFindText(c.text) } : c));
    return error instanceof SessionError && error.code === 'NO_MATCH' ? { content } : { ...result, content };
  }
  try {
    const snapshot = await withActionTimeout(agent.snapshot({ interactive: !full, scope, viewport, selectors, urls, fileOnly, maxChars: SNAPSHOT_MAX_CHARS }), 'snapshot', agent);
    return { content: [{ type: 'text', text: [snapshot.text, ...(snapshot.notes ?? [])].join('\n') }] };
  } catch (e) {
    return errorResult(e);
  }
};
