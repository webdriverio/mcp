import { createAgentSession, SessionError, type ActionArgsOf, type AgentActionName, type AgentActionResult, type AgentSession, type PageChange } from '@wdio/session/agent';
import type { CallToolResult } from '@modelcontextprotocol/server';
import { z } from 'zod';
import { parse } from 'acorn';
import module from 'node:module';
import { getBrowser, getState, platformOf, type SessionMetadata } from './state';
import { activeSessionId } from './context';
import { mcpHint, mcpHintFor } from './hints';
import { recordCode } from '../recording/step-recorder';
import { withTimeout } from '../utils/with-timeout';
import { PARSE_OPTIONS } from '../recording/run-code-hoist';

/**
 * Page and app actions run through `@wdio/session`: one page model (snapshots
 * with refs like `e12`) shared with the session CLI, and every action reports
 * what it changed, so an agent rarely needs a separate screenshot or element
 * listing to see the result.
 */
const agents = new WeakMap<WebdriverIO.Browser, Promise<AgentSession>>();

function activeMetadata(): SessionMetadata | undefined {
  return activeSessionId() ? getState().sessionMetadata.get(activeSessionId()) : undefined;
}

/** the agent session of the active session, undefined before one starts */
export function agentFor(): Promise<AgentSession> | undefined {
  const metadata = activeMetadata();
  if (!metadata) return undefined;
  const browser = getBrowser();
  let agent = agents.get(browser);
  if (!agent) {
    agent = createAgentSession(browser, { name: 'mcp', hint: mcpHintFor(platformOf(metadata)), recordPage: metadata.type === 'browser' });
    agents.set(browser, agent);
  }
  return agent;
}

