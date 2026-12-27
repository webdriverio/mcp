import { z } from 'zod';
import type { ToolCallback, CallToolResult } from '@modelcontextprotocol/server';
import type { ToolDefinition } from '../types/tool';
import type { AgentActionName, AgentSession } from '@wdio/session/agent';
import { runAction, runActionWithChanges, agentFor, noSession, screenAfter, ACTION_TIMEOUT_MS, fromEnvSchema, secretFromEnv, rememberSecrets, redactable, redactRemembered, type Secret } from '../session/agent';
import { QUEUED_CALL_TIMEOUT_MS } from '../session/routing';
import { SCREEN_READ_TIMEOUT_MS } from '../session/native-observe';

export const selectOptionToolDefinition: ToolDefinition = {
  name: 'select_option',
  description: 'Selects an option of a <select> by its text. The result lists what changed on the page. Several steps in a row: perform_actions.',
  annotations: { title: 'Select Option', destructiveHint: false },
  inputSchema: {
    selector: z.string().describe('Ref from snapshot (e12) or selector of the <select>'),
    value: z.string().describe('Option text'),
  },
};

export const selectOptionTool: ToolCallback = async ({ selector, value }: { selector: string; value: string }) => {
  const agent = await agentFor();
  return agent ? runAction(agent, 'select', { target: selector, value }, `Selected ${JSON.stringify(value)}.`) : noSession();
};

export const pressKeyToolDefinition: ToolDefinition = {
  name: 'press_key',
  description: 'Presses a key or combination in the focused element, e.g. Enter, Tab, Escape, Control+a. The result lists what changed on the page. Several steps in a row: perform_actions. On Android native apps, use execute_script with "mobile: pressKey" and {keycode}.',
  annotations: { title: 'Press Key', destructiveHint: false },
  inputSchema: {
    keys: z.string().describe('Key or combination'),
    times: z.number().int().min(1).max(100).optional().describe('Press it this many times, e.g. to move a slider'),
  },
};

export const pressKeyTool: ToolCallback = async ({ keys, times }: { keys: string; times?: number }) => {
  const agent = await agentFor();
  return agent ? runAction(agent, 'press', { keys, times }, `Pressed ${keys}${times && times > 1 ? ` ${times} times` : ''}.`) : noSession();
};

type StepRunner = (agent: AgentSession, selector: string, value: string, done: string, times?: number, secret?: Secret, withhold?: boolean) => ReturnType<typeof runActionWithChanges>;
const STEP_ACTIONS = {
  click: (agent, target, _value, done) => runActionWithChanges(agent, 'click', { target }, done, false),
  fill: (agent, target, text, done, _times, secret, withhold) => runActionWithChanges(agent, 'fill', { target, text }, done, false, secret, withhold),
  select: (agent, target, value, done) => runActionWithChanges(agent, 'select', { target, value }, done, false),
  check: (agent, target, _value, done) => runActionWithChanges(agent, 'check', { target }, done, false),
  uncheck: (agent, target, _value, done) => runActionWithChanges(agent, 'uncheck', { target }, done, false),
  press: (agent, _target, keys, done, times) => runActionWithChanges(agent, 'press', { keys, times }, done, false),
} satisfies Partial<Record<AgentActionName, StepRunner>>;

type StepAction = keyof typeof STEP_ACTIONS;

export const performActionsToolDefinition: ToolDefinition = {
  name: 'perform_actions',
  description: 'Runs several actions in one call, e.g. fill a form and submit it, on the page or app screen, and returns what each one changed on web pages. In apps, it reports the screen, or what changed on it, after the last step or after a failing later step. Steps the current session does not support are rejected before any step runs. Stops at the first failure, when a step loads a new page, or before a key press that follows a click, select, check or uncheck that changed the page (continue with the new refs). value is the text for fill, the option for select and the keys for press.',
  annotations: { title: 'Perform Actions', destructiveHint: false },
  inputSchema: {
    actions: z.array(z.object({
      action: z.enum(Object.keys(STEP_ACTIONS) as [StepAction, ...StepAction[]]),
      selector: z.string().optional().describe('Ref (e12) or selector'),
      value: z.string().optional(),
      fromEnv: fromEnvSchema.optional(),
      times: z.number().int().min(1).max(100).optional().describe('press only: repeat count'),
    }).refine((s) => (s.action === 'fill' ? (s.value === undefined) !== (s.fromEnv === undefined) : s.fromEnv === undefined), { message: 'fill takes exactly one of value or fromEnv; only fill takes fromEnv' })).min(1),
  },
};

