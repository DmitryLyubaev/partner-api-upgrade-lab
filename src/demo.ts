import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { assertLegacyVerification, generateLegacyPact, verifyLegacyPact } from "./lab/contract.js";
import { startProvider } from "./lab/provider.js";
import { importWithCursor } from "./partners/cursor.js";
import { getLegacyPage, importLegacy } from "./partners/legacy.js";
import type { ImportResult } from "./partners/http.js";

function showImport(label: string, result: ImportResult, expected: string[], statuses: number[]): void {
  const ids = result.products.map(item => item.id);
  const observed = result.requests.map(request => request.status);
  assert.deepEqual(ids, expected);
  assert.equal(new Set(ids).size, ids.length);
  assert.deepEqual(observed, statuses);
  console.log(`${label} | HTTP ${observed.join(", ")} | imported ${ids.join(", ")} | ${ids.length}/5`);
}

const expected = ["P-001", "P-002", "P-003", "P-004", "P-005"];
const directory = await mkdtemp(join(tmpdir(), "partner-api-demo-"));
try {
  console.log("Synthetic supplier catalogue | 5 products | page size 2");
  const candidate = await startProvider("candidate");
  let pact: string;
  try {
    showImport("1. Reproduce with the legacy client", await importLegacy(candidate.origin), expected.slice(0, 2), [200]);
    const sample = await getLegacyPage(candidate.origin, 1);
    assert.equal(sample.request.status, 200);
    assert.equal(Object.hasOwn(sample.body, "nextPage"), false);
    assert.equal(Object.hasOwn(sample.body, "nextCursor"), true);
    console.log("2. Inspect the v1 response | items + nextCursor | nextPage missing");
    pact = await generateLegacyPact(directory);
    assertLegacyVerification(await verifyLegacyPact(candidate.origin, pact), "candidate");
    console.log("   Candidate Pact | first and final pages: HTTP 200, missing nextPage");
  } finally {
    await candidate.stop();
  }

  const corrected = await startProvider("corrected");
  try {
    assertLegacyVerification(await verifyLegacyPact(corrected.origin, pact), "corrected");
    console.log("3. Verify the corrected API | v1 Pact passes for the first and final pages");
    showImport("   Unchanged v1 client", await importLegacy(corrected.origin), expected, [200, 200, 200]);
    showImport("   Opt-in v2 client", await importWithCursor(corrected.origin), expected, [200, 200, 200]);
  } finally {
    await corrected.stop();
  }
  console.log("Upgrade check passed | five unique products from each client");
} finally {
  await rm(directory, { recursive: true, force: true });
}
