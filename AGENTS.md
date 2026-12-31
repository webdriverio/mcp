# AGENTS.md

Guidance for coding agents working in this repository. Directory `AGENTS.md` files add rules for their subtree.

Nested files (read when working in that directory):
- `src/tools/AGENTS.md`: adding or changing a tool under `src/tools/`
- `src/resources/AGENTS.md`: adding or changing a resource under `src/resources/`
- `src/utils/AGENTS.md`: docs search (`docs-index.ts`, `docs-client.ts`, `src/tools/query-docs.tool.ts`, `src/resources/docs.resource.ts`)

## Commands

```bash
npm run bundle      # Build: clean + tsup + make executable + create .tgz
npm run lint        # ESLint (--fix) + TypeScript type-checking (tsc --noEmit)
npm test            # Run all unit tests (vitest run; env: happy-dom)
npm run test:e2e    # e2e (excluded from npm test / npx vitest run): spawns the real server over stdio and HTTP; real CLI clients opt-in via WDIO_MCP_E2E_CLIENTS=claude,codex; one file: npm run test:e2e -- stdio
npm run dev         # Development server (tsx --watch) — picks up code changes automatically; rebundle only needed for npm package changes
npm run dev:http    # Dev server with HTTP transport (for browser-based MCP clients)
npm start           # Run built server from lib/server.js
npm run start:http  # Built server with HTTP transport (for browser-based MCP clients)

# Single test file / focused run (vitest is not exposed via an npm script):
npx vitest run tests/tools/get-elements-tool.test.ts   # one file
npx vitest run -t "filter pattern"                      # tests matching a name
npx vitest tests/trace/                                 # watch mode for a directory

# Type-check with the repo-pinned TypeScript, not a `tsc` from PATH.
./node_modules/.bin/tsc --noEmit
```

`vitest.config.ts` names a `tsconfig.test.json` that is not in the repo; `tsc --noEmit` (root `include` covers `tests/`) is the type gate.

`.husky/pre-commit` runs `pnpm run lint` on every commit: `eslint --fix` rewrites files on disk, and a `tsc` error aborts the commit.

## Architecture

```
src/
├── server.ts          # Entry: console redirect, parseArgs, stdio/HTTP transport
├── create-server.ts   # createServer(): registers all tools + resources, gated listing
├── toolsets.ts        # GROUPS, platform-only tools, gateTools()
├── tool-visibility.ts # setupToolVisibility(): enables/hides tools, one list_changed per change
├── electron/          # Electron runtime helpers
├── session/           # state.ts, context.ts, lifecycle.ts, routing.ts (session target + queue), agent.ts (actions via @wdio/session), hints.ts (its hints as MCP tool names)
├── providers/         # SessionProvider implementations
│   ├── registry.ts    # getProvider() — cloud, external, else local by platform
│   ├── local-browser.provider.ts  # Chrome/Firefox/Edge/Safari
│   ├── local-appium.provider.ts   # iOS/Android via Appium
│   ├── external.provider.ts  # caller-supplied WebDriver endpoint; detaches on close
│   └── cloud/
│       ├── browserstack.provider.ts  # BrowserStack (browser + App Automate)
│       ├── saucelabs.provider.ts     # Sauce Labs (browser + App Storage)
│       ├── testmu.provider.ts        # TestMu / LambdaTest (browser + mobile)
│       ├── testingbot.provider.ts    # TestingBot (browser + mobile + Storage)
│       └── digitalai.provider.ts     # Digital.ai Testing (browser + mobile; accessKey cap, deviceQuery)
├── trace/             # Playwright-compatible trace recording (recorder.ts, tool-mapping.ts, zip-writer.ts)
├── tools/             # One file per tool family (some define several tools; see `src/tools/AGENTS.md`); includes the Electron
│                       #   surface (electron-execute, electron-deeplink), mocking, and web extensions
├── resources/         # One file per resource family (see `src/resources/AGENTS.md`)
├── recording/         # step-recorder.ts (withRecording HOF) + code-generator.ts + redact-params.ts (keeps fromEnv secrets out)
├── config/            # appium.config.ts — iOS/Android capability builders
├── utils/             # shared helpers
└── types/             # ToolDefinition, ResourceDefinition, RecordedStep interfaces
```

