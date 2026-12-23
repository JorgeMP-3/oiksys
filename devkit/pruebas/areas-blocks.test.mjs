import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, cpSync, readFileSync, writeFileSync, rmSync, mkdirSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { comprobarManifiesto, comprobarBuild, areaWarnings } from "../comprobar/comprobar.mjs";
// Inside the OikSys repository these tests also check the portal's validator (src/) and, once it is there, the
// publication tooling (deploy/herramientas). A kit on its own has neither: the portal's check is left out and the
// publication tests are skipped.
const inCore = existsSync(new URL("../../src/herramientas.mjs", import.meta.url));
const validarManifiesto = inCore ? (await import(new URL("../../src/herramientas.mjs", import.meta.url).href)).validarManifiesto : null;
const coreOnly = { skip: !existsSync(new URL("../../deploy/herramientas/", import.meta.url)) && "needs deploy/herramientas, the publication tooling, which is not in this repository yet" };

const source = new URL("../plantillas/herramienta-ligera/", import.meta.url);
const block = { id: "resumen", titulo: "Resumen", lugar: "inicio", documento: "bloques/resumen.html", alto: "m" };

test("area and blocks: both validators accept valid fields and reject mutations", t => {
  const dir = mkdtempSync(path.join(tmpdir(), "areas-")); t.after(() => rmSync(dir, { recursive: true, force: true }));
  cpSync(source, dir, { recursive: true });
  const m = JSON.parse(readFileSync(path.join(dir, "oiksys-modulo.json")));
  const valid = { ...m, area: { id: "ventas", titulo: "Ventas" }, bloques: [block] };
  const check = x => { writeFileSync(path.join(dir, "oiksys-modulo.json"), JSON.stringify(x)); return comprobarManifiesto(dir).errores; };
  assert.deepEqual(check(valid), []); if (validarManifiesto) assert.ok(validarManifiesto(valid));
  const changes = [
    { area: { id: "a", titulo: "Ventas" } }, { area: { id: "paid", titulo: "Paid" } }, { area: { id: "estudio", titulo: "Diseño" } }, { area: { id: "ventas", titulo: "" } }, { area: { id: "ventas", titulo: "OikSys" } },
    { area: { id: "ventas", titulo: "Ventas", extra: 1 } }, { bloques: null }, { bloques: Array(5).fill(block) },
    { bloques: [block, block] }, { bloques: [{ ...block, id: "a" }] }, { bloques: [{ ...block, titulo: "" }] },
    { bloques: [{ ...block, lugar: "otro" }] }, { bloques: [{ ...block, alto: "xl" }] },
    { bloques: [{ ...block, documento: "index.html" }] }, { bloques: [{ ...block, documento: "../otro.html" }] },
    { bloques: [{ ...block, extra: true }] }, { bloques: [block, { ...block, id: "otro" }] },
  ];
  for (const change of changes) { const x = { ...valid, ...change }; assert.ok(check(x).length, JSON.stringify(change)); if (validarManifiesto) assert.equal(validarManifiesto(x), null, JSON.stringify(change)); }
});

test("block document must exist in the build and not be linked from the page", t => {
  const dir = mkdtempSync(path.join(tmpdir(), "blocks-")); t.after(() => rmSync(dir, { recursive: true, force: true }));
  mkdirSync(path.join(dir, "dist", "bloques"), { recursive: true });
  writeFileSync(path.join(dir, "dist", "index.html"), "<html></html>");
  assert.match(comprobarBuild(dir, { bloques: [block] }).errores.join(), /no existe/);
  mkdirSync(path.join(dir, "dist", block.documento));
  assert.match(comprobarBuild(dir, { bloques: [block] }).errores.join(), /no existe/);
  rmSync(path.join(dir, "dist", block.documento), { recursive: true });
  writeFileSync(path.join(dir, "dist", block.documento), "<html></html>");
  assert.deepEqual(comprobarBuild(dir, { bloques: [block] }).errores, []);
  writeFileSync(path.join(dir, "dist", "index.html"), '<a href="bloques/resumen.html">x</a>');
  assert.match(comprobarBuild(dir, { bloques: [block] }).errores.join(), /enlaza/);
});

