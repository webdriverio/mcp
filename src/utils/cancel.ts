import type { ToolResult } from '../types/tool';

export function cancelledBeforeRunResult(): ToolResult {
  return { isError: true, content: [{ type: 'text', text: 'Error: cancelled by the client before it ran' }] };
}
