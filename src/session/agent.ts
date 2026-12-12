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

export const fromEnvSchema = z.string().regex(/^[A-Za-z_][A-Za-z0-9_]*$/).describe('fromEnv: name of a server env var holding a secret (password, token). The value is typed without passing through you; for the rest of the session action results and recordings show process.env.NAME in its place. Tools and resources that read the page or browser state (snapshot, execute_script, tabs, cookies) can still show it. Values under 4 characters are hidden only in the call that types them.');

export function secretFromEnv(name: string): Secret | undefined {
  const value = process.env[name];
  return value ? { name, value } : undefined;
}

const typedSecrets = new WeakMap<AgentSession, Map<string, Secret>>();

// Keyed by value: a value replaced by a new secret of the same name may still be on the page.
export function rememberSecrets(agent: AgentSession, secrets: Secret[]): Secret[] {
  const remembered = typedSecrets.get(agent) ?? new Map<string, Secret>();
  for (const secret of secrets) remembered.set(secret.value, secret);
  typedSecrets.set(agent, remembered);
  return [...remembered.values()];
}

const envReference = (name: string) => `process.env.${name}`;

const VALUE_LITERAL_ARG = /(\.(?:setValue|addValue)\()'(?:[^'\\]|\\.)*'\)/g;

// Shorter values match inside ordinary text ("e1", "1"), so the structured text alone is trusted for them.
const REDACT_MIN_CHARS = 4;
export const redactable = (secret: Secret) => secret.value.length >= REDACT_MIN_CHARS;

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Error text can hold the value JSON-escaped ("did not take ..."), and page URLs hold it URL-encoded or form-encoded ("+" for a space).
// Every form is matched in one pass, longest first: a secret inside a longer one cannot leave part of it behind, and a reference
// inserted here is never matched again.
function redactText(text: string, secrets: Secret[]): string {
  const references = new Map<string, string>();
  for (const secret of secrets.filter(redactable)) {
    const forms = [secret.value, JSON.stringify(secret.value).slice(1, -1), encodeURI(secret.value), encodeURIComponent(secret.value), new URLSearchParams([['', secret.value]]).toString().slice(1)];
    for (const form of forms.flatMap((f) => [f, f.replace(/%[0-9A-F]{2}/g, (m) => m.toLowerCase())])) {
      references.set(form, envReference(secret.name));
    }
  }
  if (!references.size) return text;
  const forms = [...references.keys()].sort((a, b) => b.length - a.length).map(escapeRegExp);
  return text.replace(new RegExp(forms.join('|'), 'g'), (form) => references.get(form) ?? form);
}

// Fill and its range and number variants record the typed value as a literal, and the value the input took can differ
// from it, so every literal setValue or addValue argument is replaced. Redaction runs first so the reference is not redacted again.
function redactCode(code: string | undefined, secret: Secret | undefined, secrets: Secret[]): string | undefined {
  if (!code) return code;
  const redacted = redactText(code, secrets);
  return secret ? redacted.replace(VALUE_LITERAL_ARG, (_, call: string) => `${call}${envReference(secret.name)})`) : redacted;
}

function redactResult(result: CallToolResult, secrets: Secret[]): CallToolResult {
  return { ...result, content: result.content.map((c) => (c.type === 'text' ? { ...c, text: redactText(c.text, secrets) } : c)) };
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

const errorKind = (e: unknown) => (e instanceof SessionError ? e.code : e instanceof Error && e.name !== 'Error' ? e.name : 'error');

function secretErrorText(e: unknown, secret: Secret, target: string, inline: boolean, redact: (text: string) => string): string {
  const line = `Could not type ${envReference(secret.name)} into ${target}: ${errorKind(e)}.`;
  if (!inline) return line;
  const message = errorMessage(e);
  const hint = e instanceof SessionError ? e.hint : undefined;
  return [line, ECHOES_VALUE.test(message) ? undefined : redact(message), hint && redact(hint), endedHint(e)].filter(Boolean).join('\n');
}

export async function runActionWithChanges<A extends AgentActionName>(agent: AgentSession, action: A, args: ActionArgsOf<A>, done: string, appHint = true, secret?: Secret): Promise<{ result: CallToolResult; changes?: PageChange }> {
  const secrets = rememberSecrets(agent, secret ? [secret] : []);
  const redact = (text: string) => redactText(text, secrets);
  const target = redact(String((args as { target?: unknown }).target));
  const inline = secrets.every(redactable);
  try {
    const result = await withActionTimeout(agent.run(action, args), action, agent);
    recordCode(redactCode(result.code, secret, secrets));
    const body = secret ? [`Typed ${envReference(secret.name)} into ${target}.`, ...changeLines(result, inline).map(redact)].join('\n') : redact(result.text || done);
    const text = appHint && !agent.session.isWeb ? `${body}\n${APP_CHANGES_HINT}` : body;
    return { result: { content: [{ type: 'text', text }] }, changes: result.changes };
  } catch (e) {
    if (secret) return { result: { isError: true, content: [{ type: 'text', text: secretErrorText(e, secret, target, inline, redact) }] } };
    return { result: redactResult(errorResult(e), secrets) };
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
  return redactRemembered(agent, await pageSummary(agent));
}

export const redactRemembered = (agent: AgentSession, text: string) => redactText(text, rememberSecrets(agent, []));

async function pageSummary(agent: AgentSession): Promise<string> {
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
