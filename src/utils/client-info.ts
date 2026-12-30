import { CLIENT_INFO_META_KEY } from '@modelcontextprotocol/server';
const clean = (value: unknown) => typeof value === 'string' ? value.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, '').trim().slice(0, 100) : '';

/** the connecting client as one log line, from the `clientInfo` of its `initialize` request */
export function clientLine(info: unknown): string {
  const { name, version } = (info && typeof info === 'object' ? info : {}) as Record<string, unknown>;
  return `MCP client: ${[clean(name) || 'unknown', clean(version)].filter(Boolean).join(' ')}`;
}

/** `clientInfo` of a JSON-RPC body when it is an `initialize` request */
export function initializeClientInfo(body: unknown): unknown {
  const message = body as { method?: unknown; params?: { clientInfo?: unknown } } | undefined;
  return message?.method === 'initialize' ? message.params?.clientInfo ?? {} : undefined;
}

/** `clientInfo` of a 2026-07-28 per-request `_meta` envelope, raw or as the SDK lifts it onto `ctx.mcpReq.envelope` */
export function envelopeClientInfo(envelope: unknown): unknown {
  return (envelope as Record<string, unknown> | undefined)?.[CLIENT_INFO_META_KEY] ?? {};
}

/** `clientInfo` of a raw `server/discover` body, whose envelope the SDK has not lifted yet */
export function discoverClientInfo(body: unknown): unknown {
  const message = body as { method?: unknown; params?: { _meta?: unknown } } | undefined;
  return message?.method === 'server/discover' ? envelopeClientInfo(message.params?._meta) : undefined;
}
