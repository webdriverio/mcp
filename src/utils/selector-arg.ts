export interface SelectorArg {
  selector: string;
}

/** Matches only plain objects of the exact shape `{ selector: string }` */
export function isSelectorArg(arg: unknown): arg is SelectorArg {
  if (typeof arg !== 'object' || arg === null || Array.isArray(arg)) {
    return false;
  }
  const proto = Object.getPrototypeOf(arg);
  if (proto !== Object.prototype && proto !== null) {
    return false;
  }
  const keys = Object.keys(arg);
  return keys.length === 1 && keys[0] === 'selector' && typeof (arg as Record<string, unknown>).selector === 'string';
}
