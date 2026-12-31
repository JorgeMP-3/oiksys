import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, cpSync, readFileSync, writeFileSync, rmSync, mkdirSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { areaWarnings, check, checkBuild, checkManifest } from "../check/check.mjs";
import { start } from "../simulator/server.mjs";

// Only a standalone kit can omit the publisher. A missing command in the repository must fail the tests.
const inCore = existsSync(new URL("../../src/tools.mjs", import.meta.url));
const validateManifest = inCore ? (await import(new URL("../../src/tools.mjs", import.meta.url).href)).validateManifest : null;
const coreOnly = { skip: !inCore && "requires the portal repository" };

const source = new URL("../templates/light-tool/", import.meta.url);
const block = { id: "resumen", titulo: "Resumen", lugar: "inicio", documento: "bloques/resumen.html", alto: "m" };

test("area and blocks: both validators accept valid fields and reject mutations", t => {
  const dir = mkdtempSync(path.join(tmpdir(), "areas-")); t.after(() => rmSync(dir, { recursive: true, force: true }));
  cpSync(source, dir, { recursive: true });
  const m = JSON.parse(readFileSync(path.join(dir, "oiksys-modulo.json")));
  const valid = { ...m, area: { id: "ventas", titulo: "Ventas" }, bloques: [block] };
  const check = x => { writeFileSync(path.join(dir, "oiksys-modulo.json"), JSON.stringify(x)); return checkManifest(dir).errors; };
  assert.deepEqual(check(valid), []); if (validateManifest) assert.ok(validateManifest(valid));
  const changes = [
    { area: { id: "a", titulo: "Ventas" } }, { area: { id: "paid", titulo: "Paid" } }, { area: { id: "estudio", titulo: "Diseño" } }, { area: { id: "ventas", titulo: "" } }, { area: { id: "ventas", titulo: "OikSys" } },
    { area: { id: "ventas", titulo: "Ventas", extra: 1 } }, { bloques: null }, { bloques: Array(5).fill(block) },
    { bloques: [block, block] }, { bloques: [{ ...block, id: "a" }] }, { bloques: [{ ...block, titulo: "" }] },
    { bloques: [{ ...block, lugar: "otro" }] }, { bloques: [{ ...block, alto: "xl" }] },
    { bloques: [{ ...block, documento: "index.html" }] }, { bloques: [{ ...block, documento: "../otro.html" }] },
    { bloques: [{ ...block, extra: true }] }, { bloques: [block, { ...block, id: "otro" }] },
  ];
  for (const change of changes) { const x = { ...valid, ...change }; assert.ok(check(x).length, JSON.stringify(change)); if (validateManifest) assert.equal(validateManifest(x), null, JSON.stringify(change)); }
});

test("block document must exist in the build and not be linked from the page", t => {
  const dir = mkdtempSync(path.join(tmpdir(), "blocks-")); t.after(() => rmSync(dir, { recursive: true, force: true }));
  mkdirSync(path.join(dir, "dist", "bloques"), { recursive: true });
  writeFileSync(path.join(dir, "dist", "index.html"), "<html></html>");
  assert.match(checkBuild(dir, { bloques: [block] }).errors.join(), /no existe/);
  mkdirSync(path.join(dir, "dist", block.documento));
  assert.match(checkBuild(dir, { bloques: [block] }).errors.join(), /no existe/);
  rmSync(path.join(dir, "dist", block.documento), { recursive: true });
  writeFileSync(path.join(dir, "dist", block.documento), "<html></html>");
  assert.deepEqual(checkBuild(dir, { bloques: [block] }).errors, []);
  writeFileSync(path.join(dir, "dist", "index.html"), '<a href="bloques/resumen.html">x</a>');
  assert.match(checkBuild(dir, { bloques: [block] }).errors.join(), /enlaza/);
});

test("build checks include folders normally ignored in the source tree", t => {
  const dir = mkdtempSync(path.join(tmpdir(), "build-tree-")); t.after(() => rmSync(dir, { recursive: true }));
  const dist = path.join(dir, "dist");
  mkdirSync(dist);
  writeFileSync(path.join(dist, "index.html"), "<!doctype html>");
  for (const folder of ["oiksys", "dist", "node_modules"]) {
    mkdirSync(path.join(dist, folder));
    const file = path.join(dist, folder, "app.js");
    writeFileSync(file, 'import "https://other.invalid/app.js";');
    const result = checkBuild(dir);
    assert.match(result.errors.join(), new RegExp(folder));
    assert.equal(result.firstInvalidFile, path.join(folder, "app.js"));
    rmSync(file);
  }
});

