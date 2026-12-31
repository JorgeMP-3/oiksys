// Tools of the team at /m/<name>/, with no browser: the published registry and its way back, the relay of the box
// (everything that is not a declared read is denied), the CSPs and the BFF with the flag off and on. The browser goes
// in tools-ui.test.mjs. Bundles, people and catalogue, synthetic.
import { test } from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync } from 'node:crypto';
import { createIdentitySigner } from '../src/identity/jwt.mjs';
import { mkdir, readFile, rename, rm, symlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { PublishedTools, validateManifest, mayUse, readBoxCatalogue, boxConfig, withGuard, admissibleDocument, toolCsp, paperCsp, paperPage, toolPageCsp, toolPage } from "../src/tools.mjs";
import { readRequest, createRelay } from "../public/herramientas/rele.js";
import { loadToolsConfig } from "../src/config.mjs";
import { checkBuild } from "../devkit/check/check.mjs";
import { stageBundle } from "../deploy/herramientas/bundle.mjs";
import { CSP } from "../src/serve.mjs";
import { PUBLIC_ORIGIN } from "../src/oauth-client.mjs";
import { testDb } from "../test-support/pg.mjs";
import { tempDir } from "../test-support/tmp.mjs";
import { ANA, BEA, GUEST, OWNER, toolManifest, publishTool, activateVersion, catalogueSnapshot, bff, SHADOW_ROOTS, attachToolFixtures } from "../test-support/tools.mjs";
const APP_ORIGIN = "https://oiksys.example";

test("manifest: only oiksys-modulo.v1 of a light tool, with no extra fields or repeated ids", () => {
  assert.equal(validateManifest(toolManifest()).nombre, "resumen");
  assert.equal(validateManifest(toolManifest()).responsible, "Persona de ejemplo");
  for (const name of ["ana@example.test", "nora＠example.test", "Ana» y «Luis", "Olga\u202e"]) {
    assert.equal(validateManifest(toolManifest("resumen", { dueno: { nombre: name, correo: "ana@example.test" } })).responsible, null);
  }
  for (const bad of [
    toolManifest("resumen", { extra: 1 }), toolManifest("api"), toolManifest("Mayus"), toolManifest("resumen", { ruta: "/m/otra/" }),
    toolManifest("resumen", { tipo: "modulo-completo" }), toolManifest("resumen", { datos_propios: {} }), toolManifest("resumen", { version: "1.0" }),
    toolManifest("resumen", { capacidades: [{ id: "a.b", version: "1" }, { id: "a.b", version: "2" }] }),
    toolManifest("resumen", { publicacion: { nivel: "grupo" } }), toolManifest("resumen", { publicacion: { nivel: "general", roles: ["paid"] } }),
    toolManifest("resumen", { titulo: "x".repeat(61) }), { ...toolManifest(), dueno: undefined },
  ]) assert.equal(validateManifest(bad), null, JSON.stringify(bad).slice(0, 80));
  assert.deepEqual(validateManifest(toolManifest("resumen", { publicacion: { nivel: "grupo", roles: ["paid"] } })).publicacion, { nivel: "grupo", roles: ["paid"] });
});

test("registry: the active version is the one of the link; going back is moving it; what is odd is not published", async t => {
  const root = await tempDir(t, "herr-"), clock = { t: 0 }, db = await testDb(t), registry = new PublishedTools({ dir: root, db, now: () => clock.t });
  attachToolFixtures(t, root, db);
  await publishTool(root, toolManifest("resumen"));
  await publishTool(root, toolManifest("resumen", { version: "0.2.0", titulo: "Resumen nuevo" }), { "index.html": "nueva" });
  await publishTool(root, toolManifest("personal-x", { publicacion: { nivel: "personal" } }));
  await publishTool(root, toolManifest("mal-version", { version: "0.3.0" }), {}, { activate: false });
  await activateVersion(root, "mal-version", "no-existe");
  await mkdir(join(root, "sin-enlace", "0.1.0"), { recursive: true });
  // A link that leaves its folder is not valid, even if it points to a valid bundle.
  await mkdir(join(root, "fuera"), { recursive: true }); await symlink(join(root, "resumen", "0.2.0"), join(root, "fuera", "actual"));
  assert.deepEqual((await registry.published()).map(m => [m.nombre, m.version]), [["personal-x", "0.1.0"], ["resumen", "0.2.0"]]);
  assert.equal(String((await registry.file("resumen", "index.html")).data), "nueva");
  assert.equal(await registry.file("personal-x", "index.html"), null, "personal: it is never served");
  for (const path of ["../0.1.0/index.html", "oiksys-modulo.json", ".git/config", "assets/x.map", "assets", "", "a//b.js"])
    assert.equal(await registry.file("resumen", path), null, path);
  // Going back: the link to the earlier one, without touching anything else. The registry sees it when its cache
  // expires (30 s).
  await activateVersion(root, "resumen", "0.1.0");
  assert.equal(String((await registry.file("resumen", "index.html")).data), "<!doctype html><title>0.1.0</title>", "the files, at once");
  assert.equal((await registry.published()).find(m => m.nombre === "resumen").version, "0.1.0", "the list checks the registry on every read");
  clock.t += 30_001;
  assert.equal((await registry.published()).find(m => m.nombre === "resumen").version, "0.1.0");
  // The version of the manifest has to be that of its folder.
  await publishTool(root, { ...toolManifest("resumen", { version: "0.9.0" }) }, {}, { activate: false });
  await rename(join(root, "resumen", "0.9.0"), join(root, "resumen", "0.4.0")); await activateVersion(root, "resumen", "0.4.0");
  assert.equal(await registry.active("resumen"), null);
});

test("registry: no link but «actual», and «actual» only to a sibling version; everything inside <root>/<name>/<version>/", async t => {
  const base = await tempDir(t, "herr-enlaces-"), root = join(base, "toolsRoot"), outside = join(base, "fuera");
  await mkdir(root); await mkdir(outside);
  const db = await testDb(t); attachToolFixtures(t, root, db);
  const registry = new PublishedTools({ dir: root, db, ttl: 0 });
  // A valid bundle outside the root, and ways to reach it with links.
  await publishTool(outside, toolManifest("ajena"), { "index.html": "de fuera", "assets/app-AbCd1234.js": "fuera" });
  await symlink(join(outside, "ajena"), join(root, "ajena"));                                // the folder of the tool, a link
  await publishTool(root, toolManifest("hermana"), {}, { activate: false });
  await symlink(join(outside, "ajena", "0.1.0"), join(root, "hermana", "0.2.0"));            // a «version» that is a link
  await activateVersion(root, "hermana", "0.2.0");
  await publishTool(root, toolManifest("absoluta"), {}, { activate: false });
  await symlink(join(root, "absoluta", "0.1.0"), join(root, "absoluta", "actual"));          // an `actual` with an absolute path
  await publishTool(root, toolManifest("relativa"), {}, { activate: false });
  await symlink("../relativa/0.1.0", join(root, "relativa", "actual"));                     // an `actual` that goes up and down
  await publishTool(root, toolManifest("enlace-dentro"), { "assets/fuera.js": "x" });
  await rm(join(root, "enlace-dentro", "0.1.0", "assets", "fuera.js"));
  await symlink(join(outside, "ajena", "0.1.0", "assets", "app-AbCd1234.js"), join(root, "enlace-dentro", "0.1.0", "assets", "fuera.js"));
  await symlink(join(root, "enlace-dentro", "0.1.0", "index.html"), join(root, "enlace-dentro", "0.1.0", "otra.html"));
  await publishTool(root, toolManifest("manifiesto-enlace"), {}, { activate: true });
  await rm(join(root, "manifiesto-enlace", "0.1.0", "oiksys-modulo.json"));
  await writeFile(join(outside, "manifiesto.json"), JSON.stringify(toolManifest("manifiesto-enlace")));
  await symlink(join(outside, "manifiesto.json"), join(root, "manifiesto-enlace", "0.1.0", "oiksys-modulo.json"));
  await publishTool(root, toolManifest("buena"));
  // The root itself may be a link (a mount): what counts is what is below it.
  await symlink(root, join(base, "toolsRoot-enlace"));
  for (const r of [registry, new PublishedTools({ dir: join(base, "toolsRoot-enlace"), db, ttl: 0 })]) {
    assert.deepEqual((await r.published()).map(tool => tool.nombre), ["buena"]);
    for (const n of ["ajena", "hermana", "absoluta", "relativa", "manifiesto-enlace", "enlace-dentro"]) {
      assert.equal(await r.active(n), null, n);
      assert.equal(await r.file(n, "index.html"), null, n);
      assert.equal(await r.file(n, "assets/app-AbCd1234.js"), null, n);
    }
    assert.equal(await r.file("enlace-dentro", "assets/fuera.js"), null);
    assert.equal(await r.file("enlace-dentro", "otra.html"), null);
  }
});

test("who uses it: level, role and the permission of the panel; it denies by default and a failure is not a no", async () => {
  const m = { ...validateManifest(toolManifest()), id: "11111111-1111-4111-8111-111111111111" }, forGroup = { ...validateManifest(toolManifest("grupo-x", { publicacion: { nivel: "grupo", roles: ["paid"] } })), id: m.id };
  const granted = async () => true, refused = async () => false;
  const ana = { id: ANA, role: "paid", is_guest: false };
  assert.equal(await mayUse(ana, m, granted), true);
  assert.equal(await mayUse(ana, m, refused), false);
  assert.equal(await mayUse(ana, m, undefined), false, "without the function of the panel, nobody");
  assert.equal(await mayUse({ ...ana, is_guest: true }, m, granted), false);
  assert.equal(await mayUse({ ...ana, role: "client" }, m, granted), false);
  assert.equal(await mayUse(ana, forGroup, granted), true);
  assert.equal(await mayUse({ ...ana, role: "studio" }, forGroup, granted), false);
  assert.equal(await mayUse(ana, validateManifest(toolManifest("solo-mia", { publicacion: { nivel: "personal" } })), granted), false);
  await assert.rejects(mayUse(ana, m, async () => { throw new Error("database down"); }));
  await assert.rejects(mayUse(ana, m, async () => "sí"), /permiso_herramienta_invalido/);
});

test("catalogue of the box: only reads of the team, stable, of a person and with no personal data; an odd snapshot, empty", () => {
  const snapshot = catalogueSnapshot(), cat = readBoxCatalogue(snapshot);
  assert.deepEqual([...cat.keys()], ["clientes.listar@1", "anuncios.totales@1"]);
  assert.deepEqual(cat.get("anuncios.totales@1"), { ruta: "/api/anuncios/v1/clients/{client_id}/totals", pathParams: ["client_id"], query: ["since", "until"], patrones: {} });
  for (const change of [{ visibilidad: "oiksys" }, { tipo: "accion" }, { acceso: "servicio" }, { estabilidad: "prueba" }, { datos_personales: true }]) {
    const altered = catalogueSnapshot(); Object.assign(altered.catalogo.paths["/api/anuncios/v1/clients"].get["x-oiksys-capacidad"], change);
    assert.equal(readBoxCatalogue(altered).size, 0, JSON.stringify(change));
  }
  const withPost = catalogueSnapshot(); withPost.catalogo.paths["/api/anuncios/v1/clients"].post = {};
  assert.equal(readBoxCatalogue(withPost).size, 0);
  assert.equal(readBoxCatalogue(null).size, 0);
  // The box only carries what the tool declares and exists in the catalogue.
  const m = validateManifest(toolManifest("resumen", { capacidades: [{ id: "anuncios.totales", version: "1" }, { id: "crm.resultados", version: "1" }] }));
  assert.deepEqual(Object.keys(boxConfig(m, cat).capacidades), ["anuncios.totales"]);
});

const CONFIG = boxConfig({ ...validateManifest(toolManifest()), id: "11111111-1111-4111-8111-111111111111" }, readBoxCatalogue(catalogueSnapshot()));
test("relay: builds the URL of a declared read; everything else, denied without asking for anything", () => {
  assert.deepEqual(readRequest(CONFIG, { v: 1, id: "a1", capacidad: "anuncios.totales", params: { client_id: "cl_01h8x.v2", since: "2026-11-01" } }, APP_ORIGIN),
    { id: "a1", url: `${APP_ORIGIN}/api/anuncios/v1/clients/cl_01h8x.v2/totals?since=2026-11-01` });
  assert.deepEqual(readRequest(CONFIG, { v: 1, id: "a2", capacidad: "clientes.listar" }, APP_ORIGIN), { id: "a2", url: `${APP_ORIGIN}/api/anuncios/v1/clients` });
  const refuses = (message, status, code) => assert.deepEqual(readRequest(CONFIG, message, APP_ORIGIN).answer,
    { v: 1, id: message?.id && /^[A-Za-z0-9_-]{1,64}$/.test(message.id) && typeof message === "object" ? message.id : null, ok: false, status, code }, JSON.stringify(message));
  // Outside the manifest, or it is not a capability.
  refuses({ v: 1, id: "b", capacidad: "crm.resultados" }, 403, "caja_fuera_del_manifiesto");
  refuses({ v: 1, id: "b", capacidad: "/api/equipo/v1/personas" }, 403, "caja_fuera_del_manifiesto");
  refuses({ v: 1, id: "b", capacidad: "toString" }, 403, "caja_fuera_del_manifiesto");
  refuses({ v: 1, id: "b", capacidad: "__proto__" }, 403, "caja_fuera_del_manifiesto");
  // Writing does not exist in the protocol: a method, a URL or a body are extra fields.
  for (const extra of [{ metodo: "POST" }, { method: "DELETE" }, { url: "/api/anuncios/v1/clients" }, { cuerpo: {} }, { headers: { "x-csrf-token": "x" } }])
    refuses({ v: 1, id: "c", capacidad: "anuncios.totales", params: { client_id: "1" }, ...extra }, 400, "caja_mensaje_invalido");
  // Badly formed.
  for (const m of [null, "texto", [], { id: "d", capacidad: "clientes.listar" }, { v: 2, id: "d", capacidad: "clientes.listar" },
    { v: 1, id: "con espacio", capacidad: "clientes.listar" }, { v: 1, id: "x".repeat(65), capacidad: "clientes.listar" }, { v: 1, id: "e", cancelar: "sí" }])
    refuses(m, 400, "caja_mensaje_invalido");
  // Parameters: those of the path, required; only the declared ones of the query; only simple values.
  for (const params of [{}, { client_id: "" }, { client_id: "1", otro: "x" }, { client_id: "1", since: { a: 1 } }, { client_id: "1", since: "x".repeat(257) },
    { client_id: "1", "Since": "x" }, { client_id: "1", since: NaN }, [], Object.create({ client_id: "1" })])
    refuses({ v: 1, id: "f", capacidad: "anuncios.totales", params }, 400, "caja_parametros_invalidos");
  refuses({ v: 1, id: "g", capacidad: "clientes.listar", params: JSON.parse('{"__proto__": {"x": 1}}') }, 400, "caja_parametros_invalidos");
  // A catalogue that pointed outside the public API of a module does not get out either.
  for (const path of ["https://fuera.invalid/api/x/v1/y", "//fuera.invalid/api/x/v1", "/internal/permisos/v1/x", "/api/x/v1/internal/y", "/auth/logout"])
    assert.equal(readRequest({ capacidades: { "x.y": { ruta: path, query: [] } } }, { v: 1, id: "h", capacidad: "x.y" }, APP_ORIGIN).answer?.code, "caja_fuera_del_manifiesto", path);
});

test("relay: a path parameter does not leave the declared template (.., encodings, slashes, unicode, empty)", async () => {
  const requested = [], relay = createRelay(CONFIG, { origin: APP_ORIGIN, fetchImpl: async url => { requested.push(url); return new Response("{}"); } });
  const hostile = ["..", ".", "...", ".x", "%2e%2e", "%2E%2E", ".%2e", "%2F", "a%2Fb", "%5c", "%", "%00", "a/b", "/", "//", "//fuera.invalid", "a//b",
    "\\", "\\..", "a\\b", "..\\..", "?x", "a?b", "#a", "a#b", "a b", " ", "", "\u2025", "\uff0e\uff0e", "\u00e9", "cl_\u0131", "a\u0000b", "a\nb", "x".repeat(257)];
  for (const client_id of hostile) {
    const r = await relay.attend({ v: 1, id: "p", capacidad: "anuncios.totales", params: { client_id } });
    assert.deepEqual(r, { v: 1, id: "p", ok: false, status: 400, code: "caja_parametros_invalidos" }, JSON.stringify(client_id));
  }
  assert.deepEqual(requested, [], "none of this is ever asked for");
  // The pattern of the catalogue also rules: with format uuid or pattern, only that; a $ref is resolved.
  const snapshot = catalogueSnapshot(), totals = snapshot.catalogo.paths["/api/anuncios/v1/clients/{client_id}/totals"].get;
  snapshot.catalogo.components = { parameters: { ClienteId: { name: "client_id", in: "path", required: true, schema: { type: "string", pattern: "cl_[0-9a-z]{4}|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}" } },
    Periodo: { name: "period", in: "query", schema: { type: "string", enum: ["month"] } } } };
  totals.parameters = [{ $ref: "#/components/parameters/ClienteId" }, { $ref: "#/components/parameters/Periodo" }];
  const config = boxConfig(validateManifest(toolManifest()), readBoxCatalogue(snapshot));
  assert.deepEqual(config.capacidades["anuncios.totales"].query, ["period"]);
  const ask = client_id => readRequest(config, { v: 1, id: "q", capacidad: "anuncios.totales", params: { client_id, period: "month" } }, APP_ORIGIN);
  assert.equal(ask("cl_ab12").url, `${APP_ORIGIN}/api/anuncios/v1/clients/cl_ab12/totals?period=month`);
  assert.equal(ask("0f8e4b9a-1c2d-4e5f-8a9b-0c1d2e3f4a5b").url, `${APP_ORIGIN}/api/anuncios/v1/clients/0f8e4b9a-1c2d-4e5f-8a9b-0c1d2e3f4a5b/totals?period=month`);
  for (const v of ["cl_ab12x", "xcl_ab12", "cl_AB12", "cl_ab1"]) assert.equal(ask(v).answer?.code, "caja_parametros_invalidos", v);
  totals.parameters = [{ name: "client_id", in: "path", schema: { format: "uuid" } }];
  const uuid = boxConfig(validateManifest(toolManifest()), readBoxCatalogue(snapshot));
  assert.equal(readRequest(uuid, { v: 1, id: "u", capacidad: "anuncios.totales", params: { client_id: "cl_ab12" } }, APP_ORIGIN).answer?.code, "caja_parametros_invalidos");
  // A $ref that does not resolve, a pattern that does not compile or a literal «.» in the path invalidate the whole
  // snapshot.
  for (const broken of [[{ $ref: "#/components/parameters/NoEsta" }], [{ $ref: "https://fuera.invalid/p" }], [{ name: "client_id", in: "path", schema: { pattern: "(" } }]]) {
    totals.parameters = broken; assert.equal(readBoxCatalogue(snapshot).size, 0, JSON.stringify(broken));
  }
  totals.parameters = [];
  snapshot.catalogo.paths["/api/anuncios/v1/./{client_id}/x"] = snapshot.catalogo.paths["/api/anuncios/v1/clients/{client_id}/totals"];
  assert.equal(readBoxCatalogue(snapshot).size, 0);
  // And if the built path were still normalized to another one, it is denied: what is asked for is exactly the
  // template.
  for (const path of ["/api/x/v1/a/../b", "/api/x/v1/./b", "/api/x/v1/%2e%2e/b"])
    assert.equal(readRequest({ capacidades: { "x.y": { ruta: path, query: [] } } }, { v: 1, id: "n", capacidad: "x.y" }, APP_ORIGIN).answer?.code, "caja_fuera_del_manifiesto", path);
});

test("relay: GET with the cookie of whoever is looking, following no redirects; errors with their code; a limit in flight and cancelling", async () => {
  const calls = [];
  let release;
  const held = new Promise(r => { release = r; });
  const fetchImpl = async (url, options) => {
    if (url === `${APP_ORIGIN}/api/herramientas/v1/resumen`) return Response.json({ id: CONFIG.id, nombre: "resumen", version: "0.1.0" });
    calls.push({ url, ...options, signal: undefined });
    if (url.includes("lenta")) { await held; if (options.signal.aborted) throw new DOMException("x", "AbortError"); }
    if (url.includes("cl_404")) return new Response(JSON.stringify({ error: { code: "not_found" } }), { status: 404 });
    if (url.includes("cl_raro")) return new Response(JSON.stringify({ error: { code: "<script>" } }), { status: 403 });
    if (url.includes("cl_html")) return new Response("<html>", { status: 200 });
    return Response.json({ ok: 1 });
  };
  const relay = createRelay(CONFIG, { origin: APP_ORIGIN, fetchImpl, maxInFlight: 2 });
  assert.deepEqual(await relay.attend({ v: 1, id: "1", capacidad: "clientes.listar" }), { v: 1, id: "1", ok: true, status: 200, datos: { ok: 1 } });
  assert.deepEqual(calls[0], { url: `${APP_ORIGIN}/api/anuncios/v1/clients`, method: "GET", credentials: "same-origin", redirect: "error", cache: "no-store",
    headers: { Accept: "application/json" }, signal: undefined });
  assert.deepEqual(await relay.attend({ v: 1, id: "2", capacidad: "anuncios.totales", params: { client_id: "cl_404" } }), { v: 1, id: "2", ok: false, status: 404, code: "not_found" });
  assert.equal((await relay.attend({ v: 1, id: "3", capacidad: "anuncios.totales", params: { client_id: "cl_raro" } })).code, "unknown");
  assert.equal((await relay.attend({ v: 1, id: "4", capacidad: "anuncios.totales", params: { client_id: "cl_html" } })).code, "respuesta_invalida");
  const before = calls.length;
  assert.equal((await relay.attend({ v: 1, id: "5", capacidad: "crm.resultados" })).status, 403);
  assert.equal(calls.length, before, "what is denied is never asked for");
  // Two in flight at most; the third, 429; an id repeated in flight, 400; cancelling cuts its own.
  const p1 = relay.attend({ v: 1, id: "l1", capacidad: "anuncios.totales", params: { client_id: "lenta" } });
  const p2 = relay.attend({ v: 1, id: "l2", capacidad: "anuncios.totales", params: { client_id: "lenta" } });
  assert.equal((await relay.attend({ v: 1, id: "l1", capacidad: "clientes.listar" })).status, 400);
  assert.equal((await relay.attend({ v: 1, id: "l3", capacidad: "clientes.listar" })).status, 429);
  assert.equal(await relay.attend({ v: 1, id: "l1", cancelar: true }), null);
  release();
  assert.deepEqual(await p1, { v: 1, id: "l1", ok: false, status: 0, code: "cancelada" });
  assert.equal((await p2).ok, true);
});

test("relay: before each read it asks again whether the tool may be used; with the permission withdrawn or another version, it cuts and closes", async () => {
  const requested = [], access = { status: 200, version: "0.1.0" };
  let warnings = 0;
  const fetchImpl = async (url, options) => {
    requested.push(url);
    assert.equal(options.credentials, "same-origin"); assert.equal(options.redirect, "error");
    if (url === `${APP_ORIGIN}/api/herramientas/v1/resumen`)
      return access.status === 200 ? Response.json({ schema_version: "oiksys-herramientas.acceso.v1", id: CONFIG.id, nombre: "resumen", version: access.version })
        : Response.json({ error: { code: "x" } }, { status: access.status });
    return Response.json({ ok: 1 });
  };
  const open = () => createRelay(CONFIG, { origin: APP_ORIGIN, fetchImpl, onRevoke: () => warnings++ });
  const readWith = (relay, id = "a") => relay.attend({ v: 1, id, capacidad: "clientes.listar" });
  let relay = open();
  assert.equal((await readWith(relay)).ok, true);
  assert.deepEqual(requested.splice(0), [`${APP_ORIGIN}/api/herramientas/v1/resumen`, `${APP_ORIGIN}/api/anuncios/v1/clients`], "first the access, then the read");
  // With the permission withdrawn while the box is open (the BFF gives 404): that read and all that follow, denied
  // without being asked for.
  access.status = 404;
  assert.deepEqual(await readWith(relay, "b"), { v: 1, id: "b", ok: false, status: 403, code: "caja_revocada" });
  await new Promise(r => setTimeout(r));
  assert.equal(warnings, 1, "it tells the page to close the box");
  access.status = 200;
  assert.deepEqual(await readWith(relay, "c"), { v: 1, id: "c", ok: false, status: 403, code: "caja_revocada" }, "it does not open again by itself");
  assert.deepEqual(requested.splice(0), [`${APP_ORIGIN}/api/herramientas/v1/resumen`], "the read was never asked for");
  // Session expired (401) or 403, the same. Another version published: 409 and it closes.
  for (const status of [401, 403]) { access.status = status; assert.equal((await readWith(open())).code, "caja_revocada", String(status)); }
  access.status = 200; access.version = "0.2.0";
  assert.deepEqual(await readWith(open(), "d"), { v: 1, id: "d", ok: false, status: 409, code: "caja_desactualizada" });
  // If the access cannot be checked (503), it is not read, but it is not taken as withdrawn either.
  access.version = "0.1.0"; access.status = 503; warnings = 0; relay = open(); requested.length = 0;
  assert.deepEqual(await readWith(relay, "e"), { v: 1, id: "e", ok: false, status: 503, code: "acceso_no_disponible" });
  access.status = 200;
  assert.equal((await readWith(relay, "f")).ok, true);
  await new Promise(r => setTimeout(r));
  assert.equal(warnings, 0);
  assert.ok(!requested.slice(0, 1).some(u => u.includes("/api/anuncios/")), "with the access in 503 the read was not asked for");
});

test('action relay keeps confirmation identifiers outside the frame and honours cancellation', async () => {
  const config = { ...CONFIG, titulo: 'Resumen', acciones: { 'anuncios.probar': { ruta: '/api/anuncios/v1/demo/{client_id}', query: [], patrones: {}, titulo: 'Probar' } } };
  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push([url, options]);
    if (url.endsWith('/api/herramientas/v1/resumen')) return Response.json({ id: config.id, nombre: config.nombre, version: config.version });
    if (url.endsWith('/auth/session')) return Response.json({ csrf_token: 'csrf', user: { id: 'person' } });
    if (url.endsWith('/vista-previa')) return Response.json({ confirmacion: 'shell-only', resumen: 'Texto', detalles: [] });
    if (url.endsWith('/confirmar')) return Response.json({ resumen: 'Hecho', recibo: 'owner-only' });
    throw new Error('unexpected URL');
  };
  const message = { v: 1, id: 'a', ejecutar: { capacidad: 'anuncios.probar', params: { client_id: 'uno' }, cuerpo: { valor: 1 } } };
  const deny = createRelay(config, { origin: APP_ORIGIN, fetchImpl, confirm: async () => false });
  assert.equal((await deny.attend(message)).code, 'cancelada_por_persona');
  assert.equal(calls.some(([url]) => url.endsWith('/confirmar')), false);
  const allow = createRelay(config, { origin: APP_ORIGIN, fetchImpl, confirm: async value => {
    assert.deepEqual(value, { titulo: 'Probar', resumen: 'Texto', detalles: [] }); return true;
  } });
  const result = await allow.attend(message);
  assert.deepEqual(result, { v: 1, id: 'a', ok: true, status: 200, datos: { resumen: 'Hecho' } });
  assert.doesNotMatch(JSON.stringify(result), /shell-only|owner-only/);
  assert.equal(readRequest({ ...config, acciones: {} }, message, APP_ORIGIN).answer.code, 'caja_fuera_del_manifiesto');
});

