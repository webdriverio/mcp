import type { CallToolResult } from '@modelcontextprotocol/server';
import { SessionError, type ActionArgsOf, type AgentActionName, type AgentSession } from '@wdio/session/agent';
import { isSnapshotRef } from '../utils/snapshot-ref';
import { redactRemembered, runActionWithChanges, type Secret } from './agent';
import { webOnlySelectorHint } from './hints';

const NOT_A_NAME = /^(android=|-ios|\/\/|\(|xpath)/;

// the session wraps a driver's "invalid selector" (a name the driver cannot parse as CSS) as INTERNAL and keeps the driver error as cause
const isMissedName = (error: unknown) =>
  error instanceof SessionError && (error.code === 'ELEMENT_NOT_FOUND' || (error.cause instanceof Error && error.cause.name === 'invalid selector'));

export function nameOf(selector: string): string | undefined {
  if (isSnapshotRef(selector) || NOT_A_NAME.test(selector) || selector.replace(/^id=/, '').includes('=')) return undefined;
  const name = selector.replace(/^(~|id=)/, '').replace(/^(["'])(.*)\1$/, '$2');
  return name || undefined;
}

const quoteForLiteral = (value: string) => value.replace(/"/g, '\\"');

const predicateLiteral = (value: string) => quoteForLiteral(value.replace(/\\/g, '\\\\'));

const regexEscaped = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function candidatesFor(browser: WebdriverIO.Browser, name: string): string[] {
  const literal = quoteForLiteral(name);
  if (browser.isAndroid) {
    return [
      `~${name}`,
      `android=new UiSelector().resourceId("${literal}")`,
      `android=new UiSelector().resourceIdMatches("${quoteForLiteral(`.*:id/${regexEscaped(name)}`)}")`,
      `android=new UiSelector().text("${literal}")`,
    ];
  }
  if (browser.isIOS) {
    const predicate = predicateLiteral(name);
    return [`~${name}`, `-ios predicate string:name == "${predicate}" OR label == "${predicate}"`];
  }
  return [];
}

async function matches(browser: WebdriverIO.Browser, selector: string): Promise<boolean> {
  try {
    return (await browser.$$(selector)).length > 0;
  } catch {
    return false;
  }
}

export async function resolveNativeName(browser: WebdriverIO.Browser, selector: string): Promise<string | undefined> {
  const name = nameOf(selector);
  if (!name) return undefined;
  for (const candidate of candidatesFor(browser, name)) {
    if (candidate !== selector && (await matches(browser, candidate))) return candidate;
  }
  return undefined;
}

export function resolvedPrefix(agent: AgentSession, selector: string, resolved: string): string {
  const name = redactRemembered(agent, selector);
  return name === selector ? redactRemembered(agent, `Resolved "${selector}" to ${resolved}.\n`) : `Resolved "${name}" by name.\n`;
}

const withHint = (result: CallToolResult, hint?: string): CallToolResult =>
  hint ? { ...result, content: [...result.content, { type: 'text', text: hint }] } : result;

/**
 * Runs an agent action; when it misses its selector, retries once with the resolved name. The caller sets its args'
 * selector to `resolved`: withRecording reads the params after the handler returns, so the replay uses the resolved one.
 */
export async function runNativeAction<A extends AgentActionName>(
  agent: AgentSession,
  browser: WebdriverIO.Browser,
  action: A,
  args: ActionArgsOf<A>,
  done: string,
  secret?: Secret,
): Promise<{ result: CallToolResult; resolved?: string }> {
  const target = String((args as { target?: unknown }).target);
  const first = await runActionWithChanges(agent, action, args, done, true, secret);
  if (agent.session.isWeb) return { result: first.result };
  const hint = first.error && browser.isNativeContext === true ? webOnlySelectorHint(target) : undefined;
  if (!isMissedName(first.error)) return { result: withHint(first.result, hint) };
  const resolved = await resolveNativeName(browser, target);
  if (!resolved) return { result: withHint(first.result, hint) };
  const retry = await runActionWithChanges(agent, action, { ...args, target: resolved } as ActionArgsOf<A>, done, true, secret);
  const content = retry.result.content.map((c) => (c.type === 'text' ? { ...c, text: resolvedPrefix(agent, target, resolved) + c.text } : c));
  return { result: { ...retry.result, content }, resolved };
}