test("client block relay restricts per-client reads and permits self-reads", async () => {
  const { createBlockRelay } = await import("../simulator/block-relay.mjs");
  const capabilities = [
    { id: "anuncios.resultados", metodo: "GET", por_cliente: true, ruta: "/api/anuncios/v1/clients/{client_id}", parametros: [] },
    { id: "bff.my-permissions", metodo: "GET", por_cliente: false, acceso: "propio", ruta: "/api/bff/v1/my-permissions", parametros: [] },
    { id: "bff.clientes", metodo: "GET", por_cliente: false, ruta: "/api/bff/v1/clientes", parametros: [] },
  ];
  let client = "cl_first"; const calls = [];
  const relay = createBlockRelay({ block: { lugar: "cliente" }, capabilities }, () => client, "http://localhost", async url => { calls.push(url.pathname); return Response.json({ synthetic: true }); });
  const read = (capability, params = {}) => relay({ v: 1, id: "a", capacidad: capability, params });
  assert.equal((await read("anuncios.resultados", { client_id: "cl_other" })).code, "cliente_no_permitido");
  assert.equal((await read("anuncios.resultados", { client_id: client })).ok, true);
  assert.equal((await read("bff.my-permissions")).ok, true);
  assert.equal((await read("bff.clientes")).code, "caja_fuera_del_manifiesto");
  client = "cl_other";
  assert.equal((await read("anuncios.resultados", { client_id: "cl_first" })).code, "cliente_no_permitido");
  assert.deepEqual(calls, ["/api/anuncios/v1/clients/cl_first", "/api/bff/v1/my-permissions"]);
});

test("bundle validates each block document as a served HTML file", coreOnly, async t => {
  const { spawnSync } = await import("node:child_process");
  const dir = mkdtempSync(path.join(tmpdir(), "block-bundle-")); t.after(() => rmSync(dir, { recursive: true, force: true }));
  const m = JSON.parse(readFileSync(new URL("../templates/light-tool/oiksys-modulo.json", import.meta.url)));
  Object.assign(m, { nombre: "demo-test", titulo: "Prueba", descripcion: "Prueba de bloques.", ruta: "/m/demo-test/",
    dueno: { nombre: "Persona", correo: "persona@oiksys.example" }, publicacion: { nivel: "general" }, bloques: [block] });
  writeFileSync(path.join(dir, "oiksys-modulo.json"), JSON.stringify(m));
  mkdirSync(path.join(dir, "dist", "bloques"), { recursive: true });
  writeFileSync(path.join(dir, "dist", "index.html"), "<!doctype html>");
  const cli = path.resolve(import.meta.dirname, "../../deploy/herramientas/tool.mjs");
  const check = () => spawnSync(process.execPath, [cli, "check", dir], { encoding: "utf8" });
  assert.match(check().stderr, /missing_document/);
  const file = path.join(dir, "dist", block.documento);
  writeFileSync(file, "<p>Bien</p>"); assert.equal(check().status, 0);
  for (const html of ['<link rel="stylesheet" href="../lost.css">', '<script SRC=../lost.js></script>',
    '<img srcset="a.png 1x, b.png 2x">', '<img src="/m/demo-test/lost.png">']) {
    writeFileSync(file, html);
    assert.match(check().stderr, /missing_asset/);
  }
  writeFileSync(path.join(dir, "dist", "ok.css"), "");
  writeFileSync(file, '<!-- <img src="lost.png"> --><link rel="stylesheet" href="../ok.css?v=1">');
  assert.equal(check().status, 0);
  for (const bad of ["<script>alert(1)</script>", '<script src="https://evil.invalid/x.js"></script>', '<template shadowrootmode="open"></template>', Buffer.from([0xff])]) {
    writeFileSync(file, bad); assert.notEqual(check().status, 0);
  }
});

