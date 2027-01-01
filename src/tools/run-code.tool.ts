import { createHash, randomBytes } from 'node:crypto';
import fs from 'node:fs';
import {
  acceptedContent,
  createRequestStateCodec,
  inputRequired,
  inputResponse,
  type CallToolResult,
  type InputRequiredResult,
  type ServerContext,
  type ToolCallback,
} from '@modelcontextprotocol/server';
import { SessionError, type AgentSession } from '@wdio/session/agent';
import { z } from 'zod';
import type { ToolDefinition } from '../types/tool';
import { agentFor, errorText, escapeForQuote, noSession, referencesFor, rememberSecrets, redactCode, redactRemembered, redactText, textForms } from '../session/agent';
import { activeSessionId } from '../session/context';
import { sessionLabel } from '../session/routing';
import { cancelledBeforeRunResult } from '../utils/cancel';
import { getBrowser, getState } from '../session/state';
import { recordCode } from '../recording/step-recorder';
import { SNAPSHOT_MAX_CHARS } from '../utils/snapshot-text';
import type { RunCodeConfirm } from '../utils/parse-args';

/** `exec`'s own default; below the 90s guard of the session queue */
export const RUN_CODE_TIMEOUT_MS = 60_000;

const APPROVAL_KEY = 'approve';
const approvalSchema = z.object({ approve: z.boolean() });

type ApprovalState = { session: string; codeSha: string };
// Per-process key: the state only has to survive the round trip to this process.
export const runCodeApprovalCodec = createRequestStateCodec<ApprovalState>({ key: randomBytes(32) });
const sha256 = (code: string) => createHash('sha256').update(code).digest('hex');

export const runCodeToolDefinition: ToolDefinition = {
  name: 'run_code',
  description: [
    'Runs WebdriverIO code in Node against the session and returns what it prints (console.log) and its return value.',
    'Use it for loops, conditions and waits in one call: filter table rows, retry until a toast shows, set every slider.',
    'In scope: browser, $, $$ and ref(\'e12\') for a snapshot ref (recorded as its selector; write ref(), not $(\'e12\')). Await every command; top-level variables persist between calls.',
    'expect is not available: throw an Error to fail. JavaScript for the page itself goes in browser.execute() here, or use execute_script.',
    'Prefer a single action tool when one does the job.',
    'Remembered secrets are redacted in the returned text, not in a large output file that the session engine writes.',
  ].join(' '),
  annotations: { title: 'Run Code', destructiveHint: true, openWorldHint: true },
  inputSchema: {
    code: z.string().min(1).describe('Body of an async function, e.g. `const rows = await $$(\'tr\'); console.log(rows.length)`'),
  },
};

type RunCodeSession = { artifact: (...segments: string[]) => string; timestamp: () => string };

function saveFull(text: string, session: RunCodeSession): string | undefined {
  try {
    const file = session.artifact('run-code', `${session.timestamp()}.txt`);
    fs.writeFileSync(file, text);
    return file;
  } catch {
    return undefined;
  }
}

function capped(text: string, session: RunCodeSession): string {
  if (text.length <= SNAPSHOT_MAX_CHARS) return text;
  const file = saveFull(text, session);
  const saved = file ? ` Full output: ${file}.` : '';
  const note = `\n… output is ${text.length} chars; showing the start.${saved} Print less (filter in code) rather than reading it all.`;
  return text.slice(0, SNAPSHOT_MAX_CHARS - note.length) + note;
}

export const runCodeTool: ToolCallback = async ({ code }: { code: string }): Promise<CallToolResult> => {
  const agent = await agentFor();
  if (!agent) return noSession();
  const lastRecorded = agent.history.at(-1)?.n ?? 0;
  try {
    // `agent.run('exec')` is typed with the CLI's `e`; exec reads `code`, and `$timeout` is the only way to bound it (webdriverio/webdriverio#16493)
    const result = await agent.runAction('exec', { code, $timeout: RUN_CODE_TIMEOUT_MS });
    // read-only code records nothing, so only an entry newer than the call is this call's
    const recorded = agent.history.find((entry) => entry.n > lastRecorded && entry.kind === 'exec')?.code;
    recordCode(redactCode(recorded, undefined, rememberSecrets(agent, [])));
    return { content: [{ type: 'text', text: capped(redactRemembered(agent, result.text || 'Done (no output).'), agent.session) }] };
  } catch (e) {
    const output = e instanceof SessionError ? e.details : undefined;
    const message = [errorText(e), output].filter(Boolean).join('\n');
    return { isError: true, content: [{ type: 'text', text: capped(redactRemembered(agent, message), agent.session) }] };
  }
};

