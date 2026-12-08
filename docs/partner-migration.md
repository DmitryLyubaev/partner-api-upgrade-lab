# Catalogue pagination migration guide

## Continue with v1

Keep calling `GET /v1/catalogue?page=1&pageSize=2` and pass the returned `nextPage` as the next `page`. Each response contains `items` and `nextPage`. A final `nextPage: null` marks a complete import. The corrected release supports this flow without any client change. [v1 contract](../openapi/v1.json)

## Try v2

Start at `GET /v2/catalogue?pageSize=2`. Omit the `cursor` parameter on the first request. Sending `cursor=` returns HTTP 400. Pass each response's `nextCursor` back in the `cursor` query parameter, preserving the opaque value and keeping the same page size. Stop at an explicit `nextCursor: null`. The two versions return the same product IDs and names. [v2 contract](../openapi/v2.json)

## Validate before switching

1. Run v2 into a staging file or another disposable destination. Walk every page and check the continuation field as well as the HTTP status.
2. Compare the full list with a known-good v1 export. For the lab fixture, expect three pages containing 2, 2 and 1 products. The result must contain `P-001` through `P-005`, each exactly once. Treat duplicates, missing IDs or a missing continuation field as a failed validation.
3. Switch the import job to v2 only after those checks pass. Omit `cursor` on the first request of each import. Keep the tested v1 configuration available for rollback.

## Return to v1 if validation fails

Discard the staged v2 result. Restore the v1 endpoint and page-number client configuration, start at page 1, and verify the complete set again before replacing any live data. A v2 cursor cannot be used as a v1 page number.

The CLI shows the diagnosis in order. One successful HTTP request fetched the first two products, yet the candidate omitted `nextPage`. The corrected API preserves that field and lets the opt-in cursor client finish the same five-product import. [Walkthrough](walkthrough.txt)
