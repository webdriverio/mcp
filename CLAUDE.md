# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
npm run bundle      # Build: clean + tsup + make executable + create .tgz
npm run lint        # ESLint (--fix) + TypeScript type-checking (tsc --noEmit)
npm test            # Run all unit tests (vitest run; env: happy-dom)
npm run test:e2e    # e2e (excluded from npm test / npx vitest run): spawns the real server over stdio and HTTP; real CLI clients opt-in via WDIO_MCP_E2E_CLIENTS=claude,codex
npm run dev         # Development server (tsx --watch) — picks up code changes automatically; rebundle only needed for npm package changes
npm run dev:http    # Dev server with HTTP transport (for browser-based MCP clients)
npm start           # Run built server from lib/server.js
npm run start:http  # Built server with HTTP transport (for browser-based MCP clients)

# Single test file / focused run (vitest is not exposed via an npm script):
npx vitest run tests/tools/get-elements-tool.test.ts   # one file
npx vitest run -t "filter pattern"                      # tests matching a name
npx vitest tests/trace/                                 # watch mode for a directory

# Type-check. Use the repo-pinned TypeScript, not a plain `tsc` from PATH — a global
# TypeScript 7 rejects this repo's tsconfig (`baseUrl` removed) and reports TS5102
# instead of any real error.
./node_modules/.bin/tsc --noEmit
```

`vitest.config.ts` sets `environment: 'happy-dom'`. Its `typecheck.tsconfig` names a `tsconfig.test.json`
that is not in the repo, so `tsc --noEmit` — which covers `tests/` via the root `include` — is the real type gate.

## Architecture

```
src/
├── server.ts          # Entry: console redirect, parseArgs, stdio/HTTP transport
├── create-server.ts   # createServer(): registers all tools + resources, gated listing
├── toolsets.ts        # GROUPS, platform-only tools, gateTools()
├── tool-visibility.ts # setupToolVisibility(): enables/hides tools, one list_changed per change
├── electron/          # Electron runtime helpers
├── session/           # Session state (state.ts) + lifecycle (lifecycle.ts)
├── providers/         # SessionProvider implementations
│   ├── registry.ts    # getProvider() — routes to local or cloud provider
│   ├── local-browser.provider.ts  # Chrome/Firefox/Edge/Safari
│   ├── local-appium.provider.ts   # iOS/Android via Appium
│   └── cloud/
│       ├── browserstack.provider.ts  # BrowserStack (browser + App Automate)
│       ├── saucelabs.provider.ts     # Sauce Labs (browser + App Storage)
│       ├── testmu.provider.ts        # TestMu / LambdaTest (browser + mobile)
│       ├── testingbot.provider.ts    # TestingBot (browser + mobile + Storage)
│       └── digitalai.provider.ts     # Digital.ai Testing (browser + mobile; accessKey cap, deviceQuery)
├── trace/             # Playwright-compatible trace recording (recorder.ts, tool-mapping.ts, zip-writer.ts)
├── tools/             # One file per tool family (some define several tools; see Tool Pattern below); includes the Electron
│                       #   surface (electron-execute, electron-deeplink), mocking, and web extensions
├── resources/         # One file per resource family (see Recording below)
├── recording/         # step-recorder.ts (withRecording HOF) + code-generator.ts
├── scripts/           # Browser script run via browser.execute() (get-browser-accessibility-tree.ts) — no try/catch, raw data only; element collection comes from @wdio/elements
├── ui5/               # wdi5 boundary (runtime.ts — bridge/service by dist path) + ui5: selector codec
├── config/            # appium.config.ts — iOS/Android capability builders
├── utils/             # auth.ts, parse-args.ts, http-helpers.ts, zod-helpers.ts (coerceBoolean),
│                       #   docs-index.ts + docs-client.ts (docs corpus)
│                       #   client-info.ts (logs the connecting MCP client to stderr at the handshake)
└── types/             # ToolDefinition, ResourceDefinition, RecordedStep interfaces
```

### Session State

Multiple live sessions: `state.ts` holds the session maps plus the default (`currentSession`); read `SessionMetadata` there.
`registerTool` (in `src/create-server.ts`) wraps every tool in `withSessionTarget` from `src/session/routing.ts` (adds the optional `session` arg) unless
the definition is `sessionless`; `withSessionTarget` resolves the target via `resolveSession()`, queues calls per session and prefixes results with `[session: name (id8)]` only when a target is passed or more than one session is live.
`src/session/context.ts` — AsyncLocalStorage; `activeSessionId()` is what `getBrowser()` reads. Tools use `getBrowser()`/`activeSessionId()`; only the session start/attach tools read `currentSession` directly.
`registerSession()` takes `{ keep, name }`: `keep` leaves the existing default in place.
Tool listing is gated by default (`gateTools` in `src/toolsets.ts`, `setupToolVisibility` in `src/tool-visibility.ts`); `--all-tools` or `WDIO_MCP_TOOLS=all` lists everything.

Session lifecycle managed via `src/session/lifecycle.ts`:
- `registerSession()` — registers browser + metadata + history, handles transition sentinel; calls `provider.onSessionClose()` on orphaned sessions
- `handleSessionTransition()` — appends `__session_transition__` step to outgoing session
- `closeSession()` — terminates or detaches, marks endedAt, calls `provider.onSessionClose()`, cleans up maps

### Tool Pattern

All tools follow this structure — defined under `src/tools/` and registered in `src/create-server.ts` with
`registerTool(myToolDefinition, myTool)`; wrap the callback in `instrument('my_tool', myTool)`
(`withTrace` + `withRecording`) to record steps and trace:

```typescript
// 1. Definition with Zod schema
export const myToolDefinition: ToolDefinition = {
  name: 'my_tool',
  description: 'What it does',
  inputSchema: {
    param: z.string().describe('Parameter description'),
  },
};

