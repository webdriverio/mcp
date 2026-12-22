// tests/recording/redact-params.test.ts
import { beforeEach, describe, expect, it } from 'vitest';
import type { ToolCallback } from '@modelcontextprotocol/sdk/server/mcp';
import { getState } from '../../src/session/state';
import { redactParams } from '../../src/recording/redact-params';
import { getSessionHistory, withRecording } from '../../src/recording/step-recorder';
import { withTrace } from '../../src/trace/recorder';
import { createTraceSession, getTraceSession } from '../../src/trace/state';

const SID = 'redact-1';
const ENV = 'WDIO_MCP_TEST_SECRET';
const SECRET = 'hunter2-s3cret';
const extra = {} as Parameters<ToolCallback>[1];
type AnyToolFn = (params: Record<string, unknown>, extra: unknown) => Promise<unknown>;
const call = (tool: unknown, args: Record<string, unknown>) => (tool as AnyToolFn)(args, extra);
const rejectsBoth = async () => ({ isError: true, content: [{ type: 'text', text: 'Pass exactly one of value or fromEnv.' }] });

beforeEach(() => {
  const state = getState();
  state.browsers.clear();
  state.sessionMetadata.clear();
  state.sessionHistory.clear();
  state.currentSession = SID;
  state.sessionMetadata.set(SID, { type: 'browser', capabilities: {}, isAttached: false, trace: true });
  state.sessionHistory.set(SID, { sessionId: SID, type: 'browser', startedAt: '2026-01-01T00:00:00.000Z', capabilities: {}, steps: [] });
  createTraceSession(SID, 'chromium', { width: 1280, height: 720 }, 'test');
});

describe('redactParams', () => {
  it('drops value when fromEnv is given', () => {
    expect(redactParams({ selector: '#a', value: SECRET, fromEnv: ENV })).toEqual({ selector: '#a', fromEnv: ENV });
  });

  it('keeps value without fromEnv', () => {
    expect(redactParams({ selector: '#a', value: 'x' })).toEqual({ selector: '#a', value: 'x' });
  });

  it('drops value of fromEnv steps in perform_actions only', () => {
    const params = { actions: [{ action: 'fill', selector: 'e1', value: SECRET, fromEnv: ENV }, { action: 'press', value: 'Enter' }] };
    expect(redactParams(params)).toEqual({ actions: [{ action: 'fill', selector: 'e1', fromEnv: ENV }, { action: 'press', value: 'Enter' }] });
  });
});

describe('a set_value call with both value and fromEnv', () => {
  it('leaves the value out of the step history', async () => {
    const tool = withRecording('set_value', rejectsBoth as unknown as ToolCallback);
    await call(tool, { selector: '#a', value: SECRET, fromEnv: ENV });
    const steps = getSessionHistory().get(SID)?.steps ?? [];
    expect(steps).toHaveLength(1);
    expect(JSON.stringify(steps)).not.toContain(SECRET);
  });

  it('leaves the value out of the trace', async () => {
    const tool = withTrace('set_value', rejectsBoth as unknown as ToolCallback);
    await call(tool, { selector: '#a', value: SECRET, fromEnv: ENV });
    const events = getTraceSession(SID)?.events ?? [];
    expect(events.length).toBeGreaterThan(0);
    expect(JSON.stringify(events)).not.toContain(SECRET);
  });
});
