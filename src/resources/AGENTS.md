# src/resources — resource rules

## Resources

URIs are the `uri` / `template` fields in `*.resource.ts`, registered in `src/create-server.ts`. Templates (`ResourceTemplate` with `list: undefined`) appear only in `resources/templates/list`, not `resources/list`. Resources set `mimeType` in the response.

Use path-segment templates (`{param}`). In `@modelcontextprotocol/server` a `{?query}` template does not match when a listed parameter is omitted or an extra one is added, so the read fails with "Resource not found"; expose optional parameters through a tool.

Several `get_*` tools are thin wrappers over a `read*()` exported here. A failure comes back as `mimeType: 'text/plain'` with an `Error` message; `readScreenshot` base64-encodes that message into `blob`. The tool detects it by the `Error` prefix (`src/tools/get-tabs.tool.ts`) or by mime type (`src/tools/screenshot.tool.ts`), so keep both.

Resource handlers are registered directly on the server, so they skip `withSessionTarget`: live page-state handlers read the default session and do not wait in its queue. A handler that changes driver state wraps its read in `runInSessionQueue`, as `tabs.resource.ts` does because a classic tab read switches windows.
