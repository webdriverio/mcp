import { createAgentSession, SessionError, type ActionArgsOf, type AgentActionName, type AgentActionResult, type AgentSession, type PageChange } from '@wdio/session/agent';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import { getBrowser, getState } from './state';
import { activeSessionId } from './context';
import { mcpHint } from './hints';
import { recordCode } from '../recording/step-recorder';
import { withTimeout } from '../utils/with-timeout';

/**
 * Page and app actions run through `@wdio/session`: one page model (snapshots
 * with refs like `e12`) shared with the session CLI, and every action reports
 * what it changed, so an agent rarely needs a separate screenshot or element
 * listing to see the result.
 */
const agents = new WeakMap<WebdriverIO.Browser, Promise<AgentSession>>();

/** the agent session of the active session, undefined before one starts */
export function agentFor(): Promise<AgentSession> | undefined {
  const state = getState();
  const metadata = activeSessionId() ? state.sessionMetadata.get(activeSessionId()) : undefined;
  if (!metadata) return undefined;
  const browser = getBrowser();
  let agent = agents.get(browser);
  if (!agent) {
    agent = createAgentSession(browser, { name: 'mcp', hint: mcpHint, recordPage: metadata.type === 'browser' });
    agents.set(browser, agent);
  }
  return agent;
}

/** longest a single page action may take before the agent gets the turn back */
export const ACTION_TIMEOUT_MS = 30_000;

export const noSession = (): CallToolResult => ({ isError: true, content: [{ type: 'text', text: 'No active session. Start one with start_session.' }] });

const SESSION_ENDED_ERROR_NAME = 'session ended';

const hasEndedName = (e: unknown) => e instanceof Error && e.name === SESSION_ENDED_ERROR_NAME;

function sessionEnded(e: unknown): boolean {
  if (e instanceof SessionError && e.code === 'SESSION_DIED') return true;
  return hasEndedName(e) || (e instanceof Error && hasEndedName(e.cause));
}

// a WebDriver error's class name (e.g. "stale element reference") is often the useful part; SessionError and ended-session names add nothing
function errorMessage(e: unknown): string {
  if (!(e instanceof Error)) return String(e);
  const named = e.name && e.name !== 'Error' && !(e instanceof SessionError) && !hasEndedName(e);
  return named ? [e.name, e.message].filter(Boolean).join(': ') : e.message;
}

const endedHint = (e: unknown) => (sessionEnded(e) ? `This browser session has ended. If you did not close it, start a new one with \`${mcpHint('open')}\`.` : undefined);

function errorText(e: unknown, context?: string): string {
  const message = errorMessage(e);
  const hint = e instanceof SessionError ? e.hint : undefined;
  const ended = endedHint(e);
  return [context ? `${context}: ${message}` : message, hint, ended].filter(Boolean).join('\n');
}

export function errorResult(e: unknown, context?: string): CallToolResult {
  return { isError: true, content: [{ type: 'text', text: errorText(e, context) }] };
}

/**
 * Rejects with a TIMEOUT error when `work` takes longer than the action limit. The action can't be cancelled; with
 * its `agent`, it is abandoned, so when it finishes it no longer changes the session (frame, page baseline, history).
 */
export async function withActionTimeout<T>(work: Promise<T>, label: string, agent?: AgentSession): Promise<T> {
  return withTimeout(work, ACTION_TIMEOUT_MS, () => {
    agent?.session.abandon();
    return new SessionError('TIMEOUT', `"${label}" did not finish within ${ACTION_TIMEOUT_MS / 1000}s.`, {
      hint: `The page may still be busy. \`${mcpHint('snapshot', { interactive: true })}\` shows where it is.`,
    });
  });
}

export const APP_CHANGES_HINT = "App screens don't report changes: snapshot to see the result, and snapshot again if it is still loading.";

export interface Secret {
  name: string;
  value: string;
}

export const fromEnvSchema = z.string().regex(/^[A-Za-z_][A-Za-z0-9_]*$/).describe('fromEnv: name of a server env var holding a secret (password, token); its value is typed but never returned or recorded');

export function secretFromEnv(name: string): Secret | undefined {
  const value = process.env[name];
  return value ? { name, value } : undefined;
}

const envReference = (name: string) => `process.env.${name}`;

const VALUE_LITERAL_ARG = /(\.(?:setValue|addValue)\()'(?:[^'\\]|\\.)*'\)/g;

// Fill and its range and number variants record the typed value as a literal, and the value the input took can differ
// from it, so every literal setValue or addValue argument is replaced.
function redactCode(code: string | undefined, secret?: Secret): string | undefined {
  return code && secret ? code.replace(VALUE_LITERAL_ARG, (_, call: string) => `${call}${envReference(secret.name)})`) : code;
}

// Shorter values match inside ordinary text ("e1", "1"), so the structured text alone is trusted for them.
const REDACT_MIN_CHARS = 4;
const redactable = (secret: Secret) => secret.value.length >= REDACT_MIN_CHARS;

