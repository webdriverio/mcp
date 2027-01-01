import { describe, expect, it } from 'vitest';
import { redactCredentials } from '../../src/utils/credentials';

describe('redactCredentials', () => {
  it('replaces a set cloud secret with its variable reference', () => {
    expect(redactCredentials('--key sekret123 failed', { BROWSERSTACK_ACCESS_KEY: 'sekret123' })).toBe('--key $BROWSERSTACK_ACCESS_KEY failed');
  });

  it('leaves a value under 4 characters alone', () => {
    expect(redactCredentials('key abc', { TESTINGBOT_KEY: 'abc' })).toBe('key abc');
  });

  it('leaves text alone when the variable is unset', () => {
    expect(redactCredentials('no keys here', {})).toBe('no keys here');
  });
});
