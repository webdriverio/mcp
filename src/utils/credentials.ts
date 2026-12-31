const CLOUD_SECRET_ENV_VARS = ['BROWSERSTACK_ACCESS_KEY', 'SAUCE_ACCESS_KEY', 'TESTMU_ACCESS_KEY', 'TESTINGBOT_KEY', 'TESTINGBOT_SECRET', 'DIGITALAI_ACCESS_KEY'] as const;

export const REDACT_MIN_CHARS = 4;

export function redactCredentials(text: string, env: Record<string, string | undefined>): string {
  return CLOUD_SECRET_ENV_VARS.reduce((out, name) => {
    const value = env[name];
    return value && value.length >= REDACT_MIN_CHARS ? out.split(value).join(`$${name}`) : out;
  }, text);
}

export function localBinaryEnvNote(): string {
  return process.platform === 'win32'
    ? 'Run these in PowerShell (cmd.exe does not expand $env:VAR). Set the variable in that same session first; keys set only in the MCP client\'s env block are not visible there.'
    : 'Export the variable in the shell that runs this; keys set only in the MCP client\'s env block are not visible there.';
}

export function envRef(name: string): string {
  return process.platform === 'win32' ? `$env:${name}` : `$${name}`;
}