test("client block relay restricts per-client reads and permits self-reads", async () => {
  const { createBlockRelay } = await import("../simulador/block-relay.mjs");
  const capabilities = [
    { id: "anuncios.resultados", metodo: "GET", por_cliente: true, ruta: "/api/anuncios/v1/clients/{client_id}", parametros: [] },
    { id: "bff.my-permissions", metodo: "GET", por_cliente: false, acceso: "propio", ruta: "/api/bff/v1/my-permissions", parametros: [] },
    { id: "bff.clientes", metodo: "GET", por_cliente: false, ruta: "/api/bff/v1/clientes", parametros: [] },
  ];
  let client = "cl_first"; const calls = [];
  const relay = createBlockRelay({ block: { lugar: "cliente" }, capabilities }, () => client, "http://localhost", async url => { calls.push(url.pathname); return Response.json({ synthetic: true }); });
  const read = (capacidad, params = {}) => relay({ v: 1, id: "a", capacidad, params });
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
  const m = JSON.parse(readFileSync(new URL("../plantillas/herramienta-ligera/oiksys-modulo.json", import.meta.url)));
  Object.assign(m, { nombre: "demo-test", ruta: "/m/demo-test/", publicacion: { nivel: "general" }, bloques: [block] });
  writeFileSync(path.join(dir, "oiksys-modulo.json"), JSON.stringify(m));
  mkdirSync(path.join(dir, "dist", "bloques"), { recursive: true });
  writeFileSync(path.join(dir, "dist", "index.html"), "<!doctype html>");
  const check = () => spawnSync(process.execPath, [new URL("../../deploy/herramientas/validar-bundle.mjs", import.meta.url).pathname, dir, "--dist"], { encoding: "utf8" });
  assert.match(check().stderr, /falta el documento/);
  const file = path.join(dir, "dist", block.documento);
  writeFileSync(file, "<p>Bien</p>"); assert.equal(check().status, 0);
  for (const bad of ["<script>alert(1)</script>", '<script src="https://evil.invalid/x.js"></script>', '<template shadowrootmode="open"></template>', Buffer.from([0xff])]) {
    writeFileSync(file, bad); assert.notEqual(check().status, 0);
  }
});

test("simulator exposes blocks and synthetic client choices", async t => {
  const { arrancar } = await import("../simulador/servidor.mjs");
  const dir = mkdtempSync(path.join(tmpdir(), "block-sim-")); t.after(() => rmSync(dir, { recursive: true, force: true }));
  const m = JSON.parse(readFileSync(new URL("../plantillas/herramienta-ligera/oiksys-modulo.json", import.meta.url)));
  m.area = { id: "ventas", titulo: "Ventas" }; m.bloques = [{ ...block, lugar: "cliente" }];
  writeFileSync(path.join(dir, "oiksys-modulo.json"), JSON.stringify(m));
  const sim = await arrancar({ puerto: 0, silencioso: true, herramientas: [dir] }); t.after(() => sim.cerrar());
  const res = await fetch(`${sim.url}/__bloques/cliente/resumen?config=1`); assert.equal(res.status, 200);
  const config = await res.json(); assert.equal(config.tool.area.titulo, "Ventas"); assert.ok(config.clients.every(c => c.id.startsWith("cl_") && typeof c.nombre === "string" && c.nombre.trim()));
  assert.equal((await fetch(`${sim.url}/__bloques/cliente/resumen?cliente=bad`)).status, 400);
  assert.equal((await fetch(`${sim.url}/__bloques/inicio/resumen`)).status, 404);
  assert.equal((await fetch(`${sim.url}/__bloques/${m.nombre}/cliente/resumen`)).status, 200);
  assert.match(await (await fetch(`${sim.url}/_sim/blocks.js`)).text(), /allow-scripts/);
});

test("area snapshot collision only warns", () => {
  assert.deepEqual(areaWarnings({ id: "ventas", titulo: "Ventas" }, {}), []);
  assert.deepEqual(areaWarnings({ id: "ventas", titulo: "Ventas" }, { ventas: "Ventas" }), []);
  assert.match(areaWarnings({ id: "ventas", titulo: "Ventas" }, { ventas: "Comercial" })[0], /Comercial/);
});

