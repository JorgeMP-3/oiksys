import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { clientFiles } from "../client/generate.mjs";
import { loadCatalogue } from "../catalogue/catalogue.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

test("unpublished capabilities are marked and opt-in only; builds and checks fail closed", async (t) => {
  const dir = mkdtempSync(path.join(os.tmpdir(), "oiksys-unpublished-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const tool = path.join(dir, "tool");
  const name = `test-unpublished-${process.pid}`;
  const generated = path.join(root, "herramientas", name);
  t.after(() => rmSync(generated, { recursive: true, force: true }));
  execFileSync(path.join(root, "devkit"), ["crear", name], { cwd: root });
  cpSync(generated, tool, { recursive: true });
  const published = clientFiles();
  assert.equal(published["simulator.ts"], undefined);
  assert.doesNotMatch(published["capabilities.ts"], /anuncios\.muro|clientes\.listar|__OIKSYS_SIM_UNPUBLISHED__/);
  const files = clientFiles(undefined, { unpublished: true });
  const publishedIds = new Set(loadCatalogue().capabilities.map((cap) => cap.id));
  const simulatorOnly = loadCatalogue(path.join(root, "simulator/unpublished-capabilities.openapi.json"))
    .capabilities.filter((cap) => !publishedIds.has(cap.id));
  assert.ok(simulatorOnly.length > 0);
  for (const cap of simulatorOnly) {
    assert.ok(!published["capabilities.ts"].includes(JSON.stringify(cap.id)));
    assert.ok(files["simulator.ts"].includes(`${JSON.stringify(cap.id)}: { version:`));
  }
  assert.match(files["simulator.ts"], /"anuncios.muro".*publicada: false/);
  assert.match(files["simulator.ts"], /"clientes.listar".*publicada: false/);
  assert.doesNotMatch(files["simulator.ts"], /"anuncios.totales"|"crm.resultados"/);
  assert.match(files["capabilities.ts"], /__OIKSYS_SIM_UNPUBLISHED__/);
  execFileSync(path.join(root, "devkit"), ["preparar", tool, "--no-publicadas"]);
  assert.match(readFileSync(path.join(tool, "oiksys/cliente/simulator.ts"), "utf8"), /"anuncios.muro".*publicada: false/);
  assert.ok(existsSync(path.join(tool, ".oiksys-dev-unpublished")));
  const manifest = JSON.parse(readFileSync(path.join(tool, "oiksys-modulo.json"), "utf8"));
  manifest.capacidades.push({ id: "anuncios.muro", version: "1" }, { id: "clientes.listar", version: "1" });
  writeFileSync(path.join(tool, "oiksys-modulo.json"), JSON.stringify(manifest));
  const result = spawnSync(path.join(root, "devkit"), ["comprobar", tool, "--rapido"], { encoding: "utf8" });
  assert.notEqual(result.status, 0);
  assert.match(result.stdout, /anuncios.muro.*aún no publicada/);
  assert.match(result.stdout, /clientes.listar.*aún no publicada/);
  const { herramienta } = await import(pathToFileURL(path.join(tool, "oiksys/vite.mjs")));
  const plugin = herramienta().find((item) => item.name === "oiksys-herramienta");
  assert.equal(plugin.config({}, { command: "serve" }).define.__OIKSYS_SIM_UNPUBLISHED__, "true");
  assert.equal(plugin.config({}, { command: "serve" }).server.host, "127.0.0.1");
  assert.throws(() => plugin.config({}, { command: "build" }), /--no-publicadas/);
  execFileSync(path.join(root, "devkit"), ["preparar", tool]);
  assert.equal(existsSync(path.join(tool, "oiksys/cliente/simulator.ts")), false);
  assert.doesNotMatch(readFileSync(path.join(tool, "oiksys/cliente/capabilities.ts"), "utf8"), /anuncios\.muro|clientes\.listar|__OIKSYS_SIM_UNPUBLISHED__/);
  assert.equal(plugin.config({}, { command: "serve" }).define.__OIKSYS_SIM_UNPUBLISHED__, "false");
});