export const performActionsTool: ToolCallback = async ({ actions }: { actions: { action: StepAction; selector?: string; value?: string; fromEnv?: string; times?: number }[] }) => {
  const startedAt = Date.now();
  const agent = await agentFor();
  if (!agent) return noSession();
  const screenReserve = agent.session.isWeb ? 0 : SCREEN_READ_TIMEOUT_MS;
  const outOfTime = () => Date.now() - startedAt + ACTION_TIMEOUT_MS + screenReserve >= QUEUED_CALL_TIMEOUT_MS;
  const supported = new Set(agent.actions.map((s) => s.name));
  const unsupported = [...new Set(actions.map((s) => s.action))].filter((a) => !supported.has(a));
  if (unsupported.length) {
    return { isError: true, content: [{ type: 'text', text: `${unsupported.map((a) => `"${a}"`).join(', ')} not supported in this session, so no step ran. Steps available here: ${Object.keys(STEP_ACTIONS).filter((a) => supported.has(a)).join(', ')}.` }] } as CallToolResult;
  }
  const unset = [...new Set(actions.flatMap((s) => (s.fromEnv !== undefined && !secretFromEnv(s.fromEnv) ? [s.fromEnv] : [])))];
  if (unset.length) {
    return { isError: true, content: [{ type: 'text', text: `${unset.join(', ')} not set or empty on the server, so no step ran.` }] } as CallToolResult;
  }
  rememberSecrets(agent, actions.flatMap((s) => (s.fromEnv === undefined ? [] : (secretFromEnv(s.fromEnv) ?? []))));
  if (outOfTime()) {
    return { isError: true, content: [{ type: 'text', text: `The session took too long to get ready, so no step ran within this call's ${QUEUED_CALL_TIMEOUT_MS / 1000}s limit. Call again.` }] } as CallToolResult;
  }
  const out: string[] = [];
  let hideScreen = false;
  for (const [i, step] of actions.entries()) {
    const label = `${step.action} ${step.action === 'press' ? step.value ?? '' : step.selector ?? ''}`.trim();
    const secret = step.fromEnv === undefined ? undefined : secretFromEnv(step.fromEnv);
    const { result, changes } = await STEP_ACTIONS[step.action](agent, step.selector ?? '', secret?.value ?? step.value ?? '', label, step.times, secret, hideScreen);
    const text = result.content.map((c) => c.type === 'text' ? c.text : '').join('\n');
    const skipped = actions.length - i - 1;
    const skippedText = `${skipped} later action${skipped === 1 ? '' : 's'} skipped`;
    if (result.isError) {
      const lines = [...out, `✖ ${label}: ${text}`, skipped ? `${skippedText}.` : ''].filter(Boolean);
      const screen = i > 0 && !hideScreen && !(secret && !redactable(secret)) ? await screenAfter(agent, 'perform_actions') : undefined;
      if (screen !== undefined) lines.push(redactRemembered(agent, screen));
      return { isError: true, content: [{ type: 'text', text: lines.join('\n') }] } as CallToolResult;
    }
    out.push(text);
    hideScreen ||= Boolean(secret && !redactable(secret));
    if (!skipped) continue;
    const stopReason = changes?.kind === 'page'
      ? `a new page loaded${changes.url && !(secret && !redactable(secret)) ? ` (${redactRemembered(agent, changes.url)})` : ''}. Continue with the new refs.`
      : actions[i + 1].action === 'press' && step.action !== 'fill' && step.action !== 'press' && (changes?.kind === 'changed' || changes?.kind === 'removed')
        ? 'the page changed before a key press, so focus may not be where you expected. Check it (or click the element), then continue.'
        // A step that could run past the session queue's deadline would keep acting after the caller got a timeout.
        : outOfTime()
          ? `this call reached its ${QUEUED_CALL_TIMEOUT_MS / 1000}s limit. Continue with the remaining actions in a new call.`
          : undefined;
    if (stopReason) {
      out.push(`${skippedText}: ${stopReason}`);
      break;
    }
  }
  const screen = hideScreen ? undefined : await screenAfter(agent, 'perform_actions');
  if (screen !== undefined) out.push(redactRemembered(agent, screen));
  return { content: [{ type: 'text', text: out.join('\n') }] } as CallToolResult;
};
