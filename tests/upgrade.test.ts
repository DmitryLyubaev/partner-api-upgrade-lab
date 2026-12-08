import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { Ajv2020 } from "ajv/dist/2020.js";
import { assertLegacyVerification, generateLegacyPact, verifyLegacyPact } from "../src/lab/contract.js";
import { startProvider } from "../src/lab/provider.js";
import { importWithCursor } from "../src/partners/cursor.js";
import { importLegacy } from "../src/partners/legacy.js";
import type { ImportResult } from "../src/partners/http.js";

let directory: string;
let candidate: Awaited<ReturnType<typeof startProvider>>;
let corrected: Awaited<ReturnType<typeof startProvider>>;
let pactFile: Promise<string> | undefined;
const allIds = ["P-001", "P-002", "P-003", "P-004", "P-005"];

before(async () => {
  directory = await mkdtemp(join(tmpdir(), "partner-api-tests-"));
  candidate = await startProvider("candidate");
  corrected = await startProvider("corrected");
});

after(async () => {
  await Promise.all([candidate?.stop(), corrected?.stop()]);
  if (directory) await rm(directory, { recursive: true, force: true });
});

function assertImport(result: ImportResult, ids: string[], codes: number[]): void {
  assert.deepEqual(result.products.map(item => item.id), ids);
  assert.equal(new Set(result.products.map(item => item.id)).size, ids.length);
  assert.deepEqual(result.requests.map(request => request.status), codes);
}

test("broken candidate silently imports only two products over one HTTP 200", async () => {
  const result = await importLegacy(candidate.origin);
  assertImport(result, allIds.slice(0, 2), [200]);
  assert.equal(result.requests[0]?.path, "/v1/catalogue?page=1&pageSize=2");
});

test("the corrected provider preserves the same legacy client across all three pages", async () => {
  const result = await importLegacy(corrected.origin);
  assertImport(result, allIds, [200, 200, 200]);
  assert.deepEqual(result.requests.map(request => request.path), [
    "/v1/catalogue?page=1&pageSize=2",
    "/v1/catalogue?page=2&pageSize=2",
    "/v1/catalogue?page=3&pageSize=2",
  ]);
});

test("the v2 client follows opaque cursors across all three pages", async () => {
  const result = await importWithCursor(corrected.origin);
  assertImport(result, allIds, [200, 200, 200]);
  assert.equal(result.requests[0]?.path, "/v2/catalogue?pageSize=2");
  for (const request of result.requests.slice(1)) assert.match(request.path, /[?&]cursor=[^&]+/);
});

test("the legacy Pact rejects the broken provider for missing nextPage on both pages", async () => {
  const file = await (pactFile ??= generateLegacyPact(directory));
  assertLegacyVerification(await verifyLegacyPact(candidate.origin, file), "candidate");
});

test("the same first-page and final-page Pact passes against the corrected provider", async () => {
  const file = await (pactFile ??= generateLegacyPact(directory));
  assertLegacyVerification(await verifyLegacyPact(corrected.origin, file), "corrected");
});

test("the versioned OpenAPI response schemas hold across every corrected page", async () => {
  const ajv = new Ajv2020();
  const legacy = await importLegacy(corrected.origin);
  const cursor = await importWithCursor(corrected.origin);
  for (const [version, result, continuation] of [
    ["v1", legacy, "nextPage"],
    ["v2", cursor, "nextCursor"],
  ] as const) {
    const doc = JSON.parse(await readFile(`openapi/${version}.json`, "utf8"));
    const schema = doc.paths[`/${version}/catalogue`].get.responses["200"].content["application/json"].schema;
    const validate = ajv.compile(schema);
    for (const [index, request] of result.requests.entries()) {
      const response = await fetch(new URL(request.path, corrected.origin), { signal: AbortSignal.timeout(5000) });
      assert.equal(response.status, 200);
      const body = await response.json() as Record<string, unknown>;
      assert.ok(validate(body), ajv.errorsText(validate.errors));
      if (index === result.requests.length - 1) assert.equal(body[continuation], null);
      else assert.notEqual(body[continuation], null);
    }

    if (version === "v1") {
      const broken = await fetch(new URL("/v1/catalogue?page=1&pageSize=2", candidate.origin), {
        signal: AbortSignal.timeout(5000),
      });
      assert.equal(broken.status, 200);
      assert.equal(validate(await broken.json()), false);
      assert.deepEqual(validate.errors?.map(error => error.params), [{ missingProperty: "nextPage" }]);
    }
  }
});
