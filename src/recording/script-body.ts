// src/recording/script-body.ts
const FUNCTION_SYNTAX = /^\s*(async\b|function\b|\([^)]*\)\s*=>|[\w$]+\s*=>)/;

/** a lone function or arrow expression is passed through as it is; anything else is a script body */
function isFunctionExpression(script: string): boolean {
  try {
    new Function(`return (${script})`);
  } catch {
    return false;
  }
  return FUNCTION_SYNTAX.test(script);
}

/** the code browser.execute runs for a script: `await` is only valid inside an async function */
export function scriptBody(script: string): string {
  return !script.startsWith('mobile:') && /\bawait\b/.test(script) && !isFunctionExpression(script)
    ? `return (async () => {\n${script}\n})()`
    : script;
}
