interface MobilecliNode {
  ref?: string;
  type: string;
  label?: string;
  text?: string;
  name?: string;
  value?: string;
  placeholder?: string;
  identifier?: string;
  key?: string;
  package?: string;
  rect: { x: number; y: number; width: number; height: number };
  visible?: boolean;
  enabled?: boolean;
  checkable?: boolean;
  checked?: boolean;
  clickable?: boolean;
  focusable?: boolean;
  focused?: boolean;
  longClickable?: boolean;
  password?: boolean;
  scrollable?: boolean;
  selected?: boolean;
  children?: MobilecliNode[];
}

interface MobilecliDump {
  elements?: MobilecliNode[];
}

const STRING_ATTRIBUTES = {
  text: 'text',
  label: 'content-desc',
  identifier: 'resource-id',
  placeholder: 'hint',
  value: 'value',
  name: 'name',
  key: 'key',
  package: 'package',
  ref: 'ref'
} as const satisfies Partial<Record<keyof MobilecliNode, string>>;

const FLAG_ATTRIBUTES = {
  checkable: 'checkable',
  checked: 'checked',
  clickable: 'clickable',
  focusable: 'focusable',
  focused: 'focused',
  longClickable: 'long-clickable',
  password: 'password',
  scrollable: 'scrollable',
  selected: 'selected'
} as const satisfies Partial<Record<keyof MobilecliNode, string>>;

const XML_ENTITIES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };

function escapeAttribute (value: string) {
  return value.replace(/[&<>"\p{Cc}]/gu, (char) => XML_ENTITIES[char] ?? `&#x${char.charCodeAt(0).toString(16)};`);
}

const INVALID_XML_NAME_CHARS = /[^\p{L}\p{N}_.-]/gu;

/** The raw type stays in `class`, which the driver and selectors match on; the tag only has to be a valid XML name. */
function xmlTagName (type: string): string {
  const name = type.replace(INVALID_XML_NAME_CHARS, '_');
  if (!name) return 'node';
  return /^[\p{L}_]/u.test(name) ? name : `_${name}`;
}

function element (node: MobilecliNode): string {
  const { rect } = node;
  const tag = xmlTagName(node.type);
  const attributes: [string, string][] = [
    ['class', node.type],
    ...Object.entries(STRING_ATTRIBUTES).flatMap(([field, attribute]) => {
      const value = node[field as keyof typeof STRING_ATTRIBUTES];
      return value === undefined ? [] : [[attribute, value] as [string, string]];
    }),
    ['bounds', `[${rect.x},${rect.y}][${rect.x + rect.width},${rect.y + rect.height}]`],
    ['displayed', String(node.visible ?? true)],
    ['enabled', String(node.enabled ?? true)],
    ...Object.entries(FLAG_ATTRIBUTES).flatMap(([field, attribute]) => {
      const value = node[field as keyof typeof FLAG_ATTRIBUTES];
      return value === undefined ? [] : [[attribute, String(value)] as [string, string]];
    })
  ];
  const open = `<${tag}${attributes.map(([name, value]) => ` ${name}="${escapeAttribute(value)}"`).join('')}`;
  const children = node.children ?? [];
  return children.length
    ? `${open}>${children.map(element).join('')}</${tag}>`
    : `${open}/>`;
}

/**
 * Workaround for webdriverio/webdriverio#16664: the driver serves the page source as JSON (`device.dump.ui`). This converts it to the UiAutomator2 XML that `@wdio/snapshot` reads; delete once the driver serves XML.
 */
export function mobilecliToAndroidXml (json: string): string {
  const parsed = JSON.parse(json) as MobilecliDump | MobilecliNode[];
  const nodes = Array.isArray(parsed) ? parsed : parsed.elements ?? [];
  return `<?xml version="1.0" encoding="UTF-8"?><hierarchy rotation="0">${nodes.map(element).join('')}</hierarchy>`;
}
