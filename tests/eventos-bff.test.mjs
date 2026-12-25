// The BFF as a subscriber of Eventos (oiksys.eventos.v1, oiksys-app#672): signature with the shared vectors,
// idempotence by webhook-id, what is late by sequence, the permission checked on reading Inicio and the flag off.
// Eventos is synthetic: it signs and delivers like the dispatcher (the vectors prove that Node and Python sign the
// same).
import { test } from "node:test";
import { setImmediate as tick } from "node:timers/promises";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { generateKeyPairSync, randomBytes, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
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

// The envelope of crm.resultados.actualizados@1, with the shape delivered by the real CRM.
function sobre({ cliente, horas = 1, fuente = randomUUID(), ...over } = {}) {
  const cambio = randomUUID();
  return { schema_version: "oiksys.eventos.v1", id: nuevoId(), tipo: "crm.resultados.actualizados", version_tipo: 1, emisor: "crm",
    origen: "salida", entidad: { tipo: "fuente_crm", id: `crm:${fuente}`, cliente }, secuencia: null,
    actor: { tipo: "automatizacion", id: "crmnav", via: "servicio" }, ocurrido_en: new Date(NOW - horas * HORA).toISOString(),
    correlacion: null, datos: { cambio, lote: cambio, origen: "crmnav", desde: "2026-11-03", hasta: "2026-11-04" }, ...over };
}
// Synthetic Eventos: it signs with the secret of the subscription and makes the POST of §7.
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
  // Ana has the CRM of A; Bea, that of B; Nadie, nothing. All three are of Paid and see Inicio.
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

test("signature: the vectors shared with Python verify in the BFF, and nothing else", () => {
  assert.equal(vectores.schema, "oiksys.eventos.vectores-firma.v1");
  for (const caso of vectores.casos) {
    const cuerpo = Buffer.from(caso.cuerpo, "utf8"), cabeceras = { id: caso.id, timestamp: String(caso.timestamp), firma: caso.firma };
    assert.equal(caso.secretos.map(s => firmar(s, caso.id, caso.timestamp, cuerpo)).join(" "), caso.firma, caso.nota);
    assert.ok(verificar(caso.secretos, cabeceras, cuerpo, caso.timestamp * 1000), caso.nota);
    // Rotation: it is enough that one of the secrets known by the BFF matches one of the entries.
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

test("secrets: the shape of Eventos, with one or two whsec_ of 32 bytes per subscription", () => {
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

test("flag: off (by default), no file is read; on, it requires an identity and its private file", async () => {
  assert.equal(await loadEventosConfig({}, null), null);
  assert.equal(await loadEventosConfig({ OIKSYS_BFF_EVENTOS: "0", OIKSYS_BFF_EVENTOS_SECRETOS_FILE: "/no/existe" }, null), null);
  await assert.rejects(loadEventosConfig({ OIKSYS_BFF_EVENTOS: "si" }, {}));
  await assert.rejects(loadEventosConfig({ OIKSYS_BFF_EVENTOS: "1" }, null), /identidad/);
  await assert.rejects(loadEventosConfig({ OIKSYS_BFF_EVENTOS: "1" }, {}));
});

test("receive: off or outside the internal listener, 404 and nothing is written", async t => {
  const apagado = await receptor(t, { eventos: null });
  const response = await entregar(apagado.url, sobre({ cliente: apagado.A }));
  assert.deepEqual([response.status, await response.json()], [404, { error: { code: "not_found" } }]);
  assert.deepEqual(await apagado.filas(), []);
  const fuera = await receptor(t, { proxy: false });
  assert.equal((await entregar(fuera.url, sobre({ cliente: fuera.A }))).status, 404);
  assert.deepEqual(await fuera.filas(), []);
});

test("receive: the signature of the subscription, the envelope and its size", async t => {
  const { url, filas, A } = await receptor(t);
  const ev = sobre({ cliente: A });
  for (const [over, code] of [[{ secreto: OTRO }, 401], [{ suscripcion: "otra" }, 401], [{ ts: Math.floor(NOW / 1000) - 600 }, 401],
    [{ headers: { "webhook-signature": "v1,AAAA" } }, 401], [{ headers: { "content-type": "text/plain" } }, 400]]) {
    const response = await entregar(url, ev, over);
    assert.equal(response.status, code, JSON.stringify(over));
  }
  // The signature is valid, but the id of the envelope is not that of the header.
  assert.equal((await entregar(url, ev, { id: nuevoId() })).status, 400);
  assert.equal((await entregar(url, { ...ev, schema_version: "oiksys.eventos.v2" })).status, 400);
  assert.equal((await entregar(url, { ...ev, entidad: { ...ev.entidad, cliente: "cl_mal" } })).status, 400);
  assert.equal((await entregar(url, "{no es json", { id: ev.id })).status, 400);
  const grande = { ...ev, datos: { ...ev.datos, relleno: "x".repeat(17 * 1024) } };
  assert.equal((await entregar(url, grande)).status, 413);
  assert.equal((await fetch(url)).status, 405);
  assert.deepEqual(await filas(), []);
  // Both secrets of a subscription in rotation are valid.
  assert.equal(await efecto(await entregar(url, ev)), "guardado");
  const anuncio = { ...sobre({ cliente: A }), tipo: "anuncios.anuncio.detectado", emisor: "anuncios", secuencia: 1,
    entidad: { tipo: "anuncio", id: `anuncios:${randomUUID()}`, cliente: A }, datos: { creado_en_meta: null, generacion_inventario: 3, con_encargo: false } };
  assert.equal(await efecto(await entregar(url, anuncio, { suscripcion: "bff-inicio-anuncios", secreto: OTRO })), "guardado");
  assert.equal((await filas()).length, 2);
});

test("receive: what is repeated by webhook-id and what is late by sequence, 2xx with no effect", async t => {
  const { url, filas, db, A } = await receptor(t);
  const ev = sobre({ cliente: A });
  assert.equal(await efecto(await entregar(url, ev)), "guardado");
  // A retry carries the same id and another timestamp: it is recognized and does not duplicate.
  assert.equal(await efecto(await entregar(url, ev, { ts: Math.floor(NOW / 1000) + 30 })), "repetido");
  const [a, b] = await Promise.all([entregar(url, { ...ev }), entregar(url, { ...ev })]);
  assert.deepEqual([await efecto(a), await efecto(b)], ["repetido", "repetido"]);
  assert.deepEqual(await filas(), [{ id: ev.id, mostrar: true }]);
  // With sequence: 2 is valid; 1, arriving later, is late and is not shown; 3, yes.
  const fuente = randomUUID(), con = n => sobre({ cliente: A, fuente, secuencia: n });
  const [dos, uno, tres] = [con(2), con(1), con(3)];
  assert.equal(await efecto(await entregar(url, dos)), "guardado");
  assert.equal(await efecto(await entregar(url, uno)), "atrasado");
  assert.equal(await efecto(await entregar(url, uno)), "repetido");
  assert.equal(await efecto(await entregar(url, tres)), "guardado");
  assert.equal(await efecto(await entregar(url, { ...con(3), id: nuevoId() })), "atrasado", "otra misma secuencia");
  // A type that Inicio does not know how to show and one with no client: 2xx, kept only to recognize a retry.
  const raro = { ...sobre({ cliente: A }), tipo: "plane.pieza.asignada", emisor: "plane" }, sin = sobre({ cliente: null });
  assert.equal(await efecto(await entregar(url, raro)), "guardado");
  assert.equal(await efecto(await entregar(url, sin)), "guardado");
  const mostrar = Object.fromEntries((await filas()).map(f => [f.id, f.mostrar]));
  assert.deepEqual([mostrar[dos.id], mostrar[uno.id], mostrar[tres.id], mostrar[raro.id], mostrar[sin.id]], [true, false, true, false, false]);
  // No names, addresses or the body: only the thin notice.
  const [fila] = await db.query("SELECT * FROM eventos_avisos WHERE id=$1", [ev.id]);
  assert.deepEqual(JSON.parse(fila.ref), { tipo: "fuente_crm", id: ev.entidad.id, cliente: A });
  assert.deepEqual(JSON.parse(fila.detalle), { origen: "crmnav", desde: "2026-11-03", hasta: "2026-11-04" });
  assert.equal(fila.suscripcion, "bff-inicio-crm");
  assert.doesNotMatch(JSON.stringify(fila), /cambio|crmnav","via|automatizacion/);
});

test("receive: retention of 30 days, deleted by the reception itself", async t => {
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

// The BFF ties each type to its subscription and does not depend only on Eventos sharing out (#691).
test("receive: a type that arrives through a subscription that is not its own is accepted, not shown, and leaves nothing late", async t => {
  const { url, store, put, filas, A } = await receptor(t);
  await put([{ kind: "persona", user_id: ANA, app: "anuncios", action: "leer", clients: "*" }]);
  const ad = `anuncios:${randomUUID()}`, anuncio = n => ({ ...sobre({ cliente: A }), tipo: "anuncios.anuncio.detectado", emisor: "anuncios",
    secuencia: n, entidad: { tipo: "anuncio", id: ad, cliente: A }, datos: { creado_en_meta: null, generacion_inventario: 3, con_encargo: false } });
  // Signed with the secret of bff-inicio-crm: 2xx (Eventos does not retry) and kept without showing.
  const ajeno = anuncio(9);
  assert.equal(await efecto(await entregar(url, ajeno, { suscripcion: "bff-inicio-crm" })), "guardado");
  assert.deepEqual(await filas(), [{ id: ajeno.id, mostrar: false }]);
  assert.deepEqual((await store.inicio(ANA)).avisos, [], "Ana lee Anuncios y no lo ve");
  // Its sequence does not count for the right subscription: 1, through bff-inicio-anuncios, is still new.
  const bueno = anuncio(1);
  assert.equal(await efecto(await entregar(url, bueno, { suscripcion: "bff-inicio-anuncios" })), "guardado");
  assert.deepEqual((await store.inicio(ANA)).avisos.map(a => [a.tipo, a.cuantos]), [["anuncios.anuncio.detectado", 1]]);
  // And the other way round: that of the CRM through that of Anuncios, no either.
  const crm = sobre({ cliente: A });
  assert.equal(await efecto(await entregar(url, crm, { suscripcion: "bff-inicio-anuncios" })), "guardado");
  assert.equal((await filas()).find(f => f.id === crm.id).mostrar, false);
});

test("receive: the same event through another subscription does not prevent the right delivery", async t => {
  const { url, store, db, A } = await receptor(t);
  const ev = sobre({ cliente: A });
  assert.equal(await efecto(await entregar(url, ev, { suscripcion: "bff-inicio-anuncios", secreto: OTRO })), "guardado");
  assert.equal(await efecto(await entregar(url, ev)), "guardado");
  assert.equal(await efecto(await entregar(url, ev)), "repetido");
  assert.deepEqual((await store.inicio(ANA)).avisos.map(a => [a.tipo, a.cuantos]), [[ev.tipo, 1]]);
  // Even if old data marks two deliveries as visible, Inicio counts the event only once.
  await db.run("UPDATE eventos_avisos SET mostrar=true WHERE id=$1", [ev.id]);
  assert.equal((await store.inicio(ANA)).avisos[0].cuantos, 1);
});

test("migration 17: keeps existing deliveries and admits the same event through another subscription", async t => {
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
  assert.deepEqual(await migrate(db), [17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33]);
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

test("TIPOS: each type of Inicio, with the subscription of the BFF that brings it in suscripciones.toml", async () => {
  const toml = await readFile(new URL("../modulos/eventos/suscripciones.toml", import.meta.url), "utf8");
  comprobarSuscripciones(toml);
  const duplicado = toml.replace('tipos = ["crm.resultados.actualizados@1"]',
    'tipos = ["crm.resultados.actualizados@1", "anuncios.anuncio.detectado@1"]');
  assert.notEqual(duplicado, toml);
  assert.throws(() => comprobarSuscripciones(duplicado));
});

// The retention does not depend on something arriving, nor on the flag (#691).
test("prune: deletes what is older than 30 days, once an hour at most", async t => {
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

test("Inicio: each person sees only the clients they may read, checked on reading and not on receiving", async t => {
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
  // Taking the client from Ana takes it from her Inicio at once, without touching what was received.
  await put([{ kind: "persona", user_id: ANA, app: "crm", action: "leer", clients: [] }]);
  assert.deepEqual((await store.inicio(ANA)).avisos, []);
  // Reading the CRM does not give the notices of Anuncios: each type, with the app that governs it.
  await put([{ kind: "persona", user_id: ANA, app: "anuncios", action: "leer", clients: "*" }]);
  assert.deepEqual((await store.inicio(ANA)).avisos, []);
  const ad = randomUUID(), anuncio = { ...sobre({ cliente: B }), tipo: "anuncios.anuncio.detectado", emisor: "anuncios", secuencia: 1,
    entidad: { tipo: "anuncio", id: `anuncios:${ad}`, cliente: B }, datos: { creado_en_meta: null, generacion_inventario: 3, con_encargo: true } };
  assert.equal(await efecto(await entregar(url, anuncio, { suscripcion: "bff-inicio-anuncios" })), "guardado");
  const [visto] = (await store.inicio(ANA)).avisos;
  assert.deepEqual([visto.tipo, visto.cliente.id, visto.enlace, visto.detalle], ["anuncios.anuncio.detectado", B,
    `/anuncios/?cliente=${B}&anuncio=${ad}`, { con_encargo: true }]);
  // A limit of groups, with hay_mas.
  for (let i = 0; i < MAX_GRUPOS + 2; i++) assert.equal(await efecto(await entregar(url, sobre({ cliente: B }))), "guardado");
  await put([{ kind: "persona", user_id: BEA, app: "anuncios", action: "leer", clients: [P2] }]);
  assert.equal((await db.query("SELECT count(*)::int AS n FROM eventos_avisos WHERE mostrar")).at(0).n, 16);
  const bea = await store.inicio(BEA);
  assert.deepEqual([bea.avisos.length, bea.hay_mas, bea.avisos.map(a => a.tipo).sort()],
    [2, false, ["anuncios.anuncio.detectado", "crm.resultados.actualizados"]], "agrupa por cliente y tipo");
  assert.equal(bea.avisos.find(a => a.tipo === "crm.resultados.actualizados").cuantos, 11);
});

// From end to end over HTTP, with the whole server of the BFF: a synthetic Eventos delivers through the internal
// listener and each person asks for their Inicio with their session. Off, neither the route nor Inicio nor the
// capability exist.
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

test("BFF off: the route to receive and that of Inicio give 404, the session offers no notices and nothing is written", async t => {
  const { origin, as, A, db } = await bff(t, null);
  assert.equal((await entregar(origin + RECIBIR, sobre({ cliente: A }))).status, 404);
  assert.equal((await as(ANA, "/api/inicio/avisos")).status, 404);
  const session = await (await as(ANA, "/auth/session")).json();
  assert.equal(session.capabilities.eventos_avisos, false);
  assert.deepEqual(await db.query("SELECT id FROM eventos_avisos"), []);
});

test("BFF off: its timer prunes what was left from when it was on", async t => {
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

test("BFF on, from end to end: Eventos delivers, Ana sees it in her Inicio and Bea does not", async t => {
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

test("Meta ≠ CRM is only shown with editar on that client, and fails closed if the permissions fail", async t => {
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
