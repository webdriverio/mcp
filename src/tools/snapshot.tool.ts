import { z } from 'zod';
import { SessionError, type AgentSession } from '@wdio/session/agent';
import type { ToolCallback, CallToolResult } from '@modelcontextprotocol/server';
import type { ToolDefinition } from '../types/tool';
import { coerceBoolean } from '../utils/zod-helpers';
import { agentFor, errorResult, noSession, runActionWithChanges, withActionTimeout } from '../session/agent';
import { forgetScreen } from '../session/native-observe';
import { mcpFindText } from '../session/hints';
import { SNAPSHOT_MAX_CHARS } from '../utils/snapshot-text';
import { isSnapshotRef } from '../utils/snapshot-ref';

export const snapshotToolDefinition: ToolDefinition = {
  name: 'snapshot',
  description: 'The page or app screen as an accessibility tree with refs, e.g. `button "Save" [ref=e3]`. Pass refs to perform_actions for several steps, or to click_element/set_value/select_option for one. Default: interactive elements only, plain text is dropped; full: true shows it. find returns only the parts of the page that contain the text (with their refs); full: true includes all text; viewport: true limits it to what is on screen; viewport and urls do not work with find. Whole-page output is limited to ' + SNAPSHOT_MAX_CHARS + ' chars; a bigger page returns only a summary, so use find or scope (a ref or CSS selector) to narrow it. On native apps, tap, click, fill, swipe and drag results already show the screen or its changes.',
  annotations: { title: 'Page Snapshot', readOnlyHint: true, idempotentHint: true },
  inputSchema: {
    find: z.string().optional().describe('Text to look for'),
    full: coerceBoolean.optional().default(false).describe('Include text, not just interactive elements'),
    scope: z.string().optional().describe('Only below this ref or selector'),
    viewport: coerceBoolean.optional().default(false).describe('Only what is on screen'),
    selectors: coerceBoolean.optional().default(false).describe('End each ref line with a selector for test code'),
    urls: coerceBoolean.optional().describe('Include link URLs'),
  },
};

type SnapshotOptions = Parameters<AgentSession['snapshot']>[0];

const isMissingScope = (e: unknown) => e instanceof Error && /^Scope .+ is not in this snapshot\./.test(e.message);
const isBareName = (scope: string) => !scope.includes('=') && !isSnapshotRef(scope) && !/^[~#/]/.test(scope);

async function snapshotWithScope(agent: AgentSession, options: SnapshotOptions) {
  const take = (scope?: string) => withActionTimeout(agent.snapshot({ ...options, scope }), 'snapshot', agent);
  try {
    return await take(options.scope);
  } catch (e) {
    const name = options.scope;
    if (!name || !isBareName(name) || !isMissingScope(e)) throw e;
    for (const scope of [`id=${name}`, `~${name}`]) {
      try {
        return await take(scope);
      } catch (retry) {
        if (!isMissingScope(retry)) throw retry;
      }
    }
    throw e;
  }
}

export const snapshotTool: ToolCallback = async ({ find, full = false, scope, viewport = false, selectors, urls }: { find?: string; full?: boolean; scope?: string; viewport?: boolean; selectors?: boolean; urls?: boolean }): Promise<CallToolResult> => {
  const agent = await agentFor();
  if (!agent) return noSession();
  if (find) {
    const unsupported = [viewport && 'viewport', urls && 'urls'].filter(Boolean).join(', ');
    if (unsupported) {
      return { isError: true, content: [{ type: 'text', text: `find does not support ${unsupported}. Use find alone to search the whole page, or ${unsupported} without find.` }] };
    }
    const { result, error } = await runActionWithChanges(agent, 'find', { text: find, ...(scope && { scope }) }, `No match for ${JSON.stringify(find)}.`, false);
    const ignored = selectors ? ['selectors is ignored with find.'] : [];
    const content = result.content.map((c) => (c.type === 'text' ? { ...c, text: [mcpFindText(c.text), ...ignored].join('\n') } : c));
    return error instanceof SessionError && error.code === 'NO_MATCH' ? { content } : { ...result, content };
  }
  try {
    const snapshot = await snapshotWithScope(agent, { interactive: !full, scope, viewport, selectors, urls, maxChars: SNAPSHOT_MAX_CHARS });
    forgetScreen(agent, snapshot.text);
    return { content: [{ type: 'text', text: [snapshot.text, ...(snapshot.notes ?? [])].join('\n') }] };
  } catch (e) {
    return errorResult(e);
  }
};
