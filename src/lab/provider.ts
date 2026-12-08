import { spawn } from "node:child_process";
import { once } from "node:events";
import { resolve } from "node:path";

export type ProviderMode = "candidate" | "corrected";

export async function startProvider(mode: ProviderMode) {
  const dll = resolve("provider/bin/Release/net10.0/PartnerCatalogue.dll");
  const child = spawn("dotnet", [dll], {
    windowsHide: true,
    env: { ...process.env, CATALOGUE_RELEASE: mode },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let diagnostic = "";
  child.stderr.on("data", chunk => { diagnostic += String(chunk); });

  try {
    const origin = await new Promise<string>((accept, reject) => {
      let output = "";
      const timeout = setTimeout(() => reject(new Error(`Provider startup timed out. ${diagnostic}`)), 10_000);
      const succeed = (value: string) => { clearTimeout(timeout); accept(value); };
      const fail = (error: Error) => { clearTimeout(timeout); reject(error); };
      child.once("error", fail);
      child.once("exit", code => fail(new Error(`Provider exited during startup (${code}). ${diagnostic}`)));
      child.stdout.on("data", chunk => {
        if (output.length > 8192) output = output.slice(-1024);
        output += String(chunk);
        const address = /Now listening on: (http:\/\/127\.0\.0\.1:\d+)[\r\n]/.exec(output)?.[1];
        if (address) succeed(address);
      });
    });

    return {
      origin,
      async stop() {
        if (child.exitCode !== null || child.signalCode !== null) return;
        const closed = once(child, "close");
        child.kill();
        await closed;
      },
    };
  } catch (error) {
    child.kill();
    throw error;
  }
}
