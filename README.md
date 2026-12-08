# Partner API upgrade lab

A fictional supplier changes its catalogue pagination. The legacy partner receives HTTP 200 and imports two products out of five. The corrected release keeps page numbers on v1 and adds an opt-in v2 route for cursors.

## Run the customer-call walkthrough

With Node.js 24 and the .NET 10 SDK installed, run from the repository root:

```sh
npm ci
npm run demo
npm test
```

The CLI reproduces the short import with the actual legacy client, shows the missing continuation field, verifies the first and final pages with Pact, then imports the complete catalogue with both clients. It starts the two ASP.NET Core modes on ephemeral loopback ports and stops them on exit. The broken candidate is a local mode, and the default provider serves the corrected contract.

[Captured walkthrough](docs/walkthrough.txt) · [One-page migration guide](docs/partner-migration.md)

## Release checks

| Check | Broken candidate | Corrected provider |
| --- | --- | --- |
| Legacy client | HTTP 200, one request, `P-001` and `P-002` | HTTP 200 on three requests, all five IDs exactly once |
| v1 Pact, first and final pages | Both return HTTP 200 and fail on missing `nextPage` | Passes with `nextPage: 2` and final `nextPage: null` |
| Cursor client | Outside the reproduction | HTTP 200 on three requests, all five IDs exactly once |
| OpenAPI response schemas | v1 rejects the response missing `nextPage` | Both schemas validate every page |

The Pact file is generated from the legacy client's actual page reader. The same file is verified against both running providers. The test counts the candidate as reproduced only if both Pact interactions report the missing `nextPage` and no other mismatch. GitHub Actions runs the tests and compares the CLI output with the captured walkthrough. The demo and tests use local processes and synthetic fixtures.

[v1 OpenAPI](openapi/v1.json) · [v2 OpenAPI](openapi/v2.json)