// 2. Implementation
export const myTool: ToolCallback = async ({ param }: { param: string }) => {
  try {
    const browser = getBrowser();
    // ... implementation
    return { content: [{ type: 'text', text: `Result` }] };
  } catch (e) {
    return { isError: true, content: [{ type: 'text', text: `Error: ${e}` }] };
  }
};

// 3. Register in create-server.ts via the registerTool helper
registerTool(myToolDefinition, myTool);
```

### Recording

Selected tools are wrapped with `instrument()` (`withTrace` + `withRecording`) in `src/create-server.ts`; `start_session` uses `withRecording` directly. Steps accumulate in `state.sessionHistory` (keyed by sessionId).

MCP resources expose live session data. Fixed URIs appear in ListResources; template URIs (`{param}` path segments) are not listed and must be read by constructing the URI:

**Session history:**

- `wdio://sessions` — index of all sessions
- `wdio://session/current/steps` — current session step log
- `wdio://session/current/code` — generated WebdriverIO JS for current session
- `wdio://session/{sessionId}/steps` — step log for any session (URI template)
- `wdio://session/{sessionId}/code` — generated JS for any session (URI template)

**Live page state (current session):** `wdio://session/current/` + `elements`, `accessibility` (deprecated, removed in v5; use the snapshot tool),
`screenshot`, `cookies`, `tabs`, `contexts`, `context`, `geolocation`, `capabilities`, `logs`, and the
template `app-state/{bundleId}`.

- `elements` is viewport-only; `get_elements` (mobile, Electron and UI5 sessions; on web use `snapshot` with `selectors: true`) covers the whole page unless `inViewportOnly: true`; both cut output past `SNAPSHOT_MAX_CHARS` (`src/utils/snapshot-text.ts`)
- `capabilities` are the *resolved* values the driver accepted, including provider defaults
- `logs` mixes crash logs with console output for the current session
- `contexts` / `context` / `app-state` are mobile-only

**Cloud tunnel binaries** (download URL + daemon start command):
- `wdio://browserstack/local-binary`
- `wdio://saucelabs/local-binary`
- `wdio://testmu/local-binary`
- `wdio://testingbot/local-binary` (single cross-platform Java JAR, requires Java 11+)

**WebdriverIO documentation:**
- `wdio://docs/index` — every docs page: title, source path, slug
- `wdio://docs/page/{slug}` — full markdown of one page (see Documentation Search below)

### Documentation Search

`query_docs` answers WebdriverIO API/config questions from the official docs corpus at
`https://webdriver.io/llms-full.txt` without injecting it into context.

- Fetched lazily, cached at `~/.wdio-mcp/llms-full.txt` with an `llms-full.meta.json` sidecar
  (`etag` + `fetchedAt`). Within 24 h the cache is used as-is; past that a conditional `GET` reuses
  the body on `304`. `WDIO_MCP_CACHE_DIR` relocates it (the tests rely on this).
- **Mechanism is test-enforced; do not restate it here.** `tests/utils/docs-index.test.ts` guards
  fence-aware chunking, one path per page, both `waitUntil` pages resolving apart, and `/docs/mcp/*`
  staying out of the top 3 of a framework question. Weights and factors live beside their constants
  in `src/utils/docs-index.ts`. Breaking any of them fails a test — read the test, not this file.