test("publication preflight detects conflicting active area titles", coreOnly, async t => {
  const { spawnSync } = await import("node:child_process");
  const { symlinkSync } = await import("node:fs");
  const dir = mkdtempSync(path.join(tmpdir(), "published-areas-")); t.after(() => rmSync(dir, { recursive: true, force: true }));
  const version = path.join(dir, "otra", "1.0.0"); mkdirSync(version, { recursive: true });
  symlinkSync("1.0.0", path.join(dir, "otra", "actual"));
  writeFileSync(path.join(version, "oiksys-modulo.json"), JSON.stringify({ area: { id: "ventas", titulo: "Ventas" } }));
  const toml = readFileSync(new URL("../../deploy/herramientas/publicar.toml", import.meta.url), "utf8");
  const script = toml.match(/\$EN python3 -c '([\s\S]*?)' "\$RAIZ" "\$NOMBRE" "\$AREA"/)[1];
  const check = (area, name = "nueva") => spawnSync("python3", ["-c", script, dir, name, Buffer.from(JSON.stringify(area)).toString("base64")], { encoding: "utf8" });
  assert.equal(check({ id: "ventas", titulo: "Ventas" }).status, 0);
  assert.match(check({ id: "ventas", titulo: "Comercial" }).stderr, /ya tiene otro título/);
  assert.equal(check({ id: "ventas", titulo: "Comercial" }, "otra").status, 0);
  assert.equal(check(null).status, 0);
  writeFileSync(path.join(version, "oiksys-modulo.json"), "bad json");
  assert.notEqual(check({ id: "ventas", titulo: "Ventas" }).status, 0);
});

test("a declared block requires its own no-permission test", async t => {
  const { comprobar } = await import("../comprobar/comprobar.mjs");
  const dir = mkdtempSync(path.join(tmpdir(), "block-test-")); t.after(() => rmSync(dir, { recursive: true, force: true }));
  cpSync(source, dir, { recursive: true });
  const manifestPath = path.join(dir, "oiksys-modulo.json"), m = JSON.parse(readFileSync(manifestPath));
  m.bloques = [block]; writeFileSync(manifestPath, JSON.stringify(m));
  const testFile = path.join(dir, "src", "App.spec.tsx");
  const original = readFileSync(testFile, "utf8");
  writeFileSync(testFile, original.replace("[bloque:resumen] sin permiso", "otro"));
  let result = await comprobar(dir, { rapido: true });
  assert.match(result.resultados.find(x => x.nombre === "bloques-sin-permiso").errores.join(), /resumen/);
  writeFileSync(testFile, original);
  result = await comprobar(dir, { rapido: true });
  assert.deepEqual(result.resultados.find(x => x.nombre === "bloques-sin-permiso").errores, []);
});

test("simulator requires the tool name when several tools are mounted", async t => {
  const { arrancar } = await import("../simulador/servidor.mjs");
  const base = mkdtempSync(path.join(tmpdir(), "two-tools-")); t.after(() => rmSync(base, { recursive: true, force: true }));
  const m = JSON.parse(readFileSync(new URL("../plantillas/herramienta-ligera/oiksys-modulo.json", import.meta.url)));
  m.bloques = [block];
  const dirs = ["primera", "segunda"].map(name => { const dir = path.join(base, name); mkdirSync(dir); writeFileSync(path.join(dir, "oiksys-modulo.json"), JSON.stringify({ ...m, nombre: name, ruta: `/m/${name}/` })); return dir; });
  const sim = await arrancar({ puerto: 0, silencioso: true, herramientas: dirs }); t.after(() => sim.cerrar());
  const short = await fetch(`${sim.url}/__bloques/inicio/resumen`); assert.equal(short.status, 404); assert.match(await short.text(), /herramienta/);
  assert.equal((await fetch(`${sim.url}/__bloques/primera/inicio/resumen`)).status, 200);
  assert.equal((await fetch(`${sim.url}/__bloques/segunda/inicio/resumen`)).status, 200);
});
