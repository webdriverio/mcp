// @vitest-environment node
import { execFile } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { discoverClientInfo, initializeClientInfo } from '../../src/utils/client-info';
import { ROOT, SERVER, TSX } from './harness';

const PROXY = join(ROOT, 'tests', 'e2e', 'mcp-frame-log.ts');
const CODEX_AUTH = join(homedir(), '.codex', 'auth.json');
const CLIENT_TIMEOUT_MS = 170_000;
const CASE_TIMEOUT_MS = 180_000;
const PROMPT = 'Call the get_cookies tool of the wdio MCP server once and report its output. Do not call other tools.';
const ALL_TOOLS_ENV = { WDIO_MCP_TOOLS: 'all' };
const GATED_PROMPT = 'Call the enable_tools tool of the wdio MCP server with groups ["cookies"], then call get_cookies once and report its output. Do not call other tools.';

const requested = new Set((process.env.WDIO_MCP_E2E_CLIENTS ?? '').split(',').map((name) => name.trim()).filter(Boolean));
const codexAuthAvailable = existsSync(CODEX_AUTH);

type Frame = {
  direction: 'c2s' | 's2c';
  message: { id?: unknown; method?: string; params?: { name?: string }; result?: { tools?: { name: string }[] } };
};

const tempDirs: string[] = [];
function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'wdio-mcp-e2e-'));
  tempDirs.push(dir);
  return dir;
}

function readFrames(logPath: string): Frame[] {
  if (!existsSync(logPath)) return [];
  return readFileSync(logPath, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line));
}

function requestIds(frames: Frame[], method: string): Set<unknown> {
  return new Set(frames.filter((frame) => frame.direction === 'c2s' && frame.message?.method === method).map((frame) => frame.message.id));
}

function listedNames(frames: Frame[]): string[] {
  const ids = requestIds(frames, 'tools/list');
  const response = frames.find((frame) => frame.direction === 's2c' && ids.has(frame.message?.id));
  return (response?.message.result?.tools ?? []).map((tool) => tool.name);
}

function assertClientInfo(frames: Frame[], clientName: string) {
  const clientInfo = frames
    .filter((frame) => frame.direction === 'c2s')
    .map((frame) => initializeClientInfo(frame.message) ?? discoverClientInfo(frame.message))
    .find((info) => info !== undefined) as { name?: string } | undefined;
  expect(clientInfo?.name).toBe(clientName);
}

function assertListsAndCallsGetCookies(frames: Frame[], clientName: string, output: string) {
  assertClientInfo(frames, clientName);
  const names = listedNames(frames);
  expect(names).toContain('get_cookies');
  expect(names).not.toContain('enable_tools');
  const called = frames.filter((frame) => frame.direction === 'c2s' && frame.message?.method === 'tools/call').map((frame) => frame.message.params?.name);
  expect(called, `tools/call names: ${JSON.stringify(called)}\nclient output: ${output.slice(-800)}`).toContain('get_cookies');
}

function proxyCommand(logPath: string, extraEnv: Record<string, string> = {}, serverArgs: string[] = []) {
  return { command: TSX, args: [PROXY, '--', TSX, SERVER, ...serverArgs], env: { MCP_FRAME_LOG: logPath, ...extraEnv } };
}

type CliResult = { stdout: string; stderr: string; exitCode: number | string | null };

function runCli(command: string, args: string[], options: { cwd: string; env: NodeJS.ProcessEnv }) {
  return new Promise<CliResult>((resolve) => {
    const child = execFile(command, args, { ...options, timeout: CLIENT_TIMEOUT_MS, maxBuffer: 16 * 1024 * 1024 }, (error, stdout, stderr) => {
      resolve({ stdout, stderr: stderr || error?.message || '', exitCode: error ? (error.code ?? null) : 0 });
    });
    child.stdin?.end();
  });
}

function expectCliExitedCleanly(result: CliResult) {
  expect(result.exitCode, `${result.stderr.slice(-500)}\n${result.stdout.slice(-500)}`).toBe(0);
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe.skipIf(requested.size === 0)('real MCP clients through the frame-log proxy', () => {
  it.skipIf(!requested.has('claude'))('claude-code calls get_cookies', async () => {
    const dir = tempDir();
    const logPath = join(dir, 'frames.ndjson');
    const mcpConfig = join(dir, 'mcp.json');
    writeFileSync(mcpConfig, JSON.stringify({ mcpServers: { wdio: proxyCommand(logPath, ALL_TOOLS_ENV) } }));

    const result = await runCli('claude', ['-p', PROMPT, '--mcp-config', mcpConfig, '--strict-mcp-config', '--allowedTools', 'mcp__wdio__get_cookies'], { cwd: dir, env: process.env });

    expectCliExitedCleanly(result);
    const frames = readFrames(logPath);
    expect(frames.length, String(result.stderr).slice(-500)).toBeGreaterThan(0);
    assertListsAndCallsGetCookies(frames, 'claude-code', result.stdout);
  }, CASE_TIMEOUT_MS);

  describe.skipIf(!requested.has('codex') || !codexAuthAvailable)('codex', () => {
    function codexArgs(dir: string, logPath: string, prompt: string, serverArgs: string[] = []): string[] {
      const { command, args, env } = proxyCommand(logPath, {}, serverArgs);
      const inlineEnv = Object.entries(env).map(([key, value]) => `${key}=${JSON.stringify(value)}`).join(', ');
      return ['-y', '@openai/codex', 'exec', '--skip-git-repo-check', '--dangerously-bypass-approvals-and-sandbox', '--cd', dir,
        '-c', `mcp_servers.wdio.command=${JSON.stringify(command)}`,
        '-c', `mcp_servers.wdio.args=${JSON.stringify(args)}`,
        '-c', `mcp_servers.wdio.env={${inlineEnv}}`,
        prompt];
    }

    it('codex-mcp-client calls get_cookies', async () => {
      const dir = tempDir();
      const logPath = join(dir, 'frames.ndjson');
      const result = await runCli('npx', codexArgs(dir, logPath, PROMPT, ['--all-tools']), { cwd: dir, env: process.env });

      expectCliExitedCleanly(result);
      const frames = readFrames(logPath);
      expect(frames.length, String(result.stderr).slice(-500)).toBeGreaterThan(0);
      assertListsAndCallsGetCookies(frames, 'codex-mcp-client', result.stdout);
    }, CASE_TIMEOUT_MS);

    it('codex-gated: enable_tools is not followed by a re-list', async () => {
      const dir = tempDir();
      const logPath = join(dir, 'frames.ndjson');
      const result = await runCli('npx', codexArgs(dir, logPath, GATED_PROMPT), { cwd: dir, env: process.env });

      expectCliExitedCleanly(result);
      const frames = readFrames(logPath);
      expect(frames.length, String(result.stderr).slice(-500)).toBeGreaterThan(0);
      assertClientInfo(frames, 'codex-mcp-client');
      const enableIndex = frames.findIndex((frame) => frame.direction === 'c2s' && frame.message?.method === 'tools/call' && frame.message.params?.name === 'enable_tools');
      expect(enableIndex, 'no tools/call enable_tools in frame log').toBeGreaterThanOrEqual(0);
      const relistAfter = frames.slice(enableIndex + 1).some((frame) => frame.direction === 'c2s' && frame.message?.method === 'tools/list');
      expect(relistAfter, 'Codex re-fetched tools/list after enable_tools; the research assumption is wrong').toBe(false);
    }, CASE_TIMEOUT_MS);
  });
});