- **What tests cannot enforce, and therefore stays:** the stopword list is derived **grammatically,
  never by corpus frequency** — `i` looks like a content word on every frequency signal the index
  has, so a df threshold cannot find it, and `before`/`after`/`on`/`is`/`until`/`set` are excluded
  because they are WDIO API surface rather than English.
- **Keyword queries are the supported form, and the tool description is the interface.** It names the
  working examples, warns that a sentence dilutes ranking and that a word can collide with an
  unrelated page (`wire` → Wire Protocol), and points at both resources. Ranking changes must be
  reflected there — a mechanism the agent is not told about does not exist.
- A rare-term idf gate and a coverage multiplier were both **measured and rejected**; don't re-propose
  either without new measurements.
- Registered without `withRecording` (session-independent).
- The ranking tests read the live corpus from the `~/.wdio-mcp` cache via `docsCacheDir()` and
  `it.skipIf` out when it is absent, so a local run needs a populated cache;
  `.github/workflows/test.yml` curls the corpus before `pnpm test` so CI runs the gate. Upstream
  corpus drift can fail these tests — accepted risk; refresh the pinned expectations (chunk bounds,
  path count, EXPECTATIONS rows) in `tests/utils/docs-index.test.ts` when it happens.

### Build

- **tsup** bundles `src/server.ts` → `lib/server.js` (ESM), shebang preserved. `zod` and
  `@wdio/electron-service` are externalized — see `tsup.config.ts` for the current list.
- Three `bin` entries: `wdio-mcp` and `mcp` (both `lib/server.js`), plus `wdio-show-trace`
  (`lib/show-trace.js`, from `src/show-trace.ts`) — the bins point at `lib/`, so any of them needs
  `npm run bundle` first.
- Package subpath exports: `.` (server), `./snapshot` (`src/snapshot.ts`), `./trace` (`src/trace.ts`)

## Key Files

Only files whose purpose is not evident from the tree above.

| File | Purpose |
|------|---------|
| `src/providers/types.ts` | `SessionProvider` interface — `startTunnel()`, `onSessionClose()` lifecycle hooks |
| `src/providers/cloud/browserstack.provider.ts` | Tunnel lifecycle + session result marking via `onSessionClose()` |
| `src/providers/cloud/testingbot.provider.ts` | `tb:options` caps, single hub, form-encoded `test[success]` result marking, JAR tunnel via `testingbot-tunnel-launcher` |
| `src/providers/cloud/digitalai.provider.ts` | `digitalai:accessKey` (web) / `digitalai:options.accessKey` (mobile) caps, `<DIGITALAI_CLOUD_URL>/wd/hub`, mobile `deviceQuery`, `cloud:<name>` app refs; REST API via Bearer accessKey |
| `src/tools/session.tool.ts` | `start_session` (browser + mobile), `close_session` |
| `src/tools/get-elements.tool.ts` | `get_elements` (mobile, Electron and UI5) — `getSnapshot` accessibility tree text with selectors, or UI5 controls on UI5 sessions |
| `src/tools/cloud-provider.tool.ts` | `list_apps`, `upload_app` — generalized across BrowserStack / Sauce Labs / TestMu / TestingBot and Digital.ai (Bearer auth) |
| `src/tools/query-docs.tool.ts` | `query_docs` — BM25 search over the WebdriverIO docs corpus |
| `src/utils/docs-index.ts` | Docs corpus fetch/cache, fence-aware chunking, path alignment, 3-field BM25 index + search |
| `src/utils/docs-client.ts` | Boundary layer for the docs corpus — resolves the cache dir and loads the index |
| `src/resources/docs.resource.ts` | `wdio://docs/index` + `wdio://docs/page/{slug}` |
| `src/ui5/runtime.ts` | wdi5 boundary — loads the bridge/service by dist path, owns the wdi5 ambient globals |
| `src/recording/code-generator.ts` | Generates runnable WebdriverIO JS from `SessionHistory` |

## Gotchas

### Dev Reload vs Reconnect

`npm run dev` runs `tsx --watch` — code changes reload in-process, including ranking and search logic. Only tool/resource **schema changes** (Zod definitions, new tools, parameter additions) require an MCP client reconnect to re-advertise capabilities. Adding a resource counts even with no schema edit: the client caches the resource list at handshake, so new URIs stay invisible until reconnect. No need to rebundle or restart the dev server for implementation-only changes.

### Package Manager Is pnpm

