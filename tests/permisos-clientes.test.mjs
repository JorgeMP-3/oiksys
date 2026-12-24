// GET /internal/permisos/v1/clientes (oiksys-app#662, #663, tableros#36): the `cl_` of the active clients that a person
// may read or edit in an app, reduced with the permissions bridge and the register in the same snapshot.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import { PermisosStore, createPermisosService, parseServices, tokenHash } from "../src/permisos.mjs";
import { ClientRegistry, allowedClients } from "../src/clientes.mjs";
import { RoleStore } from "../src/roles.mjs";
import { testDb } from "../test-support/pg.mjs";

const matrix = JSON.parse(await readFile(new URL("../content/roles.json", import.meta.url), "utf8"));
const OWNER = "00000000-0000-4000-8000-000000000001", PAID = "00000000-0000-4000-8000-000000000002",
  GUEST = "00000000-0000-4000-8000-000000000004", BAJA = "00000000-0000-4000-8000-000000000006",
  NADIE_P = "00000000-0000-4000-8000-0000000000ff";
const owner = { id: OWNER, is_owner: true, role: "admin", can_manage_roles: true };
// A went from P1 to P2; B is P3; SIN has no project; ARCH (P5) is archived; HUERFANO is nobody's.
const P1 = "11111111-1111-4111-8111-111111111111", P2 = "22222222-2222-4222-8222-222222222222",
  P3 = "33333333-3333-4333-8333-333333333333", HUERFANO = "44444444-4444-4444-8444-444444444444",
  P5 = "55555555-5555-4555-8555-555555555555";
const NADIE = "cl_00000000000000000000000000";
const tokens = { anuncios: "anuncios-" + "a".repeat(40), crm: "crm-" + "c".repeat(40), tableros: "tableros-" + "t".repeat(40) };

async function setup(t, { proxy = true } = {}) {
  const db = await testDb(t), roles = new RoleStore(db, matrix, [OWNER]);
  for (const [id, name, is_guest] of [[OWNER, "Propietaria", false], [PAID, "Paid", false], [GUEST, "Cliente", true], [BAJA, "Baja", false]])
    await roles.seen({ id, display_name: name, is_guest });
  for (const id of [PAID, BAJA]) await db.run("INSERT INTO role_assignments VALUES ($1, 'paid', $2, 0)", [id, OWNER]);
  const store = new PermisosStore(db, matrix, roles, () => 1000);
  const as = tx => roles.effective({ id: OWNER, is_guest: false }, tx).then(me => me.can_manage_roles ? me : null);
  const put = async changes => {
    const { version } = (await store.read(owner)).body;
    assert.equal((await store.update(owner, { version, changes }, as)).status, 200);
  };
  const registry = new ClientRegistry(db, () => 1), yes = async () => true;
  const A = await registry.create(OWNER, { name: "Concesionario Norte", plane_project_id: P1 }, yes);
  await registry.update(OWNER, A.id, { version: A.version, plane_project_id: P2 }, yes);
  const B = await registry.create(OWNER, { name: "Talleres del Sur", plane_project_id: P3 }, yes);
  const SIN = await registry.create(OWNER, { name: "Solo CRM" }, yes);
  const ARCH = await registry.create(OWNER, { name: "Ya no", plane_project_id: P5 }, yes);
  await registry.update(OWNER, ARCH.id, { version: ARCH.version, state: "archived" }, yes);

  const services = parseServices(JSON.stringify({ anuncios: { token_sha256: tokenHash(tokens.anuncios), apps: ["anuncios"] },
    crm: { token_sha256: tokenHash(tokens.crm), apps: ["crm"] }, tableros: { token_sha256: tokenHash(tokens.tableros), apps: ["tableros"] } }));
  const handler = createPermisosService({ store, services, isProxy: async (req, purpose) => purpose === "proxy" && proxy });
  const server = createServer(async (req, res) => { if (!await handler(req, res)) res.writeHead(418).end(); });
  server.listen(0, "127.0.0.1"); await once(server, "listening"); t.after(() => new Promise(r => server.close(r)));
  const get = (query, token = tokens.anuncios, headers = {}) => fetch(`http://127.0.0.1:${server.address().port}/internal/permisos/v1/clientes?` +
    new URLSearchParams(query), { headers: { ...(token ? { authorization: "Bearer " + token } : {}), ...headers } });
  const leer = (persona = PAID, app = "anuncios", token) => get({ persona, app, accion: "leer" }, token);
  return { db, roles, as, store, put, registry, get, leer, A: A.id, B: B.id, SIN: SIN.id, ARCH: ARCH.id, ARCH_VERSION: ARCH.version + 1 };
}
const sorted = list => [...list].sort();