### Session State

Multiple live sessions: `state.ts` holds the session maps plus the default (`currentSession`); read `SessionMetadata` there.
`registerTool` (in `src/create-server.ts`) wraps every tool in `withSessionTarget` from `src/session/routing.ts` (adds the optional `session` arg) unless
the definition is `sessionless`; `withSessionTarget` resolves the target via `resolveSession()`, queues calls per session (except `unqueued` definitions, `src/types/tool.ts`) and prefixes results with `[session: name (id8)]` only when a target is passed or more than one session is live. Client cancellation returns early unless the definition sets `stopsOnCancel`; an `InputRequiredResult` (run_code approval) passes through unprefixed.
`src/session/context.ts` — AsyncLocalStorage; `activeSessionId()` is what `getBrowser()` reads. Tools use `getBrowser()`/`activeSessionId()`; only the session start/attach tools, the lifecycle, routing and context modules, and `sessions.resource.ts` read `currentSession` directly.
Tool listing is gated by default (`gateTools` in `src/toolsets.ts`, `setupToolVisibility` in `src/tool-visibility.ts`); `--all-tools` or `WDIO_MCP_TOOLS=all` lists everything.

Lifecycle is in `src/session/lifecycle.ts`. `closeSession()` runs `provider.onSessionClose()` and stops the tunnel only when it terminates the session. `registerSession()` without `keep` drops the previous default session and tears it down in the background (attached or externally managed ones are not terminated), so a new start or attach path must pass `keep` (the session tools pass `onExisting === 'keep'`). The outgoing session's history gets a `__session_transition__` step, which `src/recording/code-generator.ts` reads.

### Close vs Detach

`close_session` ends the session unless it came from `attach_session` or `provider: 'external'` — those detach by default and keep running. Appium `noReset` sessions are closed (app data kept). `detach: true` detaches any non-Electron session. Server shutdown does not force-close: sessions flagged `isAttached` are left running, which includes local Appium sessions started with `noReset: true` or without an app.

### Build

`tsup.config.ts` owns the build entry and externals, `package.json` the `bin` and `exports`. The bins point at `lib/`, so run `npm run bundle` first.

## Gotchas

### Dev Reload vs Reconnect

`npm run dev` (`tsx --watch`) restarts the process on each source change; the old process gets SIGTERM and closes the sessions it owns (`closeAllSessions()` in `src/session/lifecycle.ts`), so recorded history is lost. Reconnect the MCP client after tool-schema or resource changes: clients cache the tool and resource lists at the handshake.

### Package Manager Is pnpm

`npm run` works, but add dependencies with `pnpm add`; `npm install` forks the lockfile.

### Console Output

stdout carries the stdio JSON-RPC stream. `server.ts` redirects `console.log/info/warn/debug` to stderr; keep that, and never write to `process.stdout`.

### server.json Version

`server.json`'s `version` is rewritten at publish by `.github/workflows/publish-mcp-registry.yml`; don't hand-bump it.

### Workflow Edits

Workflow edits must pass zizmor and actionlint (the `workflows` job in `.github/workflows/lint.yml`); actions stay pinned by SHA.

## Environment

Cloud credential names are read in `src/providers/cloud/*.provider.ts`, `src/tools/cloud-provider.tool.ts` and `src/resources/*-local.resource.ts`; user setup is in `README.md`. Local Appium overrides (`APPIUM_*`; `APPIUM_URL` is a bare hostname) are read in `src/config/appium.config.ts`. `run_code` is registered only with `--allow-code` or `WDIO_MCP_RUN_CODE` (`src/utils/parse-args.ts`).

## Roadmap

`ROADMAP.md` owns planned work. Read its "What v5 is not" section before adding a feature: new tools wait for open decision 4, trace work goes to devtools, and MCP has no launch logic of its own. A fix under `src/providers/` is also checked against `@wdio/session`'s equivalent and recorded in `docs/architecture/provider-parity-matrix.md`.