test('action dialog is cancelled when the session changes or the box closes', async () => {
  const config = { ...CONFIG, acciones: { 'anuncios.probar': { ruta: '/api/anuncios/v1/demo', query: [], patrones: {}, titulo: 'Probar' } } };
  const message = { v: 1, id: 'a', ejecutar: { capacidad: 'anuncios.probar', params: {}, cuerpo: {} } };
  let sessionReads = 0, confirmCalls = 0;
  const fetchImpl = async url => {
    if (url.endsWith('/api/herramientas/v1/resumen')) return Response.json({ id: config.id, nombre: config.nombre, version: config.version });
    if (url.endsWith('/auth/session')) return Response.json({ csrf_token: ++sessionReads === 1 ? 'first' : 'second', user: { id: 'person' } });
    if (url.endsWith('/vista-previa')) return Response.json({ confirmacion: 'private', resumen: 'Texto', detalles: [] });
    confirmCalls++; return Response.json({ resumen: 'unexpected' });
  };
  const waitForAbort = (_value, signal) => new Promise(resolve => signal.addEventListener('abort', () => resolve(false), { once: true }));
  const relay = createRelay(config, { origin: APP_ORIGIN, fetchImpl, confirm: waitForAbort });
  assert.equal((await relay.attend(message)).code, 'caja_revocada'); assert.equal(confirmCalls, 0);
  sessionReads = 0;
  const second = createRelay(config, { origin: APP_ORIGIN, fetchImpl, confirm: waitForAbort });
  const pending = second.attend(message);
  await new Promise(resolve => setTimeout(resolve, 20)); second.close();
  assert.equal((await pending).ok, false); assert.equal(confirmCalls, 0);
});

