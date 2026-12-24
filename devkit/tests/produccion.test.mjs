// It installs the template's own dependencies in a temporary folder, to build with the same Vite as a tool.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { ficherosCliente } from "../cliente/generar.mjs";

const plantilla = mkdtempSync(path.join(tmpdir(), "devkit-plantilla-"));
after(() => rmSync(plantilla, { recursive: true, force: true }));
const origen = fileURLToPath(new URL("../plantillas/herramienta-ligera/", import.meta.url));
cpSync(origen, plantilla, { recursive: true, filter: (f) => !/^(node_modules|dist)([\\/]|$)/.test(path.relative(origen, f)) });
const instalar = spawnSync("pnpm", ["install", "--frozen-lockfile", "--ignore-scripts"], { cwd: plantilla, encoding: "utf8" });
assert.equal(instalar.status, 0, instalar.stdout + instalar.stderr);
const { build } = await import(pathToFileURL(path.join(plantilla, "node_modules/vite/dist/node/index.js")));

test("el cliente construido para producción fuera de la caja falla sin hacer fetch", async (t) => {
  const dir = mkdtempSync(path.join(tmpdir(), "devkit-produccion-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const [nombre, contenido] of Object.entries(ficherosCliente())) writeFileSync(path.join(dir, nombre), contenido);
  const entrada = path.join(dir, "entrada.ts");
  writeFileSync(entrada, 'export { leer, configurarTransporte } from "./leer.ts";');
  const anterior = process.env.NODE_ENV;
  process.env.NODE_ENV = "production";
  let codigo;
  try {
    const resultado = await build({ configFile: false, logLevel: "silent", build: {
      write: false, minify: false, lib: { entry: entrada, formats: ["es"] },
      rollupOptions: { output: { inlineDynamicImports: true } },
    } });
    codigo = (Array.isArray(resultado) ? resultado[0] : resultado).output.find((x) => x.type === "chunk").code;
  } finally { if (anterior === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = anterior; }
  const antes = { window: globalThis.window, fetch: globalThis.fetch };
  t.after(() => Object.assign(globalThis, antes));
  const ventana = {}; ventana.parent = ventana;
  globalThis.window = ventana;
  let llamadas = 0;
  globalThis.fetch = async () => { llamadas++; return Response.json({}); };
  const cliente = await import(`data:text/javascript;base64,${Buffer.from(codigo).toString("base64")}`);
  cliente.configurarTransporte({ base: "https://oiksys.example" });
  await assert.rejects(cliente.leer("bff.clientes"), { name: "ErrorOikSys", status: 503, capacidad: "bff.clientes" });
  globalThis.window = undefined;
  await assert.rejects(cliente.leer("bff.clientes"), { name: "ErrorOikSys", status: 503 });

  const arriba = {}, oyentes = new Set(), canal = new MessageChannel();
  t.after(() => { canal.port1.close(); canal.port2.close(); });
  globalThis.window = { parent: arriba, addEventListener: (_, f) => oyentes.add(f), removeEventListener: (_, f) => oyentes.delete(f) };
  canal.port1.onmessage = (e) => canal.port1.postMessage({ v: 1, id: e.data.id, ok: true, status: 200, datos: { clients: [] } });
  const lectura = cliente.leer("bff.clientes");
  for (const f of oyentes) f({ source: arriba, data: { v: 1, tipo: "oiksys-caja.v1/puerto" }, ports: [canal.port2] });
  assert.deepEqual(await lectura, { clients: [] });
  assert.equal(llamadas, 0);
});

test("unpublished mode refuses a real Vite build", async (t) => {
  const dir = mkdtempSync(path.join(tmpdir(), "devkit-unpublished-build-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const { cpSync } = await import("node:fs");
  const { preparar } = await import("../bin/preparar.mjs");
  cpSync(plantilla, dir, { recursive: true, filter: (p) => !p.includes("node_modules") });
  preparar(dir);
  writeFileSync(path.join(dir, ".oiksys-dev-unpublished"), "simulator only\n");
  const { herramienta } = await import(pathToFileURL(path.join(dir, "oiksys/vite.mjs")));
  await assert.rejects(build({ root: dir, configFile: false, logLevel: "silent", plugins: herramienta() }), /development-only/);
});
