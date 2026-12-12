import { describe, expect, it } from 'vitest';
import { clientLine, discoverClientInfo, initializeClientInfo } from '../../src/utils/client-info';

describe('clientLine', () => {
  it('names the client and its version', () => {
    expect(clientLine({ name: 'claude-code', version: '2.1.300' })).toBe('MCP client: claude-code 2.1.300');
  });

  it('says unknown when the client sent no usable name', () => {
    expect(clientLine(undefined)).toBe('MCP client: unknown');
    expect(clientLine({ name: 42, version: '1.0' })).toBe('MCP client: unknown 1.0');
  });

  it('drops line and paragraph separators, which some log viewers break on', () => {
    const ls = String.fromCodePoint(0x2028);
    const ps = String.fromCodePoint(0x2029);
    expect(clientLine({ name: `a${ls}[ERROR] fake${ps}b`, version: `1${ls}${ps}` })).toBe('MCP client: a[ERROR] fakeb 1');
  });

  it('keeps one line: control characters dropped, length capped', () => {
    expect(clientLine({ name: 'evil\n[ERROR] fake\u001b[31m', version: '1' })).toBe('MCP client: evil[ERROR] fake[31m 1');
    expect(clientLine({ name: 'x'.repeat(500) }).length).toBe('MCP client: '.length + 100);
  });
});

describe('initializeClientInfo', () => {
  it('reads clientInfo from an initialize request only', () => {
    expect(initializeClientInfo({ method: 'initialize', params: { clientInfo: { name: 'cursor' } } })).toEqual({ name: 'cursor' });
    expect(initializeClientInfo({ method: 'tools/list' })).toBeUndefined();
    expect(initializeClientInfo(undefined)).toBeUndefined();
  });

  it('still reports an initialize request without clientInfo', () => {
    expect(clientLine(initializeClientInfo({ method: 'initialize', params: {} }))).toBe('MCP client: unknown');
  });
});

describe('discoverClientInfo', () => {
  it('reads clientInfo from the envelope of a server/discover request', () => {
    expect(discoverClientInfo({ method: 'server/discover', params: { _meta: { 'io.modelcontextprotocol/clientInfo': { name: 'claude-code' } } } })).toEqual({ name: 'claude-code' });
    expect(discoverClientInfo({ method: 'tools/list', params: { _meta: { 'io.modelcontextprotocol/clientInfo': { name: 'x' } } } })).toBeUndefined();
  });
});