test("identity clients reuse the granted active scope and compare explicit mappings", async t => {
  const { store, put, A, B } = await setup(t);
  assert.deepEqual((await store.identityClients(PAID, 'anuncios', [], false)).clientes, []);
  await put([{ kind: 'rol', role: 'paid', app: 'anuncios', action: 'leer', clients: [P1, P5] }]);
  const result = await store.identityClients(PAID, 'anuncios', [{ id: P2 }, { id: P3 }, { id: HUERFANO }], true);
  assert.deepEqual(result.clientes, [A]);
  assert.deepEqual(result.counts, { panel: 1, plane: 3, missing_from_plane: 0, missing_from_panel: 2, unresolved: 1 });
  assert.deepEqual((await store.identityClients(GUEST, 'anuncios', [], false)).clientes, []);
  await put([{ kind: 'rol', role: 'paid', app: 'anuncios', action: 'leer', clients: '*' }]);
  assert.ok((await store.identityClients(PAID, 'anuncios', [], false)).clientes.includes(B));
});

test("clientes: la reducción, sola, con una lista que mezcla UUID y cl_", () => {
  const reg = [{ id: "cl_a0000000000000000000000000", state: "active", plane_history: [P1, P2] },
    { id: "cl_b0000000000000000000000000", state: "active", plane_history: [P3] },
    { id: "cl_c0000000000000000000000000", state: "active", plane_history: [] },
    { id: "cl_d0000000000000000000000000", state: "archived", plane_history: [P5] }];
  // Stored lists may contain both aliases and unknown values; only active clients are returned.
  assert.deepEqual(allowedClients([P1.toUpperCase(), "cl_c0000000000000000000000000", HUERFANO, NADIE, P5, "cl_d0000000000000000000000000", "x"], reg),
    { todos: false, clientes: ["cl_a0000000000000000000000000", "cl_c0000000000000000000000000"] }, "ni huérfano, ni inexistente, ni archivado");
  assert.deepEqual(allowedClients([P1, P2, "cl_a0000000000000000000000000"], reg), { todos: false, clientes: ["cl_a0000000000000000000000000"] }, "sin repetir");
  assert.deepEqual(allowedClients("*", reg), { todos: true, clientes: ["cl_a0000000000000000000000000", "cl_b0000000000000000000000000", "cl_c0000000000000000000000000"] });
  for (const nothing of [undefined, [], null, "x"]) assert.deepEqual(allowedClients(nothing, reg), { todos: false, clientes: [] });
});

test('archived clients retain check compatibility but are omitted from client lists', async t => {
  const { store, put, ARCH } = await setup(t);
  for (const grant of [P5, ARCH]) {
    await put([{ kind: 'rol', role: 'paid', app: 'anuncios', action: 'leer', clients: [grant] }]);
    assert.equal((await store.check(PAID, 'anuncios', 'leer', ARCH)).permitido, true);
    assert.equal((await store.check(PAID, 'anuncios', 'leer', P5)).permitido, true);
    assert.deepEqual((await store.clients(PAID, 'anuncios', 'leer')).clientes, []);
  }
});

test("clientes: \"*\" da todos los activos; una lista da sus clientes activos, sin huérfanos ni archivados", async t => {
  const { put, leer, get, A, B, SIN } = await setup(t);
  const de = async response => { assert.equal(response.status, 200); return response.json(); };
  const fabrica = await de(await leer());
  assert.deepEqual([fabrica.todos, fabrica.clientes], [false, []], "de fábrica, nada");

  await put([{ kind: "rol", role: "paid", app: "anuncios", action: "leer", clients: "*" }]);
  const todos = await de(await leer());
  assert.deepEqual(todos, { schema_version: "oiksys.permisos.v1", user_id: PAID, app: "anuncios", accion: "leer", todos: true,
    clientes: sorted([A, B, SIN]), registro_version: todos.registro_version, permisos_version: todos.permisos_version });
  assert.ok(Number.isInteger(todos.registro_version) && Number.isInteger(todos.permisos_version));
  assert.deepEqual((await de(await get({ persona: PAID, app: "anuncios", accion: "editar" }))).clientes, [], "leer no implica editar");

  // P1 is the old project of A; HUERFANO is nobody's; P5 is that of the archived one.
  await put([{ kind: "rol", role: "paid", app: "anuncios", action: "leer", clients: [P1, P3, HUERFANO, P5] }]);
  assert.deepEqual(await de(await leer()).then(b => [b.todos, b.clientes]), [false, sorted([A, B])]);
  // The exception wins; [] removes.
  await put([{ kind: "persona", user_id: PAID, app: "anuncios", action: "leer", clients: [P2] }]);
  assert.deepEqual((await de(await leer())).clientes, [A]);
  await put([{ kind: "persona", user_id: PAID, app: "anuncios", action: "leer", clients: [] }]);
  assert.deepEqual((await de(await leer())).clientes, []);
  // Each service, its app: the CRM asks for crm and tableros for tableros.
  await put([{ kind: "rol", role: "paid", app: "crm", action: "leer", clients: [P3] }, { kind: "rol", role: "paid", app: "tableros", action: "editar", clients: "*" }]);
  assert.deepEqual((await de(await leer(PAID, "crm", tokens.crm))).clientes, [B]);
  assert.deepEqual(await de(await get({ persona: PAID, app: "tableros", accion: "editar" }, tokens.tableros)).then(b => [b.todos, b.clientes]), [true, sorted([A, B, SIN])]);
});

