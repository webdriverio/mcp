import { beforeEach, describe, expect, it, vi } from 'vitest';
import { existsSync, readdirSync, rmSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { CACHE_FILE, EXCERPT_CHAR_CAP, FULL_DOCS_MARKER } from '../../src/utils/docs-index';
import { formatQueryDocsText, queryDocsTool, queryDocsToolDefinition } from '../../src/tools/query-docs.tool';
import { DOCS_FIXTURE as FIXTURE, useDocsCacheDir } from '../helpers/docs-fixture';

type ToolFn = (args: Record<string, unknown>) => Promise<{ content: { type: string; text: string }[]; isError?: boolean }>;
const callTool = queryDocsTool as unknown as ToolFn;

const { dir } = useDocsCacheDir('wdio-docs-');

const BIG_FIXTURE = `${FIXTURE}\n${Array.from({ length: 120 }, (_, i) => `zzfiller line ${i} padding the page body`).join('\n')}\n`;

function stubFetchOk(corpus = FIXTURE) {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
    ok: true,
    status: 200,
    headers: new Headers({ etag: '"test-etag"' }),
    text: async () => corpus,
  }));
}

const FALLBACK_CACHE = join(homedir(), '.wdio-mcp', CACHE_FILE);

const hitCount = (text: string) => text.match(/^ {2}- title: /gm)?.length ?? 0;
const hitFields = (text: string, field: string) => [...text.matchAll(new RegExp(`^    ${field}: (.*)$`, 'gm'))].map((m) => m[1]);

beforeEach(() => { stubFetchOk(); });

