import { randomUUID } from 'node:crypto';
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { activeSessionId } from '../session/context';
import { getState } from '../session/state';

export type OutputMode = 'inline' | 'file';

const DEFAULT_OUTPUT_PREFIX = 'wdio-mcp-outputs-';
const sessionOutputFiles = new Map<string, Set<string>>();
let defaultOutputDir: string | null = null;

export function parseOutputMode(value: string | undefined): OutputMode {
  if (value === undefined || value.trim() === '') return 'inline';
  const normalized = value.trim().toLowerCase();
  if (normalized === 'inline' || normalized === 'file') {
    return normalized;
  }
  throw new Error(`Invalid WDIO_MCP_OUTPUT_MODE value "${value}". Accepted values: inline, file.`);
}

export function resolveOutputMode(toolOutputMode?: OutputMode, defaultOutputMode?: OutputMode): OutputMode {
  if (toolOutputMode) return toolOutputMode;
  if (defaultOutputMode) return defaultOutputMode;
  return parseOutputMode(process.env.WDIO_MCP_OUTPUT_MODE);
}

function sanitizeSegment(value: string): string {
  const cleaned = value.replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/^-+|-+$/g, '');
  return cleaned || 'session';
}

function sessionFilePrefix(sessionId: string): string {
  const shortId = sanitizeSegment(sessionId.slice(0, 8));
  const name = getState().sessionMetadata.get(sessionId)?.name;
  return name ? `${sanitizeSegment(name)}-${shortId}` : shortId;
}

function ensureOutputDir(explicitDir?: string): string {
  const configuredDir = explicitDir?.trim() || process.env.WDIO_MCP_OUTPUT_DIR?.trim();
  if (configuredDir) {
    mkdirSync(configuredDir, { recursive: true, mode: 0o700 });
    return configuredDir;
  }
  if (!defaultOutputDir) {
    defaultOutputDir = mkdtempSync(join(tmpdir(), DEFAULT_OUTPUT_PREFIX));
  }
  return defaultOutputDir;
}

export function writeSessionOutputFile(params: {
  kind: string;
  content: string;
  outputDir?: string;
}): { filePath: string; bytes: number; lines: number } {
  const { kind, content, outputDir } = params;
  const sessionId = activeSessionId();
  if (!sessionId || !getState().browsers.has(sessionId)) {
    throw new Error('Cannot write output file: session is already closed or inactive.');
  }

  const dir = ensureOutputDir(outputDir);
  const fileName = `${sessionFilePrefix(sessionId)}-${sanitizeSegment(kind)}-${Date.now()}-${randomUUID().slice(0, 8)}.txt`;
  const filePath = join(dir, fileName);
  writeFileSync(filePath, content, { encoding: 'utf8', mode: 0o600 });

  let files = sessionOutputFiles.get(sessionId);
  if (!files) {
    files = new Set<string>();
    sessionOutputFiles.set(sessionId, files);
  }
  files.add(filePath);

  return {
    filePath,
    bytes: Buffer.byteLength(content, 'utf8'),
    lines: content.length === 0 ? 0 : content.split('\n').length,
  };
}

export function summarizeSnapshot(text: string): { root: string; refCount: number } {
  const firstNonEmpty = text
    .split('\n')
    .map(line => line.trim())
    .find(line => line.length > 0 && !line.startsWith('#'));
  const root = firstNonEmpty
    ? firstNonEmpty.replace(/^-\s*/, '').replace(/\s*\[ref=[^\]]+\].*$/, '').slice(0, 80)
    : 'empty';
  const refs = text.match(/\[ref=e\d+\]/g);
  return { root, refCount: refs ? refs.length : 0 };
}

export function formatFileOutputResult(params: {
  label: string;
  kind: string;
  content: string;
  summaryText?: string;
  outputDir?: string;
}): CallToolResult {
  const { label, kind, content, summaryText = content, outputDir } = params;
  const { filePath, bytes, lines } = writeSessionOutputFile({ kind, content, outputDir });
  const { root, refCount } = summarizeSnapshot(summaryText);
  return {
    content: [{
      type: 'text',
      text: `${label} written to ${filePath} (root: ${root}, ${refCount} refs, ${lines} lines, ${bytes} bytes)`,
    }],
  };
}

function removeEmptyDefaultDir(): void {
  if (!defaultOutputDir) return;
  try {
    if (readdirSync(defaultOutputDir).length === 0) {
      rmdirSync(defaultOutputDir);
      defaultOutputDir = null;
    }
  } catch {
    defaultOutputDir = null;
  }
}

export function cleanupSessionOutputFiles(sessionId: string): void {
  const files = sessionOutputFiles.get(sessionId);
  if (!files) return;
  for (const filePath of files) {
    try {
      rmSync(filePath, { force: true });
    } catch {
      continue;
    }
  }
  sessionOutputFiles.delete(sessionId);
  removeEmptyDefaultDir();
}

export function cleanupAllOutputFiles(): void {
  for (const sessionId of Array.from(sessionOutputFiles.keys())) {
    cleanupSessionOutputFiles(sessionId);
  }
  removeEmptyDefaultDir();
}