test('BFF action routes bind the preview to the session and return the synthetic owner receipt', async t => {
  const signer = createIdentitySigner({ privateKey: generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey, kid: 'test' });
  const snapshot = catalogueSnapshot(), path = '/api/anuncios/v1/action';
  snapshot.catalogo.paths[path] = { post: { operationId: 'anuncios.probar', summary: 'Probar', 'x-oiksys-capacidad': {
    id: 'anuncios.probar', version: '1', dueno: 'anuncios', contrato: 'synthetic.v1', documento: 'https://example.test/contract', por_cliente: false,
    tipo: 'accion', acceso: 'persona', visibilidad: 'equipo', estabilidad: 'estable',
    datos_personales: false, permisos: ['anuncios:editar'], consumidores: [], accion: { vista_previa: true, confirmacion: 'confirm_token',
      idempotencia: 'Idempotency-Key', auditoria: 'actor', deshacer: false, efecto_externo: null } } } };
  let effects = 0, lastClaims;
  const ownerFetch = async (_url, options) => {
    const request = JSON.parse(options.body); lastClaims = signer.verify(options.headers['x-oiksys-identity']);
    const me = await f.request('/internal/identity/v1/me', null, { headers: { 'x-oiksys-identity': options.headers['x-oiksys-identity'] } });
    assert.equal(me.status, 200); assert.equal((await me.json()).user.id, ANA);
    if (request.modo === 'vista_previa') return Response.json({ schema_version: 'oiksys.vista-previa.v1', resumen: 'Prueba', detalles: [],
      confirm_token: 'owner-secret', expira: new Date(Date.now() + 60_000).toISOString(), deshacer: false });
    effects++;
    assert.equal(request.confirm_token, 'owner-secret'); assert.match(options.headers['idempotency-key'], /^[0-9a-f-]{36}$/);
    return Response.json({ schema_version: 'oiksys.recibo-accion.v1', recibo: 'synthetic-receipt', resumen: 'Hecho', deshacer: false });
  };
  const f = await bff(t, { actions: true, signer, ownerFetch, catalogue: () => snapshot, permission: async () => true });
  await f.server.db.run("INSERT INTO oiksys_users (id,status,created) VALUES ($1,'active',0)", [ANA]);
  await publishTool(f.toolsRoot, toolManifest('resumen', { capacidades: [{ id: 'anuncios.probar', version: '1' }] }));
  const cookie = await f.signIn(ANA), session = await (await f.request('/auth/session', cookie)).json();
  const [{ id }] = await f.server.db.query("SELECT id FROM tool_registry WHERE name='resumen'");
  const post = (route, body) => f.request(`/api/herramientas/v1/resumen/acciones/${route}`, cookie, { method: 'POST',
    headers: { origin: PUBLIC_ORIGIN, 'x-csrf-token': session.csrf_token, 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const previewResponse = await post('vista-previa', { herramienta: id, version: '0.1.0', capacidad: 'anuncios.probar', params: {}, cuerpo: {} });
  assert.equal(previewResponse.status, 200); const preview = await previewResponse.json();
  assert.equal(preview.resumen, 'Prueba'); assert.equal(preview.confirm_token, undefined);
  assert.equal(lastClaims.canal, 'herramienta'); assert.equal(lastClaims.herramienta, id);
  const otherCookie = await f.signIn(ANA), otherSession = await (await f.request('/auth/session', otherCookie)).json();
  const other = await f.request('/api/herramientas/v1/resumen/acciones/confirmar', otherCookie, { method: 'POST',
    headers: { origin: PUBLIC_ORIGIN, 'x-csrf-token': otherSession.csrf_token, 'content-type': 'application/json' },
    body: JSON.stringify({ confirmacion: preview.confirmacion }) });
  assert.equal(other.status, 403); assert.equal(effects, 0);
  const confirmResponse = await post('confirmar', { confirmacion: preview.confirmacion });
  assert.equal(confirmResponse.status, 200); assert.equal((await confirmResponse.json()).recibo, 'synthetic-receipt');
  assert.equal(lastClaims.intento, preview.confirmacion); assert.equal(effects, 1);
  assert.equal((await post('confirmar', { confirmacion: preview.confirmacion })).status, 409);
});

test('team action routes are absent while the flag is off', async t => {
  const f = await bff(t, { actions: false });
  assert.equal((await f.request('/api/herramientas/v1/resumen/acciones/vista-previa', null, { method: 'POST' })).status, 404);
  assert.equal((await f.request('/api/herramientas/v1/resumen/acciones/confirmar', null, { method: 'POST' })).status, 404);
});

test("CSP: the document of the tool, isolated and with no network; the page of the shell only changes the frame", () => {
  const csp = toolCsp(APP_ORIGIN, "resumen"), d = Object.fromEntries(csp.split("; ").map(x => [x.split(" ")[0], x.split(" ").slice(1).join(" ")]));
  assert.equal(d["default-src"], "'none'");
  assert.equal(d["connect-src"], "'none'");
  assert.equal(d["form-action"], "'none'");
  assert.equal(d["base-uri"], "'none'");
  assert.equal(d["sandbox"], "allow-scripts allow-forms", "without allow-same-origin, popups, top-navigation or modals");
  assert.equal(d["img-src"], `${APP_ORIGIN}/m/resumen/ data:`);
  assert.equal(d["media-src"], `${APP_ORIGIN}/m/resumen/`);
  assert.equal(d["frame-ancestors"], APP_ORIGIN);
  assert.doesNotMatch(csp, /unsafe-(eval|inline)|\*|https:\/\/(?!oiksys\.example)/);
  const page = toolPageCsp(CSP, APP_ORIGIN, "resumen");
  assert.equal(page, CSP.replace("frame-src 'none'", `frame-src ${APP_ORIGIN}/m/resumen/`), "the rest, the same as the shell");
  const html = toolPage(validateManifest(toolManifest("resumen", { titulo: "<b>x</b>" })), { v: 1, x: "</script><script>alert(1)</script>" });
  assert.match(html, /<iframe data-caja data-src="\/m\/resumen\/index.html" sandbox="allow-scripts allow-forms" /);
  assert.doesNotMatch(html, /<b>x<\/b>|<\/script><script>alert/);
});

test("guard: the first script of the document, behind the doctype or at the start, even if the tool puts one before <head>", () => {
  const g = '<script src="/herramientas/guarda.js"></script><script src="/herramientas/inside.js"></script>';
  assert.equal(withGuard("<!doctype html><html><head><script src=a.js></script>"), `<!doctype html>${g}<html><head><script src=a.js></script>`);
  assert.equal(withGuard("\uFEFF  <!DOCTYPE html>\n<script src=antes.js></script><head>"), `\uFEFF  <!DOCTYPE html>${g}\n<script src=antes.js></script><head>`);
  assert.equal(withGuard("<script src=antes.js></script><p>sin doctype"), `${g}<script src=antes.js></script><p>sin doctype`);
  assert.equal(withGuard("<!-- <!doctype html> --><script src=x.js></script>"), `${g}<!-- <!doctype html> --><script src=x.js></script>`);
});

// A declarative shadow root in the static HTML (the guard does not see it) is not served. Any way of writing it.
test("document: no declarative shadow root in any form, and only clean UTF-8", () => {
  const b = t => Buffer.from(t, "utf8");
  assert.equal(admissibleDocument(b("<!doctype html><title>bien</title><template><p>sin sombra</p></template>")), "<!doctype html><title>bien</title><template><p>sin sombra</p></template>");
  assert.equal(admissibleDocument(b("\uFEFF<!doctype html>")), "\uFEFF<!doctype html>", "the UTF-8 BOM is fine");
  for (const html of SHADOW_ROOTS) assert.equal(admissibleDocument(b(`<!doctype html><body>${html}`)), null, html);
  assert.equal(admissibleDocument(Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from("<template shadowrootmode=open>", "utf16le")])), null, "UTF-16 with a BOM");
  assert.equal(admissibleDocument(Buffer.from("<template shadowrootmode=open>", "utf16le")), null, "UTF-16 with no BOM (NUL)");
  assert.equal(admissibleDocument(Buffer.from([0x3c, 0xc3, 0x28])), null, "broken UTF-8");
});

// The browser follows these while it reads the document, before any script. A tool with many documents, each with its
// own name, would say something by going to one of them.
const LOOKUPS = ['<link rel="dns-prefetch" href="//a.invalid">', '<LINK REL=PreConnect href="//a.invalid">', '<link rel="icon dns-prefetch" href="//a.invalid">', '<link rel=prerender href="//a.invalid">',
  '<link rel="dns&#45;prefetch" href="//a.invalid">', '<link rel="dns&#x2Dprefetch" href="//a.invalid">', '<link rel="&#0112;reconnect" href="//a.invalid">',
  "<link/rel='prerender'/href=//a.invalid>", "<link\n\tHREF=//a.invalid\n\tRel\n=\npreconnect>", '<link title="a > b" rel="preconnect" href="//a.invalid">', '<link title=rel=icon rel=preconnect href=//a.invalid>',
  '<link " rel=preconnect href="//a.invalid">', '<link rel="icon&Tab;preconnect" href="//a.invalid">', '<link rel="icon" href="a.svg"><link rel="preconnect" href="//a.invalid">',
  // What only looks like a comment to whoever does not read as a browser does.
  '<title><!--</title><link rel=preconnect href="//a.invalid">-->', '<p title="<!--"></p><link rel=preconnect href="//a.invalid">-->', '<!--><link rel=preconnect href="//a.invalid">-->',
  '<svg><![CDATA[<!--]]></svg><link rel=preconnect href="//a.invalid">-->', '<script src=a.js><!--<script></script><!-- </script><link rel=preconnect href="//a.invalid">-->', '<?x <!-- ?><link rel=preconnect href="//a.invalid">',
  // Only the portal sets this header, even when the page requests the same value.
  '<meta http-equiv="X-DNS-Prefetch-Control" content="on">', '<meta http-equiv="X-DNS-Prefetch-Control" content="off">'];
// The words, where they ask for nothing.
const WORDS = ['<main id="prerendered" class="preconnect">Agenda</main>', "<p>Contenido prerenderizado con prerender y dns-prefetch</p>", "<p>Usa &lt;link rel=\"preconnect\"> en tu web</p>",
  '<code>rel="dns-prefetch"</code>', '<meta name="description" content="Qué es preconnect"><title>prerender</title>', '<!-- <link rel="preconnect" href="/"> -->', '<!-- no preconnect -->',
  '<link rel="stylesheet" href="prerender.css" title="preconnect">', '<link rel="x-prerender" href="a.css">', '<a rel="prerender" href="b.html">b</a>', '<linked rel="preconnect"></linked>',
  '<link rel="modulepreload" href="a.js"><link rel="stylesheet" href="a.css"><p>it&#39;s fine &#128512;</p>'];
test("document: none that asks for a name in advance, in any form; the words alone are fine", () => {
  for (const html of LOOKUPS) assert.equal(admissibleDocument(Buffer.from(`<!doctype html><head>${html}`)), null, html);
  for (const html of WORDS) assert.equal(admissibleDocument(Buffer.from("<!doctype html>" + html)), "<!doctype html>" + html);
  const start = performance.now(), many = "<link a=".repeat(100_000);
  assert.equal(admissibleDocument(Buffer.from(many)), null, "one tag inside another, without end");
  assert.ok(performance.now() - start < 2000, "and it does not take the server with it");
});

// Whoever makes a tool finds out on their own computer, not when it is published or opened.
test("the kit, the publisher and the portal say the same of a page", async t => {
  const { toolsRoot, signIn, request } = await bff(t, { permission: async id => id === ANA }), reader = await signIn(ANA);
  const example = JSON.parse(await readFile(new URL("../example/oiksys-modulo.json", import.meta.url)));
  const pages = [...WORDS.map(html => [html, true]), ...LOOKUPS.map(html => [html, false]), ...SHADOW_ROOTS.map(html => [html, false]), [Buffer.from([0x3c, 0xc3, 0x28]), false]];
  for (const [i, [html, fine]] of pages.entries()) {
    const dir = await tempDir(t, "page-"), name = `pagina-${i}`, manifest = { ...example, nombre: name, ruta: `/m/${name}/`, capacidades: [], permisos: [] };
    await mkdir(join(dir, "dist"));
    await writeFile(join(dir, "oiksys-modulo.json"), JSON.stringify(manifest));
    for (const file of ["dist/index.html", "dist/a.js", "dist/a.css", "dist/prerender.css", "dist/a.svg"]) await writeFile(join(dir, file), file.endsWith("html") ? html : "");
    const kit = checkBuild(dir, manifest).errors.filter(error => / el portal no (?:lo )?sirve/.test(error));
    const publisher = await stageBundle(toolsRoot, dir, false).then(staged => staged.cleanup().then(() => "ok"), error => error.message);
    await publishTool(toolsRoot, manifest, { "index.html": html });
    const portal = await request(`/m/${name}/index.html`, reader, { headers: { "sec-fetch-dest": "iframe", "sec-fetch-site": "same-origin" } });
    await portal.arrayBuffer();
    assert.deepEqual([kit.length, publisher, portal.status], fine ? [0, "ok", 200] : [1, "invalid_html", 404], String(html));
  }
});

test("config: OIKSYS_BFF_HERRAMIENTAS off by default; on, it requires an absolute directory", () => {
  assert.equal(loadToolsConfig({}), null);
  assert.equal(loadToolsConfig({ OIKSYS_BFF_HERRAMIENTAS: "0", OIKSYS_BFF_HERRAMIENTAS_DIR: "/srv/h" }), null);
  assert.deepEqual(loadToolsConfig({ OIKSYS_BFF_HERRAMIENTAS: "1", OIKSYS_BFF_HERRAMIENTAS_DIR: "/srv/h" }), { dir: "/srv/h" });
  for (const env of [{ OIKSYS_BFF_HERRAMIENTAS: "sí" }, { OIKSYS_BFF_HERRAMIENTAS: "1" }, { OIKSYS_BFF_HERRAMIENTAS: "1", OIKSYS_BFF_HERRAMIENTAS_DIR: "rel" },
    { OIKSYS_BFF_HERRAMIENTAS: "1", OIKSYS_BFF_HERRAMIENTAS_DIR: "/srv/../etc" }]) assert.throws(() => loadToolsConfig(env));
});

test("BFF with the flag off: /m/* goes on as before and there is no menu of tools", async t => {
  const { toolsRoot: root, signIn, request } = await bff(t, { tools: false, permission: async () => true });
  await publishTool(root, toolManifest());
  const ana = await signIn(ANA);
  assert.equal((await request("/m/resumen/", null)).status, 302, "with no session, to the sign-in like any page");
  assert.equal((await request("/m/resumen/", ana)).status, 404);
  assert.equal((await request("/m/resumen/assets/app-AbCd1234.js", ana)).status, 404);
  assert.equal((await request("/api/herramientas/v1", ana)).status, 404);
  assert.equal((await (await request("/auth/session", ana)).json()).capabilities.herramientas, false);
});

test("BFF with the flag: filtered menu, page with the box, document with session and permission, public and isolated files", async t => {
  const allowed = new Set([`${ANA}:resumen`, `${ANA}:grupo-studio`, `${BEA}:otra`]), calls = [];
  const { toolsRoot: root, signIn, request, server } = await bff(t, { permission: async (id, tool) => { calls.push([id, tool]); return allowed.has(`${id}:${tool}`); } });
  await publishTool(root, toolManifest("resumen"));
  await publishTool(root, toolManifest("otra"));
  await publishTool(root, toolManifest("grupo-studio", { publicacion: { nivel: "grupo", roles: ["studio"] } }));
  await publishTool(root, toolManifest("solo-mia", { publicacion: { nivel: "personal" } }));
  const [ana, bea, guest] = [await signIn(ANA), await signIn(BEA), await signIn(GUEST)];

  assert.equal((await (await request("/auth/session", ana)).json()).capabilities.herramientas, true);
  const menu = await (await request("/api/herramientas/v1", ana)).json();
  assert.deepEqual(menu, { schema_version: "oiksys-herramientas.menu.v1", herramientas: [
    { nombre: "resumen", titulo: "Resumen de prueba", descripcion: "Una herramienta sintética.", ruta: "/m/resumen/" }] }, "neither another role's nor the personal one");
  assert.deepEqual((await (await request("/api/herramientas/v1", bea)).json()).herramientas.map(h => h.nombre), ["otra"]);
  assert.ok(calls.every(([id]) => id === ANA || id === BEA), "the permission, with the person of the session");
  assert.equal((await request("/api/herramientas/v1?persona=" + BEA, ana)).status, 400);
  assert.equal((await request("/api/herramientas/v1", null)).status, 401);
  // The access that the relay asks for before each read: name and active version, only for whoever may use it, with no
  // cache.
  const access = await request("/api/herramientas/v1/resumen", ana);
  assert.equal(access.status, 200);
  assert.equal(access.headers.get("cache-control"), "no-store");
  const [tool] = await server.db.query("SELECT id FROM tool_registry WHERE name=$1 AND state='active'", ["resumen"]);
  assert.deepEqual(await access.json(), { schema_version: "oiksys-herramientas.acceso.v1", id: tool.id, nombre: "resumen", version: "0.1.0" });
  for (const [path, who, status] of [["resumen", bea, 404], ["resumen", guest, 404], ["solo-mia", ana, 404], ["no-existe", ana, 404], ["..", ana, 404],
    ["resumen", null, 401], ["resumen?x=1", ana, 400]])
    assert.equal((await request("/api/herramientas/v1/" + path, who)).status, status, `${path}`);
  assert.equal((await request("/api/herramientas/v1/resumen", ana, { method: "POST" })).status, 403, "a POST does not pass (the CSRF check of the BFF cuts it before)");
  // Withdrawing the permission is seen on the next question, with no cache.
  allowed.delete(`${ANA}:resumen`);
  assert.equal((await request("/api/herramientas/v1/resumen", ana)).status, 404);
  allowed.add(`${ANA}:resumen`);

  // The page of the shell: only for whoever may use it; with no session, to the sign-in.
  const page = await request("/m/resumen/", ana);
  assert.equal(page.status, 200);
  assert.equal(page.headers.get("content-security-policy"), toolPageCsp(CSP, PUBLIC_ORIGIN, "resumen"));
  assert.equal(page.headers.get("reporting-endpoints"), 'csp="/api/bff/v1/csp-informes"');
  const html = await page.text(), config = JSON.parse(html.match(/data-caja-config>(.*)<\/script>/)[1]);
  assert.deepEqual(config, { v: 1, id: tool.id, nombre: "resumen", version: "0.1.0", capacidades: {
    "clientes.listar": { version: "1", ruta: "/api/anuncios/v1/clients", query: [], patrones: {} },
    "anuncios.totales": { version: "1", ruta: "/api/anuncios/v1/clients/{client_id}/totals", query: ["since", "until"], patrones: {} } } });
  assert.equal((await request("/m/resumen/", bea)).status, 404, "without permission, as if it did not exist");
  assert.equal((await request("/m/resumen/", guest)).status, 404);
  assert.equal((await request("/m/solo-mia/", ana)).status, 404);
  assert.equal((await request("/m/no-existe/", ana)).status, 404);
  assert.equal((await request("/m/resumen", ana)).headers.get("location"), "/m/resumen/");
  assert.equal((await request("/m/resumen/", null)).headers.get("location"), "/?next=%2Fm%2Fresumen%2F");

  // The document of the tool: only loaded in a frame of this house, with a session and permission, with its isolated
  // CSP and the guard as the first script. Opened loose in a tab (or from another site, or without those headers), it
  // does not exist.
  const framed = { headers: { "sec-fetch-dest": "iframe", "sec-fetch-site": "same-origin" } };
  const doc = await request("/m/resumen/index.html", ana, framed);
  assert.equal(doc.status, 200);
  assert.equal(doc.headers.get("reporting-endpoints"), 'csp="/api/bff/v1/csp-informes"');
  assert.equal(doc.headers.get("content-security-policy"), toolCsp(PUBLIC_ORIGIN, "resumen"));
  assert.match(doc.headers.get("content-security-policy"), new RegExp(`script-src ${PUBLIC_ORIGIN}/herramientas/guarda\\.js ${PUBLIC_ORIGIN}/herramientas/inside\\.js `));
  assert.equal(doc.headers.get("x-content-type-options"), "nosniff");
  assert.equal(doc.headers.get("cache-control"), "private, no-store");
  assert.equal(doc.headers.get("access-control-allow-origin"), null);
  assert.equal(doc.headers.get("connection-allowlist"), "(response-origin)");
  assert.equal(doc.headers.get("x-dns-prefetch-control"), "off");
  assert.equal(await doc.text(), '<!doctype html><script src="/herramientas/guarda.js"></script><script src="/herramientas/inside.js"></script><title>0.1.0</title>', "the guard, before anything else");
  for (const headers of [{}, { "sec-fetch-dest": "document", "sec-fetch-site": "same-origin" }, { "sec-fetch-dest": "document", "sec-fetch-site": "none" },
    { "sec-fetch-dest": "iframe", "sec-fetch-site": "cross-site" }, { "sec-fetch-dest": "iframe", "sec-fetch-site": "same-site" }, { "sec-fetch-dest": "embed", "sec-fetch-site": "same-origin" }])
    assert.equal((await request("/m/resumen/index.html", ana, { headers })).status, 404, JSON.stringify(headers));
  // The sheet that its page is printed on is ours, empty, and for the same people.
  const sheet = await request("/m/resumen/~paper.html", ana, framed);
  assert.deepEqual([sheet.status, sheet.headers.get("content-security-policy"), await sheet.text()], [200, paperCsp(PUBLIC_ORIGIN, "resumen"), paperPage]);
  for (const [who, headers] of [[ana, {}], [bea, framed.headers], [null, framed.headers]]) assert.equal((await request("/m/resumen/~paper.html", who, { headers })).status, 404);
  // A document with a declarative shadow root, even if it is published and asked for from the frame, does not exist.
  for (const [i, html] of SHADOW_ROOTS.entries()) {
    await writeFile(join(root, "resumen", "0.1.0", `sombra${i}.html`), `<!doctype html><body>${html}`);
    assert.equal((await request(`/m/resumen/sombra${i}.html`, ana, framed)).status, 404, html);
    await rm(join(root, "resumen", "0.1.0", `sombra${i}.html`));
  }
  await writeFile(join(root, "resumen", "0.1.0", "lookup.html"), `<!doctype html><head>${LOOKUPS[3]}`);
  assert.equal((await request("/m/resumen/lookup.html", ana, framed)).status, 404);
  await rm(join(root, "resumen", "0.1.0", "lookup.html"));
  assert.equal((await request("/m/resumen/assets/app-AbCd1234.js", ana, framed)).status, 404, "its frame only goes to documents");
  assert.equal((await request("/m/resumen/index.html", bea, framed)).status, 404);
  assert.equal((await request("/m/resumen/index.html", null, framed)).status, 404);
  // Its files: public (the frame carries no cookie), with CORS for the opaque origin and cache if they have a
  // fingerprint; opened loose, inert (CSP sandbox with no scripts) and without the browser guessing the type.
  const js = await request("/m/resumen/assets/app-AbCd1234.js", null);
  assert.equal(js.status, 200);
  assert.equal(js.headers.get("reporting-endpoints"), 'csp="/api/bff/v1/csp-informes"');
  assert.equal(js.headers.get("access-control-allow-origin"), "*");
  assert.equal(js.headers.get("content-security-policy"), "default-src 'none'; sandbox; report-uri /api/bff/v1/csp-informes?m");
  assert.equal(js.headers.get("x-content-type-options"), "nosniff");
  assert.equal(js.headers.get("cache-control"), "public, max-age=31536000, immutable");
  assert.equal(js.headers.get("content-type"), "text/javascript; charset=utf-8");
  assert.equal((await request("/m/solo-mia/assets/app-AbCd1234.js", null)).status, 404);
  for (const path of ["/m/resumen/oiksys-modulo.json", "/m/resumen/..%2F0.1.0%2Findex.html", "/m/resumen/%2e%2e/%2e%2e/etc/passwd", "/m/RESUMEN/", "/m/api/", "/m//", "/m/"])
    assert.equal((await request(path, ana)).status, 404, path);
  assert.equal((await request("/m/resumen/assets/app-AbCd1234.js", ana, { method: "POST" })).status, 405);
});

test("what is refused to a page of a tool reaches whoever administers as the rule alone, wherever the page says that it is", async t => {
  const { toolsRoot: root, signIn, request } = await bff(t, { permission: async () => true });
  await publishTool(root, toolManifest("resumen"));
  const ana = await signIn(ANA), owner = await signIn(OWNER), names = "486f74656c";
  const framed = { headers: { "sec-fetch-dest": "iframe", "sec-fetch-site": "same-origin" } };
  const told = async () => (await request("/api/admin/csp-informes", owner)).json();
  // As the browser does it: to the address of the policy of that answer, in the two forms there are.
  const refuse = async (path, options, rule, page, blocked = `https://${names}.elsewhere.example`) => {
    const policy = (await request(path, ana, options)).headers.get("content-security-policy"), to = /report-uri ([^;]+)/.exec(policy)[1];
    const post = (type, body) => request(to, null, { method: "POST", headers: { "content-type": type, origin: "null" }, body: JSON.stringify(body) });
    assert.equal((await post("application/csp-report", { "csp-report": { "document-uri": PUBLIC_ORIGIN + page, "effective-directive": rule, "blocked-uri": blocked + "/a" } })).status, 200, path);
    assert.equal((await post("application/csp-report", { type: "csp-violation", body: { documentURL: PUBLIC_ORIGIN + page, effectiveDirective: rule, blockedURL: blocked + "/a" } })).status, 200, path);
  };
  const document = "/m/resumen/index.html";
  await refuse("/m/resumen/", {}, "frame-src", "/m/resumen/");
  await refuse(document, framed, "img-src", document);
  // A page in the frame can change its own address, and choose with it what is written.
  await refuse(document, framed, "font-src", "/next/clientes/");
  await refuse(document, framed, "media-src", "/" + names);
  await refuse("/m/resumen/~paper.html", framed, "img-src", "/m/resumen/~paper.html");
  await refuse("/m/resumen/assets/app-AbCd1234.js", {}, "img-src", "/m/resumen/assets/app-AbCd1234.js");
  await refuse(document, framed, "script-src-elem", document, "data");
  const rules = ["frame-src", "img-src", "font-src", "media-src", "script-src-elem"].map(rule => ({ directiva: rule, origen_bloqueado: null, pagina: PUBLIC_ORIGIN + "/m/", documento: "shell", total: null }));
  assert.deepEqual(await told(), { schema_version: "oiksys.csp-informes.v1", agregados: rules, recientes: [] }, "neither the address, nor the order, nor how many");
  // The pages of the portal, as always.
  await refuse("/", {}, "img-src", "/next/clientes/cl_1/", "https://cdn.example.test");
  const { agregados, recientes } = await told();
  assert.deepEqual([agregados.at(-1), recientes.length], [{ directiva: "img-src", origen_bloqueado: "https://cdn.example.test", pagina: PUBLIC_ORIGIN + "/next/clientes/", documento: "shell", total: 2 }, 2]);
  assert.equal((await request("/api/bff/v1/csp-informes?x", null, { method: "POST" })).status, 400);
});

test("BFF with the flag: if the permission cannot be read, 503; it is never served or shown by default", async t => {
  const { toolsRoot: root, signIn, request } = await bff(t, { permission: async () => { throw new Error("database down"); } });
  await publishTool(root, toolManifest());
  const ana = await signIn(ANA);
  assert.equal((await request("/api/herramientas/v1", ana)).status, 503);
  assert.equal((await request("/m/resumen/", ana)).status, 503);
  assert.equal((await request("/m/resumen/index.html", ana, { headers: { "sec-fetch-dest": "iframe", "sec-fetch-site": "same-origin" } })).status, 503);
});

test("BFF with the flag and with no grant of the panel: nobody sees or opens any tool", async t => {
  const { toolsRoot: root, signIn, request } = await bff(t);
  await publishTool(root, toolManifest());
  const ana = await signIn(ANA);
  assert.deepEqual((await (await request("/api/herramientas/v1", ana)).json()).herramientas, []);
  assert.equal((await request("/m/resumen/", ana)).status, 404);
});

test("a person who opens a tool that is not there, or not theirs, gets the page of the portal, the same for both", async t => {
  const { toolsRoot, signIn, request } = await bff(t, { buildPages: true });
  await publishTool(toolsRoot, toolManifest());
  const ana = await signIn(ANA), navigate = { headers: { accept: "text/html", "sec-fetch-mode": "navigate" } };
  const open = async path => { const answer = await request(path, ana, navigate); return [answer.status, answer.headers.get("content-type"), await answer.text()]; };
  const notTheirs = await open("/m/resumen/"), missing = await open("/m/no-existe/");
  assert.deepEqual(notTheirs, missing);
  assert.deepEqual(missing.slice(0, 2), [404, "text/html; charset=utf-8"]);
  assert.match(missing[2], /Esta página no existe/);
  // A file of the tool is not something a person opens: the plain text, as before.
  assert.deepEqual(await open("/m/no-existe/assets/app.js"), [404, "text/plain; charset=utf-8", "No encontrado"]);
});

test("a bundle switch during authorization never serves a different document", async t => {
  let root;
  const f = await bff(t, { permission: async () => { await activateVersion(root, "resumen", "0.2.0"); return true; } });
  root = f.toolsRoot;
  await publishTool(root, toolManifest("resumen", { version: "0.1.0" }));
  await publishTool(root, toolManifest("resumen", { version: "0.2.0" }));
  await activateVersion(root, "resumen", "0.1.0");
  const session = await f.signIn(ANA);
  const response = await f.request("/m/resumen/index.html", session, { headers: { "sec-fetch-dest": "iframe", "sec-fetch-site": "same-origin" } });
  assert.equal(response.status, 404);
});
