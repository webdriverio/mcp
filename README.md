# WebDriverIO MCP Server

A Model Context Protocol (MCP) server that enables AI assistants to interact with web browsers, local Electron applications,
and mobile applications using WebdriverIO. Automate Chrome, Firefox, Edge, Safari, Electron, iOS, and Android through a unified interface.

## Installation

[![mcp MCP server](https://glama.ai/mcp/servers/webdriverio/mcp/badges/score.svg)](https://glama.ai/mcp/servers/webdriverio/mcp)

Add the following configuration to your MCP client settings:

**Standard config** (works in most clients):

```json
{
  "mcpServers": {
    "wdio-mcp": {
      "command": "npx",
      "args": [
        "-y",
        "@wdio/mcp@latest"
      ]
    }
  }
}
```

[![Install in VS Code](https://img.shields.io/badge/VS_Code-Install%20Server-0098FF?style=flat-square)](https://insiders.vscode.dev/redirect?url=vscode%3Amcp%2Finstall%3F%257B%2522name%2522%253A%2522wdio-mcp%2522%252C%2522command%2522%253A%2522npx%2522%252C%2522args%2522%253A%255B%2522-y%2522%252C%2522%2540wdio%252Fmcp%2540latest%2522%255D%257D)
[![Install in VS Code Insiders](https://img.shields.io/badge/VS_Code_Insiders-Install%20Server-24bfa5?style=flat-square)](https://insiders.vscode.dev/redirect?url=vscode-insiders%3Amcp%2Finstall%3F%257B%2522name%2522%253A%2522wdio-mcp%2522%252C%2522command%2522%253A%2522npx%2522%252C%2522args%2522%253A%255B%2522-y%2522%252C%2522%2540wdio%252Fmcp%2540latest%2522%255D%257D)
[<img src="https://cursor.com/deeplink/mcp-install-dark.svg" alt="Install in Cursor">](https://cursor.com/en/install-mcp?name=WebDriverIO&config=eyJjb21tYW5kIjoibnB4IiwiYXJncyI6WyIteSIsIkB3ZGlvL21jcEBsYXRlc3QiXX0%3D)

<details>
<summary>Claude Desktop</summary>

Edit `~/Library/Application Support/Claude/claude_desktop_config.json` (macOS),
`%APPDATA%\Claude\claude_desktop_config.json` (Windows), or `~/.config/Claude/claude_desktop_config.json` (Linux):

```json
{
  "mcpServers": {
    "wdio-mcp": {
      "command": "npx",
      "args": [
        "-y",
        "@wdio/mcp@latest"
      ]
    }
  }
}
```

</details>

<details>
<summary>Claude Code</summary>

```bash
claude mcp add wdio-mcp -- npx -y @wdio/mcp@latest
```

</details>

<details>
<summary>Cline</summary>

Add to your VS Code `settings.json` or `cline_mcp_settings.json` file:

```json
{
  "mcpServers": {
    "wdio-mcp": {
      "type": "stdio",
      "command": "npx",
      "args": [
        "-y",
        "@wdio/mcp@latest"
      ]
    }
  }
}
```

</details>

<details>
<summary>Cursor</summary>

Go to `Cursor Settings` → `MCP` → `Add new MCP Server`, or create `.cursor/mcp.json`:

```json
{
  "mcpServers": {
    "wdio-mcp": {
      "command": "npx",
      "args": [
        "-y",
        "@wdio/mcp@latest"
      ]
    }
  }
}
```

</details>

<details>
<summary>Codex</summary>

Use the Codex CLI:

```bash
codex mcp add wdio-mcp npx "@wdio/mcp@latest"
```

Or edit `~/.codex/config.toml`:

```toml
[mcp_servers.wdio-mcp]
command = "npx"
args = ["@wdio/mcp@latest"]
```

</details>

<details>
<summary>Goose</summary>

Go to `Advanced settings` → `Extensions` → `Add custom extension`, or run:

```bash
goose configure
```

Or edit `~/.config/goose/config.yaml`:

```yaml
extensions:
  wdio-mcp:
    name: WebDriverIO MCP
    cmd: npx
    args: [ -y, "@wdio/mcp@latest" ]
    enabled: true
    type: stdio
```

</details>

<details>
<summary>Windsurf</summary>

Edit `~/.codeium/windsurf/mcp_config.json`:

```json
{
  "mcpServers": {
    "wdio-mcp": {
      "command": "npx",
      "args": [
        "-y",
        "@wdio/mcp@latest"
      ]
    }
  }
}
```

</details>

<details>
<summary>Zed</summary>

Edit Zed settings (`~/.config/zed/settings.json`):

```json
{
  "context_servers": {
    "wdio-mcp": {
      "source": "custom",
      "command": "npx",
      "args": [
        "-y",
        "@wdio/mcp@latest"
      ]
    }
  }
}
```

</details>

<details>
<summary>VS Code (Copilot)</summary>

```bash
code --add-mcp '{"name":"wdio-mcp","command":"npx","args":["-y","@wdio/mcp@latest"]}'
```

</details>

----
> ⚠️ **Restart Required**: After adding the configuration, fully restart your MCP client to apply the changes.

### Option 2: Global Installation

If you prefer to install globally:

```bash
npm install -g @wdio/mcp
```

Then use `wdio-mcp` as the command:

```json
{
  "mcpServers": {
    "wdio-mcp": {
      "command": "wdio-mcp"
    }
  }
}
```

📖 **Need help?** Follow the [MCP install guide](https://modelcontextprotocol.io/quickstart/user).

### HTTP Transport (for non-subprocess clients)

By default the server uses **stdio** (subprocess) transport. For clients that cannot launch subprocesses (e.g.
llama.cpp, OpenAI Codex secure mode), enable HTTP transport:

```bash
npx @wdio/mcp --http --port 3000
```

| Flag               | Default                            | Description                                             |
|--------------------|------------------------------------|---------------------------------------------------------|
| `--http`           | —                                  | Enable HTTP transport mode                              |
| `--port`           | `3000`                             | Port to listen on                                       |
| `--host`           | `127.0.0.1` and `::1`              | Address to listen on. Loopback only by default; `--host 0.0.0.0` exposes the server to the network (add its host name to `--allowedHosts`) |
| `--allowedHosts`   | `localhost,127.0.0.1,::1`          | Allowed `Host` header values (DNS rebinding protection) |
| `--allowedOrigins` | _(none — browser clients blocked)_ | Allowed `Origin` values for CORS. Use `*` to allow all. |

Then point your MCP client at `http://localhost:3000/mcp`.

### Prerequisites For Mobile App Automation

- **Appium Server**: Install globally with `npm install -g appium`
- **Platform Drivers**:
    - iOS: `appium driver install xcuitest` (requires Xcode on macOS)
    - Android: `appium driver install uiautomator2` (requires Android Studio)
- **Devices/Emulators**:
    - iOS Simulator (macOS) or physical device
    - Android Emulator or physical device
- **For iOS Real Devices**: You'll need the device's UDID (Unique Device Identifier)
    - **Find UDID on macOS**: Connect device → Open Finder → Select device → Click device name/model to reveal UDID
    - **Find UDID on Windows**: Connect device → iTunes or Apple Devices app → Click device icon → Click "Serial Number"
      to reveal UDID
    - **Xcode method**: Window → Devices and Simulators → Select device → UDID shown as "Identifier"

Start the Appium server before using mobile features:

```bash
appium
# Server runs at http://127.0.0.1:4723 by default
```

## Cloud Providers

Run browser and mobile app tests on cloud real devices and browsers without any local setup. Currently supports
[BrowserStack](https://www.browserstack.com/), [Sauce Labs](https://saucelabs.com/),
[LambdaTest](https://www.lambdatest.com/), [TestingBot](https://testingbot.com/), and
[Digital.ai Testing](https://digital.ai/products/continuous-testing/).

### Prerequisites

Set your provider credentials as environment variables or in your MCP client config:

<details>
<summary>BrowserStack</summary>

```bash
export BROWSERSTACK_USERNAME=your_username
export BROWSERSTACK_ACCESS_KEY=your_access_key
```

```json
{
  "mcpServers": {
    "wdio-mcp": {
      "command": "npx",
      "args": ["-y", "@wdio/mcp@latest"],
      "env": {
        "BROWSERSTACK_USERNAME": "your_username",
        "BROWSERSTACK_ACCESS_KEY": "your_access_key"
      }
    }
  }
}
```

</details>

<details>
<summary>Sauce Labs</summary>

```bash
export SAUCE_USERNAME=your_username
export SAUCE_ACCESS_KEY=your_access_key
```

```json
{
  "mcpServers": {
    "wdio-mcp": {
      "command": "npx",
      "args": ["-y", "@wdio/mcp@latest"],
      "env": {
        "SAUCE_USERNAME": "your_username",
        "SAUCE_ACCESS_KEY": "your_access_key"
      }
    }
  }
}
```

| `SAUCE_USERNAME` | Sauce Labs username (required) |
| `SAUCE_ACCESS_KEY` | Sauce Labs access key (required) |

The data center is set per-session via the `region` parameter in `start_session` (defaults to `eu-central-1`).

</details>

<details>
<summary>LambdaTest (TestMu)</summary>

```bash
export TESTMU_USERNAME=your_username
export TESTMU_ACCESS_KEY=your_access_key
```

```json
{
  "mcpServers": {
    "wdio-mcp": {
      "command": "npx",
      "args": ["-y", "@wdio/mcp@latest"],
      "env": {
        "TESTMU_USERNAME": "your_username",
        "TESTMU_ACCESS_KEY": "your_access_key"
      }
    }
  }
}
```

| `TESTMU_USERNAME` | LambdaTest username (required) |
| `TESTMU_ACCESS_KEY` | LambdaTest access key (required) |

</details>

<details>
<summary>TestingBot</summary>

```bash
export TESTINGBOT_KEY=your_key
export TESTINGBOT_SECRET=your_secret
```

```json
{
  "mcpServers": {
    "wdio-mcp": {
      "command": "npx",
      "args": ["-y", "@wdio/mcp@latest"],
      "env": {
        "TESTINGBOT_KEY": "your_key",
        "TESTINGBOT_SECRET": "your_secret"
      }
    }
  }
}
```

| `TESTINGBOT_KEY` | TestingBot key (required) |
| `TESTINGBOT_SECRET` | TestingBot secret (required) |

</details>

<details>
<summary>Digital.ai Testing</summary>

```bash
export DIGITALAI_CLOUD_URL=https://your-cloud.example.com
export DIGITALAI_ACCESS_KEY=your_access_key
```

```json
{
  "mcpServers": {
    "wdio-mcp": {
      "command": "npx",
      "args": ["-y", "@wdio/mcp@latest"],
      "env": {
        "DIGITALAI_CLOUD_URL": "https://your-cloud.example.com",
        "DIGITALAI_ACCESS_KEY": "your_access_key"
      }
    }
  }
}
```

| `DIGITALAI_CLOUD_URL` | Digital.ai cloud host, e.g. `https://your-cloud.example.com` (required) |
| `DIGITALAI_ACCESS_KEY` | Digital.ai access key (required) |

The access key is sent via the `digitalai:options` capability (mobile) or the flat `digitalai:accessKey` capability (web).

**Report pass/fail status:** WebdriverIO defaults to the BiDi protocol, over which Digital.ai's cloud cannot observe command failures — so reports default to "Passed". To make the cloud reflect actual pass/fail, opt in to classic WebDriver per session:

```js
start_session({
  provider: 'digitalai', platform: 'browser', browser: 'chrome', os: 'Windows 10',
  capabilities: { 'wdio:enforceWebDriverClassic': true }
})
```

(Pure client-side assertion failures still report as "Passed" — only failures that reach the cloud as WebDriver command errors are detected.)

**Mobile (Appium):** configure your Digital.ai project for **Appium-server execution** and pick its default Appium version via the project's **"Manage default Appium server version"** setting — the version is chosen at the project level (and tracks the versions your cloud supports), so this MCP does not pin one. See [Appium Server Test Execution](https://docs.digital.ai/continuous-testing/docs/te/test-execution-home/mobile-android-and-ios/appium/appium-server-test-execution).

</details>

### Browser Sessions

Run a browser on a specific OS/version combination:

```javascript
// BrowserStack
start_session({
    provider: 'browserstack',
    platform: 'browser',
    browser: 'chrome',           // chrome | firefox | edge | safari
    browserVersion: 'latest',    // default: latest
    os: 'Windows',               // e.g. "Windows", "OS X"
    osVersion: '11',             // e.g. "11", "Sequoia"
    reporting: {
        project: 'My Project',
        build: 'v1.2.0',
        session: 'Login flow'
    }
})

// Sauce Labs
start_session({
    provider: 'saucelabs',
    platform: 'browser',
    browser: 'chrome',
    os: 'Windows',               // combined with osVersion → platformName
    osVersion: '11',             // e.g. "11", "15" (numbered Mac naming)
    region: 'eu-central-1',      // default: eu-central-1
    reporting: {
        build: 'v1.2.0',
        session: 'Login flow'
    }
})

// LambdaTest
start_session({
    provider: 'testmu',
    platform: 'browser',
    browser: 'chrome',
    os: 'Windows',               // combined with osVersion → platformName
    osVersion: '11',             // e.g. "11", "Sequoia" (optional)
    reporting: {
        project: 'My Project',
        build: 'v1.2.0',
        session: 'Login flow'
    }
})

// TestingBot
start_session({
    provider: 'testingbot',
    platform: 'browser',
    browser: 'chrome',
    os: 'Windows',               // combined with osVersion → platformName (default: Windows 11)
    osVersion: '11',
    reporting: {
        build: 'v1.2.0',
        session: 'Login flow'
    }
})

// Digital.ai
start_session({
    provider: 'digitalai',
    platform: 'browser',
    browser: 'chrome',
    os: 'Windows',               // combined with osVersion → digitalai:osName (optional)
    osVersion: '11',
    reporting: {
        session: 'Login flow'    // → digitalai:testName (flat capability, not nested)
    }
})
```

> **Provider-specific `os` / `osVersion` behavior:**
> - **BrowserStack** — `os` and `osVersion` map to separate `bstack:options.os` / `bstack:options.osVersion` fields.
> - **Sauce Labs / LambdaTest / TestingBot** — `os` and `osVersion` are combined into the W3C `platformName` capability (e.g., `os: 'Windows'` + `osVersion: '11'` → `platformName: 'Windows 11'`). These providers use `platformName` values like `"Windows 11"`, `"MacOS Sequoia"`, or `"Linux"`. TestingBot defaults to `Windows 11` when `os` is omitted.
> - **Digital.ai** — `os` and `osVersion` are combined into the flat `digitalai:osName` capability (NOT `platformName`), e.g. `os: 'Windows'` + `osVersion: '11'` → `digitalai:osName: 'Windows 11'`.

### Mobile App Sessions

Test on cloud real devices. First upload your app (or use an existing app URL):

```javascript
// BrowserStack: returns bs:// URL
upload_app({ provider: 'browserstack', path: '/path/to/app.apk' })

// Sauce Labs: returns storage:filename= reference
upload_app({ provider: 'saucelabs', path: '/path/to/app.apk' })

// LambdaTest: returns lt:// URL
upload_app({ provider: 'testmu', path: '/path/to/app.apk' })

// TestingBot: returns tb:// URL
upload_app({ provider: 'testingbot', path: '/path/to/app.apk' })

// Digital.ai: returns cloud:<package-or-bundle> reference
upload_app({ provider: 'digitalai', path: '/path/to/app.apk' })

// Start a session
start_session({
    provider: 'browserstack',
    platform: 'android',
    app: 'bs://abc123...',
    deviceName: 'Samsung Galaxy S23',
    platformVersion: '13.0'
})

// Sauce Labs native app
start_session({
    provider: 'saucelabs',
    platform: 'android',
    app: 'storage:filename=myapp.apk',
    deviceName: 'Samsung.*',
    platformVersion: '16'
})

// LambdaTest native app
start_session({
    provider: 'testmu',
    platform: 'android',
    app: 'lt://abc123...',
    deviceName: 'Pixel 7',
    platformVersion: '13'
})

// TestingBot native app
start_session({
    provider: 'testingbot',
    platform: 'android',
    app: 'tb://abc123...',
    deviceName: 'Pixel 7',
    platformVersion: '13'
})

// Digital.ai native app — devices are selected via a deviceQuery
start_session({
    provider: 'digitalai',
    platform: 'android',
    app: 'cloud:com.example.app',
    deviceQuery: "@os='android' and @version='14' and @name='.*Pixel.*'"
    // or omit deviceQuery and pass deviceName / platformVersion to build one
})
```

### Mobile Browser Sessions

Run a browser on a cloud mobile device — real device or emulator/simulator — without uploading an app:

```javascript
// BrowserStack — Chrome on Android emulator
start_session({
    provider: 'browserstack',
    platform: 'android',
    browser: 'chrome',
    deviceName: 'Google Pixel 7',
    platformVersion: '13'
})

// Sauce Labs — Safari on iOS simulator
start_session({
    provider: 'saucelabs',
    platform: 'ios',
    browser: 'safari',
    deviceName: 'iPhone 15',
    platformVersion: '18',
    region: 'eu-central-1'
})

// LambdaTest — Chrome on Android emulator
start_session({
    provider: 'testmu',
    platform: 'android',
    browser: 'chrome',
    deviceName: 'Pixel 7',
    platformVersion: '13'
})

// TestingBot — Chrome on Android emulator
start_session({
    provider: 'testingbot',
    platform: 'android',
    browser: 'chrome',
    deviceName: 'Pixel 7',
    platformVersion: '13'
})

// Digital.ai — Chrome on an Android device (real or emulator; selected via a deviceQuery)
start_session({
    provider: 'digitalai',
    platform: 'android',
    browser: 'chrome',
    deviceName: 'Pixel 7',
    platformVersion: '13'
    // or omit deviceName / platformVersion and pass deviceQuery directly, e.g.
    // deviceQuery: "@os='android' and @emulator='true'" to force an emulator
})
```

> **Note:** Mobile browser sessions do not require `app`, `appPath`, or `noReset`. The provider launches a browser directly on the selected device — real or emulator/simulator.

Use `list_apps` to see previously uploaded apps:

```javascript
list_apps({ provider: 'browserstack' })
list_apps({ provider: 'saucelabs', sortBy: 'app_name' })
list_apps({ provider: 'testmu' })
list_apps({ provider: 'testingbot' })
list_apps({ provider: 'digitalai' })
list_apps({ provider: 'browserstack', organizationWide: true })
```

### Local Tunnel

To test against URLs that are only accessible on your local machine or internal network, enable a local tunnel:

```javascript
// Auto-start tunnel (provider manages lifecycle)
start_session({
    provider: 'saucelabs',
    platform: 'browser',
    tunnel: true                  // auto-starts tunnel before session
})

// Use an already-running tunnel
start_session({
    provider: 'saucelabs',
    platform: 'browser',
    tunnel: 'external'            // uses existing tunnel
})
```

Set `tunnel` to `true` to auto-start the tunnel (stopped automatically after the session), or `'external'` to use a tunnel already running on your machine.

> **Note**: With `tunnel: true` the provider downloads and manages the tunnel binary for you. For `tunnel: 'external'` you run it yourself — the `wdio://saucelabs/local-binary`, `wdio://testmu/local-binary`, and `wdio://testingbot/local-binary` resources provide download URLs and setup instructions. The TestingBot Tunnel is a single cross-platform Java JAR (requires Java 11+) rather than a per-platform binary.

### Reporting Labels

All session types support `reporting` labels that appear in the provider dashboard:

| Field               | Description                             |
|---------------------|-----------------------------------------|
| `reporting.project` | Group sessions under a project name     |
| `reporting.build`   | Tag sessions with a build/version label |
| `reporting.session` | Name for the individual test session    |

### Cloud Provider Tools

| Tool         | Description                                                                   |
|--------------|-------------------------------------------------------------------------------|
| `upload_app` | Upload a local `.apk` or `.ipa` to the provider; returns an app URL/reference |
| `list_apps`  | List apps previously uploaded to the provider's app storage                   |

Both tools require a `provider` parameter (`'browserstack'`, `'saucelabs'`, `'testmu'`, `'testingbot'`, or `'digitalai'`).

## Features

### Browser Automation

- **Session Management**: Start and close browser sessions (Chrome, Firefox, Edge, Safari) with headless/headed modes
- **Navigation & Interaction**: Navigate URLs, click elements, fill forms, and retrieve content
- **Page Analysis**: Accessibility snapshots with refs and selectors (`snapshot`), take screenshots
- **Cookie Management**: Get, set, and delete cookies
- **Scrolling**: Smooth scrolling with configurable distances
- **Attach to running Chrome**: Connect to an existing Chrome window via `--remote-debugging-port` — ideal for testing
  authenticated or pre-configured sessions
- **Connect to existing WebDriver endpoints**: Reuse an already-running Selenium-compatible WebDriver endpoint, such as
  a framework-managed browser or a desktop webview automation bridge (like Tauri)
- **Device emulation**: Apply mobile/tablet presets (iPhone 15, Pixel 7, etc.) to simulate responsive layouts without a
  physical device
- **Session Recording**: All tool calls are automatically recorded and exportable as runnable WebdriverIO JS

### Mobile App Automation (iOS/Android)

- **Native App Testing**: Test iOS (.app/.ipa) and Android (.apk) apps via Appium
- **Touch Gestures**: Tap, swipe, long-press, drag-and-drop
- **App Lifecycle**: Launch, background, terminate, check app state
- **Context Switching**: Seamlessly switch between native and webview contexts for hybrid apps
- **Device Control**: Rotate, lock/unlock, geolocation, keyboard control, notifications
- **Cross-Platform Selectors**: Accessibility IDs, XPath, UiAutomator (Android), Predicates (iOS)

### Trace Debugging

- **Debug a failed test from its trace**: Read a WebdriverIO DevTools `trace.zip` from WebdriverIO, Selenium, Nightwatch or Python runs, a small piece at a time, with no browser
- **Small answers**: Each result is capped at 8000 characters unless the agent asks for more
- **Masked secrets**: Typed passwords and credential headers come back as `••••`

## Available Tools

Tools are gated by default: the rarely used groups (mocks, cookies, device emulation, extensions, attaching, the raw element list, cloud app uploads, trace debugging) stay hidden until the agent calls `enable_tools` (`groups: ['all']` adds every group), and platform-only tools stay hidden until a session of that platform starts (gestures, contexts, `get_app_state`, `rotate_device`, `hide_keyboard` and `get_elements` for iOS/Android; `execute_electron_script`, `trigger_electron_deeplink`, `get_elements` and the deprecated `get_accessibility_tree` for Electron). `select_option` and `press_key` are browser-only: they stay listed before any session starts and are hidden only during mobile and Electron sessions. With several live sessions, tools are listed for the union of their platforms. Gating needs a client that re-fetches the tool list on `tools/list_changed`.
Set `WDIO_MCP_TOOLS=all`, or start the server with `--all-tools`, to list every tool from the start. Use it for clients that do not re-fetch the tool list on `tools/list_changed`, such as Codex. To list only some groups from the start, name them: `WDIO_MCP_TOOLS=traces` or `WDIO_MCP_TOOLS=traces,mocks`; the other groups still wait for `enable_tools`. For Codex:

```toml
[mcp_servers.wdio-mcp]
command = "npx"
args = ["@wdio/mcp@latest", "--all-tools"]
```
Set `WDIO_MCP_NETWORK_LOGS` to configure the default Chromium network/performance log capture mode for `start_session`: `none` (default, off), `failures` (`Network.loadingFailed` and `Network.responseReceived` entries with HTTP status `>= 400`), or `all` (every Chromium `performance` log entry). Individual sessions can override this default via `start_session({ networkLogs: 'none' | 'failures' | 'all' })`.

| Tool           | Description                                                                                                       |
|----------------|-------------------------------------------------------------------------------------------------------------------|
| `enable_tools` | Add a group of tools, or every group with `all`: `mocks`, `cookies`, `device`, `extensions`, `attach`, `elements`, `cloud-apps`, `traces`                          |

### Session Management

| Tool             | Description                                                                                                                                                            |
|------------------|------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| `start_session`  | Start a browser, local Electron application, or mobile app session; `attach: true` retains the existing Chrome CDP connection mode. Optional `name` and `onExisting: "close" \| "keep"` (`keep` runs it alongside existing sessions; the new session is not made the default) |
| `attach_session` | Attach to an existing remote WebDriver/Appium session by `sessionId` without creating a new session; optional `name` and `onExisting`. With only a `name`, looks up a live session |
| `launch_chrome`  | Launch a new Chrome instance with remote debugging enabled (for use with `start_session({ attach: true })`)                                                            |
| `close_session`  | Close or detach from the default session, or the one named by the optional `session` target (supports `detach: true` to disconnect without terminating) |
| `emulate_device` | Emulate a mobile/tablet device preset (viewport, DPR, UA, touch); requires BiDi session                                                                                |
| `open_web_extension` | Install a web extension through WebDriver BiDi and open one of its extension pages so normal page tools can drive its UI                                           |

#### Multiple sessions

By default the server keeps one session: starting a new one closes the previous one. To run sessions side by side, pass `onExisting: "keep"` and a `name` to `start_session`. The new session is not made the default, so the original keeps answering calls that omit a target.

Every session-bound tool accepts an optional `session` argument, either a name or a sessionId (sessionId is matched first). Omitting it uses the default session, and targeting a session never changes the default. When a call is targeted, or more than one session is live, the result starts with `[session: name (id8)]`. Calls to the same session queue and run in order; calls to different sessions run concurrently. An unknown target, or no default session while others are live, returns an error that lists the live sessions. Names are scoped to one server process. The `wdio://session/current/*` resources always refer to the default session.

```
start_session({ platform: "browser", browser: "chrome", name: "alice" })
start_session({ platform: "browser", browser: "chrome", name: "bob", onExisting: "keep" })
navigate({ url: "https://example.com", session: "bob" })
```

### Navigation & Page Interaction (Web & Mobile)

| Tool                     | Description                                                                                                                                                                                            |
|--------------------------|--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| `navigate`               | Navigate to a URL. In browsers the result shows the new page's interactive elements with refs                                                                                                         |
| `snapshot`               | The page as an accessibility tree with refs (`button "Save" [ref=e3]`), interactive elements by default (plain text is dropped, `full: true` shows it); pass refs to `perform_actions` for several steps; `find` returns only the parts containing a text (link targets included), `full: true` adds all text, `viewport: true` keeps only what is on screen, `selectors: true` ends each ref with a selector for test code. Works for apps too (the screen's accessibility tree). |
| `get_elements`           | Accessibility tree with refs and a ready-to-use selector on each actionable line. Supports `inViewportOnly` (default: false); output is capped at 12000 characters. Mobile and Electron sessions only (on web, `snapshot` with `selectors: true`); by default, listed after `enable_tools({ groups: ['elements'] })`, use `snapshot` first                                                          |
| `get_accessibility_tree` | Deprecated, removed in v5; use `snapshot`. Get the accessibility tree with roles, names, and selectors. Electron-only; browsers use `snapshot`                                                                                                    |
| `get_screenshot`         | Take a screenshot of the current page or screen (base64-encoded, auto-resized to max 2000px / 1MB)                                                                                                     |
| `get_tabs`               | List all open browser tabs with handle, title, URL, and active status. Browser-only.                                                                                                                   |
| `scroll`                 | Scroll in a direction (up/down) by specified pixels. Browser-only.                                                                                                                                     |
| `execute_script`         | Execute arbitrary JavaScript in the browser, or Appium mobile commands on devices                                                                                                                      |
| `execute_electron_script` | Execute privileged JavaScript in the Electron main process (Electron sessions only)                                                                                                                   |
| `trigger_electron_deeplink` | Trigger an Electron deeplink whose scheme was explicitly configured at session start                                                                                                                 |
| `mock` | Configure a session-scoped mock: an Electron main-process API function or a browser network request |
| `get_mock_calls` | Inspect call arguments (Electron) or intercepted request records (browser) for a session-scoped mock |
| `manage_mock` | Clear, reset, or restore a session-scoped mock |
| `switch_tab`             | Switch to a different browser tab by handle or 0-based index. Browser-only.                                                                                                                            |
| `switch_frame`           | Switch into an iframe by CSS/XPath selector, or back to the top-level frame if no selector is given. Browser-only.                                                                                     |

### Element Interaction (Web & Mobile)

| Tool              | Description                                                                                         |
|-------------------|-----------------------------------------------------------------------------------------------------|
| `click_element`   | Click an element                                                                                    |
| `set_value`       | Replace the text of an input or textarea                                                            |
| `select_option`   | Select an option of a `<select>` by its text; for several steps use `perform_actions`. Browser-only. |
| `press_key`       | Press a key or combination (`Enter`, `Control+a`) in the focused element, optionally `times` (1-100) to repeat it; for several steps use `perform_actions`. Browser-only. |
| `perform_actions` | Run several clicks, fills, selects, checks and key presses (`press` accepts `times` to repeat) in one call; stops at the first failure, when a step loads a new page, or before a key press that follows a click, select, check or uncheck that changed the page. Works for apps too (select, check and uncheck are web-only). |

`click_element`, `set_value`, `tap_element` and `perform_actions` take a ref from `snapshot` (`e12`) as well as a selector, in browsers and apps, and each result lists what the action changed on the page or screen: new or changed elements with their refs, or the page it navigated to. An agent rarely needs a separate screenshot or snapshot to see the effect.

Recommended workflow (also sent to clients as server instructions):

- `snapshot`, then act with refs.
- Several steps in a row (fill a form, then submit): one `perform_actions` call.
- Refs from the latest result stay valid until the page changes.

### Cookie Management (Web)

| Tool             | Description                                                         |
|------------------|---------------------------------------------------------------------|
| `get_cookies`    | Get all cookies for the current session, or a single cookie by name |
| `set_cookie`     | Set a cookie with name, value, and optional attributes              |
| `delete_cookies` | Delete all cookies or a specific cookie                             |

### Mobile Gestures (iOS/Android)

| Tool            | Description                               |
|-----------------|-------------------------------------------|
| `tap_element`   | Tap an element by selector or coordinates |
| `swipe`         | Swipe in a direction (up/down/left/right) |
| `drag_and_drop` | Drag from one location to another         |

### Context Switching (Hybrid Apps)

| Tool             | Description                                                                             |
|------------------|-----------------------------------------------------------------------------------------|
| `get_contexts`   | List available automation contexts (NATIVE_APP, WEBVIEW_*) and the currently active one |
| `switch_context` | Switch between native and webview contexts                                              |

### Device Control (iOS/Android)

| Tool              | Description                                                                                             |
|-------------------|---------------------------------------------------------------------------------------------------------|
| `get_app_state`   | Get the current lifecycle state of a mobile app (not installed / not running / background / foreground) |
| `rotate_device`   | Rotate to portrait or landscape                                                                         |
| `hide_keyboard`   | Hide on-screen keyboard                                                                                 |
| `set_geolocation` | Set device GPS location                                                                                 |

### Documentation Search

| Tool         | Description                                                                                                                     |
|--------------|---------------------------------------------------------------------------------------------------------------------------------|
| `query_docs` | Search the official WebdriverIO documentation and return the most relevant excerpts with page, section and source URL. `query` is required (2-3 distinctive keywords — a sentence dilutes the ranking); `limit` defaults to 5 (max 20); `fullPage` (default: false) returns the full matched pages instead of excerpts. Session-independent |

### Trace Debugging (after `enable_tools`)

These tools read a trace that a WebdriverIO DevTools adapter wrote (WebdriverIO, Selenium, Nightwatch or Python), or that this server recorded, so an agent can find why a test failed without loading the whole zip. They need no session. Each result is at most 8000 characters unless the agent passes a larger `maxChars`, lists come a page at a time with a `nextCursor`, and every result is wrapped in a `<trace-data-ID>` block that marks it as recorded data, not instructions.

They work in any MCP client, with any model that calls tools. The agent adds them with `enable_tools` (`groups: ['traces']`). A client that never fetches the tool list again, such as Codex, needs them listed from the start: set `WDIO_MCP_TOOLS=traces`, which lists the trace tools and keeps the other groups hidden. Set `WDIO_MCP_TRACE_ROOTS` to an absolute path, since a relative one resolves from wherever the client starts the server. The tools need no account or API key: they read files on your machine. They read the `trace.zip` files that a DevTools adapter writes in trace mode (`mode: 'trace'`); live mode writes none. Setup for Claude Code, Cursor, VS Code and other clients, downloading traces from CI, and what an investigation costs in tokens: [Debug with a Coding Agent](https://webdriver.io/docs/devtools/debug-with-an-agent).

| Tool                    | Description                                                                                                                                                   |
|-------------------------|---------------------------------------------------------------------------------------------------------------------------------------------------------------|
| `trace_open`            | Open a zip, a run's output folder (pick the test with `uid` and `specFile`), or an https URL such as an OpenTelemetry span's `devtools.artifact.url`. Returns the trace id the other tools take and a summary: outcome, first error, failed tests |
| `trace_errors`          | Every error by time: failed actions and steps, console errors, failed requests, each with the `callId` to inspect                                            |
| `trace_actions`         | The actions in order; filter by status, by a test or step `callId`, or by time                                                                               |
| `trace_action`          | One action in full: arguments, result, the error with expected and actual, and the test source around its call site                                        |
| `trace_console`         | Console and test output, errors only unless `levels` says otherwise (`[]` for all), with counts per level; filter by text, source, or around an action      |
| `trace_network`         | Requests with status and timing, no headers or bodies; filter by status kind, URL, or around an action                                                       |
| `trace_network_request` | One request: headers, timings, and its response body when `body` is set                                                                                      |
| `trace_snapshot`        | The accessibility tree with locators at an action, as the page was then; scope it to a locator or text                                                      |
| `trace_screenshot`      | The screenshot at an action as an image, longest side at most `maxEdge` (1024 by default)                                                                    |
| `trace_transcript`      | The trace's `transcript.md`, a page of lines at a time                                                                                                       |
| `trace_list`            | The tests in a run's output folder, failed first, with outcome, attempts and zip; takes a folder, not a trace id                                            |
| `trace_timeline`        | Actions, console lines and requests merged in time order, in a window or around an action                                                                    |
| `trace_source`          | The test source the trace captured, around an action's call site or a file and line                                                                          |
| `trace_compare`         | Where two open traces first part: each side's action there with its error, the console and requests around it, and a count of what differs after             |

| Variable                 | Default               | Description                                                                                         |
|--------------------------|-----------------------|-----------------------------------------------------------------------------------------------------|
| `WDIO_MCP_TRACE_ROOTS`   | the working directory | Comma-separated folders `trace_open` may read                                                       |
| `WDIO_MCP_TRACE_HOSTS`   | none                  | Comma-separated hosts `trace_open` may fetch an https trace from                                    |
| `WDIO_MCP_TRACE_REDACT`  | on                    | `off` returns typed passwords and credential headers as recorded                                    |
| `WDIO_MCP_TRACE_REDACT_HEADERS` | none           | Comma-separated header names masked like `Authorization`                                            |
| `WDIO_MCP_TRACE_REDACT_QUERY_PARAMS` | none      | Comma-separated query parameter names whose values are masked in every URL and text                 |
| `WDIO_MCP_TRACE_REDACT_BODY_FIELDS` | none       | Comma-separated JSON keys and form fields whose values are masked                                   |
| `WDIO_MCP_TRACE_REDACT_TEXTS` | none             | Comma-separated literal values, 4 characters or more, masked wherever they appear                   |

Whatever a tool returns is sent to your model provider. Typed passwords and the `Authorization`, `Proxy-Authorization`, `Cookie` and `Set-Cookie` headers are masked as the tools read the trace, but the file itself is unchanged and screenshots are not masked; mask values when the run is recorded (`maskInputs`, on by default in every adapter) to keep them out of the file. `trace_open` also reads the zips this server records with `start_session({ trace: true })` (see [Trace Recording](#trace-recording)).

### MCP Resources (read-only, no tool call needed)

| Resource                                      | Description                                              |
|-----------------------------------------------|----------------------------------------------------------|
| `wdio://sessions`                             | Index of all recorded sessions                           |
| `wdio://session/current/steps`                | Step log for the default session                          |
| `wdio://session/current/code`                 | Generated runnable WebdriverIO JS for the default session |
| `wdio://session/{id}/steps`                   | Step log for any past session by ID                      |
| `wdio://session/{id}/code`                    | Generated JS for any past session by ID                  |
| `wdio://session/current/elements`             | Accessibility tree with selectors (viewport-only, capped at 12000 characters) |
| `wdio://session/current/accessibility`        | Accessibility tree (deprecated, removed in v5; use `snapshot`) |
| `wdio://session/current/screenshot`           | Screenshot (base64)                                      |
| `wdio://session/current/cookies`              | Browser cookies                                          |
| `wdio://session/current/tabs`                 | Open browser tabs                                        |
| `wdio://session/current/contexts`             | Native/webview contexts (mobile)                         |
| `wdio://session/current/context`              | Currently active context (mobile)                        |
| `wdio://session/current/app-state/{bundleId}` | Mobile app lifecycle state for a given bundle ID         |
| `wdio://session/current/geolocation`          | Device geolocation                                       |
| `wdio://session/current/capabilities`         | Resolved WebDriver capabilities for the default session   |
| `wdio://session/current/logs`                 | Crash/console logs for the default session. Auto-detects session type — browser: console logs + JS exceptions; Android: logcat; iOS: crashlog + syslog |
| `wdio://browserstack/local-binary`            | BrowserStack Local binary download URL and start command |
| `wdio://saucelabs/local-binary`               | Sauce Connect binary download URL and start command      |
| `wdio://testmu/local-binary`                  | TestMu Tunnel binary download URL and start command       |
| `wdio://testingbot/local-binary`              | TestingBot Tunnel JAR download URL and start command (Java 11+) |
| `wdio://docs/index`                           | Every page of the official WebdriverIO documentation as tab-separated title, source path and slug |
| `wdio://docs/page/{slug}`                     | Full markdown of one documentation page, truncated at 40000 characters. Slugs come from `wdio://docs/index` ("~" in place of "/") |

## Usage Examples

### Real-World Test Cases

**Example 1: Testing Demo Android App (Book Scanning)**

```
Test the Demo Android app at C:\Users\demo-liveApiGbRegionNonMinifiedRelease-3018788.apk on emulator-5554:
1. Start the app with auto-grant permissions
2. Get visible elements on the onboarding screen
3. Tap "Skip" to bypass onboarding
4. Verify main screen loads
5. Take a screenshot
```

**Example 2: Testing World of Books E-commerce Site**

```
You are a Testing expert, and want to assess the basic workflows of worldofbooks.com:
- Open World of Books (accept all cookies)
- Snapshot the page to see navigation structure
- Search for a fiction book
- Choose one and validate if there are NEW and used book options
- Report your findings at the end
```

### Browser Automation

**Basic web testing prompt:**

```
You are a Testing expert, and want to assess the basic workflows of a web application:
- Open World of Books (accept all cookies)
- Search for a fiction book
- Choose one and validate if there are NEW and used book options
- Report your findings at the end
```

**Browser configuration options:**

```javascript
// Default settings (headed mode, 1280x1080)
start_session({platform: 'browser'})

// Firefox
start_session({platform: 'browser', browser: 'firefox'})

// Edge
start_session({platform: 'browser', browser: 'edge'})

// Safari (headed only; requires macOS)
start_session({platform: 'browser', browser: 'safari'})

// Headless mode
start_session({platform: 'browser', headless: true})

// Custom dimensions
start_session({platform: 'browser', windowWidth: 1920, windowHeight: 1080})

// Pass custom capabilities (e.g. Chrome extensions, profile, prefs)
start_session({
    platform: 'browser',
    headless: false,
    capabilities: {
        'goog:chromeOptions': {
            args: ['--user-data-dir=/tmp/wdio-mcp-profile', '--load-extension=/path/to/unpacked-extension']
        }
    }
})
```

### Mocking

Mocking is available through `mock`, `get_mock_calls`, and `manage_mock` (by default, listed after `enable_tools({ groups: ['mocks'] })`), for both Electron main-process API functions and browser network requests.

`mockType` accepts `'electron'` or `'browser'`. Browser mocks are the default in WebDriver sessions when `mockType` is omitted. Electron sessions require an explicit selection because they can target both kinds of mocks. iOS/Android Appium sessions do not support mocking.

```js
mock({
  mockType: 'electron', apiName: 'dialog', funcName: 'showOpenDialog',
  behavior: 'mockResolvedValue', value: { canceled: false, filePaths: ['/tmp/example.txt'] }
})
// Interact with the renderer to open the application's file picker, then inspect its calls.
get_mock_calls({ mockType: 'electron', apiName: 'dialog', funcName: 'showOpenDialog' })
manage_mock({ mockType: 'electron', apiName: 'dialog', funcName: 'showOpenDialog', action: 'restore' })
```

Electron `behavior` defaults to `mockReturnValue`; `mockResolvedValue` and `mockRejectedValue` support async APIs. Each has a `Once` variant for queued responses. Repeated configuration preserves the existing mock and call history. Values must be JSON; omit `value` for `undefined`. `clear` removes call history, `reset` also removes behavior and queued responses, and `restore` reinstates the original function. These tools support individual API functions; class mocks and arbitrary mock implementations are not exposed.

Browser mocks intercept network requests matching a `url` glob (for example `**/api/todos`) with an optional `method` filter. `behavior` is optional: omit it to passively record matching requests without altering them — the mock still continues every request. `respond` and `respondOnce` require `value` (the JSON response body) and accept optional `statusCode` and `headers`; `abort`/`abortOnce` fail the request, and `redirect`/`redirectOnce` send it to the URL in `value`. `get_mock_calls` returns `{ calls, callCount }` for the intercepted requests, and `manage_mock` takes `clear`, `reset`, or `restore`.

```js
start_session({ platform: 'browser', browser: 'chrome' })

// Observe-only: record every request to /api/todos without changing responses.
mock({ mockType: 'browser', url: '**/api/todos' })
navigate({ url: 'https://example.com/todos' })
get_mock_calls({ mockType: 'browser', url: '**/api/todos' })

// Or overwrite the response instead.
mock({ mockType: 'browser', url: '**/api/todos', method: 'GET', behavior: 'respond', value: [{ id: 1, title: 'Buy milk' }], statusCode: 200 })

// Interact with the page, then inspect the intercepted requests.
get_mock_calls({ mockType: 'browser', url: '**/api/todos', method: 'GET' })
manage_mock({ mockType: 'browser', url: '**/api/todos', method: 'GET', action: 'restore' })
```

Browser mocks require a BiDi session. Browser sessions negotiate BiDi by default, except Safari and sessions with `wdio:enforceWebDriverClassic: true`; attached Chrome sessions negotiate BiDi too. In Electron sessions browser mocks additionally require BiDi. Handles belong to the active browser session and cannot be reused after it closes or is replaced. All three tools participate in tracing and generated replay.

### Electron applications

Electron support is local-only and uses the official `@wdio/electron-service` standalone lifecycle. It requires Node.js 22.23.4, 24.22.1, 26.12.1 or a later release of these lines, as the server does. Put service options such as `appBinaryPath`, `appEntryPoint`, and `appArgs` in `capabilities['wdio:electronServiceOptions']`; use top-level `electronRootDir` for the service's Electron Builder/Electron Forge discovery. When testing a binary outside the project, set `browserVersion` to the Electron version so the service can select a compatible Chromedriver.

```javascript
start_session({
  platform: 'electron',
  browserVersion: '33.2.1',
  capabilities: {
    'wdio:electronServiceOptions': {
      appBinaryPath: '/path/to/MyApp.app/Contents/MacOS/MyApp',
      appArgs: ['--disable-gpu']
    }
  }
})

// Privileged: this code runs in the Electron main process, not the renderer.
execute_electron_script({ script: 'return electron.app.getName()' })
```

Existing browser DOM tools work against the Electron renderer. `close_session` always tears down MCP-managed Electron sessions; `detach: true` is intentionally unsupported. Main/renderer log capture can be enabled with `captureMainProcessLogs` or `captureRendererLogs` plus `logDir`. To trigger an app deeplink, explicitly configure its URI scheme when starting the Electron session. The scheme has no colon and only URLs with that exact scheme can be dispatched:

```javascript
start_session({
  platform: 'electron',
  electronDeeplinkScheme: 'myapp',
  capabilities: {
    'wdio:electronServiceOptions': {
      appBinaryPath: '/path/to/MyApp.app/Contents/MacOS/MyApp'
    }
  }
})
trigger_electron_deeplink({ url: 'myapp://open/item' })
```

**Attach to a running Chrome instance:**

```
// First, launch Chrome with remote debugging enabled:
//
//   macOS (must quit Chrome first — open -a ignores args if Chrome is already running):
//     pkill -x "Google Chrome" && sleep 1
//     /Applications/Google\ Chrome.app/Contents/MacOS/Google\ Chrome \
//       --remote-debugging-port=9222 \
//       --user-data-dir=/tmp/chrome-debug &
//
//   Linux:
//     google-chrome --remote-debugging-port=9222 --user-data-dir=/tmp/chrome-debug &
//
//   Verify it's ready: curl http://localhost:9222/json/version
start_session({attach: true})
start_session({attach: true, port: 9333})
start_session({attach: true, port: 9222, navigationUrl: 'https://app.example.com'})
```

**Connect to an existing WebDriver endpoint:**

Use `provider: 'external'` when another process already owns the browser or webview lifecycle and exposes a W3C
WebDriver endpoint. This is useful for Selenium Grid sessions, externally managed browser drivers, or desktop apps like Tauri apps that
embed a webview and expose WebDriver separately. The MCP server connects to the endpoint; it does not launch or stop the
target application, start tunnels, or manage framework-specific setup.

```javascript
// Defaults to http://127.0.0.1:4445/ and browserName: 'chrome'
start_session({provider: 'external', platform: 'browser'})

// Custom WebDriver endpoint and capabilities
start_session({
    provider: 'external',
    platform: 'browser',
    webdriverConfig: {
        protocol: 'http',
        hostname: '127.0.0.1',
        port: 4445,
        path: '/'
    },
    capabilities: {
        browserName: 'tauri'
    }
})
```

For desktop webview apps such as Tauri, first start the app and its WebDriver bridge outside of this MCP server, then
pass the endpoint and the required capabilities. For example, a Tauri WebDriver bridge may require
`capabilities: {browserName: 'tauri'}`.

**Attach to an existing WebDriver or Appium session:**

Use `attach_session` when the session has already been created by another process. The MCP reuses the selected provider's
endpoint and credentials, registers the appropriate browser/mobile command set locally, and does not issue a new-session
request. Attached sessions are externally managed: `close_session()` detaches by default, while
`close_session({detach: false})` explicitly terminates the remote session.

```javascript
// Existing BrowserStack App Automate session
attach_session({
    provider: 'browserstack',
    platform: 'ios',
    sessionId: 'existing-browserstack-session-id',
    capabilities: {
        'appium:deviceName': 'iPhone 15',
        'appium:automationName': 'XCUITest'
    }
})

// Existing session on a local Appium server
attach_session({
    provider: 'local',
    platform: 'android',
    sessionId: 'existing-appium-session-id',
    appiumConfig: {
        protocol: 'http',
        host: '127.0.0.1',
        port: 4723,
        path: '/'
    }
})

// Existing mobile session on a custom W3C WebDriver endpoint
attach_session({
    provider: 'external',
    platform: 'ios',
    sessionId: 'existing-grid-session-id',
    webdriverConfig: {
        protocol: 'https',
        hostname: 'grid.example.com',
        port: 443,
        path: '/wd/hub'
    }
})
```

An existing cloud session must keep using the tunnel it was created with. `attach_session` never starts or stops a tunnel,
so keep the original tunnel process alive for as long as the session needs it.

**Device emulation (requires BiDi session):**

```
// Device emulation (requires BiDi session)
start_session({platform: 'browser', browser: 'chrome'})
emulate_device()                         // list available presets
emulate_device({device: 'iPhone 15'})    // activate emulation
emulate_device({device: 'Pixel 7'})      // switch device
emulate_device({device: 'reset'})        // restore desktop defaults
```

**Web extensions (requires BiDi session):**

```javascript
start_session({platform: 'browser', browser: 'chrome'})

open_web_extension({
    extensionData: {type: 'path', path: '/path/to/unpacked-extension'},
    path: 'options.html'
})

// Drive the extension UI with the normal page tools.
snapshot({selectors: true})
click_element({selector: '#save'})

// For remote/cloud sessions, send a packaged extension archive as base64.
open_web_extension({
    extensionData: {type: 'base64', value: '<base64-encoded-zip>'},
    path: 'options.html'
})
```

### Mobile App Automation

**Testing an iOS app on simulator:**

```
Test my iOS app located at /path/to/MyApp.app on iPhone 15 Pro simulator:
1. Start the app session
2. Tap the login button
3. Enter "testuser" in the username field
4. Take a screenshot of the home screen
5. Close the session
```

**Preserving app state between sessions:**

```
Test my Android app without resetting data:
1. Start app session with noReset: true and fullReset: false
2. App launches with existing login state and user data preserved
3. Run test scenarios
4. Close session (app remains installed with data intact)
```

**Testing an iOS app on real device:**

```
Test my iOS app on my physical iPhone:
1. Start app session with:
   - platform: iOS
   - appPath: /path/to/MyApp.ipa
   - deviceName: My iPhone
   - udid: 00008030-001234567890ABCD (your device's UDID)
   - platformVersion: 17.0
2. Run your test scenario
3. Close the session
```

**Testing an Android app:**

```
Test my Android app /path/to/app.apk on the Pixel_6_API_34 emulator:
1. Start the app with auto-grant permissions
2. Get elements to see the whole screen
3. Swipe up to scroll
4. Tap on the "Settings" button using text matching
5. Verify the settings screen is displayed
```

**Advanced element detection:**

```
Test my app and debug layout issues:
1. Start the app session
2. Get elements to see the whole screen, including off-screen elements that need scrolling
```

**Hybrid app testing (switching contexts):**

```
Test my hybrid app:
1. Start the Android app session
2. Tap "Open Web" button in native context
3. List available contexts
4. Switch to WEBVIEW context
5. Click the login button using CSS selector
6. Switch back to NATIVE_APP context
7. Verify we're back on the home screen
```

## Important Notes

⚠️ **Session Management:**

- Only one session (browser OR app) can be active at a time
- Always close sessions when done to free system resources
- To switch between browser and mobile, close the current session first
- Use `close_session({ detach: true })` to disconnect without terminating the session on the Appium server
- **State preservation** can be controlled with `noReset` and `fullReset` parameters during session creation
- Sessions created with `noReset: true` keep app data but are closed by `close_session`; pass `detach: true` to leave them running
- Sessions adopted with `attach_session` always detach on close unless `detach: false` is explicitly requested

⚠️ **Task Planning:**

- Break complex automation into smaller, focused operations
- Claude may consume message limits quickly with extensive automation

⚠️ **Mobile Automation:**

- Appium server must be running before starting mobile sessions
- Ensure emulators/simulators are running and devices are connected
- iOS automation requires macOS with Xcode installed
- **iOS Real Devices**: Testing on physical iOS devices requires the device's UDID (40-character unique identifier). See
  Prerequisites section for how to find your UDID

## Selector Syntax Quick Reference

**Web (CSS/XPath):**

- CSS: `button.my-class`, `#element-id`
- XPath: `//button[@class='my-class']`
- Text: `button=Exact text`, `a*=Contains text`

**Mobile (Cross-Platform):**

- Accessibility ID: `~loginButton` (works on both iOS and Android)
- Android UiAutomator: `android=new UiSelector().text("Login")`
- iOS Predicate: `-ios predicate string:label == "Login" AND visible == 1`
- XPath: `//android.widget.Button[@text="Login"]`

## Advanced Features

### App State Preservation

**State Preservation with noReset/fullReset:**
Control app state when creating new sessions using the `noReset` and `fullReset` parameters:

| noReset | fullReset | Behavior                                              |
|---------|-----------|-------------------------------------------------------|
| `true`  | `false`   | Preserve state: App stays installed, data preserved   |
| `false` | `false`   | Clear app data but keep app installed (default)       |
| `false` | `true`    | Full reset: Uninstall and reinstall app (clean slate) |

**Example with state preservation:**

```javascript
// Preserve login state between test runs
start_session({
    platform: 'android',
    appPath: '/path/to/app.apk',
    deviceName: 'emulator-5554',
    noReset: true,         // Don't reset app state
    fullReset: false,      // Don't uninstall
    autoGrantPermissions: true,
    capabilities: {
        'appium:chromedriverExecutable': '/path/to/chromedriver',
        'appium:autoWebview': true
    }
})
// App launches with existing user data, login tokens, preferences intact
```

**Detach from Sessions:**
The `close_session` tool supports a `detach` parameter that disconnects from the session without terminating it on the
Appium server:

```javascript
// Detach without killing the session
close_session({detach: true})

// Explicit session termination (closes the app and removes session)
close_session({detach: false})
```

Sessions created with `noReset: true` are closed like any other; pass `detach: true` to leave them running.
Sessions adopted with `attach_session` are externally managed and detach by default; pass `detach: false` only when the
MCP should deliberately terminate the existing remote session.

This is particularly useful when:

* Preserving app state for manual testing continuation
* Debugging multi-step workflows (leave session running between tool invocations)
* Testing scenarios where you want the app to remain installed and in current state

### Smart Element Detection

- **Actionable elements only**: Only interactable elements get a ref and selector; layout containers (e.g. Android ViewGroup, FrameLayout) are not listed as targets
- **Best locator per element**: Each actionable line ends with its most stable selector (accessibility ID, resource ID,
  text, XPath, or a platform-specific strategy)
- **Viewport filtering**: Control whether to get only visible elements or all elements including off-screen
- **UI hierarchy**: Output is an accessibility tree, so lists, tab bars and sections keep their structure

### Automatic Permission & Alert Handling

Both iOS and Android sessions now support automatic handling of system permissions and alerts:

- `autoGrantPermissions` (default: true): Automatically grants app permissions (camera, location, etc.)
- `autoAcceptAlerts` (default: true): Automatically accepts system alerts and dialogs
- `autoDismissAlerts` (optional): Set to true to dismiss alerts instead of accepting them

This eliminates the need to manually handle permission popups during automated testing.

## Technical Details

- **Built with:** TypeScript, WebDriverIO, Appium
- **Browser Support:** Chrome, Firefox, Edge (headed/headless, automated driver management), Safari (headed only; macOS)
- **Mobile Support:** iOS (XCUITest) and Android (UiAutomator2/Espresso)
- **Protocol:** Model Context Protocol (MCP) for Claude Desktop integration
- **Session Model:** One default session, with optional named sessions running alongside (browser or mobile app)
- **Data Format:** TOON (Token-Oriented Object Notation) for efficient LLM communication
- **Element Detection:** XML-based page source parsing with intelligent filtering and multi-strategy locator generation

### Session Recording & Code Export

Every tool call is automatically recorded to a session history. You can inspect sessions and export runnable code via
MCP resources — no extra tool calls needed:

- `wdio://sessions` — lists all recorded sessions with type, timestamps, and step count
- `wdio://session/current/steps` — step log for the default session
- `wdio://session/current/code` — generated runnable WebdriverIO JS for the default session
- `wdio://session/{sessionId}/steps` — step log for any past session by ID
- `wdio://session/{sessionId}/code` — generated JS for any past session by ID

The generated script reconstructs the full session — including capabilities, navigation, clicks, and inputs — as a
standalone `import { remote } from 'webdriverio'` file. For cloud provider sessions it includes the full try/catch/finally
with automatic session result marking via the provider's REST API.

### Trace Recording

Passing `trace: true` to `start_session` produces a Playwright-compatible `.trace` zip in the `.trace/` directory when
the session closes. The zip is playable at [player.vibium.dev](https://player.vibium.dev) and shows a filmstrip of
screenshots alongside the action timeline.

**How screenshots are timed**

Appium's `takeScreenshot` round-trip takes 700–1300 ms on a local emulator, which is long enough for the previous
action's animations to settle. We exploit this: each screenshot is captured **before** the next action fires, so what
the Appium server returns is already the settled result of the prior action.

The tricky part is making the trace player show that screenshot under the right action. The player associates a
`screencast-frame` event with whichever action's time window contains the frame's `timestamp` field. If the timestamp
is set to "now" (capture time), it falls before the current action's `startTime` and the player labels it as the
*before* state of the next action — one action out of sync.

The fix: stamp each `screencast-frame` with `lastAfterEndTime` — the `endTime` of the action that just completed. That
places the frame inside the previous action's window, so the player shows it as the result of that action, not the
precursor to the next one.

```
Timeline (monotonic ms):

  prev.endTime ← frame timestamp stamped here
        │
        │   [screenshot captured here — shows settled state after prev action]
        │
  curr.startTime
        │
        │   [action executes]
        │
  curr.endTime ← next frame will be stamped here
```

The final screenshot at session close is stamped with the last action's `endTime`, so it renders under that action
rather than appearing as an orphaned frame after the timeline ends.

### Session Logs

The `wdio://session/current/logs` resource returns crash reports, console errors, and system logs for the current
session, auto-detecting the session type to fetch the right log buffer:

| Session Type | Log Sources                          | Contents                                              |
|-------------|--------------------------------------|-------------------------------------------------------|
| Browser     | `getLogs('browser')`                | Console output + uncaught JS exceptions               |
| Android     | `getLogs('logcat')`                 | System logs, crash dumps, fatal exceptions            |
| iOS         | `getLogs('crashlog')` + `getLogs('syslog')` | Crash/panic reports + system diagnostics    |

> **Note:** Reading this resource **clears the log buffer** (per the WebDriver spec). Subsequent reads return only entries
> accumulated since the last read. Browser logs require Chromium (Chrome/Edge) — Firefox and Safari do not support the
> `getLogs` command.

The response is JSON with `sessionType`, `logTypes` (available log types), and `entries` — each entry includes `level`,
`message`, `timestamp` (Unix ms), and `timestampISO`.

## Troubleshooting

**Browser automation not working?**

- Ensure Chrome, Firefox, Edge, or Safari is installed (Safari requires macOS)
- Try restarting Claude Desktop completely
- Check that no other WebDriver instances are running

**Mobile automation not working?**

- Verify Appium server is running: `appium`
- Check device/emulator is running: `adb devices` (Android) or Xcode Devices (iOS)
- Ensure correct platform drivers are installed
- Verify app path is correct and accessible

**Found issues or have suggestions?** Please share your feedback!
