import { describe, expect, it } from 'vitest';
import { findMobilecliNodes } from '../../src/mobilecli/selectors';

const pageXml = [
  '<?xml version="1.0" encoding="UTF-8"?><hierarchy rotation="0">',
  '<android.widget.FrameLayout class="android.widget.FrameLayout" bounds="[0,0][1080,2400]" displayed="true" enabled="true">',
  '<android.widget.TextView class="android.widget.TextView" text="Tom &amp; &quot;Jerry&quot;" bounds="[40,0][1040,100]" displayed="true" enabled="true"/>',
  '<android.widget.Button class="android.widget.Button" content-desc="Home" resource-id="app:id/home" bounds="[40,200][1040,320]" displayed="true" enabled="true" clickable="true"/>',
  '<android.widget.Button class="android.widget.Button" content-desc="Login" bounds="[40,400][1040,520]" displayed="true" enabled="true" clickable="true"/>',
  '<android.widget.TextView class="android.widget.TextView" text="webdriver.io is awesome" bounds="[40,600][1040,700]" displayed="true" enabled="true"/>',
  '<android.widget.Button class="android.widget.Button" text="Save" bounds="[40,800][1040,920]" displayed="true" enabled="false"/>',
  '</android.widget.FrameLayout></hierarchy>',
].join('');

const UIAUTOMATOR = '-android uiautomator';

const tabsXml = [
  '<?xml version="1.0" encoding="UTF-8"?><hierarchy rotation="0">',
  '<androidx.appcompat.app.ActionBar_Tab class="androidx.appcompat.app.ActionBar$Tab" text="Home" bounds="[0,0][100,100]" displayed="true" enabled="true" clickable="true"/>',
  '<node class="" content-desc="Blank" bounds="[0,100][100,200]" displayed="true" enabled="true"/>',
  '<androidx.appcompat.app.ActionBar_Tab class="androidx.appcompat.app.ActionBar$Tab" text="Feed" bounds="[100,0][200,100]" displayed="true" enabled="true" clickable="true"/>',
  '<android.widget.Button class="android.widget.Button" text="Home" bounds="[0,200][100,300]" displayed="true" enabled="true"/>',
  '<node class="" content-desc="Other" bounds="[0,300][100,400]" displayed="true" enabled="true"/>',
  '</hierarchy>',
].join('');

describe('findMobilecliNodes', () => {
  it('counts the index per class attribute when the tag is sanitized', () => {
    expect(findMobilecliNodes(UIAUTOMATOR, 'new UiSelector().className("androidx.appcompat.app.ActionBar$Tab").instance(1)', tabsXml)).toEqual([
      { type: 'androidx.appcompat.app.ActionBar$Tab', index: 1 },
    ]);
    expect(findMobilecliNodes(UIAUTOMATOR, 'new UiSelector().text("Home")', tabsXml)).toEqual([
      { type: 'androidx.appcompat.app.ActionBar$Tab', index: 0 },
      { type: 'android.widget.Button', index: 0 },
    ]);
  });

  it('matches an empty class and counts its index', () => {
    expect(findMobilecliNodes(UIAUTOMATOR, 'new UiSelector().className("")', tabsXml)).toEqual([
      { type: '', index: 0 },
      { type: '', index: 1 },
    ]);
    expect(findMobilecliNodes(UIAUTOMATOR, 'new UiSelector().className("").instance(1)', tabsXml)).toEqual([
      { type: '', index: 1 },
    ]);
  });

  it('matches a UiSelector text by its exact text', () => {
    expect(findMobilecliNodes(UIAUTOMATOR, 'new UiSelector().text("Save")', pageXml)).toEqual([
      { type: 'android.widget.Button', index: 2 },
    ]);
  });

  it('matches a UiSelector description and resourceId', () => {
    expect(findMobilecliNodes(UIAUTOMATOR, 'new UiSelector().description("Login")', pageXml)).toEqual([
      { type: 'android.widget.Button', index: 1 },
    ]);
    expect(findMobilecliNodes(UIAUTOMATOR, 'new UiSelector().resourceId("app:id/home")', pageXml)).toEqual([
      { type: 'android.widget.Button', index: 0 },
    ]);
  });

  it('matches textContains and quotes a value that holds double quotes', () => {
    expect(findMobilecliNodes(UIAUTOMATOR, 'new UiSelector().textContains("awesome")', pageXml)).toEqual([
      { type: 'android.widget.TextView', index: 1 },
    ]);
    expect(findMobilecliNodes(UIAUTOMATOR, 'new UiSelector().text("Tom & \\"Jerry\\"")', pageXml)).toEqual([
      { type: 'android.widget.TextView', index: 0 },
    ]);
  });

  it('keeps the instance among the matches of the chain', () => {
    expect(findMobilecliNodes(UIAUTOMATOR, 'new UiSelector().className("android.widget.Button").instance(2)', pageXml)).toEqual([
      { type: 'android.widget.Button', index: 2 },
    ]);
  });

  it('matches clickable and enabled booleans', () => {
    expect(findMobilecliNodes(UIAUTOMATOR, 'new UiSelector().clickable(true)', pageXml)).toEqual([
      { type: 'android.widget.Button', index: 0 },
      { type: 'android.widget.Button', index: 1 },
    ]);
    expect(findMobilecliNodes(UIAUTOMATOR, 'new UiSelector().className("android.widget.Button").enabled(false)', pageXml)).toEqual([
      { type: 'android.widget.Button', index: 2 },
    ]);
  });

  it('evaluates an xpath and counts positions per tag, without the root', () => {
    expect(findMobilecliNodes('xpath', '//android.widget.TextView[@text="webdriver.io is awesome"]', pageXml)).toEqual([
      { type: 'android.widget.TextView', index: 1 },
    ]);
    expect(findMobilecliNodes('xpath', '//*', pageXml)).toHaveLength(6);
  });

  it('returns nothing when no element matches', () => {
    expect(findMobilecliNodes(UIAUTOMATOR, 'new UiSelector().text("Missing")', pageXml)).toEqual([]);
  });

  it('throws on a UiSelector method it does not translate', () => {
    expect(() => findMobilecliNodes(UIAUTOMATOR, 'new UiSelector().textMatches("Log.*")', pageXml))
      .toThrow('UiSelector.textMatches("Log.*") is not supported');
  });

  it('throws on a string that is not a UiSelector chain', () => {
    expect(() => findMobilecliNodes(UIAUTOMATOR, 'text("Login")', pageXml)).toThrow('starts with "new UiSelector()"');
  });

  it('throws on an invalid xpath', () => {
    expect(() => findMobilecliNodes('xpath', '//Button[', pageXml)).toThrow('Invalid xpath');
  });

  it('throws on an xpath that selects something other than elements', () => {
    expect(() => findMobilecliNodes('xpath', '//*/@text', pageXml)).toThrow('is not an element');
  });

  it('throws on malformed page source', () => {
    expect(() => findMobilecliNodes('xpath', '//*', '<hierarchy><node></hierarchy>')).toThrow('Invalid page source XML');
  });

  it('throws on a strategy the page source does not resolve', () => {
    expect(() => findMobilecliNodes('id', 'login', pageXml)).toThrow('is not resolved from the page source');
  });
});
