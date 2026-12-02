import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { createServer } from "node:net";
import release from "../package.json" with {type:"json"};
import { setTimeout as delay } from "node:timers/promises";

const port = process.env.SAMEMLY_PORT || "3000";
if (!/^\d{1,5}$/.test(port) || Number(port) < 1024 || Number(port) > 65535) {
  console.error("SAMEMLY_PORT must be a port from 1024 to 65535.");
  process.exit(1);
}

const address = `http://127.0.0.1:${port}`;
try {
  await new Promise((resolve,reject)=>{
    const probe=createServer();
    probe.once("error",reject);
    probe.listen(Number(port),"127.0.0.1",()=>probe.close(resolve));
  });
} catch {
  console.error(`Port ${port} is in use. Close the terminal running the older Samemly, then double-click this launcher again.`);
  process.exit(1);
}
console.log(`Starting Samemly v${release.version} at ${address}`);

const resolve = createRequire(import.meta.url).resolve;
const server = spawn(process.execPath, [
  resolve("next/dist/bin/next"),
  "dev",
  "--hostname", "127.0.0.1",
  "--port", port,
], { stdio: "inherit" });

server.once("error", error => {
  console.error(error.message);
  process.exitCode = 1;
});
server.once("exit", (code, signal) => {
  if (signal !== "SIGINT" && signal !== "SIGTERM") process.exitCode = code ?? 1;
});
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.once(signal, () => server.kill(signal));
}

function openBrowser() {
  const command = process.platform === "win32" ? "rundll32.exe"
    : process.platform === "darwin" ? "open" : "xdg-open";
  const args = process.platform === "win32" ? ["url.dll,FileProtocolHandler", address] : [address];
  const browser = spawn(command, args, { stdio: "ignore", detached: true, windowsHide: true });
  browser.once("error", () => console.log(`Open ${address} in your browser.`));
  browser.unref();
}

if (!process.argv.includes("--no-open")) {
  for (let attempt = 0; attempt < 120 && server.exitCode === null && server.signalCode === null; attempt++) {
    try {
      const response = await fetch(address, { signal: AbortSignal.timeout(2000) });
      const pageReady = response.ok && (await response.text()).includes("Samemly | Interior AI");
      const catalog = pageReady && await fetch(`${address}/api/catalog`,{signal:AbortSignal.timeout(3000)});
      if (catalog?.ok && (await catalog.json()).version === release.version) {
        if (server.exitCode === null && server.signalCode === null) openBrowser();
        break;
      }
    } catch {
      // Next starts asynchronously and compiles the first page on demand.
    }
    await delay(500);
  }
}