test("clientes: persona desconocida, de baja o invitada da 200 sin clientes", async t => {
  const { db, put, leer } = await setup(t);
  await put([{ kind: "rol", role: "paid", app: "anuncios", action: "leer", clients: "*" }]);
  await db.run("INSERT INTO permisos_persona VALUES ($1, 'anuncios', 'leer', '\"*\"', $1, 0)", [GUEST]);
  await db.run("INSERT INTO oiksys_users VALUES ($1, $2, 'disabled', 0)", ["99999999-9999-4999-8999-999999999999", BAJA]);
  for (const persona of [NADIE_P, BAJA, GUEST]) {
    const response = await leer(persona);
    assert.equal(response.status, 200, persona);
    const body = await response.json();
    assert.deepEqual([body.user_id, body.todos, body.clientes], [persona, false, []], persona);
  }
  assert.equal((await (await leer(PAID)).json()).todos, true, "la de equipo sí");
});

test("clientes: credencial, peer, app del servicio y parámetros", async t => {
  const { get, leer } = await setup(t);
  assert.equal((await leer(PAID, "crm")).status, 403, "anuncios no pregunta por crm");
  assert.deepEqual(await (await leer(PAID, "anuncios", tokens.tableros)).json(), { error: { code: "app_forbidden" } });
  assert.equal((await get({ persona: PAID, app: "anuncios", accion: "leer" }, null)).status, 401, "sin Bearer");
  assert.equal((await get({ persona: PAID, app: "anuncios", accion: "leer" }, "x".repeat(40))).status, 401, "Bearer que no es de nadie");
  for (const q of [{ persona: PAID, app: "anuncios" }, { persona: PAID, app: "anuncios", accion: "leer", cliente: P1 },
    { persona: PAID, app: "mcp", accion: "leer" }, { persona: "yo", app: "anuncios", accion: "leer" }, { persona: PAID, app: "correo", accion: "leer" },
    { persona: PAID, app: "anuncios", accion: "mirar" }])
    assert.equal((await get(q)).status, 400, JSON.stringify(q));
  const fuera = await setup(t, { proxy: false });
  assert.equal((await fuera.leer()).status, 404, "peer que no es el proxy");
});

test("clientes: con el registro o la base caídos, 503 y nunca una lista", async t => {
  const { db, put, leer } = await setup(t);
  await put([{ kind: "rol", role: "paid", app: "anuncios", action: "leer", clients: "*" }]);
  for (const table of ["oiksys_plane_owners", "oiksys_client_registry", "oiksys_clients", "identities", "permisos_cambios"]) {
    await db.run(`ALTER TABLE ${table} RENAME TO fuera`);
    for (const persona of [PAID, NADIE_P]) {
      const down = await leer(persona);
      assert.equal(down.status, 503, `${table} · ${persona}`);
      assert.equal(down.headers.get("cache-control"), "private, no-store");
      assert.deepEqual(await down.json(), { error: { code: "unavailable" } });
    }
    await db.run(`ALTER TABLE fuera RENAME TO ${table}`);
  }
  assert.equal((await leer()).status, 200, "de vuelta");
});

test("clientes: ETag y 304; las versiones cambian con el registro y con los permisos", async t => {
  const { put, registry, leer, ARCH, ARCH_VERSION } = await setup(t);
  await put([{ kind: "rol", role: "paid", app: "anuncios", action: "leer", clients: [P3] }]);
  const first = await leer();
  assert.equal(first.headers.get("cache-control"), "private, no-cache");
  const etag = first.headers.get("etag"), v1 = await first.json();
  assert.ok(etag);
  const same = await leer(PAID, "anuncios", undefined);
  assert.equal(same.headers.get("etag"), etag, "misma foto, mismo ETag");
  const cached = await fetch(same.url, { headers: { authorization: "Bearer " + tokens.anuncios, "if-none-match": etag } });
  assert.equal(cached.status, 304);
  assert.equal(await cached.text(), "");

  // The register changes even if the list does not (an archived one is renamed): registro_version goes up and the ETag
  // changes.
  await registry.update(OWNER, ARCH, { version: ARCH_VERSION, name: "Ya no (2)" }, async () => true);
  const r = await fetch(same.url, { headers: { authorization: "Bearer " + tokens.anuncios, "if-none-match": etag } });
  assert.equal(r.status, 200);
  const v2 = await r.json();
  assert.deepEqual(v2.clientes, v1.clientes);
  assert.ok(v2.registro_version > v1.registro_version);
  assert.equal(v2.permisos_version, v1.permisos_version);
  assert.notEqual(r.headers.get("etag"), etag);

  // A permission of another app changes: permisos_version goes up, the register does not.
  await put([{ kind: "rol", role: "paid", app: "crm", action: "leer", clients: "*" }]);
  const v3 = await (await leer()).json();
  assert.ok(v3.permisos_version > v2.permisos_version);
  assert.equal(v3.registro_version, v2.registro_version);
  assert.deepEqual(v3.clientes, v1.clientes);
});