test("simulator exposes blocks and synthetic client choices", async t => {
  const dir = mkdtempSync(path.join(tmpdir(), "block-sim-")); t.after(() => rmSync(dir, { recursive: true, force: true }));
  const m = JSON.parse(readFileSync(new URL("../templates/light-tool/oiksys-modulo.json", import.meta.url)));
  m.area = { id: "ventas", titulo: "Ventas" }; m.bloques = [{ ...block, lugar: "cliente" }];
  writeFileSync(path.join(dir, "oiksys-modulo.json"), JSON.stringify(m));
  const sim = await start({ port: 0, silent: true, tools: [dir] }); t.after(() => sim.close());
  const res = await fetch(`${sim.url}/__bloques/cliente/resumen?config=1`); assert.equal(res.status, 200);
  const config = await res.json(); assert.equal(config.tool.area.titulo, "Ventas"); assert.ok(config.clients.every(c => c.id.startsWith("cl_") && typeof c.name === "string" && c.name.trim()));
  assert.equal((await fetch(`${sim.url}/__bloques/cliente/resumen?cliente=bad`)).status, 400);
  assert.equal((await fetch(`${sim.url}/__bloques/inicio/resumen`)).status, 404);
  assert.equal((await fetch(`${sim.url}/__bloques/${m.nombre}/cliente/resumen`)).status, 200);
  assert.equal(config.sandbox, "allow-scripts allow-forms", "the frame of a tool");
  assert.match(await (await fetch(`${sim.url}/_sim/blocks.js`)).text(), /setAttribute\("sandbox", config\.sandbox\)/);
});

test("area snapshot collision only warns", () => {
  assert.deepEqual(areaWarnings({ id: "ventas", titulo: "Ventas" }, {}), []);
  assert.deepEqual(areaWarnings({ id: "ventas", titulo: "Ventas" }, { ventas: "Ventas" }), []);
  assert.match(areaWarnings({ id: "ventas", titulo: "Ventas" }, { ventas: "Comercial" })[0], /Comercial/);
});

test("publication preflight detects conflicting active area titles", coreOnly, async t => {
  const { symlinkSync } = await import("node:fs");
  const dir = mkdtempSync(path.join(tmpdir(), "published-areas-")); t.after(() => rmSync(dir, { recursive: true, force: true }));
  const version = path.join(dir, "otra", "1.0.0"); mkdirSync(version, { recursive: true });
  symlinkSync("1.0.0", path.join(dir, "otra", "actual"));
  writeFileSync(path.join(version, "oiksys-modulo.json"), JSON.stringify({ area: { id: "ventas", titulo: "Ventas" } }));
  const { checkArea } = await import(path.resolve(import.meta.dirname, "../../deploy/herramientas/bundle.mjs"));
  const area = { id: "ventas", titulo: "Ventas" }, conflict = { ...area, titulo: "Comercial" };
  await checkArea(dir, "nueva", area);
  await assert.rejects(checkArea(dir, "nueva", conflict), /area_title_conflict/);
  await checkArea(dir, "otra", conflict);
  await checkArea(dir, "nueva", null);
  writeFileSync(path.join(version, "oiksys-modulo.json"), "bad json");
  await assert.rejects(checkArea(dir, "nueva", area));
});

test("a declared block requires its own no-permission test", async t => {
  const dir = mkdtempSync(path.join(tmpdir(), "block-test-")); t.after(() => rmSync(dir, { recursive: true, force: true }));
  cpSync(source, dir, { recursive: true });
  const manifestPath = path.join(dir, "oiksys-modulo.json"), m = JSON.parse(readFileSync(manifestPath));
  m.bloques = [block]; writeFileSync(manifestPath, JSON.stringify(m));
  const testFile = path.join(dir, "src", "App.spec.tsx");
  const original = readFileSync(testFile, "utf8");
  writeFileSync(testFile, original.replace("[block:resumen] without permission", "otro"));
  let result = await check(dir, { quick: true });
  assert.match(result.results.find(x => x.name === "block-tests").errors.join(), /resumen/);
  writeFileSync(testFile, original);
  result = await check(dir, { quick: true });
  assert.deepEqual(result.results.find(x => x.name === "block-tests").errors, []);
});

test("simulator requires the tool name when several tools are mounted", async t => {
  const base = mkdtempSync(path.join(tmpdir(), "two-tools-")); t.after(() => rmSync(base, { recursive: true, force: true }));
  const m = JSON.parse(readFileSync(new URL("../templates/light-tool/oiksys-modulo.json", import.meta.url)));
  m.bloques = [block];
  const dirs = ["first", "second"].map(name => { const dir = path.join(base, name); mkdirSync(dir); writeFileSync(path.join(dir, "oiksys-modulo.json"), JSON.stringify({ ...m, nombre: name, ruta: `/m/${name}/` })); return dir; });
  const sim = await start({ port: 0, silent: true, tools: dirs }); t.after(() => sim.close());
  const short = await fetch(`${sim.url}/__bloques/inicio/resumen`); assert.equal(short.status, 404); assert.match(await short.text(), /herramienta/);
  assert.equal((await fetch(`${sim.url}/__bloques/first/inicio/resumen`)).status, 200);
  assert.equal((await fetch(`${sim.url}/__bloques/second/inicio/resumen`)).status, 200);
});
