# src/utils — docs search rules

## Documentation Search

`query_docs` answers WebdriverIO API/config questions from the official docs corpus (URL in `src/utils/docs-index.ts`) without injecting it into context.

- The corpus is fetched lazily and cached with an ETag sidecar (`src/utils/docs-index.ts` owns the URL, file names and TTL); `WDIO_MCP_CACHE_DIR` relocates the cache (the tests rely on this).
- **Mechanism is test-enforced; do not restate it here.** `tests/utils/docs-index.test.ts` guards
  fence-aware chunking, one path per page, both `waitUntil` pages resolving apart, and `/docs/mcp/*`
  staying out of the top 3 of a framework question. Weights and factors live beside their constants
  in `src/utils/docs-index.ts`. Breaking any of them fails a test — read the test, not this file.
- **Keyword queries are the supported form, and the tool description is the interface.** It names the
  working examples, warns that a sentence dilutes ranking and that a word can collide with an
  unrelated page (`wire` → Wire Protocol), and points at both resources. Ranking changes must be
  reflected there — a mechanism the agent is not told about does not exist.
- A rare-term idf gate and a coverage multiplier were reportedly measured and rejected; the measurements are not in the repo, so re-measure before re-proposing either.
- The ranking tests read the live corpus from the `~/.wdio-mcp` cache via `docsCacheDir()` and
  `it.skipIf` out when it is absent; to run them locally, populate the cache with the curl command from the "Fetch Docs Corpus" step in `.github/workflows/test.yml`;
  `.github/workflows/test.yml` curls the corpus before `pnpm test` so CI runs the gate. Upstream
  corpus drift can fail these tests — accepted risk; refresh the pinned expectations (chunk bounds,
  path count, EXPECTATIONS rows) in `tests/utils/docs-index.test.ts` when it happens.
- `.github/workflows/test.yml` hardcodes the corpus URL and cache path; change it together with `DOCS_URL` / `CACHE_FILE` / `docsCacheDir()`. A stale path makes the live tests skip while CI stays green, and a stale URL tests the old corpus.
