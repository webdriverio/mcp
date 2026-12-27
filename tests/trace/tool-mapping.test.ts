import { describe, expect, it } from 'vitest';
import { mapToolToTraceAction, formatActionTitle } from '../../src/trace/tool-mapping';

describe('mapToolToTraceAction', () => {
  it('maps navigate to Page.navigate', () => {
    expect(mapToolToTraceAction('navigate')).toEqual({
      class: 'Page',
      method: 'navigate',
    });
  });

  it('maps click_element to Element.click', () => {
    expect(mapToolToTraceAction('click_element')).toEqual({
      class: 'Element',
      method: 'click',
    });
  });

  it('maps set_value to Element.fill', () => {
    const action = mapToolToTraceAction('set_value');
    expect(action?.class).toBe('Element');
    expect(action?.method).toBe('fill');
  });

  it('maps all expected tools without returning null', () => {
    const mapped = ['navigate', 'click_element', 'set_value', 'scroll', 'tap_element', 'swipe', 'drag_and_drop', 'execute_script', 'execute_electron_script', 'trigger_electron_deeplink', 'mock', 'get_mock_calls', 'manage_mock', 'launch_chrome', 'hide_keyboard', 'rotate_device', 'switch_context', 'press_key', 'select_option', 'set_geolocation', 'perform_actions'];
    for (const tool of mapped) {
      expect(mapToolToTraceAction(tool), `expected ${tool} to be mapped`).not.toBeNull();
    }
  });

  it('maps tap_element with a duration to Element.longPress', () => {
    expect(mapToolToTraceAction('tap_element', { selector: 'e1', duration: 1000 })).toEqual({ class: 'Element', method: 'longPress' });
    expect(mapToolToTraceAction('tap_element', { selector: 'e1' })?.method).toBe('tap');
  });

  it('returns null for unmapped tools', () => {
    expect(mapToolToTraceAction('get_elements')).toBeNull();
    expect(mapToolToTraceAction('get_screenshot')).toBeNull();
    expect(mapToolToTraceAction('unknown_tool')).toBeNull();
  });
});

describe('formatActionTitle', () => {
  it('includes first param in title', () => {
    const action = { class: 'Page', method: 'navigate' };
    expect(formatActionTitle(action, { url: 'https://example.com' })).toBe('Page.navigate("https://example.com")');
  });

  it('truncates long params to 80 chars', () => {
    const action = { class: 'Page', method: 'evaluate' };
    const longScript = 'a'.repeat(100);
    const title = formatActionTitle(action, { script: longScript });
    expect(title.length).toBeLessThan(100);
  });

  it('omits parens content when no params', () => {
    const action = { class: 'Browser', method: 'launch' };
    expect(formatActionTitle(action, {})).toBe('Browser.launch()');
  });

  it('maps the mobile-action tools to Device/Context/Keyboard actions', () => {
    expect(mapToolToTraceAction('hide_keyboard')).toEqual({ class: 'Device', method: 'hideKeyboard' });
    expect(mapToolToTraceAction('rotate_device')).toEqual({ class: 'Device', method: 'rotate' });
    expect(mapToolToTraceAction('switch_context')).toEqual({ class: 'Context', method: 'switch' });
    expect(mapToolToTraceAction('press_key')).toEqual({ class: 'Keyboard', method: 'press' });
    expect(mapToolToTraceAction('select_option')).toEqual({ class: 'Element', method: 'selectOption' });
    expect(mapToolToTraceAction('set_geolocation')).toEqual({ class: 'Device', method: 'setGeolocation' });
    expect(mapToolToTraceAction('perform_actions')).toEqual({ class: 'Page', method: 'performActions' });
  });

  it('summarizes perform_actions steps instead of printing [object Object]', () => {
    const action = { class: 'Page', method: 'performActions' };
    const title = formatActionTitle(action, {
      actions: [
        { action: 'click', selector: '#login' },
        { action: 'fill', selector: '#name', value: 'Ada' },
        { action: 'press', value: 'Enter' },
      ],
    });
    expect(title).toBe('Page.performActions("click #login, fill #name, press Enter")');
  });

  it('extracts a label from mobile selectors', () => {
    expect(formatActionTitle({ class: 'Element', method: 'tap' }, { selector: '~loginButton' })).toBe(
      'Element.tap("loginButton")',
    );
    expect(formatActionTitle({ class: 'Element', method: 'tap' }, { selector: 'android=new UiSelector().text("Login")' })).toBe(
      'Element.tap("Login")',
    );
  });
});
