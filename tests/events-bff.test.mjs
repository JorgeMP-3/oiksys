// The BFF as a subscriber of Eventos (oiksys.eventos.v1): signature with the shared vectors, idempotence by
// webhook-id, what is late by sequence, the permission checked on reading Inicio and the flag off.
// Eventos is synthetic: it signs and delivers like the dispatcher (the vectors prove that Node and Python sign the
// same).
import { test } from "node:test";
import { setImmediate as tick } from "node:timers/promises";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { generateKeyPairSync, randomBytes, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { EventsStore, createEventsService, sign, verify, parseSecrets, readEnvelope, RECEIVE_PATH, MAX_GROUPS, TYPES, PRUNE_EVERY_MS } from "../src/events.mjs";
import { PermissionsStore } from "../src/permissions.mjs";
import { ClientRegistry } from "../src/clients.mjs";
import { RoleStore } from "../src/roles.mjs";
import { createBffServer } from "../src/server.mjs";
import { createIdentitySigner } from "../src/identity/jwt.mjs";
import { loadEventsConfig } from "../src/config.mjs";
import { INTERNAL_ORIGIN } from "../src/oauth-client.mjs";
import { testDb } from "../test-support/pg.mjs";
import { tempDir } from "../test-support/tmp.mjs";
import { available, migrate, splitStatements } from "../src/db.mjs";
import { wholeList } from "../test-support/whole-list.mjs";

const matrix = JSON.parse(await readFile(new URL("../content/roles.json", import.meta.url), "utf8"));
const vectors = JSON.parse(await readFile(new URL("../modulos/eventos/vectores-firma.json", import.meta.url), "utf8"));
const OWNER = "00000000-0000-4000-8000-000000000001", ANA = "00000000-0000-4000-8000-000000000002",
  BEA = "00000000-0000-4000-8000-000000000003", NOBODY = "00000000-0000-4000-8000-000000000004",
  GUEST = "00000000-0000-4000-8000-000000000005";
const P1 = "11111111-1111-4111-8111-111111111111", P2 = "22222222-2222-4222-8222-222222222222", P3 = "33333333-3333-4333-8333-333333333333";
const SECRET = "whsec_" + Buffer.alloc(32, 7).toString("base64"), OTHER = "whsec_" + Buffer.alloc(32, 9).toString("base64");
const NOW = Date.parse("2026-11-05T12:00:00.000Z"), HOUR = 3600_000;
const CROCKFORD = "0123456789abcdefghjkmnpqrstvwxyz";
const newId = () => "ev_" + [...randomBytes(26)].map(b => CROCKFORD[b & 31]).join("");

// The envelope of crm.resultados.actualizados@1, with the shape delivered by the real CRM.
function envelope({ cliente, hours = 1, source = randomUUID(), ...over } = {}) {
  const change = randomUUID();
  return { schema_version: "oiksys.eventos.v1", id: newId(), tipo: "crm.resultados.actualizados", version_tipo: 1, emisor: "crm",
    origen: "salida", entidad: { tipo: "fuente_crm", id: `crm:${source}`, cliente }, secuencia: null,
    actor: { tipo: "automatizacion", id: "crmnav", via: "servicio" }, ocurrido_en: new Date(NOW - hours * HOUR).toISOString(),
    correlacion: null, datos: { cambio: change, lote: change, origen: "crmnav", desde: "2026-11-03", hasta: "2026-11-04" }, ...over };
}
// Synthetic Eventos: it signs with the secret of the subscription and makes the POST of §7.
function deliver(url, body, { secreto: secret = SECRET, suscripcion = "bff-inicio-crm", ts = Math.floor(NOW / 1000), id = body.id, headers = {} } = {}) {
  const text = typeof body === "string" ? body : JSON.stringify(body);
  return fetch(url, { method: "POST", body: text, headers: { "content-type": "application/json", "webhook-id": id,
    "webhook-timestamp": String(ts), "webhook-signature": sign(secret, id, ts, text), "oiksys-suscripcion": suscripcion,
    "oiksys-evento-tipo": body.tipo ?? "", ...headers } });
}

async function people(t) {
  const db = await testDb(t), roles = new RoleStore(db, matrix, [OWNER]);
  for (const [id, name, is_guest] of [[OWNER, "Propietaria", false], [ANA, "Ana", false], [BEA, "Bea", false], [NOBODY, "Nadie", false], [GUEST, "Cliente", true]])
    await roles.seen({ id, display_name: name, is_guest });
  for (const id of [ANA, BEA, NOBODY]) await db.run("INSERT INTO role_assignments VALUES ($1, 'paid', $2, 0)", [id, OWNER]);
  await wholeList(db, { roles: ["paid"] });
  const permissions = new PermissionsStore(db, matrix, roles, () => NOW);
  const as = tx => roles.effective({ id: OWNER, is_guest: false }, tx).then(me => me.can_manage_roles ? me : null);
  const owner = { id: OWNER, is_owner: true, role: "admin", can_manage_roles: true };
  const put = async changes => {
    const { version } = (await permissions.read(owner)).body;
    assert.equal((await permissions.update(owner, { version, changes }, as)).status, 200);
  };
  const registry = new ClientRegistry(db, () => 1), yes = async () => true;
  const A = (await registry.create(OWNER, { name: "Óptica Nortelia", plane_project_id: P1 }, yes)).id;
  const B = (await registry.create(OWNER, { name: "Hotel del Sur", plane_project_id: P2 }, yes)).id;
  const archived = await registry.create(OWNER, { name: "Ya no", plane_project_id: P3 }, yes);
  await registry.update(OWNER, archived.id, { version: archived.version, state: "archived" }, yes);
  // Ana has the CRM of A; Bea, that of B; Nadie, nothing. All three are of Paid and see Inicio.
  await put([{ kind: "persona", user_id: ANA, app: "crm", action: "leer", clients: [P1, P3] },
    { kind: "persona", user_id: BEA, app: "crm", action: "leer", clients: [P2] }]);
  return { db, roles, permissions, put, A, B, ARCH: archived.id };
}

async function receiver(t, { events = { secrets: new Map([["bff-inicio-crm", [SECRET]], ["bff-inicio-anuncios", [OTHER, SECRET]]]) }, proxy = true } = {}) {
  const base = await people(t), store = new EventsStore(base.db, base.permissions, () => NOW);
  const handler = createEventsService({ store, events, isProxy: async (req, purpose) => purpose === "proxy" && proxy, now: () => NOW });
  const server = createServer(async (req, res) => { if (!await handler(req, res)) res.writeHead(418).end(); });
  server.listen(0, "127.0.0.1"); await once(server, "listening"); t.after(() => new Promise(r => server.close(r)));
  const url = `http://127.0.0.1:${server.address().port}${RECEIVE_PATH}`;
  const rows = async () => base.db.query("SELECT id, mostrar FROM eventos_avisos ORDER BY recibido_en, id");
  return { ...base, store, url, rows };
}
const effect = async response => { assert.equal(response.status, 200, await response.clone().text()); return (await response.json()).efecto; };

test("signature: the vectors shared with Python verify in the BFF, and nothing else", () => {
  assert.equal(vectors.schema, "oiksys.eventos.vectores-firma.v1");
  for (const vector of vectors.casos) {
    const body = Buffer.from(vector.cuerpo, "utf8"), headers = { id: vector.id, timestamp: String(vector.timestamp), firma: vector.firma };
    assert.equal(vector.secretos.map(s => sign(s, vector.id, vector.timestamp, body)).join(" "), vector.firma, vector.nota);
    assert.ok(verify(vector.secretos, headers, body, vector.timestamp * 1000), vector.nota);
    // Rotation: it is enough that one of the secrets known by the BFF matches one of the entries.
    for (const s of vector.secretos) assert.ok(verify([s], headers, body, vector.timestamp * 1000), vector.nota);
    assert.ok(!verify(vector.secretos, headers, Buffer.concat([body, Buffer.from(" ")]), vector.timestamp * 1000), "a changed body");
    assert.ok(!verify(vector.secretos, { ...headers, id: vector.id + "x" }, body, vector.timestamp * 1000), "another id");
    assert.ok(!verify(vector.secretos, { ...headers, timestamp: String(vector.timestamp + 1) }, body, vector.timestamp * 1000), "another timestamp");
    assert.ok(!verify([OTHER], headers, body, vector.timestamp * 1000), "another secret");
    assert.ok(verify(vector.secretos, headers, body, (vector.timestamp + 300) * 1000), "exactly 5 min is still valid");
    assert.ok(!verify(vector.secretos, headers, body, (vector.timestamp + 301) * 1000), "more than 5 min");
    assert.ok(!verify(vector.secretos, headers, body, (vector.timestamp - 301) * 1000), "from the future");
    assert.ok(!verify(vector.secretos, { ...headers, firma: vector.firma.replaceAll("v1,", "v2,") }, body, vector.timestamp * 1000), "another version");
  }
});

test("secrets: the shape of Eventos, with one or two whsec_ of 32 bytes per subscription", () => {
  const ok = parseSecrets(JSON.stringify({ schema: "oiksys.eventos.secretos.v1", suscripciones: { "bff-inicio-crm": [SECRET, OTHER] } }));
  assert.deepEqual([...ok], [["bff-inicio-crm", [SECRET, OTHER]]]);
  const short = "whsec_" + Buffer.alloc(24).toString("base64");
  for (const bad of [{ schema: "x", suscripciones: { "bff-inicio-crm": [SECRET] } }, { schema: "oiksys.eventos.secretos.v1", suscripciones: {} },
    { schema: "oiksys.eventos.secretos.v1", suscripciones: { "bff-inicio-crm": [short] } },
    { schema: "oiksys.eventos.secretos.v1", suscripciones: { "bff-inicio-crm": [SECRET, OTHER, SECRET] } },
    { schema: "oiksys.eventos.secretos.v1", suscripciones: { "BFF": [SECRET] } },
    { schema: "oiksys.eventos.secretos.v1", suscripciones: { "bff-inicio-crm": [SECRET] }, extra: 1 }])
    assert.throws(() => parseSecrets(JSON.stringify(bad)));
});

test("flag: off (by default), no file is read; on, it requires an identity and its private file", async () => {
  assert.equal(await loadEventsConfig({}, null), null);
  assert.equal(await loadEventsConfig({ OIKSYS_BFF_EVENTOS: "0", OIKSYS_BFF_EVENTOS_SECRETOS_FILE: "/no/existe" }, null), null);
  await assert.rejects(loadEventsConfig({ OIKSYS_BFF_EVENTOS: "si" }, {}));
  await assert.rejects(loadEventsConfig({ OIKSYS_BFF_EVENTOS: "1" }, null), /identity of the modules/);
  await assert.rejects(loadEventsConfig({ OIKSYS_BFF_EVENTOS: "1" }, {}));
});

test("receive: off or outside the internal listener, 404 and nothing is written", async t => {
  const off = await receiver(t, { events: null });
  const response = await deliver(off.url, envelope({ cliente: off.A }));
  assert.deepEqual([response.status, await response.json()], [404, { error: { code: "not_found" } }]);
  assert.deepEqual(await off.rows(), []);
  const outside = await receiver(t, { proxy: false });
  assert.equal((await deliver(outside.url, envelope({ cliente: outside.A }))).status, 404);
  assert.deepEqual(await outside.rows(), []);
});

test("receive: the signature of the subscription, the envelope and its size", async t => {
  const { url, rows, A } = await receiver(t);
  const ev = envelope({ cliente: A });
  for (const [over, code] of [[{ secreto: OTHER }, 401], [{ suscripcion: "otra" }, 401], [{ ts: Math.floor(NOW / 1000) - 600 }, 401],
    [{ headers: { "webhook-signature": "v1,AAAA" } }, 401], [{ headers: { "content-type": "text/plain" } }, 400]]) {
    const response = await deliver(url, ev, over);
    assert.equal(response.status, code, JSON.stringify(over));
  }
  // The signature is valid, but the id of the envelope is not that of the header.
  assert.equal((await deliver(url, ev, { id: newId() })).status, 400);
  assert.equal((await deliver(url, { ...ev, schema_version: "oiksys.eventos.v2" })).status, 400);
  assert.equal((await deliver(url, { ...ev, entidad: { ...ev.entidad, cliente: "cl_mal" } })).status, 400);
  assert.equal((await deliver(url, "{no es json", { id: ev.id })).status, 400);
  const large = { ...ev, datos: { ...ev.datos, relleno: "x".repeat(17 * 1024) } };
  assert.equal((await deliver(url, large)).status, 413);
  assert.equal((await fetch(url)).status, 405);
  assert.deepEqual(await rows(), []);
  // Both secrets of a subscription in rotation are valid.
  assert.equal(await effect(await deliver(url, ev)), "guardado");
  const adEvent = { ...envelope({ cliente: A }), tipo: "anuncios.anuncio.detectado", emisor: "anuncios", secuencia: 1,
    entidad: { tipo: "anuncio", id: `anuncios:${randomUUID()}`, cliente: A }, datos: { creado_en_meta: null, generacion_inventario: 3, con_encargo: false } };
  assert.equal(await effect(await deliver(url, adEvent, { suscripcion: "bff-inicio-anuncios", secreto: OTHER })), "guardado");
  assert.equal((await rows()).length, 2);
});

test("receive: what is repeated by webhook-id and what is late by sequence, 2xx with no effect", async t => {
  const { url, rows, db, A } = await receiver(t);
  const ev = envelope({ cliente: A });
  assert.equal(await effect(await deliver(url, ev)), "guardado");
  // A retry carries the same id and another timestamp: it is recognized and does not duplicate.
  assert.equal(await effect(await deliver(url, ev, { ts: Math.floor(NOW / 1000) + 30 })), "repetido");
  const [a, b] = await Promise.all([deliver(url, { ...ev }), deliver(url, { ...ev })]);
  assert.deepEqual([await effect(a), await effect(b)], ["repetido", "repetido"]);
  assert.deepEqual(await rows(), [{ id: ev.id, mostrar: true }]);
  // With sequence: 2 is valid; 1, arriving later, is late and is not shown; 3, yes.
  const source = randomUUID(), numbered = n => envelope({ cliente: A, source, secuencia: n });
  const [two, one, three] = [numbered(2), numbered(1), numbered(3)];
  assert.equal(await effect(await deliver(url, two)), "guardado");
  assert.equal(await effect(await deliver(url, one)), "atrasado");
  assert.equal(await effect(await deliver(url, one)), "repetido");
  assert.equal(await effect(await deliver(url, three)), "guardado");
  assert.equal(await effect(await deliver(url, { ...numbered(3), id: newId() })), "atrasado", "another one with the same sequence");
  // A type that Inicio does not know how to show and one with no client: 2xx, kept only to recognize a retry.
  const unknown = { ...envelope({ cliente: A }), tipo: "plane.pieza.asignada", emisor: "plane" }, noClient = envelope({ cliente: null });
  assert.equal(await effect(await deliver(url, unknown)), "guardado");
  assert.equal(await effect(await deliver(url, noClient)), "guardado");
  const shown = Object.fromEntries((await rows()).map(f => [f.id, f.mostrar]));
  assert.deepEqual([shown[two.id], shown[one.id], shown[three.id], shown[unknown.id], shown[noClient.id]], [true, false, true, false, false]);
  // No names, addresses or the body: only the thin notice.
  const [row] = await db.query("SELECT * FROM eventos_avisos WHERE id=$1", [ev.id]);
  assert.deepEqual(JSON.parse(row.ref), { tipo: "fuente_crm", id: ev.entidad.id, cliente: A });
  assert.deepEqual(JSON.parse(row.detalle), { origen: "crmnav", desde: "2026-11-03", hasta: "2026-11-04" });
  assert.equal(row.suscripcion, "bff-inicio-crm");
  assert.doesNotMatch(JSON.stringify(row), /cambio|crmnav","via|automatizacion/);
});

test("receive: retention of 30 days, deleted by the reception itself", async t => {
  const base = await people(t);
  let now = NOW;
  const store = new EventsStore(base.db, base.permissions, () => now);
  const old = readEnvelope(envelope({ cliente: base.A }), null) ?? null;
  assert.equal(old, null, "without a webhook-id that matches, it is not valid");
  const ev = envelope({ cliente: base.A });
  assert.equal(await store.receive(readEnvelope(ev, ev.id), "bff-inicio-crm"), "guardado");
  now += 30 * 24 * HOUR + 1;
  const other = envelope({ cliente: base.A });
  assert.equal(await store.receive(readEnvelope(other, other.id), "bff-inicio-crm"), "guardado");
  assert.deepEqual((await base.db.query("SELECT id FROM eventos_avisos")).map(r => r.id), [other.id]);
});

// The BFF ties each type to its subscription and does not depend only on Eventos sharing out.
test("receive: a type that arrives through a subscription that is not its own is accepted, not shown, and leaves nothing late", async t => {
  const { url, store, put, rows, A } = await receiver(t);
  await put([{ kind: "persona", user_id: ANA, app: "anuncios", action: "leer", clients: "*" }]);
  const ad = `anuncios:${randomUUID()}`, adEvent = n => ({ ...envelope({ cliente: A }), tipo: "anuncios.anuncio.detectado", emisor: "anuncios",
    secuencia: n, entidad: { tipo: "anuncio", id: ad, cliente: A }, datos: { creado_en_meta: null, generacion_inventario: 3, con_encargo: false } });
  // Signed with the secret of bff-inicio-crm: 2xx (Eventos does not retry) and kept without showing.
  const misplaced = adEvent(9);
  assert.equal(await effect(await deliver(url, misplaced, { suscripcion: "bff-inicio-crm" })), "guardado");
  assert.deepEqual(await rows(), [{ id: misplaced.id, mostrar: false }]);
  assert.deepEqual((await store.home(ANA)).avisos, [], "Ana reads Anuncios and does not see it");
  // Its sequence does not count for the right subscription: 1, through bff-inicio-anuncios, is still new.
  const right = adEvent(1);
  assert.equal(await effect(await deliver(url, right, { suscripcion: "bff-inicio-anuncios" })), "guardado");
  assert.deepEqual((await store.home(ANA)).avisos.map(a => [a.tipo, a.cuantos]), [["anuncios.anuncio.detectado", 1]]);
  // The other way round neither: that of the CRM through that of Anuncios.
  const crm = envelope({ cliente: A });
  assert.equal(await effect(await deliver(url, crm, { suscripcion: "bff-inicio-anuncios" })), "guardado");
  assert.equal((await rows()).find(f => f.id === crm.id).mostrar, false);
});

test("receive: the same event through another subscription does not prevent the right delivery", async t => {
  const { url, store, db, A } = await receiver(t);
  const ev = envelope({ cliente: A });
  assert.equal(await effect(await deliver(url, ev, { suscripcion: "bff-inicio-anuncios", secreto: OTHER })), "guardado");
  assert.equal(await effect(await deliver(url, ev)), "guardado");
  assert.equal(await effect(await deliver(url, ev)), "repetido");
  assert.deepEqual((await store.home(ANA)).avisos.map(a => [a.tipo, a.cuantos]), [[ev.tipo, 1]]);
  // Even if old data marks two deliveries as visible, Inicio counts the event only once.
  await db.run("UPDATE eventos_avisos SET mostrar=true WHERE id=$1", [ev.id]);
  assert.equal((await store.home(ANA)).avisos[0].cuantos, 1);
});

test("migration 17: keeps existing deliveries and admits the same event through another subscription", async t => {
  const db = await testDb(t, { empty: true });
  await db.query("CREATE TABLE schema_migrations (version integer PRIMARY KEY, name text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())");
  for (const { version, name } of (await available()).filter(m => m.version <= 16)) {
    const earlier = await readFile(new URL(`../src/migrations/${name}`, import.meta.url), "utf8");
    for (const statement of splitStatements(earlier)) await db.query(statement);
    await db.run("INSERT INTO schema_migrations(version, name) VALUES ($1, $2)", [version, name]);
  }
  const ev = envelope({ cliente: null });
  const insert = `INSERT INTO eventos_avisos (id, suscripcion, tipo, version_tipo, cliente, ref, entidad_id, secuencia,
    detalle, mostrar, ocurrido_en, recibido_en) VALUES ($1, $2, $3, 1, NULL, '{}', $4, NULL, '{}', false, $5, $5)`;
  await db.run(insert, [ev.id, "bff-inicio-anuncios", ev.tipo, ev.entidad.id, NOW]);
  assert.deepEqual(await migrate(db), [17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40, 41, 42, 43, 44, 45, 46, 47, 48, 49, 50, 51, 52, 53, 54, 55, 56, 57, 58, 59]);
  await db.run(insert, [ev.id, "bff-inicio-crm", ev.tipo, ev.entidad.id, NOW]);
  await assert.rejects(db.run(insert, [ev.id, "bff-inicio-crm", ev.tipo, ev.entidad.id, NOW]));
  assert.deepEqual((await db.query("SELECT suscripcion FROM eventos_avisos WHERE id=$1 ORDER BY suscripcion", [ev.id]))
    .map(row => row.suscripcion), ["bff-inicio-anuncios", "bff-inicio-crm"]);
});

function checkSubscriptions(toml) {
  const ofBff = new Map();
  for (const block of toml.split("[[suscripcion]]").slice(1)) {
    const field = name => block.match(new RegExp(`^${name} = (.+)$`, "m"))?.[1];
    if (JSON.parse(field("suscriptor")) === "bff") ofBff.set(JSON.parse(field("id")), JSON.parse(field("tipos")));
  }
  const types = [...ofBff.values()].flat();
  assert.equal(new Set(types).size, types.length, "a type cannot be in two subscriptions of the BFF");
  assert.deepEqual(Object.fromEntries(Object.entries(TYPES).map(([type, t]) => [type, t.suscripcion])),
    Object.fromEntries([...ofBff].flatMap(([id, types]) => types.map(type => [type, id]))));
}

test("TYPES: each type of Inicio, with the subscription of the BFF that brings it in suscripciones.toml", async () => {
  const toml = await readFile(new URL("../modulos/eventos/suscripciones.toml", import.meta.url), "utf8");
  checkSubscriptions(toml);
  const duplicated = toml.replace('tipos = ["crm.resultados.actualizados@1"]',
    'tipos = ["crm.resultados.actualizados@1", "anuncios.anuncio.detectado@1"]');
  assert.notEqual(duplicated, toml);
  assert.throws(() => checkSubscriptions(duplicated));
});

// The retention does not depend on something arriving, nor on the flag.
test("prune: deletes what is older than 30 days, once an hour at most", async t => {
  const base = await people(t);
  let now = NOW;
  const store = new EventsStore(base.db, base.permissions, () => now);
  const old = envelope({ cliente: base.A }), fresh = envelope({ cliente: base.A });
  assert.equal(await store.receive(readEnvelope(old, old.id), "bff-inicio-crm"), "guardado");
  now += 30 * 24 * HOUR;
  assert.equal(await store.receive(readEnvelope(fresh, fresh.id), "bff-inicio-crm"), "guardado");
  assert.equal(await store.prune(), 0, "exactly 30 days is still kept");
  now += 1;
  assert.equal(await store.prune(), 0, "it already pruned less than an hour ago");
  now += PRUNE_EVERY_MS;
  assert.equal(await store.prune(), 1);
  assert.deepEqual((await base.db.query("SELECT id FROM eventos_avisos")).map(r => r.id), [fresh.id]);
});

test("Inicio: each person sees only the clients they may read, checked on reading and not on receiving", async t => {
  const { url, store, put, A, B, ARCH, db } = await receiver(t);
  for (const ev of [envelope({ cliente: A, hours: 3 }), envelope({ cliente: A, hours: 1 }), envelope({ cliente: B, hours: 2 }),
    envelope({ cliente: ARCH, hours: 1 }), envelope({ cliente: A, hours: 8 * 24 })]) assert.equal(await effect(await deliver(url, ev)), "guardado");
  const ana = await store.home(ANA);
  assert.equal(ana.schema_version, "oiksys.bff.avisos.v1");
  assert.deepEqual(ana.avisos.map(a => [a.cliente.id, a.cliente.nombre, a.cuantos]), [[A, "Óptica Nortelia", 2]],
    "only A, grouped, without the one from 8 days ago or that of the archived client");
  assert.deepEqual(Object.keys(ana.avisos[0]).sort(), ["app", "cliente", "cuantos", "detalle", "enlace", "ref", "tipo", "titulo", "ultimo_en"]);
  assert.equal(ana.avisos[0].ultimo_en, new Date(NOW - HOUR).toISOString());
  assert.deepEqual([ana.avisos[0].app, ana.avisos[0].enlace, ana.avisos[0].ref.cliente], ["crm", "/crm/", A]);
  assert.deepEqual((await store.home(BEA)).avisos.map(a => a.cliente.id), [B], "Bea does not see A");
  for (const nobody of [NOBODY, GUEST, OWNER, "00000000-0000-4000-8000-0000000000ff"]) assert.deepEqual((await store.home(nobody)).avisos, [], nobody);
  // Taking the client from Ana takes it from her Inicio at once, without touching what was received.
  await put([{ kind: "persona", user_id: ANA, app: "crm", action: "leer", clients: [] }]);
  assert.deepEqual((await store.home(ANA)).avisos, []);
  // Reading the CRM does not give the notices of Anuncios: each type, with the app that governs it.
  await put([{ kind: "persona", user_id: ANA, app: "anuncios", action: "leer", clients: "*" }]);
  assert.deepEqual((await store.home(ANA)).avisos, []);
  const ad = randomUUID(), adEvent = { ...envelope({ cliente: B }), tipo: "anuncios.anuncio.detectado", emisor: "anuncios", secuencia: 1,
    entidad: { tipo: "anuncio", id: `anuncios:${ad}`, cliente: B }, datos: { creado_en_meta: null, generacion_inventario: 3, con_encargo: true } };
  assert.equal(await effect(await deliver(url, adEvent, { suscripcion: "bff-inicio-anuncios" })), "guardado");
  const [seen] = (await store.home(ANA)).avisos;
  assert.deepEqual([seen.tipo, seen.cliente.id, seen.enlace, seen.detalle], ["anuncios.anuncio.detectado", B,
    `/anuncios/?cliente=${B}&anuncio=${ad}`, { con_encargo: true }]);
  // A limit of groups, with hay_mas.
  for (let i = 0; i < MAX_GROUPS + 2; i++) assert.equal(await effect(await deliver(url, envelope({ cliente: B }))), "guardado");
  await put([{ kind: "persona", user_id: BEA, app: "anuncios", action: "leer", clients: [P2] }]);
  assert.equal((await db.query("SELECT count(*)::int AS n FROM eventos_avisos WHERE mostrar")).at(0).n, 16);
  const bea = await store.home(BEA);
  assert.deepEqual([bea.avisos.length, bea.hay_mas, bea.avisos.map(a => a.tipo).sort()],
    [2, false, ["anuncios.anuncio.detectado", "crm.resultados.actualizados"]], "grouped by client and type");
  assert.equal(bea.avisos.find(a => a.tipo === "crm.resultados.actualizados").cuantos, 11);
});

// From end to end over HTTP, with the whole server of the BFF: a synthetic Eventos delivers through the internal
// listener and each person asks for their Inicio with their session. Off, neither the route nor Inicio nor the
// capability exist.
async function bff(t, settings) {
  const base = await people(t), keys = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const signer = createIdentitySigner({ privateKey: keys.privateKey, kid: "synthetic" });
  const tokens = new Map();
  const server = createBffServer({ key: randomBytes(32), secret: "synthetic-" + "s".repeat(40), ownerIds: [OWNER], matrix, workspace: "demo",
    dist: await tempDir(t, "eventos-bff-"), identity: { signer, isInternalRequest: async (req, purpose) => purpose === "proxy" }, events: settings }, {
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
    const session = await server.sessionStore.create({ access_token: token, refresh_token: "r", expires_at: NOW + HOUR, scope: "nexo", user: { id } });
    return fetch(origin + path, { headers: { cookie: `__Host-nexo=${session.cookie}` } });
  };
  return { ...base, origin, as };
}

test("BFF off: the route to receive and that of Inicio give 404, the session offers no notices and nothing is written", async t => {
  const { origin, as, A, db } = await bff(t, null);
  assert.equal((await deliver(origin + RECEIVE_PATH, envelope({ cliente: A }))).status, 404);
  assert.equal((await as(ANA, "/api/inicio/avisos")).status, 404);
  const session = await (await as(ANA, "/auth/session")).json();
  assert.equal(session.capabilities.eventos_avisos, false);
  assert.deepEqual(await db.query("SELECT id FROM eventos_avisos"), []);
});

test("BFF off: its timer prunes what was left from when it was on", async t => {
  t.mock.timers.enable({ apis: ["setInterval"] });
  const { db, A } = await bff(t, null);
  const row = (ev, received) => db.run(`INSERT INTO eventos_avisos (id, suscripcion, tipo, version_tipo, cliente, ref, entidad_id, secuencia, detalle,
    mostrar, ocurrido_en, recibido_en) VALUES ($1,'bff-inicio-crm',$2,1,$3,'{}',$4,NULL,'{}',true,$5,$5)`, [ev.id, ev.tipo, A, ev.entidad.id, received]);
  const old = envelope({ cliente: A }), fresh = envelope({ cliente: A });
  await row(old, NOW - 31 * 24 * HOUR); await row(fresh, NOW - HOUR);
  t.mock.timers.tick(30_000);
  for (let i = 0; i < 200 && (await db.query("SELECT id FROM eventos_avisos")).length > 1; i++) await tick();
  assert.deepEqual((await db.query("SELECT id FROM eventos_avisos")).map(r => r.id), [fresh.id]);
});

test("BFF on, from end to end: Eventos delivers, Ana sees it in her Inicio and Bea does not", async t => {
  const { origin, as, A, B } = await bff(t, { secrets: new Map([["bff-inicio-crm", [SECRET]]]) });
  const ev = envelope({ cliente: A });
  assert.deepEqual([(await deliver(origin + RECEIVE_PATH, ev)).status, (await deliver(origin + RECEIVE_PATH, ev)).status], [200, 200]);
  assert.equal((await deliver(origin + RECEIVE_PATH, ev, { secreto: OTHER })).status, 401);
  assert.equal((await (await as(ANA, "/auth/session")).json()).capabilities.eventos_avisos, true);
  const ana = await as(ANA, "/api/inicio/avisos");
  assert.equal(ana.headers.get("cache-control"), "private, no-store");
  assert.deepEqual((await ana.json()).avisos.map(a => [a.cliente.nombre, a.titulo, a.cuantos, a.enlace]),
    [["Óptica Nortelia", "Resultados del CRM actualizados", 1, "/crm/"]]);
  assert.deepEqual((await (await as(BEA, "/api/inicio/avisos")).json()).avisos, []);
  assert.equal((await (await as(GUEST, "/auth/session")).json()).capabilities?.eventos_avisos ?? false, false);
  assert.equal((await as(GUEST, "/api/inicio/avisos")).status, 403);
  assert.equal((await as(ANA, "/api/inicio/avisos?x=1")).status, 400);
  void B;
});

test("Meta ≠ CRM is only shown with editar on that client, and fails closed if the permissions fail", async t => {
  const { A, put, store } = await receiver(t);
  const ev = envelope({ cliente: A, tipo: "anuncios.cliente.hueco_crm_detectado", emisor: "anuncios", secuencia: 739000,
    entidad: { tipo: "cliente", id: A, cliente: A }, datos: { desde: "2026-10-01", hasta: "2026-10-07" } });
  await store.receive(readEnvelope(ev, ev.id), "bff-inicio-anuncios");
  await put([{ kind: "persona", user_id: ANA, app: "anuncios", action: "leer", clients: [P1] }]);
  assert.equal((await store.home(ANA)).avisos.length, 0);
  await put([{ kind: "persona", user_id: ANA, app: "anuncios", action: "editar", clients: [P1] }]);
  assert.equal((await store.home(ANA)).avisos[0].tipo, "anuncios.cliente.hueco_crm_detectado");
  const broken = new EventsStore(store.db, { clients: async () => { throw new Error("unavailable"); } }, () => NOW);
  await assert.rejects(broken.home(ANA));
});

test('no CRM gap events means no edit-permission lookup', async t => {
  const base = await people(t);
  const calls = [];
  const permissions = { clients: async (_person, app, action) => {
    calls.push([app, action]);
    if (action === 'editar') throw new Error('unexpected edit lookup');
    return { clientes: [] };
  } };
  const store = new EventsStore(base.db, permissions, () => NOW);
  assert.deepEqual((await store.home(ANA)).avisos, []);
  assert.ok(calls.length > 0 && calls.every(([, action]) => action === 'leer'));
});
