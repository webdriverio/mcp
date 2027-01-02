import { describe, expect, it } from 'vitest';
import { mobilecliToAndroidXml } from '../../src/mobilecli/page-source';

const button = (label: string, y: number) => ({
  type: 'android.widget.Button',
  label,
  clickable: true,
  rect: { x: 40, y, width: 1000, height: 120 },
});

const dump = JSON.stringify({
  elements: [{
    type: 'android.widget.FrameLayout',
    rect: { x: 0, y: 0, width: 1080, height: 2400 },
    children: [
      { type: 'android.widget.TextView', text: 'Tom & "Jerry" <3', rect: { x: 40, y: 0, width: 1000, height: 100 }, enabled: false },
      button('Home', 200),
      button('Login', 400),
      button('Forms', 600),
      button('Swipe', 800),
    ],
  }],
});

describe('mobilecliToAndroidXml', () => {
  it('emits the clickable buttons with their content-desc and flags', () => {
    const xml = mobilecliToAndroidXml(dump);

    expect(xml).toContain('<android.widget.Button class="android.widget.Button" content-desc="Login" bounds="[40,400][1040,520]" displayed="true" enabled="true" clickable="true"/>');
  });

  it('escapes attribute values and keeps the flags', () => {
    const xml = mobilecliToAndroidXml(dump);

    expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?><hierarchy rotation="0">')).toBe(true);
    expect(xml).toContain('text="Tom &amp; &quot;Jerry&quot; &lt;3"');
    expect(xml).toContain('content-desc="Home"');
    expect(xml).toContain('bounds="[40,200][1040,320]"');
    expect(xml).toContain('enabled="false"');
    expect(xml).toContain('displayed="true"');
  });

  it('sanitizes a type that is not a valid XML name and keeps it in class', () => {
    const xml = mobilecliToAndroidXml(JSON.stringify([{
      type: 'androidx.appcompat.app.ActionBar$Tab',
      text: 'Home',
      rect: { x: 0, y: 0, width: 1, height: 1 },
      children: [{ type: '', label: 'Blank', rect: { x: 0, y: 0, width: 1, height: 1 } }],
    }]));

    expect(xml).toContain('<androidx.appcompat.app.ActionBar_Tab class="androidx.appcompat.app.ActionBar$Tab" text="Home" bounds="[0,0][1,1]" displayed="true" enabled="true"><node class="" content-desc="Blank" bounds="[0,0][1,1]" displayed="true" enabled="true"/></androidx.appcompat.app.ActionBar_Tab>');
  });

  it('accepts a bare array of nodes', () => {
    const xml = mobilecliToAndroidXml(JSON.stringify([{ type: 'android.widget.Button', label: 'Home', rect: { x: 0, y: 0, width: 1, height: 1 } }]));

    expect(xml).toContain('<hierarchy rotation="0"><android.widget.Button');
  });
});
