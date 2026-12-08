import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { PactV3, MatchersV3 } from "@pact-foundation/pact";
import { getLegacyPage } from "../partners/legacy.js";
import type { ProviderMode } from "./provider.js";

const consumer = "LegacyPartner";
const provider = "SupplierCatalogue";
const interactions = [
  { description: "v1 catalogue first page", page: 1, ids: ["P-001", "P-002"], next: 2 },
  { description: "v1 catalogue final page", page: 3, ids: ["P-005"], next: null },
] as const;

interface PactReport {
  result: boolean;
  interactionResults: {
    description: string;
    mismatch?: {
      mismatches?: {
        type: string;
        path: string;
        mismatch: string;
      }[];
    };
  }[];
}

interface Verification {
  exitCode: number;
  report: PactReport;
}

export async function generateLegacyPact(directory: string): Promise<string> {
  const pact = new PactV3({ consumer, provider, dir: directory, logLevel: "error" });
  for (const interaction of interactions) {
    await pact
      .uponReceiving(interaction.description)
      .withRequest({
        method: "GET",
        path: "/v1/catalogue",
        query: { page: String(interaction.page), pageSize: "2" },
      })
      .willRespondWith({
        status: 200,
        headers: { "Content-Type": MatchersV3.regex("application/json(;.*)?", "application/json") },
        body: {
          items: interaction.ids.map(id => ({ id, name: MatchersV3.string("Synthetic product") })),
          nextPage: interaction.next === null ? MatchersV3.nullValue() : interaction.next,
        },
      })
      .executeTest(async ({ url }) => {
        const { body, request } = await getLegacyPage(url, interaction.page);
        assert.equal(request.status, 200);
        assert.deepEqual(body.items.map(item => item.id), interaction.ids);
        assert.equal(body.nextPage, interaction.next);
      });
  }
  return join(directory, `${consumer}-${provider}.json`);
}

export function verifyLegacyPact(origin: string, file: string): Promise<Verification> {
  // Isolate native verifier output, and read its structured interaction results.
  const script = fileURLToPath(new URL("./verify-provider.js", import.meta.url));
  return new Promise((accept, reject) => {
    execFile(process.execPath, [script, origin, file], {
      windowsHide: true,
      timeout: 20_000,
      maxBuffer: 1024 * 1024,
      env: { ...process.env, NO_COLOR: "1" },
    }, (error, stdout, stderr) => {
      if (error && typeof error.code !== "number") {
        reject(error);
        return;
      }
      const prefix = "PACT_REPORT ";
      const resultLine = stdout.split(/\r?\n/).find(line => line.startsWith(prefix));
      if (!resultLine) {
        reject(new Error(`Pact did not return an interaction report. ${stdout}${stderr}`));
        return;
      }
      try {
        const report = JSON.parse(resultLine.slice(prefix.length)) as PactReport;
        accept({ exitCode: error ? Number(error.code) : 0, report });
      } catch (parseError) {
        reject(parseError);
      }
    });
  });
}

export function assertLegacyVerification(verification: Verification, mode: ProviderMode): void {
  const corrected = mode === "corrected";
  assert.equal(verification.exitCode, corrected ? 0 : 1);
  assert.equal(verification.report.result, corrected);
  const actual = verification.report.interactionResults;
  assert.deepEqual(
    actual.map(item => item.description).sort(),
    interactions.map(item => item.description).sort(),
  );
  for (const interaction of actual) {
    const mismatches = interaction.mismatch?.mismatches ?? [];
    assert.deepEqual(
      mismatches.map(({ type, path, mismatch }) => ({ type, path, mismatch })),
      corrected ? [] : [{
        type: "BodyMismatch",
        path: "$",
        mismatch: "Actual map is missing the following keys: nextPage",
      }],
      interaction.description,
    );
  }
}