`packageManager: pnpm@10.32.1` and only `pnpm-lock.yaml` at the root. The `npm run` scripts above work,
but installing a dependency with `npm install` forks the lockfile — use `pnpm add`.

### Console Output

`server.ts` reassigns `console.log/info/warn/debug` to `console.error` with a level prefix — chrome writes to
stdout, which corrupts the MCP stdio protocol. Do not remove those reassignments.

### Browser Scripts Must Be Self-Contained

`get-browser-accessibility-tree.ts` executes in browser context via `browser.execute()`. Cannot use Node.js APIs or
external imports.

### Close vs Detach

`close_session` ends the session unless it came from `attach_session` or `provider: 'external'` — those detach by default and keep running. Appium `noReset` sessions are closed (app data kept). `detach: true` detaches any non-Electron session.

### MCP Resource URI Templates

The MCP SDK only supports path-segment templates `{param}` in resource URIs — NOT RFC 6570 query param syntax `{?param}`. Resources using `{?param}` silently return "Resource not found". Use path-segment templates or fixed URIs; expose query-style parameters via tools instead.

### Scripts vs Tools vs Resources

Computation logic belongs in `src/scripts/` (no try/catch, returns raw data). Tools wrap scripts with try/catch and return `{ isError: true, content: [...] }` on failure. Resources wrap scripts and set `mimeType` in the response.

### UI5 Sessions (wdi5)

`platform: 'ui5'` runs a local Chrome/Edge session with wdi5 initialized against a required `baseUrl`. `wdio-ui5-service` is pinned exact and loaded by dist path in `src/ui5/runtime.ts` (its `exports` map blocks subpaths and the main entry pulls the wdio testrunner launcher); `.npmrc` sets `auto-install-peers=false` to keep the testrunner peers out. Codegen is excluded for ui5 sessions — `generateCode` returns a notice, since `ui5:` selectors are not runnable through `browser.$()`. Steps still record normally. OAuth redirects drop the injected bridge; discovery and ui5 action tools re-inject via `ensureUi5Injected` before use.

### Error Handling

Tools return errors as text content, never throw. Keeps MCP protocol stable:

```typescript
catch (e) {
  return { isError: true, content: [{ type: 'text', text: `Error: ${e}` }] };
}
```

## Selector Syntax Reference

**Web:** CSS (`#id`, `.class`), XPath (`//button`), Text (`button=Exact`, `a*=Contains`)

**UI5 (ui5 sessions):** `ui5:` + JSON control selector, e.g. `ui5:{"controlType":"sap.m.Button","viewName":"test.Main"}` — emitted by `get_elements` on ui5 sessions, accepted by `click_element`/`set_value` (resolved via wdi5's `asControl`, never `browser.$`)

**Mobile:**

- Accessibility ID: `~loginButton`
- Android UiAutomator: `android=new UiSelector().text("Login")`
- iOS Predicate: `-ios predicate string:label == "Login"`
- XPath: `//XCUIElementTypeButton[@label="Login"]`

## Environment

| Variable | Required for |
|----------|-------------|
| `BROWSERSTACK_USERNAME` | BrowserStack sessions + tools |
| `BROWSERSTACK_ACCESS_KEY` | BrowserStack sessions + tools |
| `SAUCE_USERNAME` | Sauce Labs sessions + App Storage tools |
| `SAUCE_ACCESS_KEY` | Sauce Labs sessions + App Storage tools |
| `TESTMU_USERNAME` | TestMu / LambdaTest sessions + tools |
| `TESTMU_ACCESS_KEY` | TestMu / LambdaTest sessions + tools |
| `TESTINGBOT_KEY` | TestingBot sessions + tools |
| `TESTINGBOT_SECRET` | TestingBot sessions + tools |
| `DIGITALAI_CLOUD_URL` | Digital.ai sessions + tools (cloud host, e.g. `https://cloud.example.com`) |
| `DIGITALAI_ACCESS_KEY` | Digital.ai sessions + tools |
| `wdi5_username` | wdi5 authentication (`wdi5:authentication` capability on ui5 sessions) |
| `wdi5_password` | wdi5 authentication (`wdi5:authentication` capability on ui5 sessions) |

## Planned Improvements

Unimplemented proposals only; shipped work is not listed here. See `docs/architecture/`:

- `interaction-sequencing-proposal.md` — sequencing model for tool interactions
- `trace-extraction-proposal.md` — extracting trace data to a standalone package

`providers/registry.ts` + `providers/cloud/` is the extension point for new cloud providers.
