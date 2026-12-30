import type { ServerContext } from '@modelcontextprotocol/server';

export async function reportProgress(ctx: ServerContext | undefined, progress: number, message: string, total?: number): Promise<void> {
  const progressToken = ctx?.mcpReq?._meta?.progressToken;
  if (!ctx || progressToken === undefined) return;
  await ctx.mcpReq.notify({ method: 'notifications/progress', params: { progressToken, progress, total, message } }).catch(() => undefined);
}
