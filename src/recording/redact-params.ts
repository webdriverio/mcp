// src/recording/redact-params.ts
import { agentFor, redactCode, rememberSecrets } from '../session/agent';

type Params = Record<string, unknown>;

const isParams = (value: unknown): value is Params => typeof value === 'object' && value !== null;

// A call that gives both value and fromEnv is rejected, but only after its params are recorded.
function withoutSecretValue(params: Params): Params {
  if (params.fromEnv === undefined) return params;
  return Object.fromEntries(Object.entries(params).filter(([key]) => key !== 'value'));
}

/** Drops the value of a fromEnv call, at top level or in a perform_actions step, before it is recorded or traced. */
export function redactParams(params: Params): Params {
  const redacted = withoutSecretValue(params);
  if (!Array.isArray(params.actions)) return redacted;
  return { ...redacted, actions: params.actions.map((step) => (isParams(step) ? withoutSecretValue(step) : step)) };
}

/** Stands in for run_code code that holds a remembered secret and cannot be rewritten to process.env references. */
export const RUN_CODE_OMITTED = '/* code omitted: contains a remembered secret */';

/** redactParams, plus the run_code body with the active session's remembered secrets redacted. */
export async function redactRecordedParams(toolName: string, params: Params): Promise<Params> {
  const redacted = redactParams(params);
  if (toolName !== 'run_code' || typeof params.code !== 'string') return redacted;
  const agent = await agentFor();
  const code = redactCode(params.code, undefined, agent ? rememberSecrets(agent, []) : []);
  return { ...redacted, code: code ?? RUN_CODE_OMITTED };
}
