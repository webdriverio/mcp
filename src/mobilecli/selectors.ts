import { DOMParser, type Document, type Element } from '@xmldom/xmldom';
import xpath from 'xpath';

// Workaround for webdriverio/webdriverio#16664: the driver locates only by accessibility id, id and class name, so these strategies are resolved against the page source; delete once the driver supports them.
const PAGE_SOURCE_STRATEGIES = ['-android uiautomator', 'xpath'];

export interface MobilecliNodeRef {
  type: string;
  index: number;
}

const UI_SELECTOR_START = /^\s*new UiSelector\(\)/;
const UI_SELECTOR_CALL = /\s*\.(\w+)\(\s*("(?:[^"\\]|\\.)*"|[^()"]*?)\s*\)/y;
const UI_SELECTOR_INSTANCE = /^\d+$/;
const BOOLEAN_METHODS = ['clickable', 'enabled', 'checked', 'selected'];

const STRING_PREDICATES: Record<string, (value: string) => string> = {
  text: (value) => `@text=${xpathString(value)}`,
  textContains: (value) => `contains(@text,${xpathString(value)})`,
  textStartsWith: (value) => `starts-with(@text,${xpathString(value)})`,
  description: (value) => `@content-desc=${xpathString(value)}`,
  descriptionContains: (value) => `contains(@content-desc,${xpathString(value)})`,
  resourceId: (value) => `@resource-id=${xpathString(value)}`,
  className: (value) => `@class=${xpathString(value)}`,
};

const SUPPORTED_METHODS = [...Object.keys(STRING_PREDICATES), ...BOOLEAN_METHODS, 'instance'];

export function isPageSourceStrategy (using: string): boolean {
  return PAGE_SOURCE_STRATEGIES.includes(using);
}

function xpathString (value: string): string {
  if (!value.includes('"')) return `"${value}"`;
  if (!value.includes("'")) return `'${value}'`;
  return `concat(${value.split('"').map((part) => `"${part}"`).join(', \'"\', ')})`;
}

function uiSelectorPredicate (method: string, argument: string): string {
  if (Object.hasOwn(STRING_PREDICATES, method) && argument.startsWith('"')) {
    return STRING_PREDICATES[method](argument.slice(1, -1).replace(/\\"/g, '"'));
  }
  if (BOOLEAN_METHODS.includes(method) && (argument === 'true' || argument === 'false')) {
    const predicate = `@${method}="true"`;
    return argument === 'true' ? predicate : `not(${predicate})`;
  }
  throw new Error(`UiSelector.${method}(${argument}) is not supported. Supported: ${SUPPORTED_METHODS.join(', ')}`);
}

function uiSelectorToXPath (selector: string): string {
  const start = UI_SELECTOR_START.exec(selector);
  if (!start) throw new Error(`Not a UiSelector chain that starts with "new UiSelector()": ${selector}`);

  const chain = selector.slice(start[0].length).trimEnd();
  const predicates: string[] = [];
  let instance: number | undefined;
  for (let position = 0; position < chain.length;) {
    UI_SELECTOR_CALL.lastIndex = position;
    const call = UI_SELECTOR_CALL.exec(chain);
    if (!call) throw new Error(`Cannot parse the UiSelector ${selector} at "${chain.slice(position)}"`);
    position = UI_SELECTOR_CALL.lastIndex;

    const [, method, argument] = call;
    if (method === 'instance') {
      if (!UI_SELECTOR_INSTANCE.test(argument)) throw new Error(`UiSelector.instance(${argument}) needs a whole number`);
      instance = Number(argument);
    } else {
      predicates.push(uiSelectorPredicate(method, argument));
    }
  }

  const nodes = `//*[parent::*]${predicates.length ? `[${predicates.join(' and ')}]` : ''}`;
  return instance === undefined ? nodes : `(${nodes})[${instance + 1}]`;
}

function toXPath (using: string, value: string): string {
  if (using === 'xpath') return value;
  if (using === '-android uiautomator') return uiSelectorToXPath(value);
  throw new Error(`The strategy "${using}" is not resolved from the page source`);
}

function parseXml (pageXml: string): Document {
  return new DOMParser({
    onError: (level, message) => {
      if (level !== 'warning') throw new Error(`Invalid page source XML: ${message}`);
    },
  }).parseFromString(pageXml, 'text/xml');
}

function evaluate (expression: string, document: Document): Element[] {
  let selected: unknown;
  try {
    selected = xpath.select(expression, document as unknown as Node);
  } catch (error) {
    throw new Error(`Invalid xpath "${expression}": ${(error as Error).message}`);
  }
  if (!Array.isArray(selected)) throw new Error(`The xpath "${expression}" selects no nodes`);
  return selected as Element[];
}

/**
 * The elements a page-source selector matches, as the driver addresses them:
 * the tag (the driver's `class name`) and the position among elements of
 * that tag in document order.
 */
export function findMobilecliNodes (using: string, value: string, pageXml: string): MobilecliNodeRef[] {
  const expression = toXPath(using, value);
  const document = parseXml(pageXml);
  const root = document.documentElement;

  const counts = new Map<string, number>();
  const refs = new Map<Element, MobilecliNodeRef>();
  for (const element of Array.from(document.getElementsByTagName('*'))) {
    if (element === root) continue;
    const type = element.getAttribute('class') ?? element.nodeName;
    const index = counts.get(type) ?? 0;
    counts.set(type, index + 1);
    refs.set(element, { type, index });
  }

  return evaluate(expression, document)
    .filter((element) => element !== root)
    .map((element) => {
      const ref = refs.get(element);
      if (!ref) throw new Error(`The xpath "${expression}" selects a node that is not an element`);
      return ref;
    });
}