// With the version of the panel, a change of role (paid → studio) or a deactivation changed the list without changing
// the pair of versions (#664). Now permisos_version follows everything that changes the effective scope, whoever writes
// it (triggers of migration 15), and two answers with the same pair bring the same list.
test("clientes: el par de versiones sigue al alcance efectivo: rol, baja, alta e invitada", async t => {
  const { db, roles, as, put, leer, B } = await setup(t);
  const NUEVA = "00000000-0000-4000-8000-000000000007", LOGIN = "99999999-9999-4999-8999-999999999999";
  await put([{ kind: "rol", role: "paid", app: "anuncios", action: "leer", clients: [P3] }]);
  const seen = [], read = async (persona = PAID) => {
    const body = await (await leer(persona)).json();
    seen.push(body);
    return body;
  };
  const differ = (a, b, why) => assert.notDeepEqual([a.registro_version, a.permisos_version], [b.registro_version, b.permisos_version], why);

  // The sequence: role paid → studio with RoleStore.confirm.
  const paid = await read();
  assert.deepEqual(paid.clientes, [B]);
  assert.equal((await roles.confirm(owner, PAID, "studio", as)).status, 200);
  const studio = await read();
  assert.deepEqual(studio.clientes, []);
  differ(paid, studio, "cambio de rol");
  assert.equal((await roles.confirm(owner, PAID, "paid", as)).status, 200);
  const back = await read();
  assert.deepEqual(back.clientes, [B]);
  assert.ok(back.permisos_version > studio.permisos_version, "monótona: volver al rol de antes no repite versión");

  // A deactivation in the own login, and its way back.
  await db.run("INSERT INTO oiksys_users VALUES ($1, $2, 'active', 0)", [LOGIN, BAJA]);
  const activa = await read(BAJA);
  assert.deepEqual(activa.clientes, [B]);
  await db.run("UPDATE oiksys_users SET status='disabled' WHERE id=$1", [LOGIN]);
  const baja = await read(BAJA);
  assert.deepEqual(baja.clientes, []);
  differ(activa, baja, "baja");
  await db.run("UPDATE oiksys_users SET status='active' WHERE id=$1", [LOGIN]);
  differ(baja, await read(BAJA), "vuelta de la baja");

  // Alta (primera entrada) e invitada.
  await db.run("INSERT INTO role_assignments VALUES ($1, 'paid', $2, 0)", [NUEVA, OWNER]);
  const antes = await read(NUEVA);
  assert.deepEqual(antes.clientes, [], "sin entrar, nada");
  await roles.seen({ id: NUEVA, display_name: "Nueva", is_guest: false });
  const alta = await read(NUEVA);
  assert.deepEqual(alta.clientes, [B]);
  differ(antes, alta, "alta");
  await db.run("UPDATE identities SET is_guest=true WHERE user_id=$1", [NUEVA]);
  const invitada = await read(NUEVA);
  assert.deepEqual(invitada.clientes, []);
  differ(alta, invitada, "pasa a invitada");

  // What does not change the scope does not move the version: coming in again, or changing the name.
  const quieta = await read();
  await roles.seen({ id: PAID, display_name: "Paid (otro nombre)", is_guest: false });
  await roles.confirm(owner, PAID, "paid", as);
  const igual = await read();
  assert.deepEqual([igual.registro_version, igual.permisos_version], [quieta.registro_version, quieta.permisos_version]);

  // What is asked for: the same pair of versions, the same snapshot, for any person.
  const fotos = new Map();
  for (const body of seen) {
    const key = [body.user_id, body.registro_version, body.permisos_version].join(" ");
    if (fotos.has(key)) assert.deepEqual(body.clientes, fotos.get(key), key);
    fotos.set(key, body.clientes);
  }
  assert.ok((await db.query("SELECT count(*)::int AS n FROM permisos_cambios"))[0].n > 0);
  await assert.rejects(db.run("DELETE FROM permisos_cambios"), "solo se añade");
});