describe('query_docs tool', () => {
  it('exposes a tool definition', () => {
    expect(queryDocsToolDefinition.name).toBeTruthy();
    expect(queryDocsToolDefinition.inputSchema).toBeTruthy();
  });

  it('tells the agent to search again under another name before claiming a feature is missing', () => {
    expect(queryDocsToolDefinition.description).toContain('Before saying WebdriverIO lacks a feature');
    expect(queryDocsToolDefinition.description).toContain('try another name before concluding it doesn\'t exist');
  });

  it('returns matching docs on the happy path', async () => {
    const result = await callTool({ query: 'waitUntil' });
    expect(result.isError).toBeFalsy();
    expect(result.content[0].text).toContain('waitUntil');
  });

  it('caps the excerpt but returns the whole chunk for fullPage', async () => {
    stubFetchOk(BIG_FIXTURE);
    const excerpt = await callTool({ query: 'zzfiller' });
    const full = await callTool({ query: 'zzfiller', fullPage: true });
    expect(full.isError).toBeFalsy();
    expect(excerpt.content[0].text.length).toBeLessThan(EXCERPT_CHAR_CAP * 2);
    expect(full.content[0].text.length).toBeGreaterThan(excerpt.content[0].text.length);
  });

  it('returns a distinct full body per hit when two pages share a title', async () => {
    const duplicateTitles = [
      '# Docs',
      '',
      '- [waitUntil](/docs/api/browser/waitUntil.md)',
      '',
      FULL_DOCS_MARKER,
      '',
      '# waitUntil',
      '',
      'Body A about waitUntil.',
      '',
      '# waitUntil',
      '',
      'Body B about waitUntil.',
      '',
    ].join('\n');
    stubFetchOk(duplicateTitles);
    const result = await callTool({ query: 'waitUntil', fullPage: true });
    expect(result.isError).toBeFalsy();
    expect(result.content[0].text).toContain('Body A about waitUntil.');
    expect(result.content[0].text).toContain('Body B about waitUntil.');
    expect(hitCount(result.content[0].text)).toBe(2);
  });

  it("collapses a page's sibling chunks into one fullPage record", async () => {
    const splitPage = [
      '# Docs',
      '',
      '- [waitUntil](/docs/api/browser/waitUntil.md)',
      '',
      FULL_DOCS_MARKER,
      '',
      '# waitUntil',
      '',
      ...Array.from({ length: 210 }, (_, i) => `zzsplit filler line ${i}`),
      '',
      '## Second Section',
      '',
      'zzsplit tail paragraph.',
      '',
    ].join('\n');
    stubFetchOk(splitPage);
    const excerpted = (await callTool({ query: 'zzsplit' })).content[0].text;
    const full = (await callTool({ query: 'zzsplit', fullPage: true })).content[0].text;
    expect(hitCount(excerpted)).toBeGreaterThan(1);
    expect(hitCount(full)).toBe(1);
    expect(full).toContain('zzsplit filler line 0');
    expect(full).toContain('zzsplit tail paragraph.');
  });

  it('does not let one split page starve the others under a fullPage limit', async () => {
    const saturatedPage = [
      '# Docs',
      '',
      '- [zzalpha](/docs/zzalpha.md)',
      '- [zzbeta](/docs/zzbeta.md)',
      '- [zzgamma](/docs/zzgamma.md)',
      '',
      FULL_DOCS_MARKER,
      '',
      '# zzalpha',
      '',
      ...Array.from({ length: 210 }, (_, i) => `zzterm zzalpha filler ${i}`),
      '',
      '## Section 2',
      '',
      ...Array.from({ length: 210 }, (_, i) => `zzterm zzalpha filler s2 ${i}`),
      '',
      '## Section 3',
      '',
      ...Array.from({ length: 210 }, (_, i) => `zzterm zzalpha filler s3 ${i}`),
      '',
      '## Section 4',
      '',
      'zzterm tail.',
      '',
      '# zzbeta',
      '',
      ...Array.from({ length: 30 }, (_, i) => `zzbeta filler ${i}`),
      '',
      'zzterm once.',
      '',
      '# zzgamma',
      '',
      ...Array.from({ length: 210 }, (_, i) => `zzterm zzgamma filler ${i}`),
      '',
      '## Later',
      '',
      ...Array.from({ length: 210 }, (_, i) => `zzterm zzgamma filler later ${i}`),
      '',
    ].join('\n');
    stubFetchOk(saturatedPage);
    const excerpted = (await callTool({ query: 'zzterm' })).content[0].text;
    const full = (await callTool({ query: 'zzterm', fullPage: true, limit: 2 })).content[0].text;
    expect(hitCount(excerpted)).toBe(5);
    expect(new Set(hitFields(excerpted, 'path')).size).toBeGreaterThan(1);
    expect(hitCount(full)).toBe(2);
    expect(new Set(hitFields(full, 'path')).size).toBe(2);
  });

  it('formats hits as a list, quoting only the values a bare token would misread', () => {
    expect(formatQueryDocsText('a b', [{ title: 'T', trail: ['T', 'x,y'], path: null, score: 1.5, excerpt: 'l1\nl2' }])).toBe(
      'query: a b\nhits[1]:\n  - title: T\n    trail[2]: T,"x,y"\n    path: null\n    score: 1.5\n    excerpt: "l1\\nl2"',
    );
    expect(formatQueryDocsText('q', [])).toBe('query: q\nhits: []');
  });

  it('returns a well-formed response for a query matching nothing', async () => {
    const result = await callTool({ query: 'zzzznotfound' });
    expect(result.isError).toBeFalsy();
    expect(result.content).toHaveLength(1);
    expect(typeof result.content[0].text).toBe('string');
  });

  it('writes the cache file after a successful call', async () => {
    await callTool({ query: 'waitUntil' });
    expect(existsSync(join(dir(), CACHE_FILE))).toBe(true);
  });

  it.skipIf(!existsSync(FALLBACK_CACHE))('falls back to ~/.wdio-mcp when WDIO_MCP_CACHE_DIR is unset', async () => {
    delete process.env.WDIO_MCP_CACHE_DIR;
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    const result = await callTool({ query: 'waitUntil' });
    expect(result.isError).toBeFalsy();
    expect(result.content[0].text).toContain('waitUntil');
  });

  it('returns isError with "No cached copy at" when offline with no cache', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('network down')));
    for (const entry of readdirSync(dir())) {
      rmSync(join(dir(), entry), { recursive: true, force: true });
    }
    const result = await callTool({ query: 'waitUntil' });
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('No cached copy at');
  });
});