export function existingAgent(browser: WebdriverIO.Browser | undefined): Promise<AgentSession> | undefined {
  return browser ? agents.get(browser) : undefined;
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

const endedHint = (e: unknown) => {
  if (!sessionEnded(e)) return undefined;
  const metadata = activeMetadata();
  return `This session has ended. If you did not close it, start a new one with \`${mcpHintFor(metadata ? platformOf(metadata) : undefined)('open')}\`.`;
};

export function errorText(e: unknown, context?: string, { ended: showEnded = true }: ErrorResultOptions = {}): string {
  const message = errorMessage(e);
  const hint = e instanceof SessionError ? e.hint : undefined;
  const ended = showEnded ? endedHint(e) : undefined;
  return [context ? `${context}: ${message}` : message, hint, ended].filter(Boolean).join('\n');
}

/** ended: false for start/attach: the current session may not be the one that failed, so the hint could name the wrong platform */
interface ErrorResultOptions { ended?: boolean }

export function errorResult(e: unknown, context?: string, options?: ErrorResultOptions): CallToolResult {
  return { isError: true, content: [{ type: 'text', text: errorText(e, context, options) }] };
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

const STRING_LITERAL = /'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"|`(?:[^`\\]|\\.)*`/g;

// Shorter values match inside ordinary text ("e1", "1"), so the structured text alone is trusted for them.
const REDACT_MIN_CHARS = 4;
export const redactable = (secret: Secret) => secret.value.length >= REDACT_MIN_CHARS;

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export const escapeForQuote = (value: string, quote: string) => value.replace(/\\/g, '\\\\').split(quote).join(`\\${quote}`);

export function referencesFor(secrets: Secret[], formsOf: (value: string) => string[]): Map<string, string> {
  const references = new Map<string, string>();
  for (const secret of secrets.filter(redactable)) {
    for (const form of formsOf(secret.value)) references.set(form, envReference(secret.name));
  }
  return references;
}

const withCaseVariants = (forms: string[]) => forms.flatMap((f) => [f, f.replace(/%[0-9A-F]{2}/g, (m) => m.toLowerCase())]);

// Error text can hold the value JSON-escaped ("did not take ..."), and page URLs hold it URL-encoded or form-encoded ("+" for a space).
// Every form is matched in one pass, longest first: a secret inside a longer one cannot leave part of it behind, and a reference
// inserted here is never matched again.
export const textForms = (value: string) => withCaseVariants([value, JSON.stringify(value).slice(1, -1), encodeURI(value), encodeURIComponent(value), new URLSearchParams([['', value]]).toString().slice(1)]);

// Inside a literal only the raw value and its quote-escaped form are rewritten: the replacement keeps the meaning only for those.
const literalForms = (quote: string) => (value: string) => [value, escapeForQuote(value, quote)];

const referencePattern = (references: Map<string, string>) => [...references.keys()].sort((a, b) => b.length - a.length).map(escapeRegExp).join('|');

export function redactText(text: string, secrets: Secret[], formsOf: (value: string) => string[] = textForms): string {
  const references = referencesFor(secrets, formsOf);
  if (!references.size) return text;
  return text.replace(new RegExp(referencePattern(references), 'g'), (form) => references.get(form) ?? form);
}

// A literal is split at its secret forms: whole-body matches become the reference, otherwise the literal is concatenated around it.
function redactLiteral(literal: string, secrets: Secret[], hold: (reference: string) => string): string {
  const quote = literal[0];
  const body = literal.slice(1, -1);
  const references = referencesFor(secrets, literalForms(quote));
  if (!references.size) return literal;
  const parts = body.split(new RegExp(`(${referencePattern(references)})`));
  // a cut after an odd run of backslashes splits an escape; left as is, the leak check drops the step's code
  if (parts.length === 1 || parts.slice(0, -1).some((_, i) => /(?:^|[^\\])(?:\\\\)*\\$/.test(parts.slice(0, i + 1).join('')))) return literal;
  const reference = (form: string) => hold(references.get(form) ?? form);
  if (parts.length === 3 && !parts[0] && !parts[2]) return reference(parts[1]);
  return `(${parts.map((part, i) => (i % 2 ? reference(part) : part && `${quote}${part}${quote}`)).filter(Boolean).join(' + ')})`;
}

// ${} templates mix code and text: they are left as written, and any value form inside drops the step's code.
const isExpressionTemplate = (literal: string) => literal[0] === '`' && literal.includes('${');

// Mirrors @wdio/session's exec: it strips TypeScript types, then parses the result as a module.
const EXEC_PARSE_OPTIONS = { ...PARSE_OPTIONS, sourceType: 'module' } as const;

function stripTypes(code: string): string {
  const strip = module.stripTypeScriptTypes;
  if (!strip) return code;
  const emit = process.emitWarning;
  try {
    process.emitWarning = () => {};
    return strip(code, { mode: 'strip' });
  } catch {
    return code;
  } finally {
    process.emitWarning = emit;
  }
}

const parses = (source: string) => {
  try {
    parse(stripTypes(source), EXEC_PARSE_OPTIONS);
    return true;
  } catch {
    return false;
  }
};

// References are held as numbered markers while the code is checked, so inserted process.env.NAME text is never read as a value.
// Only string literals are rewritten; a value left anywhere else would reach the recording, so the step records no code and the
// code generator falls back to its output from the already-redacted params. Outside literals a value must be a whole token,
// so a method name like setValue is not a leak for a secret "Value".
export function redactCode(code: string | undefined, secret: Secret | undefined, secrets: Secret[]): string | undefined {
  if (!code) return code;
  if (code.includes('\x7f')) return undefined;
  const references: string[] = [];
  const hold = (reference: string) => `\x7f${references.push(reference) - 1}\x7f`;
  const typed = secret ? code.replace(VALUE_LITERAL_ARG, (_, call: string) => `${call}${hold(envReference(secret.name))})`) : code;
  const forms = referencesFor(secrets, textForms);
  let leaked = false;
  const rewritten = typed.replace(STRING_LITERAL, (literal) => {
    if (isExpressionTemplate(literal)) {
      leaked = leaked || [...forms.keys()].some((form) => literal.includes(form));
      return literal;
    }
    const redacted = redactLiteral(literal, secrets, hold);
    leaked = leaked || [...forms.keys()].some((form) => redacted.includes(form));
    return redacted;
  });
  const outside = typed.replace(STRING_LITERAL, ' ');
  const bare = new RegExp(`(?<![\\w$])(?:${referencePattern(forms)})(?![\\w$])`);
  if (leaked || (forms.size && bare.test(outside))) return undefined;
  // a reference inside an object key or destructuring target is not valid JS, so the rewrite must not be recorded
  const output = rewritten.replace(/\x7f(\d+)\x7f/g, (_, i: string) => references[Number(i)]);
  return parses(code) && !parses(output) ? undefined : output;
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

export async function runActionWithChanges<A extends AgentActionName>(agent: AgentSession, action: A, args: ActionArgsOf<A>, done: string, appHint = true, secret?: Secret): Promise<{ result: CallToolResult; changes?: PageChange; error?: unknown }> {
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
    return { result: redactResult(errorResult(e), secrets), error: e };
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
