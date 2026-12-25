// It installs the template's own dependencies in a temporary folder, to build with the same Vite as a tool.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { prepare } from "../bin/prepare.mjs";
import { clientFiles } from "../client/generate.mjs";

const template = mkdtempSync(path.join(tmpdir(), "devkit-template-"));
after(() => rmSync(template, { recursive: true, force: true }));
const origin = fileURLToPath(new URL("../templates/light-tool/", import.meta.url));
cpSync(origin, template, { recursive: true, filter: (f) => !/^(node_modules|dist)([\\/]|$)/.test(path.relative(origin, f)) });
const install = spawnSync("pnpm", ["install", "--frozen-lockfile", "--ignore-scripts"], { cwd: template, encoding: "utf8" });
assert.equal(install.status, 0, install.stdout + install.stderr);
const { build } = await import(pathToFileURL(path.join(template, "node_modules/vite/dist/node/index.js")));

test("the client built for production fails outside the box without a fetch", async (t) => {
  const dir = mkdtempSync(path.join(tmpdir(), "devkit-production-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const [name, content] of Object.entries(clientFiles())) writeFileSync(path.join(dir, name), content);
  const entry = path.join(dir, "entry.ts");
  writeFileSync(entry, 'export { readCapability, configureTransport } from "./read.ts";');
  const previousEnv = process.env.NODE_ENV;
  process.env.NODE_ENV = "production";
  let code;
  try {
    const result = await build({ configFile: false, logLevel: "silent", build: {
      write: false, minify: false, lib: { entry, formats: ["es"] },
      rollupOptions: { output: { inlineDynamicImports: true } },
    } });
    code = (Array.isArray(result) ? result[0] : result).output.find((x) => x.type === "chunk").code;
  } finally { if (previousEnv === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = previousEnv; }
  const original = { window: globalThis.window, fetch: globalThis.fetch };
  t.after(() => Object.assign(globalThis, original));
  const fakeWindow = {}; fakeWindow.parent = fakeWindow;
  globalThis.window = fakeWindow;
  let calls = 0;
  globalThis.fetch = async () => { calls++; return Response.json({}); };
  const client = await import(`data:text/javascript;base64,${Buffer.from(code).toString("base64")}`);
  client.configureTransport({ base: "https://oiksys.example" });
  await assert.rejects(client.readCapability("bff.clientes"), { name: "OikSysError", status: 503, capability: "bff.clientes" });
  globalThis.window = undefined;
  await assert.rejects(client.readCapability("bff.clientes"), { name: "OikSysError", status: 503 });

  const top = {}, listeners = new Set(), channel = new MessageChannel();
  t.after(() => { channel.port1.close(); channel.port2.close(); });
  globalThis.window = { parent: top, addEventListener: (_, f) => listeners.add(f), removeEventListener: (_, f) => listeners.delete(f) };
  channel.port1.onmessage = (e) => channel.port1.postMessage({ v: 1, id: e.data.id, ok: true, status: 200, datos: { clients: [] } });
  const read = client.readCapability("bff.clientes");
  for (const f of listeners) f({ source: top, data: { v: 1, tipo: "oiksys-caja.v1/puerto" }, ports: [channel.port2] });
  assert.deepEqual(await read, { clients: [] });
  assert.equal(calls, 0);
});

test("unpublished mode refuses a real Vite build", async (t) => {
  const dir = mkdtempSync(path.join(tmpdir(), "devkit-unpublished-build-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  cpSync(template, dir, { recursive: true, filter: (p) => !p.includes("node_modules") });
  prepare(dir);
  writeFileSync(path.join(dir, ".oiksys-dev-unpublished"), "simulator only\n");
  const { herramienta } = await import(pathToFileURL(path.join(dir, "oiksys/vite.mjs")));
  await assert.rejects(build({ root: dir, configFile: false, logLevel: "silent", plugins: tool() }), /--no-publicadas/);
});
