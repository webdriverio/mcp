# src/tools — tool implementation rules
## Tool Pattern

Export a `ToolDefinition` (`src/types/tool.ts`, with `annotations`) and a `ToolCallback`, and `registerTool` them in `src/create-server.ts`.

```typescript
inputSchema: { flag: coerceBoolean.optional() }   // src/utils/zod-helpers.ts, not z.boolean()

// page or app action: @wdio/session reports what changed and records the code
const agent = await agentFor();
return agent ? runAction(agent, 'click', { target: selector }, 'Clicked.') : noSession();

// direct driver call
try {
  const browser = getBrowser();
  // ...
} catch (e) {
  return errorResult(e, 'Error doing x');
}
```

Return failures as `isError` results instead of throwing: `withRecording` has no try, so a thrown error is not recorded as a session step.

`run_code` calls `@wdio/session`'s exec directly as `agent.runAction('exec', { code, $timeout })` (`src/tools/run-code.tool.ts`); the typed `run('exec')` passes `e` and runs nothing (webdriverio/webdriverio#16493).

**Listing:** a tool is listed by default. Limit it by platform (`ONLY`) or hide it behind `enable_tools` (`GROUPS`) in `src/toolsets.ts`; a new group also needs `GROUP_KEYWORDS` (in `src/create-server.ts`). `TOOL_FAMILIES` in `src/create-server.ts` feeds the server instructions, not listing: add a new ungrouped tool there by hand or the instructions never mention it; no test catches a missing one.

**Recording:** wrap a tool that belongs in the recorded script in `instrument()`. `runAction` records code itself; a tool calling the driver directly needs a `case` in `src/recording/code-generator.ts`, or the script shows `// [unknown tool]`. Without a `TOOL_MAP` entry (`src/trace/tool-mapping.ts`) it is silently left out of traces. A name-only `attach_session` call skips `withRecording` (`attachSessionRecorded` in `src/tools/session.tool.ts`), since it creates no session.

**Secrets:** a tool that types one takes `fromEnv` (`fromEnvSchema`, `secretFromEnv` in `src/session/agent.ts`) and passes the secret to `runAction`. `redactParams` drops only a field named `value` next to `fromEnv` (`src/recording/redact-params.ts`), so keep those names. Pass page text echoed afterwards through `redactRemembered`.

## Selector Syntax Reference

Selectors: snapshot refs (`e12`) first, in tools that act through the `@wdio/session` agent (`drag_and_drop` does not take refs). Otherwise CSS, XPath or text (`button=Exact`, `a*=Contains`) on web, and on mobile `~accessibilityId`, `android=new UiSelector().text("Login")`, `-ios predicate string:label == "Login"` or XPath.
