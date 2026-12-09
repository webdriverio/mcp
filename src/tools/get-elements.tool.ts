import { z } from 'zod';
import type { ToolCallback } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { ToolDefinition } from '../types/tool';
import { getBrowser } from '../session/state';
import { getSnapshot } from '@wdio/elements';
import { coerceBoolean } from '../utils/zod-helpers';
import { errorResult } from '../session/agent';
import {
  resolveOutputMode,
  summarizeSnapshot,
  writeSessionOutputFile,
  type OutputMode,
} from '../utils/file-output';
import { SNAPSHOT_MAX_CHARS, truncateSnapshot } from '../utils/snapshot-text';

const outputModeEnum = z.enum(['inline', 'file']);

export const getElementsToolDefinition: ToolDefinition = {
  name: 'get_elements',
  description: `Mobile and Electron sessions; on web use snapshot with selectors:true. Accessibility tree of the current page or screen with an eN ref and a ready-to-use selector on each actionable line. Use the selectors when writing test code; use the snapshot tool to act (its refs). inViewportOnly: false covers the whole page up to ${SNAPSHOT_MAX_CHARS} chars; longer pages are cut at the end. Pass outputMode: "file" to write large element lists to a temp file and return its path + summary.`,
  annotations: { title: 'Get Elements With Selectors', readOnlyHint: true, idempotentHint: true },
  inputSchema: {
    inViewportOnly: coerceBoolean.optional().default(false).describe('Only include elements visible in the current viewport (default: false).'),
    outputMode: outputModeEnum.optional().describe('Return elements inline (default, or WDIO_MCP_OUTPUT_MODE) or write to a temp file and return its path + summary'),
    outputDir: z.string().min(1).optional().describe('Directory for outputMode: "file" (defaults to WDIO_MCP_OUTPUT_DIR or OS temp dir; creates a private 0700 wdio-mcp-outputs-* subdirectory when pointing at a shared directory)'),
  },
};

export function createGetElementsTool(defaultOutputMode?: OutputMode): ToolCallback {
  return async ({
    inViewportOnly = false,
    outputMode,
    outputDir,
  }: {
    inViewportOnly?: boolean;
    outputMode?: OutputMode;
    outputDir?: string;
  }) => {
    try {
      const effectiveOutputMode = resolveOutputMode(outputMode, defaultOutputMode);
      const browser = getBrowser();
      const { text } = await getSnapshot(browser, { inViewportOnly });
      if (effectiveOutputMode === 'file') {
        const { filePath, bytes, lines, usedPrivateSubdir } = writeSessionOutputFile({
          kind: 'elements',
          content: text,
          ext: 'txt',
          outputDir,
        });
        const { root, refCount } = summarizeSnapshot(text);
        const subdirNote = usedPrivateSubdir ? '; written to private 0700 subdirectory because outputDir is shared' : '';
        return {
          content: [{
            type: 'text' as const,
            text: `Elements written to ${filePath} (root: ${root}, ${refCount} refs, ${lines} lines, ${bytes} bytes${subdirNote})`,
          }],
        };
      }
      return { content: [{ type: 'text' as const, text: truncateSnapshot(text) }] };
    } catch (e) {
      return errorResult(e, 'Error getting elements');
    }
  };
}

export const getElementsTool: ToolCallback = createGetElementsTool();
