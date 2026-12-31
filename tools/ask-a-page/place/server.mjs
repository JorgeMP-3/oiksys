// The address where the pages that somebody asked an agent for are seen. It serves whole, finished versions, never the
// folder where the agent works. ./show leaves a new version ready and asks here, by a socket that is not on the
// network, to change to it in one go.
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { KIT, NAME, SOCKET, dataOf, folderOf, pagesShown, stateOf, writeState } from "./paths.mjs";
import { dress } from "./routes.mjs";
import { exchange, stage } from "./work.mjs";

const { start } = await import(pathToFileURL(path.join(KIT, "simulator/server.mjs")).href);
const KEEP = 12; // versions of each page
const sim = await start({ port: Number(process.env.PORT ?? 4393), silent: true, isolateServers: true, bar: true });
const manifestOf = (name, version) => JSON.parse(readFileSync(path.join(folderOf(name, version), "oiksys-modulo.json"), "utf8"));

/** The data of a page, copied before a version touches it, and put back if that version does not start. */
function careOf(name) {
  const data = dataOf(name), copy = `${data}.before`;
  return {
    dataDir: data,
    keepData: () => { rmSync(copy, { recursive: true, force: true }); if (existsSync(data)) cpSync(data, copy, { recursive: true }); },
    restoreData: () => { rmSync(data, { recursive: true, force: true }); if (existsSync(copy)) cpSync(copy, data, { recursive: true }); },
  };
}

async function put(name, version) {
  const full = manifestOf(name, version).tipo === "modulo-completo";
  if (full && !existsSync(dataOf(name))) cpSync(process.env.OIKSYS_SIM_DATABASE, dataOf(name), { recursive: true });
  const tool = await sim.mount(folderOf(name, version), { version: String(version), ...careOf(name) });
  // The server of a page that ends by itself starts again: what a page does wrong does not need a person to repair it.
  tool.local?.process?.once("exit", () => setTimeout(() => {
    if (sim.mounted().includes(tool) && !tool.changing && !closing) put(name, version).catch((error) => console.error(name, error));
  }, 1000));
}

let closing = false;
let last = Promise.resolve();
const inOrder = (work) => { const result = last.then(work); last = result.catch(() => {}); return result; };

const actions = {
  async show({ name, version }) {
    const before = stateOf(name) ?? { shown: [] };
    await put(name, version);
    const shown = [...before.shown.filter((v) => v !== version), version];
    for (const old of shown.splice(0, Math.max(0, shown.length - KEEP))) rmSync(folderOf(name, old), { recursive: true, force: true });
    writeState(name, { shown, when: new Date().toISOString() });
    return { version };
  },
  async back({ name }) {
    const { shown = [] } = stateOf(name) ?? {};
    if (shown.length < 2) return { none: true };
    const version = shown.at(-2);
    const saved = await stage(name, folderOf(name, version));
    exchange(name, saved); // keeps even changes made since the last ./show
    try {
      await put(name, version);
    } catch (error) {
      exchange(name, saved);
      rmSync(saved, { recursive: true, force: true });
      throw error;
    }
    writeState(name, { shown: shown.slice(0, -1), when: new Date().toISOString() });
    return { version, title: manifestOf(name, version).titulo, saved: path.basename(saved) };
  },
  /** A copy of the data as it is now, to try a new version with it before anybody sees it. */
  async copy({ name, to }) {
    const tool = sim.mounted().find((one) => one.manifest.nombre === name);
    if (!tool?.local) return { none: true };
    await tool.local.copyTo(to);
    return {};
  },
  async forget({ name }) { await sim.unmount(name); return {}; },
};

mkdirSync(path.dirname(SOCKET), { recursive: true });
rmSync(SOCKET, { force: true });
createServer(async (req, res) => {
  let body = "";
  for await (const part of req) body += part;
  const reply = (status, value) => res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(value));
  try {
    const input = JSON.parse(body), action = actions[req.url.slice(1)];
    if (!action || !NAME.test(input.name)) return reply(400, { error: "invalid_request" });
    reply(200, await inOrder(() => action(input)));
  } catch (error) { reply(500, { error: String(error?.cause ?? error?.message ?? error) }); }
}).listen(SOCKET);

let ready;
dress(sim, new Promise((resolve) => { ready = resolve; }), process.env.PAGE_DOOR && (await import("./bridge.mjs")).bridge);

for (const name of pagesShown()) {
  // Whatever happened to one page, the others are there. A last version that does not start gives way to the one before.
  for (const version of stateOf(name).shown.toReversed()) {
    try { await put(name, version); break; } catch (error) { console.error(name, version, error); }
  }
}
for (const signal of ["SIGTERM", "SIGINT"]) process.once(signal, async () => { closing = true; await last; await sim.close(); process.exit(0); });
ready();
console.log("ready");