// Error text can hold the value JSON-escaped ("did not take ...") and page URLs URL-encoded, so every form is replaced.
function redactResult(result: CallToolResult, secret?: Secret): CallToolResult {
  if (!secret || !redactable(secret)) return result;
  const forms = [...new Set([secret.value, JSON.stringify(secret.value).slice(1, -1), encodeURIComponent(secret.value)])];
  const redact = (text: string) => forms.reduce((t, form) => t.split(form).join(envReference(secret.name)), text);
  return { ...result, content: result.content.map((c) => (c.type === 'text' ? { ...c, text: redact(c.text) } : c)) };
}

// @wdio/session's text echoes the typed value ("it took ...", "did not take ..."), so a secret call reports only its own lines and the page changes.
function changeLines(result: Pick<AgentActionResult, 'changes' | 'notes'>, inline: boolean): string[] {
  const { changes } = result;
  const shown = changes?.kind === 'page'
    ? [
      inline
        ? `${changes.frame ? 'Frame' : 'Page'}: ${changes.url ?? ''}${changes.title ? ` · ${JSON.stringify(changes.title)}` : ''}`
        : `${changes.frame ? 'Frame' : 'Page'} changed.`,
      ...(inline && changes.snapshot ? [changes.snapshot] : [`${changes.refs} interactive elements.`, 'call snapshot for refs']),
    ]
    : changes?.kind === 'changed'
      ? inline
        ? ['Changes:', ...changes.added.map((line) => `+ ${line}`), ...(changes.omitted ? [`… ${changes.omitted} more changed lines`] : [])]
        : [`Changes: ${changes.added.length + (changes.omitted ?? 0)} lines changed.`, 'call snapshot for refs']
      : changes?.kind === 'removed' ? [`Changes: ${changes.removed} removed.`] : [];
  return [...shown, ...(inline ? result.notes ?? [] : [])];
}

// the set-value failures "did not take" and "it took" name the typed value, the other messages are redacted if they do
const ECHOES_VALUE = /did not take|it took|it has/;

function secretErrorResult(e: unknown, secret: Secret, target: string): CallToolResult {
  const kind = e instanceof SessionError ? e.code : e instanceof Error && e.name !== 'Error' ? e.name : 'error';
  const line = `Could not type ${envReference(secret.name)} into ${target}: ${kind}.`;
  if (!redactable(secret)) return { isError: true, content: [{ type: 'text', text: line }] };
  const message = errorMessage(e);
  const hint = e instanceof SessionError ? e.hint : undefined;
  const text = [line, ECHOES_VALUE.test(message) ? undefined : message, hint, endedHint(e)].filter(Boolean).join('\n');
  return { isError: true, content: [{ type: 'text', text }] };
}

export async function runActionWithChanges<A extends AgentActionName>(agent: AgentSession, action: A, args: ActionArgsOf<A>, done: string, appHint = true, secret?: Secret): Promise<{ result: CallToolResult; changes?: PageChange }> {
  const target = String((args as { target?: unknown }).target);
  try {
    const result = await withActionTimeout(agent.run(action, args), action, agent);
    recordCode(redactCode(result.code, secret));
    const body = secret ? [`Typed ${envReference(secret.name)} into ${target}.`, ...changeLines(result, redactable(secret))].join('\n') : result.text || done;
    const text = appHint && !agent.session.isWeb ? `${body}\n${APP_CHANGES_HINT}` : body;
    return { result: redactResult({ content: [{ type: 'text', text }] }, secret), changes: result.changes };
  } catch (e) {
    return { result: redactResult(secret ? secretErrorResult(e, secret, target) : errorResult(e), secret) };
  }
}

export async function runAction<A extends AgentActionName>(agent: AgentSession, action: A, args: ActionArgsOf<A>, done: string, secret?: Secret): Promise<CallToolResult> {
  return (await runActionWithChanges(agent, action, args, done, true, secret)).result;
}

/** most characters of a page snapshot returned after opening a page */
const MAX_PAGE_CHARS = 1500;

/**
 * The interactive elements of the page, or a one-line summary of a big page.
 */
export async function pageReport(agent: AgentSession): Promise<string> {
  try {
    const snapshot = await withActionTimeout(agent.snapshot({ interactive: true, maxChars: MAX_PAGE_CHARS }), 'snapshot', agent);
    const url = snapshot.page?.url ?? '';
    if (snapshot.tooBig) {
      const title = snapshot.page?.title;
      return `Page: ${url}${title ? ` · ${JSON.stringify(title)}` : ''} · ${snapshot.refs} interactive elements. \`${mcpHint('find', { text: '<text>' })}\` gets the ones you need with their refs.`;
    }
    return `Page: ${url}\n${snapshot.text}`;
  } catch (e) {
    return e instanceof SessionError && e.code === 'TIMEOUT' ? errorText(e) : '';
  }
}