const DECLINED_TEXT = 'The user declined to run this code. Do not retry the same code unchanged; ask the user what to do instead.';
const UNSHOWABLE_TEXT = 'This code cannot be shown for approval, so it did not run.';

const quotedForms = (value: string) => [...textForms(value), ...["'", '"', '`'].map((quote) => escapeForQuote(value, quote))];

// mask every spelling of a remembered value in the prompt, and refuse if one survives
function maskedForApproval(agent: AgentSession, prompt: string): string | undefined {
  const secrets = rememberSecrets(agent, []);
  const masked = redactText(prompt, secrets, quotedForms);
  const survives = [...referencesFor(secrets, quotedForms).keys()].some((form) => masked.includes(form));
  return survives ? undefined : masked;
}

// a URL can hold a value in an encoding textForms does not produce: when the decoded URL holds one, only the origin is shown
function urlForApproval(agent: AgentSession, url: string): string {
  let decoded = url;
  try {
    decoded = decodeURIComponent(url);
  } catch {
    // malformed escapes: the raw URL is still masked below
  }
  const forms = [...referencesFor(rememberSecrets(agent, []), textForms).keys()];
  if (!forms.some((form) => decoded.includes(form))) return url;
  try {
    return new URL(url).origin;
  } catch {
    return '(url hidden)';
  }
}

export function withRunCodeApproval(
  confirm: RunCodeConfirm,
  clientElicits: (ctx: ServerContext) => boolean,
  run: ToolCallback,
): ToolCallback {
  const callRun = run as unknown as (args: { code: string }, ctx: ServerContext) => Promise<CallToolResult>;
  return (async ({ code }: { code: string }, ctx: ServerContext): Promise<CallToolResult | InputRequiredResult> => {
    if (confirm === 'off' || !clientElicits(ctx)) return callRun({ code }, ctx);
    const sessionId = activeSessionId();
    const metadata = sessionId ? getState().sessionMetadata.get(sessionId) : undefined;
    if (!sessionId || (confirm === 'session' && metadata?.runCodeApproved)) return callRun({ code }, ctx);

    const codeSha = sha256(code);
    const prior = ctx.mcpReq.requestState<ApprovalState>();
    const bound = prior?.session === sessionId && prior.codeSha === codeSha;
    const answer = acceptedContent(ctx.mcpReq.inputResponses, APPROVAL_KEY, approvalSchema);
    if (bound && answer?.approve) {
      if (confirm === 'session' && metadata) {
        metadata.runCodeApproved = true;
      }
      return callRun({ code }, ctx);
    }
    if (bound && inputResponse(ctx.mcpReq.inputResponses, APPROVAL_KEY).kind !== 'missing') {
      return { isError: true, content: [{ type: 'text', text: DECLINED_TEXT }] };
    }

    const agent: AgentSession | undefined = await agentFor();
    if (!agent) return ctx.mcpReq.signal?.aborted ? cancelledBeforeRunResult() : callRun({ code }, ctx);
    const shownCode = redactCode(code, undefined, rememberSecrets(agent, [])) ?? code;
    const url = urlForApproval(agent, await getBrowser().getUrl().catch(() => 'unknown'));
    const message = maskedForApproval(agent, `Run this code in session ${sessionLabel(sessionId)} at ${url}?\n\n${shownCode}`);
    if (message === undefined) return { isError: true, content: [{ type: 'text', text: UNSHOWABLE_TEXT }] };
    const requestState = await runCodeApprovalCodec.mint({ session: sessionId, codeSha });
    return inputRequired({
      requestState,
      inputRequests: {
        [APPROVAL_KEY]: inputRequired.elicit({
          message,
          requestedSchema: approvalSchema,
        }),
      },
    });
  }) as ToolCallback;
}

export function registerRunCodeTool(
  registerTool: (definition: ToolDefinition, callback: ToolCallback) => unknown,
  allowCode: boolean,
  callback: ToolCallback,
): void {
  if (allowCode) registerTool(runCodeToolDefinition, callback);
}
