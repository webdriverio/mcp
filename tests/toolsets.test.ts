import { describe, expect, it } from 'vitest';
import { GROUPS, gateTools, groupOf, groupsListedFromStart, toolAppliesTo } from '../src/toolsets';

describe('toolAppliesTo', () => {
  it('lists general tools everywhere', () => {
    for (const platform of [undefined, 'browser', 'electron', 'ios', 'android'] as const) {
      expect(toolAppliesTo('start_session', platform)).toBe(true);
      expect(toolAppliesTo('execute_script', platform)).toBe(true);
    }
  });

  it('lists mobile tools only for mobile sessions', () => {
    expect(toolAppliesTo('tap_element', undefined)).toBe(false);
    expect(toolAppliesTo('tap_element', 'browser')).toBe(false);
    expect(toolAppliesTo('tap_element', 'ios')).toBe(true);
    expect(toolAppliesTo('get_elements', 'android')).toBe(true);
  });

  it('lists the browser page tools before any session starts', () => {
    expect(toolAppliesTo('snapshot', undefined)).toBe(true);
    expect(toolAppliesTo('perform_actions', undefined)).toBe(true);
    expect(toolAppliesTo('get_elements', undefined)).toBe(false);
  });

  it('lists snapshot and perform_actions for apps too', () => {
    for (const platform of ['ios', 'android'] as const) {
      expect(toolAppliesTo('snapshot', platform)).toBe(true);
      expect(toolAppliesTo('perform_actions', platform)).toBe(true);
    }
    expect(toolAppliesTo('select_option', 'android')).toBe(false);
    expect(toolAppliesTo('press_key', 'ios')).toBe(false);
  });

  it('lists Electron tools only for Electron sessions', () => {
    expect(toolAppliesTo('execute_electron_script', 'browser')).toBe(false);
    expect(toolAppliesTo('execute_electron_script', 'electron')).toBe(true);
  });
});

describe('groupOf', () => {
  it('finds the group of an on-demand tool', () => {
    expect(groupOf('manage_mock')).toBe('mocks');
    expect(groupOf('set_cookie')).toBe('cookies');
    expect(groupOf('upload_app')).toBe('cloud-apps');
    expect(groupOf('click_element')).toBeUndefined();
  });

  it('keeps get_elements on demand', () => {
    expect(groupOf('get_elements')).toBe('elements');
    expect(GROUPS.elements.tools).toEqual(['get_elements']);
  });
});

describe('gateTools', () => {
  it.each([
    [{}, false, true],
    [{ WDIO_MCP_TOOLS: 'gated' }, false, true],
    [{ WDIO_MCP_TOOLS: 'foo' }, false, true],
    [{ WDIO_MCP_TOOLS: 'all' }, false, false],
    [{ WDIO_MCP_TOOLS: 'traces' }, false, true],
    [{ WDIO_MCP_TOOLS: 'traces, ALL' }, false, false],
    [{}, true, false],
  ])('env %o, allTools %s: gated %s', (env, allTools, expected) => {
    expect(gateTools(env, allTools)).toBe(expected);
  });
});

describe('groupsListedFromStart', () => {
  it('reads a comma-separated list of groups, ignoring case and spaces', () => {
    expect(groupsListedFromStart({ WDIO_MCP_TOOLS: 'traces' })).toEqual({ groups: ['traces'], unknown: [] });
    expect(groupsListedFromStart({ WDIO_MCP_TOOLS: ' Traces , mocks,' })).toEqual({ groups: ['traces', 'mocks'], unknown: [] });
  });

  it('lists nothing extra when unset or all', () => {
    expect(groupsListedFromStart({})).toEqual({ groups: [], unknown: [] });
    expect(groupsListedFromStart({ WDIO_MCP_TOOLS: 'all' })).toEqual({ groups: [], unknown: [] });
  });

  it('returns names that are not a group as unknown, inherited object keys included', () => {
    expect(groupsListedFromStart({ WDIO_MCP_TOOLS: 'traces,trace,toString,gated' })).toEqual({ groups: ['traces'], unknown: ['trace', 'tostring', 'gated'] });
  });
});
