// One of the three companies of the tests, in a process of its own: an installation is read once, so two of them do not
// fit in one. `startCompany(name)` gives its address and what stops it.
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createInterface } from "node:readline";
import { fileURLToPath, pathToFileURL } from "node:url";

const SELF = fileURLToPath(import.meta.url), WORKSHOP = fileURLToPath(new URL("../deploy/workshop/", import.meta.url));

/** @param {"agency" | "workshop" | "new-company"} name */
export async function startCompany(name) {
  const { OIKSYS_INSTALLATION_DIR: _, NODE_TEST_CONTEXT: __, ...env } = process.env;
  const child = spawn(process.execPath, [SELF, name], { env: name === "workshop" ? { ...env, OIKSYS_INSTALLATION_DIR: WORKSHOP } : env, stdio: ["pipe", "pipe", "inherit"] });
  const lines = createInterface({ input: child.stdout }), ended = once(child, "exit");
  const address = await Promise.race([new Promise((said) => lines.on("line", (line) => line.startsWith("http") && said(line))), ended.then(() => { throw new Error(`${name} did not start`); })]);
  return { address, close: async () => { child.stdin.end(); await ended; } };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const [, , name] = process.argv, closers = [], t = { after: (fn) => closers.push(fn) };
  const start = { agency: async () => (await import("../deploy/example/server.mjs")).startExample({ port: 0, signIn: true }),
    workshop: async () => (await import("../deploy/workshop/server.mjs")).startWorkshop({ port: 0 }),
    "new-company": async () => (await (await import("./just-installed.mjs")).justInstalled(t))() }[name];
  const company = await start();
  console.log(company.address);
  // It stops when whoever started it does, also if that one was cut short.
  process.stdin.resume().once("end", async () => { await company.close(); for (const close of closers) await close(); process.exit(0); });
}
