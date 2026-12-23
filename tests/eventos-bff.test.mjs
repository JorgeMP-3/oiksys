// El BFF como suscriptor de Eventos (oiksys.eventos.v1, oiksys-app#672, F2): firma con los vectores compartidos,
// idempotencia por webhook-id, lo atrasado por secuencia, el permiso comprobado al leer el Inicio y el flag apagado.
// Eventos es sintético: firma y entrega como el repartidor (los vectores prueban que Node y Python firman igual).
import { test } from "node:test";
import { setImmediate as tick } from "node:timers/promises";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { generateKeyPairSync, randomBytes, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { EventosStore, createEventosService, firmar, verificar, parseSecretos, leerSobre, RECIBIR, MAX_GRUPOS, TIPOS, PODA_CADA_MS } from "../src/eventos.mjs";
import { PermisosStore } from "../src/permisos.mjs";
import { ClientRegistry } from "../src/clientes.mjs";
import { RoleStore } from "../src/roles.mjs";
import { createBffServer } from "../src/server.mjs";
import { createIdentitySigner } from "../src/identity/jwt.mjs";
import { loadEventosConfig } from "../src/config.mjs";
import { INTERNAL_ORIGIN } from "../src/oauth-client.mjs";
import { testDb } from "../test-support/pg.mjs";
import { tempDir } from "../test-support/tmp.mjs";
import { PGlite } from "@electric-sql/pglite";
import { available, fromPglite, migrate, splitStatements } from "../src/db.mjs";

const matrix = JSON.parse(await readFile(new URL("../content/roles.json", import.meta.url), "utf8"));
const vectores = JSON.parse(await readFile(new URL("../modulos/eventos/vectores-firma.json", import.meta.url), "utf8"));
const OWNER = "00000000-0000-4000-8000-000000000001", ANA = "00000000-0000-4000-8000-000000000002",
  BEA = "00000000-0000-4000-8000-000000000003", NADIE = "00000000-0000-4000-8000-000000000004",
  GUEST = "00000000-0000-4000-8000-000000000005";
const P1 = "11111111-1111-4111-8111-111111111111", P2 = "22222222-2222-4222-8222-222222222222", P3 = "33333333-3333-4333-8333-333333333333";
const SECRETO = "whsec_" + Buffer.alloc(32, 7).toString("base64"), OTRO = "whsec_" + Buffer.alloc(32, 9).toString("base64");
const NOW = Date.parse("2026-11-05T12:00:00.000Z"), HORA = 3600_000;
const CROCKFORD = "0123456789abcdefghjkmnpqrstvwxyz";
const nuevoId = () => "ev_" + [...randomBytes(26)].map(b => CROCKFORD[b & 31]).join("");

// El sobre de crm.resultados.actualizados@1, con la forma que entrega el CRM real (test_crm_e2e_pg.py).
function sobre({ cliente, horas = 1, fuente = randomUUID(), ...over } = {}) {
  const cambio = randomUUID();
  return { schema_version: "oiksys.eventos.v1", id: nuevoId(), tipo: "crm.resultados.actualizados", version_tipo: 1, emisor: "crm",
    origen: "salida", entidad: { tipo: "fuente_crm", id: `crm:${fuente}`, cliente }, secuencia: null,
    actor: { tipo: "automatizacion", id: "crmnav", via: "servicio" }, ocurrido_en: new Date(NOW - horas * HORA).toISOString(),
    correlacion: null, datos: { cambio, lote: cambio, origen: "crmnav", desde: "2026-11-03", hasta: "2026-11-04" }, ...over };
}
// Eventos sintético: firma con el secreto de la suscripción y hace el POST de §7.
function entregar(url, body, { secreto = SECRETO, suscripcion = "bff-inicio-crm", ts = Math.floor(NOW / 1000), id = body.id, headers = {} } = {}) {
  const text = typeof body === "string" ? body : JSON.stringify(body);
  return fetch(url, { method: "POST", body: text, headers: { "content-type": "application/json", "webhook-id": id,
    "webhook-timestamp": String(ts), "webhook-signature": firmar(secreto, id, ts, text), "oiksys-suscripcion": suscripcion,
    "oiksys-evento-tipo": body.tipo ?? "", ...headers } });
}

async function personas(t) {
  const db = await testDb(t), roles = new RoleStore(db, matrix, [OWNER]);
  for (const [id, name, is_guest] of [[OWNER, "Propietaria", false], [ANA, "Ana", false], [BEA, "Bea", false], [NADIE, "Nadie", false], [GUEST, "Cliente", true]])
    await roles.seen({ id, display_name: name, is_guest });
  for (const id of [ANA, BEA, NADIE]) await db.run("INSERT INTO role_assignments VALUES ($1, 'paid', $2, 0)", [id, OWNER]);
  const permisos = new PermisosStore(db, matrix, roles, () => NOW);
  const as = tx => roles.effective({ id: OWNER, is_guest: false }, tx).then(me => me.can_manage_roles ? me : null);
  const owner = { id: OWNER, is_owner: true, role: "admin", can_manage_roles: true };
  const put = async changes => {
    const { version } = (await permisos.read(owner)).body;
    assert.equal((await permisos.update(owner, { version, changes }, as)).status, 200);
  };
  const registry = new ClientRegistry(db, () => 1), yes = async () => true;
  const A = (await registry.create(OWNER, { name: "Concesionario Norte", plane_project_id: P1 }, yes)).id;
  const B = (await registry.create(OWNER, { name: "Talleres del Sur", plane_project_id: P2 }, yes)).id;
  const archivado = await registry.create(OWNER, { name: "Ya no", plane_project_id: P3 }, yes);
  await registry.update(OWNER, archivado.id, { version: archivado.version, state: "archived" }, yes);
  // Ana lleva el CRM de A; Bea, el de B; Nadie, nada. Los tres son de Paid y ven Inicio.
  await put([{ kind: "persona", user_id: ANA, app: "crm", action: "leer", clients: [P1, P3] },
    { kind: "persona", user_id: BEA, app: "crm", action: "leer", clients: [P2] }]);
  return { db, roles, permisos, put, A, B, ARCH: archivado.id };
}

async function receptor(t, { eventos = { secretos: new Map([["bff-inicio-crm", [SECRETO]], ["bff-inicio-anuncios", [OTRO, SECRETO]]]) }, proxy = true } = {}) {
  const base = await personas(t), store = new EventosStore(base.db, base.permisos, () => NOW);
  const handler = createEventosService({ store, eventos, isProxy: async (req, purpose) => purpose === "proxy" && proxy, now: () => NOW });
  const server = createServer(async (req, res) => { if (!await handler(req, res)) res.writeHead(418).end(); });
  server.listen(0, "127.0.0.1"); await once(server, "listening"); t.after(() => new Promise(r => server.close(r)));
  const url = `http://127.0.0.1:${server.address().port}${RECIBIR}`;
  const filas = async () => base.db.query("SELECT id, mostrar FROM eventos_avisos ORDER BY recibido_en, id");
  return { ...base, store, url, filas };
}
const efecto = async response => { assert.equal(response.status, 200, await response.clone().text()); return (await response.json()).efecto; };

test("firma: los vectores compartidos con Python verifican en el BFF, y nada más", () => {
  assert.equal(vectores.schema, "oiksys.eventos.vectores-firma.v1");
  for (const caso of vectores.casos) {
    const cuerpo = Buffer.from(caso.cuerpo, "utf8"), cabeceras = { id: caso.id, timestamp: String(caso.timestamp), firma: caso.firma };
    assert.equal(caso.secretos.map(s => firmar(s, caso.id, caso.timestamp, cuerpo)).join(" "), caso.firma, caso.nota);
    assert.ok(verificar(caso.secretos, cabeceras, cuerpo, caso.timestamp * 1000), caso.nota);
    // Rotación: basta con que uno de los secretos que conoce el BFF coincida con una de las entradas.
    for (const s of caso.secretos) assert.ok(verificar([s], cabeceras, cuerpo, caso.timestamp * 1000), caso.nota);
    assert.ok(!verificar(caso.secretos, cabeceras, Buffer.concat([cuerpo, Buffer.from(" ")]), caso.timestamp * 1000), "cuerpo tocado");
    assert.ok(!verificar(caso.secretos, { ...cabeceras, id: caso.id + "x" }, cuerpo, caso.timestamp * 1000), "otro id");
    assert.ok(!verificar(caso.secretos, { ...cabeceras, timestamp: String(caso.timestamp + 1) }, cuerpo, caso.timestamp * 1000), "otra marca");
    assert.ok(!verificar([OTRO], cabeceras, cuerpo, caso.timestamp * 1000), "otro secreto");
    assert.ok(verificar(caso.secretos, cabeceras, cuerpo, (caso.timestamp + 300) * 1000), "5 min, todavía");
    assert.ok(!verificar(caso.secretos, cabeceras, cuerpo, (caso.timestamp + 301) * 1000), "más de 5 min");
    assert.ok(!verificar(caso.secretos, cabeceras, cuerpo, (caso.timestamp - 301) * 1000), "del futuro");
    assert.ok(!verificar(caso.secretos, { ...cabeceras, firma: caso.firma.replaceAll("v1,", "v2,") }, cuerpo, caso.timestamp * 1000), "otra versión");
  }
});

test("secretos: la forma de Eventos, con uno o dos whsec_ de 32 bytes por suscripción", () => {
  const ok = parseSecretos(JSON.stringify({ schema: "oiksys.eventos.secretos.v1", suscripciones: { "bff-inicio-crm": [SECRETO, OTRO] } }));
  assert.deepEqual([...ok], [["bff-inicio-crm", [SECRETO, OTRO]]]);
  const corto = "whsec_" + Buffer.alloc(24).toString("base64");
  for (const malo of [{ schema: "x", suscripciones: { "bff-inicio-crm": [SECRETO] } }, { schema: "oiksys.eventos.secretos.v1", suscripciones: {} },
    { schema: "oiksys.eventos.secretos.v1", suscripciones: { "bff-inicio-crm": [corto] } },
    { schema: "oiksys.eventos.secretos.v1", suscripciones: { "bff-inicio-crm": [SECRETO, OTRO, SECRETO] } },
    { schema: "oiksys.eventos.secretos.v1", suscripciones: { "BFF": [SECRETO] } },
    { schema: "oiksys.eventos.secretos.v1", suscripciones: { "bff-inicio-crm": [SECRETO] }, extra: 1 }])
    assert.throws(() => parseSecretos(JSON.stringify(malo)));
});

test("flag: apagado (por defecto), no se lee ningún fichero; encendido, exige identidad y su fichero privado", async () => {
  assert.equal(await loadEventosConfig({}, null), null);
  assert.equal(await loadEventosConfig({ OIKSYS_BFF_EVENTOS: "0", OIKSYS_BFF_EVENTOS_SECRETOS_FILE: "/no/existe" }, null), null);
  await assert.rejects(loadEventosConfig({ OIKSYS_BFF_EVENTOS: "si" }, {}));
  await assert.rejects(loadEventosConfig({ OIKSYS_BFF_EVENTOS: "1" }, null), /identidad/);
  await assert.rejects(loadEventosConfig({ OIKSYS_BFF_EVENTOS: "1" }, {}));
});

test("recibir: apagado o fuera del listener interno, 404 y no se escribe nada", async t => {
  const apagado = await receptor(t, { eventos: null });
  const response = await entregar(apagado.url, sobre({ cliente: apagado.A }));
  assert.deepEqual([response.status, await response.json()], [404, { error: { code: "not_found" } }]);
  assert.deepEqual(await apagado.filas(), []);
  const fuera = await receptor(t, { proxy: false });
  assert.equal((await entregar(fuera.url, sobre({ cliente: fuera.A }))).status, 404);
  assert.deepEqual(await fuera.filas(), []);
});

test("recibir: la firma de la suscripción, el sobre y su tamaño", async t => {
  const { url, filas, A } = await receptor(t);
  const ev = sobre({ cliente: A });
  for (const [over, code] of [[{ secreto: OTRO }, 401], [{ suscripcion: "otra" }, 401], [{ ts: Math.floor(NOW / 1000) - 600 }, 401],
    [{ headers: { "webhook-signature": "v1,AAAA" } }, 401], [{ headers: { "content-type": "text/plain" } }, 400]]) {
    const response = await entregar(url, ev, over);
    assert.equal(response.status, code, JSON.stringify(over));
  }
  // La firma vale, pero el id del sobre no es el de la cabecera.
  assert.equal((await entregar(url, ev, { id: nuevoId() })).status, 400);
  assert.equal((await entregar(url, { ...ev, schema_version: "oiksys.eventos.v2" })).status, 400);
  assert.equal((await entregar(url, { ...ev, entidad: { ...ev.entidad, cliente: "cl_mal" } })).status, 400);
  assert.equal((await entregar(url, "{no es json", { id: ev.id })).status, 400);
  const grande = { ...ev, datos: { ...ev.datos, relleno: "x".repeat(17 * 1024) } };
  assert.equal((await entregar(url, grande)).status, 413);
  assert.equal((await fetch(url)).status, 405);
  assert.deepEqual(await filas(), []);
  // Las dos secretas de una suscripción en rotación valen.
  assert.equal(await efecto(await entregar(url, ev)), "guardado");
  const anuncio = { ...sobre({ cliente: A }), tipo: "anuncios.anuncio.detectado", emisor: "anuncios", secuencia: 1,
    entidad: { tipo: "anuncio", id: `anuncios:${randomUUID()}`, cliente: A }, datos: { creado_en_meta: null, generacion_inventario: 3, con_encargo: false } };
  assert.equal(await efecto(await entregar(url, anuncio, { suscripcion: "bff-inicio-anuncios", secreto: OTRO })), "guardado");
  assert.equal((await filas()).length, 2);
});

test("recibir: lo repetido por webhook-id y lo atrasado por secuencia, 2xx sin efecto", async t => {
  const { url, filas, db, A } = await receptor(t);
  const ev = sobre({ cliente: A });
  assert.equal(await efecto(await entregar(url, ev)), "guardado");
  // Un reintento lleva el mismo id y otra marca de tiempo: se reconoce y no duplica.
  assert.equal(await efecto(await entregar(url, ev, { ts: Math.floor(NOW / 1000) + 30 })), "repetido");
  const [a, b] = await Promise.all([entregar(url, { ...ev }), entregar(url, { ...ev })]);
  assert.deepEqual([await efecto(a), await efecto(b)], ["repetido", "repetido"]);
  assert.deepEqual(await filas(), [{ id: ev.id, mostrar: true }]);
  // Con secuencia: la 2 vale; la 1, llegada después, es atrasada y no se enseña; la 3, sí.
  const fuente = randomUUID(), con = n => sobre({ cliente: A, fuente, secuencia: n });
  const [dos, uno, tres] = [con(2), con(1), con(3)];
  assert.equal(await efecto(await entregar(url, dos)), "guardado");
  assert.equal(await efecto(await entregar(url, uno)), "atrasado");
  assert.equal(await efecto(await entregar(url, uno)), "repetido");
  assert.equal(await efecto(await entregar(url, tres)), "guardado");
  assert.equal(await efecto(await entregar(url, { ...con(3), id: nuevoId() })), "atrasado", "otra misma secuencia");
  // Un tipo que el Inicio no sabe enseñar y uno sin cliente: 2xx, guardados solo para reconocer un reintento.
  const raro = { ...sobre({ cliente: A }), tipo: "plane.pieza.asignada", emisor: "plane" }, sin = sobre({ cliente: null });
  assert.equal(await efecto(await entregar(url, raro)), "guardado");
  assert.equal(await efecto(await entregar(url, sin)), "guardado");
  const mostrar = Object.fromEntries((await filas()).map(f => [f.id, f.mostrar]));
  assert.deepEqual([mostrar[dos.id], mostrar[uno.id], mostrar[tres.id], mostrar[raro.id], mostrar[sin.id]], [true, false, true, false, false]);
  // Sin nombres, correos ni el cuerpo: solo el aviso fino.
  const [fila] = await db.query("SELECT * FROM eventos_avisos WHERE id=$1", [ev.id]);
  assert.deepEqual(JSON.parse(fila.ref), { tipo: "fuente_crm", id: ev.entidad.id, cliente: A });
  assert.deepEqual(JSON.parse(fila.detalle), { origen: "crmnav", desde: "2026-11-03", hasta: "2026-11-04" });
  assert.equal(fila.suscripcion, "bff-inicio-crm");
  assert.doesNotMatch(JSON.stringify(fila), /cambio|crmnav","via|automatizacion/);
});

test("recibir: retención de 30 días, borrada por la propia recepción", async t => {
  const base = await personas(t);
  let now = NOW;
  const store = new EventosStore(base.db, base.permisos, () => now);
  const viejo = leerSobre(sobre({ cliente: base.A }), null) ?? null;
  assert.equal(viejo, null, "sin webhook-id que coincida, no vale");
  const ev = sobre({ cliente: base.A });
  assert.equal(await store.recibir(leerSobre(ev, ev.id), "bff-inicio-crm"), "guardado");
  now += 30 * 24 * HORA + 1;
  const otro = sobre({ cliente: base.A });
  assert.equal(await store.recibir(leerSobre(otro, otro.id), "bff-inicio-crm"), "guardado");
  assert.deepEqual((await base.db.query("SELECT id FROM eventos_avisos")).map(r => r.id), [otro.id]);
});

// Observación 1 de la revisión de #691: el BFF ata cada tipo a su suscripción y no depende solo de que Eventos reparta.
test("recibir: un tipo que llega por una suscripción que no es la suya se acepta y no se enseña ni deja nada atrasado", async t => {
  const { url, store, put, filas, A } = await receptor(t);
  await put([{ kind: "persona", user_id: ANA, app: "anuncios", action: "leer", clients: "*" }]);
  const ad = `anuncios:${randomUUID()}`, anuncio = n => ({ ...sobre({ cliente: A }), tipo: "anuncios.anuncio.detectado", emisor: "anuncios",
    secuencia: n, entidad: { tipo: "anuncio", id: ad, cliente: A }, datos: { creado_en_meta: null, generacion_inventario: 3, con_encargo: false } });
  // Firmado con el secreto de bff-inicio-crm: 2xx (Eventos no reintenta) y guardado sin enseñar.
  const ajeno = anuncio(9);
  assert.equal(await efecto(await entregar(url, ajeno, { suscripcion: "bff-inicio-crm" })), "guardado");
  assert.deepEqual(await filas(), [{ id: ajeno.id, mostrar: false }]);
  assert.deepEqual((await store.inicio(ANA)).avisos, [], "Ana lee Anuncios y no lo ve");
  // Su secuencia no cuenta para la suscripción buena: la 1, por bff-inicio-anuncios, sigue siendo nueva.
  const bueno = anuncio(1);
  assert.equal(await efecto(await entregar(url, bueno, { suscripcion: "bff-inicio-anuncios" })), "guardado");
  assert.deepEqual((await store.inicio(ANA)).avisos.map(a => [a.tipo, a.cuantos]), [["anuncios.anuncio.detectado", 1]]);
  // Y al revés: el del CRM por la de Anuncios, tampoco.
  const crm = sobre({ cliente: A });
  assert.equal(await efecto(await entregar(url, crm, { suscripcion: "bff-inicio-anuncios" })), "guardado");
  assert.equal((await filas()).find(f => f.id === crm.id).mostrar, false);
});

test("recibir: el mismo evento por otra suscripción no impide la entrega correcta", async t => {
  const { url, store, db, A } = await receptor(t);
  const ev = sobre({ cliente: A });
  assert.equal(await efecto(await entregar(url, ev, { suscripcion: "bff-inicio-anuncios", secreto: OTRO })), "guardado");
  assert.equal(await efecto(await entregar(url, ev)), "guardado");
  assert.equal(await efecto(await entregar(url, ev)), "repetido");
  assert.deepEqual((await store.inicio(ANA)).avisos.map(a => [a.tipo, a.cuantos]), [[ev.tipo, 1]]);
  // Aunque un dato antiguo marque dos entregas visibles, Inicio cuenta una sola vez el evento.
  await db.run("UPDATE eventos_avisos SET mostrar=true WHERE id=$1", [ev.id]);
  assert.equal((await store.inicio(ANA)).avisos[0].cuantos, 1);
});

test("migración 17: conserva entregas existentes y admite el mismo evento por otra suscripción", async t => {
  const db = fromPglite(await PGlite.create());
  t.after(() => db.close());
  await db.query("CREATE TABLE schema_migrations (version integer PRIMARY KEY, name text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())");
  for (const { version, name } of (await available()).filter(m => m.version <= 16)) {
    const anterior = await readFile(new URL(`../src/migraciones/${name}`, import.meta.url), "utf8");
    for (const statement of splitStatements(anterior)) await db.query(statement);
    await db.run("INSERT INTO schema_migrations(version, name) VALUES ($1, $2)", [version, name]);
  }
  const ev = sobre({ cliente: null });
  const insert = `INSERT INTO eventos_avisos (id, suscripcion, tipo, version_tipo, cliente, ref, entidad_id, secuencia,
    detalle, mostrar, ocurrido_en, recibido_en) VALUES ($1, $2, $3, 1, NULL, '{}', $4, NULL, '{}', false, $5, $5)`;
  await db.run(insert, [ev.id, "bff-inicio-anuncios", ev.tipo, ev.entidad.id, NOW]);
  assert.deepEqual(await migrate(db), [17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32]);
  await db.run(insert, [ev.id, "bff-inicio-crm", ev.tipo, ev.entidad.id, NOW]);
  await assert.rejects(db.run(insert, [ev.id, "bff-inicio-crm", ev.tipo, ev.entidad.id, NOW]));
  assert.deepEqual((await db.query("SELECT suscripcion FROM eventos_avisos WHERE id=$1 ORDER BY suscripcion", [ev.id]))
    .map(row => row.suscripcion), ["bff-inicio-anuncios", "bff-inicio-crm"]);
});

function comprobarSuscripciones(toml) {
  const delBff = new Map();
  for (const bloque of toml.split("[[suscripcion]]").slice(1)) {
    const campo = nombre => bloque.match(new RegExp(`^${nombre} = (.+)$`, "m"))?.[1];
    if (JSON.parse(campo("suscriptor")) === "bff") delBff.set(JSON.parse(campo("id")), JSON.parse(campo("tipos")));
  }
  const tipos = [...delBff.values()].flat();
  assert.equal(new Set(tipos).size, tipos.length, "un tipo no puede estar en dos suscripciones del BFF");
  assert.deepEqual(Object.fromEntries(Object.entries(TIPOS).map(([tipo, t]) => [tipo, t.suscripcion])),
    Object.fromEntries([...delBff].flatMap(([id, tipos]) => tipos.map(tipo => [tipo, id]))));
}

test("TIPOS: cada tipo del Inicio, con la suscripción del BFF que lo trae en suscripciones.toml", async () => {
  const toml = await readFile(new URL("../modulos/eventos/suscripciones.toml", import.meta.url), "utf8");
  comprobarSuscripciones(toml);
  const duplicado = toml.replace('tipos = ["crm.resultados.actualizados@1"]',
    'tipos = ["crm.resultados.actualizados@1", "anuncios.anuncio.detectado@1"]');
  assert.notEqual(duplicado, toml);
  assert.throws(() => comprobarSuscripciones(duplicado));
});

// Observación 2 de la revisión de #691: la retención no depende de que llegue algo, ni del flag.
test("podar: borra lo de más de 30 días, como mucho una vez por hora", async t => {
  const base = await personas(t);
  let now = NOW;
  const store = new EventosStore(base.db, base.permisos, () => now);
  const viejo = sobre({ cliente: base.A }), nuevo = sobre({ cliente: base.A });
  assert.equal(await store.recibir(leerSobre(viejo, viejo.id), "bff-inicio-crm"), "guardado");
  now += 30 * 24 * HORA;
  assert.equal(await store.recibir(leerSobre(nuevo, nuevo.id), "bff-inicio-crm"), "guardado");
  assert.equal(await store.podar(), 0, "30 días justos, todavía");
  now += 1;
  assert.equal(await store.podar(), 0, "ya podó hace menos de una hora");
  now += PODA_CADA_MS;
  assert.equal(await store.podar(), 1);
  assert.deepEqual((await base.db.query("SELECT id FROM eventos_avisos")).map(r => r.id), [nuevo.id]);
});

test("Inicio: cada persona ve solo los clientes que puede leer, comprobado al leer y no al recibir", async t => {
  const { url, store, put, A, B, ARCH, db } = await receptor(t);
  for (const ev of [sobre({ cliente: A, horas: 3 }), sobre({ cliente: A, horas: 1 }), sobre({ cliente: B, horas: 2 }),
    sobre({ cliente: ARCH, horas: 1 }), sobre({ cliente: A, horas: 8 * 24 })]) assert.equal(await efecto(await entregar(url, ev)), "guardado");
  const ana = await store.inicio(ANA);
  assert.equal(ana.schema_version, "oiksys.bff.avisos.v1");
  assert.deepEqual(ana.avisos.map(a => [a.cliente.id, a.cliente.nombre, a.cuantos]), [[A, "Concesionario Norte", 2]],
    "solo A, agrupado, sin el de hace 8 días ni el del cliente archivado");
  assert.deepEqual(Object.keys(ana.avisos[0]).sort(), ["app", "cliente", "cuantos", "detalle", "enlace", "ref", "tipo", "titulo", "ultimo_en"]);
  assert.equal(ana.avisos[0].ultimo_en, new Date(NOW - HORA).toISOString());
  assert.deepEqual([ana.avisos[0].app, ana.avisos[0].enlace, ana.avisos[0].ref.cliente], ["crm", "/crm/", A]);
  assert.deepEqual((await store.inicio(BEA)).avisos.map(a => a.cliente.id), [B], "Bea no ve A");
  for (const nadie of [NADIE, GUEST, OWNER, "00000000-0000-4000-8000-0000000000ff"]) assert.deepEqual((await store.inicio(nadie)).avisos, [], nadie);
  // Quitarle el cliente a Ana lo quita ya de su Inicio, sin tocar lo recibido.
  await put([{ kind: "persona", user_id: ANA, app: "crm", action: "leer", clients: [] }]);
  assert.deepEqual((await store.inicio(ANA)).avisos, []);
  // Leer el CRM no da los avisos de Anuncios: cada tipo, con la app que lo gobierna.
  await put([{ kind: "persona", user_id: ANA, app: "anuncios", action: "leer", clients: "*" }]);
  assert.deepEqual((await store.inicio(ANA)).avisos, []);
  const ad = randomUUID(), anuncio = { ...sobre({ cliente: B }), tipo: "anuncios.anuncio.detectado", emisor: "anuncios", secuencia: 1,
    entidad: { tipo: "anuncio", id: `anuncios:${ad}`, cliente: B }, datos: { creado_en_meta: null, generacion_inventario: 3, con_encargo: true } };
  assert.equal(await efecto(await entregar(url, anuncio, { suscripcion: "bff-inicio-anuncios" })), "guardado");
  const [visto] = (await store.inicio(ANA)).avisos;
  assert.deepEqual([visto.tipo, visto.cliente.id, visto.enlace, visto.detalle], ["anuncios.anuncio.detectado", B,
    `/anuncios/?cliente=${B}&anuncio=${ad}`, { con_encargo: true }]);
  // Un tope de grupos, con hay_mas.
  for (let i = 0; i < MAX_GRUPOS + 2; i++) assert.equal(await efecto(await entregar(url, sobre({ cliente: B }))), "guardado");
  await put([{ kind: "persona", user_id: BEA, app: "anuncios", action: "leer", clients: [P2] }]);
  assert.equal((await db.query("SELECT count(*)::int AS n FROM eventos_avisos WHERE mostrar")).at(0).n, 16);
  const bea = await store.inicio(BEA);
  assert.deepEqual([bea.avisos.length, bea.hay_mas, bea.avisos.map(a => a.tipo).sort()],
    [2, false, ["anuncios.anuncio.detectado", "crm.resultados.actualizados"]], "agrupa por cliente y tipo");
  assert.equal(bea.avisos.find(a => a.tipo === "crm.resultados.actualizados").cuantos, 11);
});

// De punta a punta por HTTP, con el servidor del BFF entero: Eventos sintético entrega por el listener interno y cada
// persona pide su Inicio con su sesión. Apagado, ni la ruta ni el Inicio ni la capacidad existen.
async function bff(t, eventos) {
  const base = await personas(t), keys = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const signer = createIdentitySigner({ privateKey: keys.privateKey, kid: "synthetic" });
  const tokens = new Map();
  const server = createBffServer({ key: randomBytes(32), secret: "synthetic-" + "s".repeat(40), ownerIds: [OWNER], matrix, workspace: "demo",
    dist: await tempDir(t, "eventos-bff-"), identity: { signer, isInternalRequest: async (req, purpose) => purpose === "proxy" }, eventos }, {
    db: base.db, now: () => NOW, fetchImpl: async (target, options) => {
      assert.equal(target, INTERNAL_ORIGIN + "/nexo/me?workspace=demo");
      const id = tokens.get(options.headers.authorization.slice(7));
      return Response.json({ schema_version: "nexo-me.v1", user: { id, display_name: "Persona" }, workspace: { slug: "demo", role: id === GUEST ? 5 : 15 }, projects: [] });
    } });
  server.listen(0, "127.0.0.1"); await once(server, "listening");
  t.after(() => { server.closeAllConnections(); return new Promise(r => server.close(r)); });
  const origin = `http://127.0.0.1:${server.address().port}`;
  const as = async (id, path) => {
    const token = randomUUID(); tokens.set(token, id);
    const session = await server.sessionStore.create({ access_token: token, refresh_token: "r", expires_at: NOW + HORA, scope: "nexo", user: { id } });
    return fetch(origin + path, { headers: { cookie: `__Host-nexo=${session.cookie}` } });
  };
  return { ...base, origin, as };
}

test("BFF apagado: la ruta de recibir y la del Inicio dan 404, la sesión no ofrece avisos y no se escribe nada", async t => {
  const { origin, as, A, db } = await bff(t, null);
  assert.equal((await entregar(origin + RECIBIR, sobre({ cliente: A }))).status, 404);
  assert.equal((await as(ANA, "/api/inicio/avisos")).status, 404);
  const session = await (await as(ANA, "/auth/session")).json();
  assert.equal(session.capabilities.eventos_avisos, false);
  assert.deepEqual(await db.query("SELECT id FROM eventos_avisos"), []);
});

test("BFF apagado: su temporizador poda lo que quedó de cuando estuvo encendido", async t => {
  t.mock.timers.enable({ apis: ["setInterval"] });
  const { db, A } = await bff(t, null);
  const fila = (ev, recibido) => db.run(`INSERT INTO eventos_avisos (id, suscripcion, tipo, version_tipo, cliente, ref, entidad_id, secuencia, detalle,
    mostrar, ocurrido_en, recibido_en) VALUES ($1,'bff-inicio-crm',$2,1,$3,'{}',$4,NULL,'{}',true,$5,$5)`, [ev.id, ev.tipo, A, ev.entidad.id, recibido]);
  const viejo = sobre({ cliente: A }), nuevo = sobre({ cliente: A });
  await fila(viejo, NOW - 31 * 24 * HORA); await fila(nuevo, NOW - HORA);
  t.mock.timers.tick(30_000);
  for (let i = 0; i < 200 && (await db.query("SELECT id FROM eventos_avisos")).length > 1; i++) await tick();
  assert.deepEqual((await db.query("SELECT id FROM eventos_avisos")).map(r => r.id), [nuevo.id]);
});

test("BFF encendido, de punta a punta: Eventos entrega, Ana lo ve en su Inicio y Bea no", async t => {
  const { origin, as, A, B } = await bff(t, { secretos: new Map([["bff-inicio-crm", [SECRETO]]]) });
  const ev = sobre({ cliente: A });
  assert.deepEqual([(await entregar(origin + RECIBIR, ev)).status, (await entregar(origin + RECIBIR, ev)).status], [200, 200]);
  assert.equal((await entregar(origin + RECIBIR, ev, { secreto: OTRO })).status, 401);
  assert.equal((await (await as(ANA, "/auth/session")).json()).capabilities.eventos_avisos, true);
  const ana = await as(ANA, "/api/inicio/avisos");
  assert.equal(ana.headers.get("cache-control"), "private, no-store");
  assert.deepEqual((await ana.json()).avisos.map(a => [a.cliente.nombre, a.titulo, a.cuantos, a.enlace]),
    [["Concesionario Norte", "Resultados del CRM actualizados", 1, "/crm/"]]);
  assert.deepEqual((await (await as(BEA, "/api/inicio/avisos")).json()).avisos, []);
  assert.equal((await (await as(GUEST, "/auth/session")).json()).capabilities?.eventos_avisos ?? false, false);
  assert.equal((await as(GUEST, "/api/inicio/avisos")).status, 403);
  assert.equal((await as(ANA, "/api/inicio/avisos?x=1")).status, 400);
  void B;
});

test("proxy: la ruta interna de recibir, solo desde las ranuras de Eventos, solo POST, sin cookie y con 16 KiB", async () => {
  const caddyfile = await readFile(new URL("../deploy/proxy/Caddyfile", import.meta.url), "utf8");
  const interno = caddyfile.slice(caddyfile.indexOf("{$OIKSYS_PROXY_INTERNAL_LISTEN"));
  const inicio = interno.indexOf("@eventos_recibir path"), bloque = interno.slice(inicio, interno.indexOf("import bff_proxy", inicio));
  assert.ok(inicio > 0);
  assert.match(bloque, /^@eventos_recibir path \/internal\/eventos\/v1\/recibir\n/);
  assert.match(bloque, /not remote_ip \{\$OIKSYS_EVENTOS_A_IP:0\.0\.0\.0\} \{\$OIKSYS_EVENTOS_B_IP:0\.0\.0\.0\}/);
  assert.match(bloque, /@eventos_recibir_otro not method POST\n\s*respond @eventos_recibir_otro 405/);
  assert.match(bloque, /request_header -Cookie/);
  assert.match(bloque, /max_size 16KiB/);
  // En el público, /internal sigue siendo 404.
  assert.match(caddyfile.slice(0, caddyfile.indexOf("{$OIKSYS_PROXY_INTERNAL_LISTEN")), /@internal path \/internal \/internal\/\*\n\s*respond @internal 404/);
});

test("proxy: Caddy adapta la ruta de recibir con nadie por defecto", { skip: !process.env.OIKSYS_TEST_CADDY && "falta Caddy para adaptar la configuración" }, () => {
  const env = { ...process.env }; delete env.OIKSYS_EVENTOS_A_IP; delete env.OIKSYS_EVENTOS_B_IP;
  const adapted = spawnSync(process.env.OIKSYS_TEST_CADDY, ["adapt", "--config", "deploy/proxy/Caddyfile", "--adapter", "caddyfile"], { encoding: "utf8", env });
  assert.equal(adapted.status, 0, adapted.stderr);
  const matches = [];
  const walk = value => {
    if (!value || typeof value !== "object") return;
    if (value.match?.some?.(item => item.path?.includes(RECIBIR))) matches.push(value);
    for (const child of Object.values(value)) walk(child);
  };
  walk(JSON.parse(adapted.stdout).apps.http.servers);
  assert.equal(matches.length, 1);
  const text = JSON.stringify(matches[0]);
  assert.match(text, /"remote_ip":\{"ranges":\["0\.0\.0\.0","0\.0\.0\.0"\]\}/, "por defecto, nadie");
  assert.match(text, /"max_size":16384/);
  assert.match(text, /"status_code":405/);
  assert.match(text, /"Cookie"/);
});


test("Meta ≠ CRM solo se enseña con editar en ese cliente, y falla cerrado si permisos falla", async t => {
  const { A, put, store } = await receptor(t);
  const ev = sobre({ cliente: A, tipo: "anuncios.cliente.hueco_crm_detectado", emisor: "anuncios", secuencia: 739000,
    entidad: { tipo: "cliente", id: A, cliente: A }, datos: { desde: "2026-10-01", hasta: "2026-10-07" } });
  await store.recibir(leerSobre(ev, ev.id), "bff-inicio-anuncios");
  await put([{ kind: "persona", user_id: ANA, app: "anuncios", action: "leer", clients: [P1] }]);
  assert.equal((await store.inicio(ANA)).avisos.length, 0);
  await put([{ kind: "persona", user_id: ANA, app: "anuncios", action: "editar", clients: [P1] }]);
  assert.equal((await store.inicio(ANA)).avisos[0].tipo, "anuncios.cliente.hueco_crm_detectado");
  const roto = new EventosStore(store.db, { clients: async () => { throw new Error("no disponible"); } }, () => NOW);
  await assert.rejects(roto.inicio(ANA));
});

test('no CRM gap events means no edit-permission lookup', async t => {
  const base = await personas(t);
  const calls = [];
  const permisos = { clients: async (_person, app, action) => {
    calls.push([app, action]);
    if (action === 'editar') throw new Error('unexpected edit lookup');
    return { clientes: [] };
  } };
  const store = new EventosStore(base.db, permisos, () => NOW);
  assert.deepEqual((await store.inicio(ANA)).avisos, []);
  assert.ok(calls.length > 0 && calls.every(([, action]) => action === 'leer'));
});
