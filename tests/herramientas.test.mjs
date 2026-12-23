// Tools of the team at /m/<name>/, with no browser: the published registry and its way back, the relay of the box
// (everything that is not a declared read is denied), the CSPs and the BFF with the flag off and on. The browser goes
// in herramientas-ui.test.mjs. Bundles, people and catalogue, synthetic.
import { test } from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync } from 'node:crypto';
import { createIdentitySigner } from '../src/identity/jwt.mjs';
import { mkdir, rename, rm, symlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { RegistroHerramientas, validarManifiesto, puedeUsar, catalogoDeCaja, configDeCaja, conGuarda, documentoAdmisible, cspHerramienta, cspPagina, paginaHerramienta } from "../src/herramientas.mjs";
import { peticion, crearRele } from "../public/herramientas/rele.js";
import { loadHerramientasConfig } from "../src/config.mjs";
import { CSP } from "../src/serve.mjs";
import { PUBLIC_ORIGIN } from "../src/oauth-client.mjs";
import { testDb } from "../test-support/pg.mjs";
import { tempDir } from "../test-support/tmp.mjs";
import { ANA, BEA, GUEST, manifiesto, publicar, activarVersion, fotoCatalogo, bff, SOMBRAS, attachToolFixtures } from "../test-support/herramientas.mjs";
const ORIGEN = "https://oiksys.example";

test("manifiesto: solo oiksys-modulo.v1 de una B1, sin campos de más ni ids repetidos", () => {
  assert.equal(validarManifiesto(manifiesto()).nombre, "resumen");
  for (const malo of [
    manifiesto("resumen", { extra: 1 }), manifiesto("api"), manifiesto("Mayus"), manifiesto("resumen", { ruta: "/m/otra/" }),
    manifiesto("resumen", { tipo: "modulo-completo" }), manifiesto("resumen", { datos_propios: {} }), manifiesto("resumen", { version: "1.0" }),
    manifiesto("resumen", { capacidades: [{ id: "a.b", version: "1" }, { id: "a.b", version: "2" }] }),
    manifiesto("resumen", { publicacion: { nivel: "grupo" } }), manifiesto("resumen", { publicacion: { nivel: "general", roles: ["paid"] } }),
    manifiesto("resumen", { titulo: "x".repeat(61) }), { ...manifiesto(), dueno: undefined },
  ]) assert.equal(validarManifiesto(malo), null, JSON.stringify(malo).slice(0, 80));
  assert.deepEqual(validarManifiesto(manifiesto("resumen", { publicacion: { nivel: "grupo", roles: ["paid"] } })).publicacion, { nivel: "grupo", roles: ["paid"] });
});

test("registro: la versión activa es la del enlace; volver atrás es moverlo; lo raro no se publica", async t => {
  const raiz = await tempDir(t, "herr-"), ahora = { t: 0 }, db = await testDb(t), registro = new RegistroHerramientas({ dir: raiz, db, now: () => ahora.t });
  attachToolFixtures(t, raiz, db);
  await publicar(raiz, manifiesto("resumen"));
  await publicar(raiz, manifiesto("resumen", { version: "0.2.0", titulo: "Resumen nuevo" }), { "index.html": "nueva" });
  await publicar(raiz, manifiesto("personal-x", { publicacion: { nivel: "personal" } }));
  await publicar(raiz, manifiesto("mal-version", { version: "0.3.0" }), {}, { activar: false });
  await activarVersion(raiz, "mal-version", "no-existe");
  await mkdir(join(raiz, "sin-enlace", "0.1.0"), { recursive: true });
  // A link that leaves its folder is not valid, even if it points to a valid bundle.
  await mkdir(join(raiz, "fuera"), { recursive: true }); await symlink(join(raiz, "resumen", "0.2.0"), join(raiz, "fuera", "actual"));
  assert.deepEqual((await registro.publicadas()).map(m => [m.nombre, m.version]), [["personal-x", "0.1.0"], ["resumen", "0.2.0"]]);
  assert.equal(String((await registro.fichero("resumen", "index.html")).datos), "nueva");
  assert.equal(await registro.fichero("personal-x", "index.html"), null, "personal: nunca se sirve");
  for (const ruta of ["../0.1.0/index.html", "oiksys-modulo.json", ".git/config", "assets/x.map", "assets", "", "a//b.js"])
    assert.equal(await registro.fichero("resumen", ruta), null, ruta);
  // Going back: the link to the earlier one, without touching anything else. The registry sees it when its cache
  // expires (30 s).
  await activarVersion(raiz, "resumen", "0.1.0");
  assert.equal(String((await registro.fichero("resumen", "index.html")).datos), "<!doctype html><title>0.1.0</title>", "los ficheros, en el acto");
  assert.equal((await registro.publicadas()).find(m => m.nombre === "resumen").version, "0.1.0", "the list checks the registry on every read");
  ahora.t += 30_001;
  assert.equal((await registro.publicadas()).find(m => m.nombre === "resumen").version, "0.1.0");
  // The version of the manifest has to be that of its folder.
  await publicar(raiz, { ...manifiesto("resumen", { version: "0.9.0" }) }, {}, { activar: false });
  await rename(join(raiz, "resumen", "0.9.0"), join(raiz, "resumen", "0.4.0")); await activarVersion(raiz, "resumen", "0.4.0");
  assert.equal(await registro.activa("resumen"), null);
});

test("registro: ningún enlace salvo «actual», y «actual» solo a una versión hermana; todo, dentro de <raíz>/<nombre>/<versión>/", async t => {
  const base = await tempDir(t, "herr-enlaces-"), raiz = join(base, "raiz"), fuera = join(base, "fuera");
  await mkdir(raiz); await mkdir(fuera);
  const db = await testDb(t); attachToolFixtures(t, raiz, db);
  const registro = new RegistroHerramientas({ dir: raiz, db, ttl: 0 });
  // A valid bundle outside the root, and ways to reach it with links.
  await publicar(fuera, manifiesto("ajena"), { "index.html": "de fuera", "assets/app-AbCd1234.js": "fuera" });
  await symlink(join(fuera, "ajena"), join(raiz, "ajena"));                                // the folder of the tool, a link
  await publicar(raiz, manifiesto("hermana"), {}, { activar: false });
  await symlink(join(fuera, "ajena", "0.1.0"), join(raiz, "hermana", "0.2.0"));            // a «version» that is a link
  await activarVersion(raiz, "hermana", "0.2.0");
  await publicar(raiz, manifiesto("absoluta"), {}, { activar: false });
  await symlink(join(raiz, "absoluta", "0.1.0"), join(raiz, "absoluta", "actual"));          // actual con ruta absoluta
  await publicar(raiz, manifiesto("relativa"), {}, { activar: false });
  await symlink("../relativa/0.1.0", join(raiz, "relativa", "actual"));                     // an `actual` that goes up and down
  await publicar(raiz, manifiesto("enlace-dentro"), { "assets/fuera.js": "x" });
  await rm(join(raiz, "enlace-dentro", "0.1.0", "assets", "fuera.js"));
  await symlink(join(fuera, "ajena", "0.1.0", "assets", "app-AbCd1234.js"), join(raiz, "enlace-dentro", "0.1.0", "assets", "fuera.js"));
  await symlink(join(raiz, "enlace-dentro", "0.1.0", "index.html"), join(raiz, "enlace-dentro", "0.1.0", "otra.html"));
  await publicar(raiz, manifiesto("manifiesto-enlace"), {}, { activar: true });
  await rm(join(raiz, "manifiesto-enlace", "0.1.0", "oiksys-modulo.json"));
  await writeFile(join(fuera, "manifiesto.json"), JSON.stringify(manifiesto("manifiesto-enlace")));
  await symlink(join(fuera, "manifiesto.json"), join(raiz, "manifiesto-enlace", "0.1.0", "oiksys-modulo.json"));
  await publicar(raiz, manifiesto("buena"));
  // The root itself may be a link (a mount): what counts is what is below it.
  await symlink(raiz, join(base, "raiz-enlace"));
  for (const r of [registro, new RegistroHerramientas({ dir: join(base, "raiz-enlace"), db, ttl: 0 })]) {
    await assert.rejects(r.publicadas(), /invalid_bundle_entry/);
    for (const n of ["ajena", "hermana", "absoluta", "relativa", "manifiesto-enlace"]) {
      assert.equal(await r.activa(n), null, n);
      assert.equal(await r.fichero(n, "index.html"), null, n);
      assert.equal(await r.fichero(n, "assets/app-AbCd1234.js"), null, n);
    }
    await assert.rejects(r.fichero("enlace-dentro", "assets/fuera.js"), /invalid_bundle_entry/);
    await assert.rejects(r.fichero("enlace-dentro", "otra.html"), /invalid_bundle_entry/);
    await assert.rejects(r.fichero("enlace-dentro", "index.html"), /invalid_bundle_entry/);
  }
});

test("quién la usa: nivel, rol y el permiso del panel; deniega por defecto y un fallo no es un no", async () => {
  const m = { ...validarManifiesto(manifiesto()), id: "11111111-1111-4111-8111-111111111111" }, grupo = { ...validarManifiesto(manifiesto("grupo-x", { publicacion: { nivel: "grupo", roles: ["paid"] } })), id: m.id };
  const si = async () => true, no = async () => false;
  const ana = { id: ANA, role: "paid", is_guest: false };
  assert.equal(await puedeUsar(ana, m, si), true);
  assert.equal(await puedeUsar(ana, m, no), false);
  assert.equal(await puedeUsar(ana, m, undefined), false, "sin la función del panel, nadie");
  assert.equal(await puedeUsar({ ...ana, is_guest: true }, m, si), false);
  assert.equal(await puedeUsar({ ...ana, role: "client" }, m, si), false);
  assert.equal(await puedeUsar(ana, grupo, si), true);
  assert.equal(await puedeUsar({ ...ana, role: "studio" }, grupo, si), false);
  assert.equal(await puedeUsar(ana, validarManifiesto(manifiesto("solo-mia", { publicacion: { nivel: "personal" } })), si), false);
  await assert.rejects(puedeUsar(ana, m, async () => { throw new Error("base caída"); }));
  await assert.rejects(puedeUsar(ana, m, async () => "sí"), /permiso_herramienta_invalido/);
});

test("catálogo de la caja: solo lecturas de equipo, estables, de persona y sin datos personales; una foto rara, vacía", () => {
  const foto = fotoCatalogo(), cat = catalogoDeCaja(foto);
  assert.deepEqual([...cat.keys()], ["clientes.listar@1", "anuncios.totales@1"]);
  assert.deepEqual(cat.get("anuncios.totales@1"), { ruta: "/api/anuncios/v1/clients/{client_id}/totals", enRuta: ["client_id"], query: ["since", "until"], patrones: {} });
  for (const cambio of [{ visibilidad: "oiksys" }, { tipo: "accion" }, { acceso: "servicio" }, { estabilidad: "prueba" }, { datos_personales: true }]) {
    const otra = fotoCatalogo(); Object.assign(otra.catalogo.paths["/api/anuncios/v1/clients"].get["x-oiksys-capacidad"], cambio);
    assert.equal(catalogoDeCaja(otra).size, 0, JSON.stringify(cambio));
  }
  const conPost = fotoCatalogo(); conPost.catalogo.paths["/api/anuncios/v1/clients"].post = {};
  assert.equal(catalogoDeCaja(conPost).size, 0);
  assert.equal(catalogoDeCaja(null).size, 0);
  // The box only carries what the tool declares and exists in the catalogue.
  const m = validarManifiesto(manifiesto("resumen", { capacidades: [{ id: "anuncios.totales", version: "1" }, { id: "crm.resultados", version: "1" }] }));
  assert.deepEqual(Object.keys(configDeCaja(m, cat).capacidades), ["anuncios.totales"]);
});

const CONFIG = configDeCaja({ ...validarManifiesto(manifiesto()), id: "11111111-1111-4111-8111-111111111111" }, catalogoDeCaja(fotoCatalogo()));
test("relé: arma la URL de una lectura declarada; todo lo demás, denegado sin pedir nada", () => {
  assert.deepEqual(peticion(CONFIG, { v: 1, id: "a1", capacidad: "anuncios.totales", params: { client_id: "cl_01h8x.v2", since: "2026-11-01" } }, ORIGEN),
    { id: "a1", url: `${ORIGEN}/api/anuncios/v1/clients/cl_01h8x.v2/totals?since=2026-11-01` });
  assert.deepEqual(peticion(CONFIG, { v: 1, id: "a2", capacidad: "clientes.listar" }, ORIGEN), { id: "a2", url: `${ORIGEN}/api/anuncios/v1/clients` });
  const denegado = (mensaje, status, code) => assert.deepEqual(peticion(CONFIG, mensaje, ORIGEN).respuesta,
    { v: 1, id: mensaje?.id && /^[A-Za-z0-9_-]{1,64}$/.test(mensaje.id) && typeof mensaje === "object" ? mensaje.id : null, ok: false, status, code }, JSON.stringify(mensaje));
  // Outside the manifest, or it is not a capability.
  denegado({ v: 1, id: "b", capacidad: "crm.resultados" }, 403, "caja_fuera_del_manifiesto");
  denegado({ v: 1, id: "b", capacidad: "/api/equipo/v1/personas" }, 403, "caja_fuera_del_manifiesto");
  denegado({ v: 1, id: "b", capacidad: "toString" }, 403, "caja_fuera_del_manifiesto");
  denegado({ v: 1, id: "b", capacidad: "__proto__" }, 403, "caja_fuera_del_manifiesto");
  // Writing does not exist in the protocol: a method, a URL or a body are extra fields.
  for (const extra of [{ metodo: "POST" }, { method: "DELETE" }, { url: "/api/anuncios/v1/clients" }, { cuerpo: {} }, { headers: { "x-csrf-token": "x" } }])
    denegado({ v: 1, id: "c", capacidad: "anuncios.totales", params: { client_id: "1" }, ...extra }, 400, "caja_mensaje_invalido");
  // Mal formados.
  for (const m of [null, "texto", [], { id: "d", capacidad: "clientes.listar" }, { v: 2, id: "d", capacidad: "clientes.listar" },
    { v: 1, id: "con espacio", capacidad: "clientes.listar" }, { v: 1, id: "x".repeat(65), capacidad: "clientes.listar" }, { v: 1, id: "e", cancelar: "sí" }])
    denegado(m, 400, "caja_mensaje_invalido");
  // Parameters: those of the path, required; only the declared ones of the query; only simple values.
  for (const params of [{}, { client_id: "" }, { client_id: "1", otro: "x" }, { client_id: "1", since: { a: 1 } }, { client_id: "1", since: "x".repeat(257) },
    { client_id: "1", "Since": "x" }, { client_id: "1", since: NaN }, [], Object.create({ client_id: "1" })])
    denegado({ v: 1, id: "f", capacidad: "anuncios.totales", params }, 400, "caja_parametros_invalidos");
  denegado({ v: 1, id: "g", capacidad: "clientes.listar", params: JSON.parse('{"__proto__": {"x": 1}}') }, 400, "caja_parametros_invalidos");
  // A catalogue that pointed outside the public API of a module does not get out either.
  for (const ruta of ["https://fuera.invalid/api/x/v1/y", "//fuera.invalid/api/x/v1", "/internal/permisos/v1/x", "/api/x/v1/internal/y", "/auth/logout"])
    assert.equal(peticion({ capacidades: { "x.y": { ruta, query: [] } } }, { v: 1, id: "h", capacidad: "x.y" }, ORIGEN).respuesta?.code, "caja_fuera_del_manifiesto", ruta);
});

test("relé: un parámetro de ruta no sale de la plantilla declarada (.., codificaciones, barras, unicode, vacío)", async () => {
  const pedidas = [], rele = crearRele(CONFIG, { origen: ORIGEN, fetchImpl: async url => { pedidas.push(url); return new Response("{}"); } });
  const malos = ["..", ".", "...", ".x", "%2e%2e", "%2E%2E", ".%2e", "%2F", "a%2Fb", "%5c", "%", "%00", "a/b", "/", "//", "//fuera.invalid", "a//b",
    "\\", "\\..", "a\\b", "..\\..", "?x", "a?b", "#a", "a#b", "a b", " ", "", "\u2025", "\uff0e\uff0e", "\u00e9", "cl_\u0131", "a\u0000b", "a\nb", "x".repeat(257)];
  for (const client_id of malos) {
    const r = await rele.atender({ v: 1, id: "p", capacidad: "anuncios.totales", params: { client_id } });
    assert.deepEqual(r, { v: 1, id: "p", ok: false, status: 400, code: "caja_parametros_invalidos" }, JSON.stringify(client_id));
  }
  assert.deepEqual(pedidas, [], "nada de esto llega a pedirse");
  // The pattern of the catalogue also rules: with format uuid or pattern, only that; a $ref is resolved.
  const foto = fotoCatalogo(), totals = foto.catalogo.paths["/api/anuncios/v1/clients/{client_id}/totals"].get;
  foto.catalogo.components = { parameters: { ClienteId: { name: "client_id", in: "path", required: true, schema: { type: "string", pattern: "cl_[0-9a-z]{4}|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}" } },
    Periodo: { name: "period", in: "query", schema: { type: "string", enum: ["month"] } } } };
  totals.parameters = [{ $ref: "#/components/parameters/ClienteId" }, { $ref: "#/components/parameters/Periodo" }];
  const config = configDeCaja(validarManifiesto(manifiesto()), catalogoDeCaja(foto));
  assert.deepEqual(config.capacidades["anuncios.totales"].query, ["period"]);
  const pide = client_id => peticion(config, { v: 1, id: "q", capacidad: "anuncios.totales", params: { client_id, period: "month" } }, ORIGEN);
  assert.equal(pide("cl_ab12").url, `${ORIGEN}/api/anuncios/v1/clients/cl_ab12/totals?period=month`);
  assert.equal(pide("0f8e4b9a-1c2d-4e5f-8a9b-0c1d2e3f4a5b").url, `${ORIGEN}/api/anuncios/v1/clients/0f8e4b9a-1c2d-4e5f-8a9b-0c1d2e3f4a5b/totals?period=month`);
  for (const v of ["cl_ab12x", "xcl_ab12", "cl_AB12", "cl_ab1"]) assert.equal(pide(v).respuesta?.code, "caja_parametros_invalidos", v);
  totals.parameters = [{ name: "client_id", in: "path", schema: { format: "uuid" } }];
  const uuid = configDeCaja(validarManifiesto(manifiesto()), catalogoDeCaja(foto));
  assert.equal(peticion(uuid, { v: 1, id: "u", capacidad: "anuncios.totales", params: { client_id: "cl_ab12" } }, ORIGEN).respuesta?.code, "caja_parametros_invalidos");
  // A $ref that does not resolve, a pattern that does not compile or a literal «.» in the path invalidate the whole
  // snapshot.
  for (const roto of [[{ $ref: "#/components/parameters/NoEsta" }], [{ $ref: "https://fuera.invalid/p" }], [{ name: "client_id", in: "path", schema: { pattern: "(" } }]]) {
    totals.parameters = roto; assert.equal(catalogoDeCaja(foto).size, 0, JSON.stringify(roto));
  }
  totals.parameters = [];
  foto.catalogo.paths["/api/anuncios/v1/./{client_id}/x"] = foto.catalogo.paths["/api/anuncios/v1/clients/{client_id}/totals"];
  assert.equal(catalogoDeCaja(foto).size, 0);
  // And if the built path were still normalized to another one, it is denied: what is asked for is exactly the
  // template.
  for (const ruta of ["/api/x/v1/a/../b", "/api/x/v1/./b", "/api/x/v1/%2e%2e/b"])
    assert.equal(peticion({ capacidades: { "x.y": { ruta, query: [] } } }, { v: 1, id: "n", capacidad: "x.y" }, ORIGEN).respuesta?.code, "caja_fuera_del_manifiesto", ruta);
});

test("relé: GET con la cookie de quien mira, sin seguir redirecciones; errores con su código; límite en vuelo y cancelar", async () => {
  const llamadas = [];
  let soltar;
  const espera = new Promise(r => { soltar = r; });
  const fetchImpl = async (url, opciones) => {
    if (url === `${ORIGEN}/api/herramientas/v1/resumen`) return Response.json({ id: CONFIG.id, nombre: "resumen", version: "0.1.0" });
    llamadas.push({ url, ...opciones, signal: undefined });
    if (url.includes("lenta")) { await espera; if (opciones.signal.aborted) throw new DOMException("x", "AbortError"); }
    if (url.includes("cl_404")) return new Response(JSON.stringify({ error: { code: "not_found" } }), { status: 404 });
    if (url.includes("cl_raro")) return new Response(JSON.stringify({ error: { code: "<script>" } }), { status: 403 });
    if (url.includes("cl_html")) return new Response("<html>", { status: 200 });
    return Response.json({ ok: 1 });
  };
  const rele = crearRele(CONFIG, { origen: ORIGEN, fetchImpl, maxEnVuelo: 2 });
  assert.deepEqual(await rele.atender({ v: 1, id: "1", capacidad: "clientes.listar" }), { v: 1, id: "1", ok: true, status: 200, datos: { ok: 1 } });
  assert.deepEqual(llamadas[0], { url: `${ORIGEN}/api/anuncios/v1/clients`, method: "GET", credentials: "same-origin", redirect: "error", cache: "no-store",
    headers: { Accept: "application/json" }, signal: undefined });
  assert.deepEqual(await rele.atender({ v: 1, id: "2", capacidad: "anuncios.totales", params: { client_id: "cl_404" } }), { v: 1, id: "2", ok: false, status: 404, code: "not_found" });
  assert.equal((await rele.atender({ v: 1, id: "3", capacidad: "anuncios.totales", params: { client_id: "cl_raro" } })).code, "unknown");
  assert.equal((await rele.atender({ v: 1, id: "4", capacidad: "anuncios.totales", params: { client_id: "cl_html" } })).code, "respuesta_invalida");
  const antes = llamadas.length;
  assert.equal((await rele.atender({ v: 1, id: "5", capacidad: "crm.resultados" })).status, 403);
  assert.equal(llamadas.length, antes, "lo denegado no llega a pedirse");
  // Two in flight at most; the third, 429; an id repeated in flight, 400; cancelling cuts its own.
  const p1 = rele.atender({ v: 1, id: "l1", capacidad: "anuncios.totales", params: { client_id: "lenta" } });
  const p2 = rele.atender({ v: 1, id: "l2", capacidad: "anuncios.totales", params: { client_id: "lenta" } });
  assert.equal((await rele.atender({ v: 1, id: "l1", capacidad: "clientes.listar" })).status, 400);
  assert.equal((await rele.atender({ v: 1, id: "l3", capacidad: "clientes.listar" })).status, 429);
  assert.equal(await rele.atender({ v: 1, id: "l1", cancelar: true }), null);
  soltar();
  assert.deepEqual(await p1, { v: 1, id: "l1", ok: false, status: 0, code: "cancelada" });
  assert.equal((await p2).ok, true);
});

test("relé: antes de cada lectura vuelve a preguntar si se puede usar; retirado el permiso o con otra versión, corta y cierra", async () => {
  const pedidas = [], acceso = { status: 200, version: "0.1.0" };
  let avisos = 0;
  const fetchImpl = async (url, opciones) => {
    pedidas.push(url);
    assert.equal(opciones.credentials, "same-origin"); assert.equal(opciones.redirect, "error");
    if (url === `${ORIGEN}/api/herramientas/v1/resumen`)
      return acceso.status === 200 ? Response.json({ schema_version: "oiksys-herramientas.acceso.v1", id: CONFIG.id, nombre: "resumen", version: acceso.version })
        : Response.json({ error: { code: "x" } }, { status: acceso.status });
    return Response.json({ ok: 1 });
  };
  const nuevo = () => crearRele(CONFIG, { origen: ORIGEN, fetchImpl, alRevocar: () => avisos++ });
  const lee = (rele, id = "a") => rele.atender({ v: 1, id, capacidad: "clientes.listar" });
  let rele = nuevo();
  assert.equal((await lee(rele)).ok, true);
  assert.deepEqual(pedidas.splice(0), [`${ORIGEN}/api/herramientas/v1/resumen`, `${ORIGEN}/api/anuncios/v1/clients`], "primero el acceso, después la lectura");
  // With the permission withdrawn while the box is open (the BFF gives 404): that read and all that follow, denied
  // without being asked for.
  acceso.status = 404;
  assert.deepEqual(await lee(rele, "b"), { v: 1, id: "b", ok: false, status: 403, code: "caja_revocada" });
  await new Promise(r => setTimeout(r));
  assert.equal(avisos, 1, "avisa a la página para que cierre la caja");
  acceso.status = 200;
  assert.deepEqual(await lee(rele, "c"), { v: 1, id: "c", ok: false, status: 403, code: "caja_revocada" }, "no se reabre sola");
  assert.deepEqual(pedidas.splice(0), [`${ORIGEN}/api/herramientas/v1/resumen`], "la lectura no llegó a pedirse");
  // Session expired (401) or 403, the same. Another version published: 409 and it closes.
  for (const status of [401, 403]) { acceso.status = status; assert.equal((await lee(nuevo())).code, "caja_revocada", String(status)); }
  acceso.status = 200; acceso.version = "0.2.0";
  assert.deepEqual(await lee(nuevo(), "d"), { v: 1, id: "d", ok: false, status: 409, code: "caja_desactualizada" });
  // If the access cannot be checked (503), it is not read, but it is not taken as withdrawn either.
  acceso.version = "0.1.0"; acceso.status = 503; avisos = 0; rele = nuevo(); pedidas.length = 0;
  assert.deepEqual(await lee(rele, "e"), { v: 1, id: "e", ok: false, status: 503, code: "acceso_no_disponible" });
  acceso.status = 200;
  assert.equal((await lee(rele, "f")).ok, true);
  await new Promise(r => setTimeout(r));
  assert.equal(avisos, 0);
  assert.ok(!pedidas.slice(0, 1).some(u => u.includes("/api/anuncios/")), "con el acceso en 503 no se pidió la lectura");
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
  const deny = crearRele(config, { origen: ORIGEN, fetchImpl, confirmar: async () => false });
  assert.equal((await deny.atender(message)).code, 'cancelada_por_persona');
  assert.equal(calls.some(([url]) => url.endsWith('/confirmar')), false);
  const allow = crearRele(config, { origen: ORIGEN, fetchImpl, confirmar: async value => {
    assert.deepEqual(value, { titulo: 'Probar', resumen: 'Texto', detalles: [] }); return true;
  } });
  const result = await allow.atender(message);
  assert.deepEqual(result, { v: 1, id: 'a', ok: true, status: 200, datos: { resumen: 'Hecho' } });
  assert.doesNotMatch(JSON.stringify(result), /shell-only|owner-only/);
  assert.equal(peticion({ ...config, acciones: {} }, message, ORIGEN).respuesta.code, 'caja_fuera_del_manifiesto');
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
  const relay = crearRele(config, { origen: ORIGEN, fetchImpl, confirmar: waitForAbort });
  assert.equal((await relay.atender(message)).code, 'caja_revocada'); assert.equal(confirmCalls, 0);
  sessionReads = 0;
  const second = crearRele(config, { origen: ORIGEN, fetchImpl, confirmar: waitForAbort });
  const pending = second.atender(message);
  await new Promise(resolve => setTimeout(resolve, 20)); second.cerrar();
  assert.equal((await pending).ok, false); assert.equal(confirmCalls, 0);
});

test('BFF action routes bind the preview to the session and return the synthetic owner receipt', async t => {
  const signer = createIdentitySigner({ privateKey: generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey, kid: 'test' });
  const foto = fotoCatalogo(), path = '/api/anuncios/v1/action';
  foto.catalogo.paths[path] = { post: { operationId: 'anuncios.probar', summary: 'Probar', 'x-oiksys-capacidad': {
    id: 'anuncios.probar', version: '1', dueno: 'anuncios', contrato: 'synthetic.v1', documento: 'https://example.test/contract', por_cliente: false,
    tipo: 'accion', acceso: 'persona', visibilidad: 'equipo', estabilidad: 'estable',
    datos_personales: false, permisos: ['anuncios:editar'], consumidores: [], accion: { vista_previa: true, confirmacion: 'confirm_token',
      idempotencia: 'Idempotency-Key', auditoria: 'actor', deshacer: false, efecto_externo: null } } } };
  let effects = 0, lastClaims;
  const ownerFetch = async (_url, options) => {
    const request = JSON.parse(options.body); lastClaims = signer.verify(options.headers['x-oiksys-identity']);
    const me = await f.pedir('/internal/identity/v1/me', null, { headers: { 'x-oiksys-identity': options.headers['x-oiksys-identity'] } });
    assert.equal(me.status, 200); assert.equal((await me.json()).user.id, ANA);
    if (request.modo === 'vista_previa') return Response.json({ schema_version: 'oiksys.vista-previa.v1', resumen: 'Prueba', detalles: [],
      confirm_token: 'owner-secret', expira: new Date(Date.now() + 60_000).toISOString(), deshacer: false });
    effects++;
    assert.equal(request.confirm_token, 'owner-secret'); assert.match(options.headers['idempotency-key'], /^[0-9a-f-]{36}$/);
    return Response.json({ schema_version: 'oiksys.recibo-accion.v1', recibo: 'synthetic-receipt', resumen: 'Hecho', deshacer: false });
  };
  const f = await bff(t, { acciones: true, signer, ownerFetch, catalogo: () => foto, permiso: async () => true });
  await f.server.db.run("INSERT INTO oiksys_users (id,status,created) VALUES ($1,'active',0)", [ANA]);
  await publicar(f.raiz, manifiesto('resumen', { capacidades: [{ id: 'anuncios.probar', version: '1' }] }));
  const cookie = await f.sesion(ANA), session = await (await f.pedir('/auth/session', cookie)).json();
  const [{ id }] = await f.server.db.query("SELECT id FROM tool_registry WHERE name='resumen'");
  const post = (route, body) => f.pedir(`/api/herramientas/v1/resumen/acciones/${route}`, cookie, { method: 'POST',
    headers: { origin: PUBLIC_ORIGIN, 'x-csrf-token': session.csrf_token, 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const previewResponse = await post('vista-previa', { herramienta: id, version: '0.1.0', capacidad: 'anuncios.probar', params: {}, cuerpo: {} });
  assert.equal(previewResponse.status, 200); const preview = await previewResponse.json();
  assert.equal(preview.resumen, 'Prueba'); assert.equal(preview.confirm_token, undefined);
  assert.equal(lastClaims.canal, 'herramienta'); assert.equal(lastClaims.herramienta, id);
  const otherCookie = await f.sesion(ANA), otherSession = await (await f.pedir('/auth/session', otherCookie)).json();
  const other = await f.pedir('/api/herramientas/v1/resumen/acciones/confirmar', otherCookie, { method: 'POST',
    headers: { origin: PUBLIC_ORIGIN, 'x-csrf-token': otherSession.csrf_token, 'content-type': 'application/json' },
    body: JSON.stringify({ confirmacion: preview.confirmacion }) });
  assert.equal(other.status, 403); assert.equal(effects, 0);
  const confirmResponse = await post('confirmar', { confirmacion: preview.confirmacion });
  assert.equal(confirmResponse.status, 200); assert.equal((await confirmResponse.json()).recibo, 'synthetic-receipt');
  assert.equal(lastClaims.intento, preview.confirmacion); assert.equal(effects, 1);
  assert.equal((await post('confirmar', { confirmacion: preview.confirmacion })).status, 409);
});

test('team action routes are absent while the flag is off', async t => {
  const f = await bff(t, { acciones: false });
  assert.equal((await f.pedir('/api/herramientas/v1/resumen/acciones/vista-previa', null, { method: 'POST' })).status, 404);
  assert.equal((await f.pedir('/api/herramientas/v1/resumen/acciones/confirmar', null, { method: 'POST' })).status, 404);
});

test("CSP: el documento de la herramienta, aislado y sin red; la página del shell solo cambia el marco", () => {
  const csp = cspHerramienta(ORIGEN, "resumen"), d = Object.fromEntries(csp.split("; ").map(x => [x.split(" ")[0], x.split(" ").slice(1).join(" ")]));
  assert.equal(d["default-src"], "'none'");
  assert.equal(d["connect-src"], "'none'");
  assert.equal(d["form-action"], "'none'");
  assert.equal(d["base-uri"], "'none'");
  assert.equal(d["sandbox"], "allow-scripts", "sin allow-same-origin, popups, top-navigation, forms ni modals");
  assert.equal(d["img-src"], `${ORIGEN}/m/resumen/ data:`);
  assert.equal(d["media-src"], `${ORIGEN}/m/resumen/`);
  assert.equal(d["frame-ancestors"], ORIGEN);
  assert.doesNotMatch(csp, /unsafe-(eval|inline)|\*|https:\/\/(?!oiksys\.example)/);
  const pagina = cspPagina(CSP, ORIGEN, "resumen");
  assert.equal(pagina, CSP.replace("frame-src https://vista.oiksys.example", `frame-src ${ORIGEN}/m/resumen/`), "lo demás, igual que el shell");
  const html = paginaHerramienta(validarManifiesto(manifiesto("resumen", { titulo: "<b>x</b>" })), { v: 1, x: "</script><script>alert(1)</script>" });
  assert.match(html, /<iframe data-caja data-src="\/m\/resumen\/index.html" sandbox="allow-scripts" /);
  assert.doesNotMatch(html, /<b>x<\/b>|<\/script><script>alert/);
});

test("guarda: primer script del documento, detrás del doctype o al principio, aunque la herramienta ponga uno antes de <head>", () => {
  const g = '<script src="/herramientas/guarda.js"></script>';
  assert.equal(conGuarda("<!doctype html><html><head><script src=a.js></script>"), `<!doctype html>${g}<html><head><script src=a.js></script>`);
  assert.equal(conGuarda("\uFEFF  <!DOCTYPE html>\n<script src=antes.js></script><head>"), `\uFEFF  <!DOCTYPE html>${g}\n<script src=antes.js></script><head>`);
  assert.equal(conGuarda("<script src=antes.js></script><p>sin doctype"), `${g}<script src=antes.js></script><p>sin doctype`);
  assert.equal(conGuarda("<!-- <!doctype html> --><script src=x.js></script>"), `${g}<!-- <!doctype html> --><script src=x.js></script>`);
});

// A declarative shadow root in the static HTML (the guard does not see it) is not served. Any way of writing it.
test("documento: sin raíz de sombra declarativa en ninguna forma, y solo UTF-8 limpio", () => {
  const b = t => Buffer.from(t, "utf8");
  assert.equal(documentoAdmisible(b("<!doctype html><title>bien</title><template><p>sin sombra</p></template>")), "<!doctype html><title>bien</title><template><p>sin sombra</p></template>");
  assert.equal(documentoAdmisible(b("\uFEFF<!doctype html>")), "\uFEFF<!doctype html>", "el BOM de UTF-8 vale");
  for (const html of SOMBRAS) assert.equal(documentoAdmisible(b(`<!doctype html><body>${html}`)), null, html);
  assert.equal(documentoAdmisible(Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from("<template shadowrootmode=open>", "utf16le")])), null, "UTF-16 con BOM");
  assert.equal(documentoAdmisible(Buffer.from("<template shadowrootmode=open>", "utf16le")), null, "UTF-16 sin BOM (NUL)");
  assert.equal(documentoAdmisible(Buffer.from([0x3c, 0xc3, 0x28])), null, "UTF-8 roto");
});

test("config: OIKSYS_BFF_HERRAMIENTAS apagado por defecto; encendido exige un directorio absoluto", () => {
  assert.equal(loadHerramientasConfig({}), null);
  assert.equal(loadHerramientasConfig({ OIKSYS_BFF_HERRAMIENTAS: "0", OIKSYS_BFF_HERRAMIENTAS_DIR: "/srv/h" }), null);
  assert.deepEqual(loadHerramientasConfig({ OIKSYS_BFF_HERRAMIENTAS: "1", OIKSYS_BFF_HERRAMIENTAS_DIR: "/srv/h" }), { dir: "/srv/h" });
  for (const env of [{ OIKSYS_BFF_HERRAMIENTAS: "sí" }, { OIKSYS_BFF_HERRAMIENTAS: "1" }, { OIKSYS_BFF_HERRAMIENTAS: "1", OIKSYS_BFF_HERRAMIENTAS_DIR: "rel" },
    { OIKSYS_BFF_HERRAMIENTAS: "1", OIKSYS_BFF_HERRAMIENTAS_DIR: "/srv/../etc" }]) assert.throws(() => loadHerramientasConfig(env));
});

test("BFF con el flag apagado: /m/* sigue como antes y no hay menú de herramientas", async t => {
  const { raiz, sesion, pedir } = await bff(t, { herramientas: false, permiso: async () => true });
  await publicar(raiz, manifiesto());
  const ana = await sesion(ANA);
  assert.equal((await pedir("/m/resumen/", null)).status, 302, "sin sesión, a la entrada como cualquier página");
  assert.equal((await pedir("/m/resumen/", ana)).status, 404);
  assert.equal((await pedir("/m/resumen/assets/app-AbCd1234.js", ana)).status, 404);
  assert.equal((await pedir("/api/herramientas/v1", ana)).status, 404);
  assert.equal((await (await pedir("/auth/session", ana)).json()).capabilities.herramientas, false);
});

test("BFF con el flag: menú filtrado, página con la caja, documento con sesión y permiso, ficheros públicos y aislados", async t => {
  const permitidos = new Set([`${ANA}:resumen`, `${ANA}:grupo-studio`, `${BEA}:otra`]), llamadas = [];
  const { raiz, sesion, pedir, server } = await bff(t, { permiso: async (id, nombre) => { llamadas.push([id, nombre]); return permitidos.has(`${id}:${nombre}`); } });
  await publicar(raiz, manifiesto("resumen"));
  await publicar(raiz, manifiesto("otra"));
  await publicar(raiz, manifiesto("grupo-studio", { publicacion: { nivel: "grupo", roles: ["studio"] } }));
  await publicar(raiz, manifiesto("solo-mia", { publicacion: { nivel: "personal" } }));
  const [ana, bea, cliente] = [await sesion(ANA), await sesion(BEA), await sesion(GUEST)];

  assert.equal((await (await pedir("/auth/session", ana)).json()).capabilities.herramientas, true);
  const menu = await (await pedir("/api/herramientas/v1", ana)).json();
  assert.deepEqual(menu, { schema_version: "oiksys-herramientas.menu.v1", herramientas: [
    { nombre: "resumen", titulo: "Resumen de prueba", descripcion: "Una herramienta sintética.", ruta: "/m/resumen/" }] }, "ni la de otro rol ni la personal");
  assert.deepEqual((await (await pedir("/api/herramientas/v1", bea)).json()).herramientas.map(h => h.nombre), ["otra"]);
  assert.ok(llamadas.every(([id]) => id === ANA || id === BEA), "el permiso, con la persona de la sesión");
  assert.equal((await pedir("/api/herramientas/v1?persona=" + BEA, ana)).status, 400);
  assert.equal((await pedir("/api/herramientas/v1", null)).status, 401);
  // The access that the relay asks for before each read: name and active version, only for whoever may use it, with no
  // cache.
  const acceso = await pedir("/api/herramientas/v1/resumen", ana);
  assert.equal(acceso.status, 200);
  assert.equal(acceso.headers.get("cache-control"), "no-store");
  const [tool] = await server.db.query("SELECT id FROM tool_registry WHERE name=$1 AND state='active'", ["resumen"]);
  assert.deepEqual(await acceso.json(), { schema_version: "oiksys-herramientas.acceso.v1", id: tool.id, nombre: "resumen", version: "0.1.0" });
  for (const [ruta, quien, status] of [["resumen", bea, 404], ["resumen", cliente, 404], ["solo-mia", ana, 404], ["no-existe", ana, 404], ["..", ana, 404],
    ["resumen", null, 401], ["resumen?x=1", ana, 400]])
    assert.equal((await pedir("/api/herramientas/v1/" + ruta, quien)).status, status, `${ruta}`);
  assert.equal((await pedir("/api/herramientas/v1/resumen", ana, { method: "POST" })).status, 403, "un POST no pasa (el CSRF del BFF corta antes)");
  // Withdrawing the permission is seen on the next question, with no cache.
  permitidos.delete(`${ANA}:resumen`);
  assert.equal((await pedir("/api/herramientas/v1/resumen", ana)).status, 404);
  permitidos.add(`${ANA}:resumen`);

  // The page of the shell: only for whoever may use it; with no session, to the sign-in.
  const pagina = await pedir("/m/resumen/", ana);
  assert.equal(pagina.status, 200);
  assert.equal(pagina.headers.get("content-security-policy"), cspPagina(CSP, PUBLIC_ORIGIN, "resumen"));
  assert.equal(pagina.headers.get("reporting-endpoints"), 'csp="/api/bff/v1/csp-informes"');
  const html = await pagina.text(), config = JSON.parse(html.match(/data-caja-config>(.*)<\/script>/)[1]);
  assert.deepEqual(config, { v: 1, id: tool.id, nombre: "resumen", version: "0.1.0", capacidades: {
    "clientes.listar": { version: "1", ruta: "/api/anuncios/v1/clients", query: [], patrones: {} },
    "anuncios.totales": { version: "1", ruta: "/api/anuncios/v1/clients/{client_id}/totals", query: ["since", "until"], patrones: {} } } });
  assert.equal((await pedir("/m/resumen/", bea)).status, 404, "sin permiso, como si no existiera");
  assert.equal((await pedir("/m/resumen/", cliente)).status, 404);
  assert.equal((await pedir("/m/solo-mia/", ana)).status, 404);
  assert.equal((await pedir("/m/no-existe/", ana)).status, 404);
  assert.equal((await pedir("/m/resumen", ana)).headers.get("location"), "/m/resumen/");
  assert.equal((await pedir("/m/resumen/", null)).headers.get("location"), "/?next=%2Fm%2Fresumen%2F");

  // The document of the tool: only loaded in a frame of this house, with a session and permission, with its isolated
  // CSP and the guard as the first script. Opened loose in a tab (or from another site, or without those headers), it
  // does not exist.
  const enMarco = { headers: { "sec-fetch-dest": "iframe", "sec-fetch-site": "same-origin" } };
  const doc = await pedir("/m/resumen/index.html", ana, enMarco);
  assert.equal(doc.status, 200);
  assert.equal(doc.headers.get("reporting-endpoints"), 'csp="/api/bff/v1/csp-informes"');
  assert.equal(doc.headers.get("content-security-policy"), cspHerramienta(PUBLIC_ORIGIN, "resumen"));
  assert.match(doc.headers.get("content-security-policy"), new RegExp(`script-src ${PUBLIC_ORIGIN}/herramientas/guarda\\.js `));
  assert.equal(doc.headers.get("x-content-type-options"), "nosniff");
  assert.equal(doc.headers.get("cache-control"), "private, no-store");
  assert.equal(doc.headers.get("access-control-allow-origin"), null);
  assert.equal(await doc.text(), '<!doctype html><script src="/herramientas/guarda.js"></script><title>0.1.0</title>', "la guarda, antes que nada");
  for (const cabeceras of [{}, { "sec-fetch-dest": "document", "sec-fetch-site": "same-origin" }, { "sec-fetch-dest": "document", "sec-fetch-site": "none" },
    { "sec-fetch-dest": "iframe", "sec-fetch-site": "cross-site" }, { "sec-fetch-dest": "iframe", "sec-fetch-site": "same-site" }, { "sec-fetch-dest": "embed", "sec-fetch-site": "same-origin" }])
    assert.equal((await pedir("/m/resumen/index.html", ana, { headers: cabeceras })).status, 404, JSON.stringify(cabeceras));
  // A document with a declarative shadow root, even if it is published and asked for from the frame, does not exist.
  for (const [i, html] of SOMBRAS.entries()) {
    await writeFile(join(raiz, "resumen", "0.1.0", `sombra${i}.html`), `<!doctype html><body>${html}`);
    assert.equal((await pedir(`/m/resumen/sombra${i}.html`, ana, enMarco)).status, 404, html);
    await rm(join(raiz, "resumen", "0.1.0", `sombra${i}.html`));
  }
  assert.equal((await pedir("/m/resumen/index.html", bea, enMarco)).status, 404);
  assert.equal((await pedir("/m/resumen/index.html", null, enMarco)).status, 404);
  // Its files: public (the frame carries no cookie), with CORS for the opaque origin and cache if they have a
  // fingerprint; opened loose, inert (CSP sandbox with no scripts) and without the browser guessing the type.
  const js = await pedir("/m/resumen/assets/app-AbCd1234.js", null);
  assert.equal(js.status, 200);
  assert.equal(js.headers.get("reporting-endpoints"), 'csp="/api/bff/v1/csp-informes"');
  assert.equal(js.headers.get("access-control-allow-origin"), "*");
  assert.equal(js.headers.get("content-security-policy"), "default-src 'none'; sandbox; report-uri /api/bff/v1/csp-informes");
  assert.equal(js.headers.get("x-content-type-options"), "nosniff");
  assert.equal(js.headers.get("cache-control"), "public, max-age=31536000, immutable");
  assert.equal(js.headers.get("content-type"), "text/javascript; charset=utf-8");
  assert.equal((await pedir("/m/solo-mia/assets/app-AbCd1234.js", null)).status, 404);
  for (const ruta of ["/m/resumen/oiksys-modulo.json", "/m/resumen/..%2F0.1.0%2Findex.html", "/m/resumen/%2e%2e/%2e%2e/etc/passwd", "/m/RESUMEN/", "/m/api/", "/m//", "/m/"])
    assert.equal((await pedir(ruta, ana)).status, 404, ruta);
  assert.equal((await pedir("/m/resumen/assets/app-AbCd1234.js", ana, { method: "POST" })).status, 405);
});

test("BFF con el flag: si el permiso no se puede leer, 503; nunca se sirve ni se enseña por defecto", async t => {
  const { raiz, sesion, pedir } = await bff(t, { permiso: async () => { throw new Error("base caída"); } });
  await publicar(raiz, manifiesto());
  const ana = await sesion(ANA);
  assert.equal((await pedir("/api/herramientas/v1", ana)).status, 503);
  assert.equal((await pedir("/m/resumen/", ana)).status, 503);
  assert.equal((await pedir("/m/resumen/index.html", ana, { headers: { "sec-fetch-dest": "iframe", "sec-fetch-site": "same-origin" } })).status, 503);
});

test("BFF con el flag y sin concesión del panel: nadie ve ni abre ninguna herramienta", async t => {
  const { raiz, sesion, pedir } = await bff(t);
  await publicar(raiz, manifiesto());
  const ana = await sesion(ANA);
  assert.deepEqual((await (await pedir("/api/herramientas/v1", ana)).json()).herramientas, []);
  assert.equal((await pedir("/m/resumen/", ana)).status, 404);
});

test("a bundle switch during authorization never serves a different document", async t => {
  let root;
  const f = await bff(t, { permiso: async () => { await activarVersion(root, "resumen", "0.2.0"); return true; } });
  root = f.raiz;
  await publicar(root, manifiesto("resumen", { version: "0.1.0" }));
  await publicar(root, manifiesto("resumen", { version: "0.2.0" }));
  await activarVersion(root, "resumen", "0.1.0");
  const session = await f.sesion(ANA);
  const response = await f.pedir("/m/resumen/index.html", session, { headers: { "sec-fetch-dest": "iframe", "sec-fetch-site": "same-origin" } });
  assert.equal(response.status, 404);
});
