import { Verifier } from "@pact-foundation/pact";

const [, , origin, pactFile] = process.argv;
if (!origin || !pactFile) {
  console.error("Expected provider origin and local Pact file.");
  process.exitCode = 2;
} else {
  try {
    const report = await new Verifier({
      providerBaseUrl: origin,
      pactUrls: [pactFile],
      logLevel: "error",
      failIfNoPactsFound: true,
    }).verifyProvider();
    console.log(`PACT_REPORT ${report}`);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (message.startsWith("{")) {
      console.log(`PACT_REPORT ${message}`);
      process.exitCode = 1;
    } else {
      console.error(message);
      process.exitCode = 2;
    }
  }
}
