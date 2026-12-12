// src/recording/redact-params.ts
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
