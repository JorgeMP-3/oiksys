// GET /internal/permisos/v1/clientes: the `cl_` of the active clients that a person
// may read or edit in an app, reduced with the permissions bridge and the register in the same snapshot.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import { PermissionsStore, createPermissionsService, parseServices, tokenHash } from "../src/permissions.mjs";
import { ClientRegistry, allowedClients } from "../src/clients.mjs";
import { RoleStore } from "../src/roles.mjs";
import { testDb } from "../test-support/pg.mjs";
import { wholeList } from "../test-support/whole-list.mjs";

const matrix = JSON.parse(await readFile(new URL("../content/roles.json", import.meta.url), "utf8"));
const OWNER = "00000000-0000-4000-8000-000000000001", PAID = "00000000-0000-4000-8000-000000000002",
  GUEST = "00000000-0000-4000-8000-000000000004", DEACTIVATED = "00000000-0000-4000-8000-000000000006",
  NO_PERSON = "00000000-0000-4000-8000-0000000000ff";
const owner = { id: OWNER, is_owner: true, role: "admin", can_manage_roles: true };
// A went from P1 to P2; B is P3; UNLINKED has no project; ARCH (P5) is archived; ORPHAN is nobody's.
const P1 = "11111111-1111-4111-8111-111111111111", P2 = "22222222-2222-4222-8222-222222222222",
  P3 = "33333333-3333-4333-8333-333333333333", ORPHAN = "44444444-4444-4444-8444-444444444444",
  P5 = "55555555-5555-4555-8555-555555555555";
const NO_CLIENT = "cl_00000000000000000000000000";
const tokens = { anuncios: "anuncios-" + "a".repeat(40), crm: "crm-" + "c".repeat(40), tableros: "tableros-" + "t".repeat(40) };

async function setup(t, { proxy = true } = {}) {
  const db = await testDb(t), roles = new RoleStore(db, matrix, [OWNER]);
  for (const [id, name, is_guest] of [[OWNER, "Propietaria", false], [PAID, "Paid", false], [GUEST, "Cliente", true], [DEACTIVATED, "Baja", false]])
    await roles.seen({ id, display_name: name, is_guest });
  for (const id of [PAID, DEACTIVATED]) await db.run("INSERT INTO role_assignments VALUES ($1, 'paid', $2, 0)", [id, OWNER]);
  await wholeList(db, { roles: ["paid"] });
  const store = new PermissionsStore(db, matrix, roles, () => 1000);
  const as = tx => roles.effective({ id: OWNER, is_guest: false }, tx).then(me => me.can_manage_roles ? me : null);
  const put = async changes => {
    const { version } = (await store.read(owner)).body;
    assert.equal((await store.update(owner, { version, changes }, as)).status, 200);
  };
  const registry = new ClientRegistry(db, () => 1), yes = async () => true;
  const A = await registry.create(OWNER, { name: "Óptica Nortelia", plane_project_id: P1 }, yes);
  await registry.update(OWNER, A.id, { version: A.version, plane_project_id: P2 }, yes);
  const B = await registry.create(OWNER, { name: "Hotel del Sur", plane_project_id: P3 }, yes);
  const UNLINKED = await registry.create(OWNER, { name: "Solo CRM" }, yes);
  const ARCH = await registry.create(OWNER, { name: "Ya no", plane_project_id: P5 }, yes);
  await registry.update(OWNER, ARCH.id, { version: ARCH.version, state: "archived" }, yes);

  const services = parseServices(JSON.stringify({ anuncios: { token_sha256: tokenHash(tokens.anuncios), apps: ["anuncios"] },
    crm: { token_sha256: tokenHash(tokens.crm), apps: ["crm"] }, tableros: { token_sha256: tokenHash(tokens.tableros), apps: ["tableros"] } }));
  const handler = createPermissionsService({ store, services, isProxy: async (req, purpose) => purpose === "proxy" && proxy });
  const server = createServer(async (req, res) => { if (!await handler(req, res)) res.writeHead(418).end(); });
  server.listen(0, "127.0.0.1"); await once(server, "listening"); t.after(() => new Promise(r => server.close(r)));
  const get = (query, token = tokens.anuncios, headers = {}) => fetch(`http://127.0.0.1:${server.address().port}/internal/permisos/v1/clientes?` +
    new URLSearchParams(query), { headers: { ...(token ? { authorization: "Bearer " + token } : {}), ...headers } });
  const readable = (person = PAID, app = "anuncios", token) => get({ persona: person, app, accion: "leer" }, token);
  return { db, roles, as, store, put, registry, get, readable, A: A.id, B: B.id, SIN: UNLINKED.id, ARCH: ARCH.id, ARCH_VERSION: ARCH.version + 1 };
}
const sorted = list => [...list].sort();

test("an ordinary application cannot list active IDs without a person", async t => {
  const { get } = await setup(t);
  const query = { app: "anuncios", con: "activos" };
  assert.equal((await get(query)).status, 403);
  assert.equal((await get(query, "")).status, 401);
  assert.equal((await get({ ...query, persona: PAID })).status, 400);
});

test("identity clients reuse the granted active scope and compare explicit mappings", async t => {
  const { store, put, A, B } = await setup(t);
  assert.deepEqual((await store.identityClients(PAID, 'anuncios', [], false)).clientes, []);
  await put([{ kind: 'rol', role: 'paid', app: 'anuncios', action: 'leer', clients: [P1, P5] }]);
  const result = await store.identityClients(PAID, 'anuncios', [{ id: P2 }, { id: P3 }, { id: ORPHAN }], true);
  assert.deepEqual(result.clientes, [A]);
  assert.deepEqual(result.counts, { panel: 1, plane: 3, missing_from_plane: 0, missing_from_panel: 2, unresolved: 1 });
  assert.deepEqual((await store.identityClients(GUEST, 'anuncios', [], false)).clientes, []);
  await put([{ kind: 'rol', role: 'paid', app: 'anuncios', action: 'leer', clients: '*' }]);
  assert.ok((await store.identityClients(PAID, 'anuncios', [], false)).clientes.includes(B));
});

test("clients: the reduction, alone, with a list that mixes UUIDs and cl_", () => {
  const reg = [{ id: "cl_a0000000000000000000000000", state: "active", plane_history: [P1, P2] },
    { id: "cl_b0000000000000000000000000", state: "active", plane_history: [P3] },
    { id: "cl_c0000000000000000000000000", state: "active", plane_history: [] },
    { id: "cl_d0000000000000000000000000", state: "archived", plane_history: [P5] }];
  // Stored lists may contain both aliases and unknown values; only active clients are returned.
  assert.deepEqual(allowedClients([P1.toUpperCase(), "cl_c0000000000000000000000000", ORPHAN, NO_CLIENT, P5, "cl_d0000000000000000000000000", "x"], reg),
    { todos: false, clientes: ["cl_a0000000000000000000000000", "cl_c0000000000000000000000000"] }, "neither orphan, nor nonexistent, nor archived");
  assert.deepEqual(allowedClients([P1, P2, "cl_a0000000000000000000000000"], reg), { todos: false, clientes: ["cl_a0000000000000000000000000"] }, "without repeating");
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

test("clients: \"*\" gives all the active ones; a list gives its active clients, without orphans or archived ones", async t => {
  const { put, readable, get, A, B, SIN: UNLINKED } = await setup(t);
  const bodyOf = async response => { assert.equal(response.status, 200); return response.json(); };
  const initial = await bodyOf(await readable());
  assert.deepEqual([initial.todos, initial.clientes], [false, []], "from the factory, nothing");

  await put([{ kind: "rol", role: "paid", app: "anuncios", action: "leer", clients: "*" }]);
  const every = await bodyOf(await readable());
  assert.deepEqual(every, { schema_version: "oiksys.permisos.v1", user_id: PAID, app: "anuncios", accion: "leer", todos: true,
    clientes: sorted([A, B, UNLINKED]), registro_version: every.registro_version, permisos_version: every.permisos_version });
  assert.ok(Number.isInteger(every.registro_version) && Number.isInteger(every.permisos_version));
  assert.deepEqual((await bodyOf(await get({ persona: PAID, app: "anuncios", accion: "editar" }))).clientes, [], "reading does not imply editing");

  // P1 is the old project of A; ORPHAN is nobody's; P5 is that of the archived one.
  await put([{ kind: "rol", role: "paid", app: "anuncios", action: "leer", clients: [P1, P3, ORPHAN, P5] }]);
  assert.deepEqual(await bodyOf(await readable()).then(b => [b.todos, b.clientes]), [false, sorted([A, B])]);
  // The exception wins; [] removes.
  await put([{ kind: "persona", user_id: PAID, app: "anuncios", action: "leer", clients: [P2] }]);
  assert.deepEqual((await bodyOf(await readable())).clientes, [A]);
  await put([{ kind: "persona", user_id: PAID, app: "anuncios", action: "leer", clients: [] }]);
  assert.deepEqual((await bodyOf(await readable())).clientes, []);
  // Each service, its app: the CRM asks for crm and tableros for tableros.
  await put([{ kind: "rol", role: "paid", app: "crm", action: "leer", clients: [P3] }, { kind: "rol", role: "paid", app: "tableros", action: "editar", clients: "*" }]);
  assert.deepEqual((await bodyOf(await readable(PAID, "crm", tokens.crm))).clientes, [B]);
  assert.deepEqual(await bodyOf(await get({ persona: PAID, app: "tableros", accion: "editar" }, tokens.tableros)).then(b => [b.todos, b.clientes]), [true, sorted([A, B, UNLINKED])]);
});

test("clients: an unknown, deactivated or guest person gives 200 with no clients", async t => {
  const { db, put, readable } = await setup(t);
  await put([{ kind: "rol", role: "paid", app: "anuncios", action: "leer", clients: "*" }]);
  await db.run("INSERT INTO permisos_persona VALUES ($1, 'anuncios', 'leer', '\"*\"', $1, 0)", [GUEST]);
  await db.run("INSERT INTO oiksys_users VALUES ($1, $2, 'disabled', 0)", ["99999999-9999-4999-8999-999999999999", DEACTIVATED]);
  for (const person of [NO_PERSON, DEACTIVATED, GUEST]) {
    const response = await readable(person);
    assert.equal(response.status, 200, person);
    const body = await response.json();
    assert.deepEqual([body.user_id, body.todos, body.clientes], [person, false, []], person);
  }
  assert.equal((await (await readable(PAID)).json()).todos, true, "the one of the team, yes");
});

test("clients: credential, peer, app of the service and parameters", async t => {
  const { get, readable } = await setup(t);
  assert.equal((await readable(PAID, "crm")).status, 403, "anuncios does not ask about crm");
  assert.deepEqual(await (await readable(PAID, "anuncios", tokens.tableros)).json(), { error: { code: "app_forbidden" } });
  assert.equal((await get({ persona: PAID, app: "anuncios", accion: "leer" }, null)).status, 401, "no Bearer");
  assert.equal((await get({ persona: PAID, app: "anuncios", accion: "leer" }, "x".repeat(40))).status, 401, "a Bearer that is nobody's");
  for (const q of [{ persona: PAID, app: "anuncios" }, { persona: PAID, app: "anuncios", accion: "leer", cliente: P1 },
    { persona: PAID, app: "mcp", accion: "leer" }, { persona: "yo", app: "anuncios", accion: "leer" }, { persona: PAID, app: "correo", accion: "leer" },
    { persona: PAID, app: "anuncios", accion: "mirar" }])
    assert.equal((await get(q)).status, 400, JSON.stringify(q));
  const outside = await setup(t, { proxy: false });
  assert.equal((await outside.readable()).status, 404, "a peer that is not the proxy");
});

test("clients: with the register or the database down, 503 and never a list", async t => {
  const { db, put, readable } = await setup(t);
  await put([{ kind: "rol", role: "paid", app: "anuncios", action: "leer", clients: "*" }]);
  for (const table of ["oiksys_plane_owners", "oiksys_client_registry", "oiksys_clients", "identities", "permisos_cambios"]) {
    await db.run(`ALTER TABLE ${table} RENAME TO fuera`);
    for (const person of [PAID, NO_PERSON]) {
      const down = await readable(person);
      assert.equal(down.status, 503, `${table} · ${person}`);
      assert.equal(down.headers.get("cache-control"), "private, no-store");
      assert.deepEqual(await down.json(), { error: { code: "unavailable" } });
    }
    await db.run(`ALTER TABLE fuera RENAME TO ${table}`);
  }
  assert.equal((await readable()).status, 200, "back again");
});

test("clients: ETag and 304; the versions change with the register and with the permissions", async t => {
  const { put, registry, readable, ARCH, ARCH_VERSION } = await setup(t);
  await put([{ kind: "rol", role: "paid", app: "anuncios", action: "leer", clients: [P3] }]);
  const first = await readable();
  assert.equal(first.headers.get("cache-control"), "private, no-cache");
  const etag = first.headers.get("etag"), v1 = await first.json();
  assert.ok(etag);
  const same = await readable(PAID, "anuncios", undefined);
  assert.equal(same.headers.get("etag"), etag, "the same snapshot, the same ETag");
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
  const v3 = await (await readable()).json();
  assert.ok(v3.permisos_version > v2.permisos_version);
  assert.equal(v3.registro_version, v2.registro_version);
  assert.deepEqual(v3.clientes, v1.clientes);
});

// permisos_version follows everything that changes the effective scope, whoever writes it (triggers of migration 15): a
// change of role (paid → studio) or a deactivation changes the list without anybody touching the panel. Two answers
// with the same pair of versions bring the same list.
test("clients: the pair of versions follows the effective scope: role, deactivation, first sign-in and becoming a guest", async t => {
  const { db, roles, as, put, readable, B } = await setup(t);
  const NEWCOMER = "00000000-0000-4000-8000-000000000007", LOGIN = "99999999-9999-4999-8999-999999999999";
  await put([{ kind: "rol", role: "paid", app: "anuncios", action: "leer", clients: [P3] }]);
  const seen = [], read = async (person = PAID) => {
    const body = await (await readable(person)).json();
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
  differ(paid, studio, "change of role");
  assert.equal((await roles.confirm(owner, PAID, "paid", as)).status, 200);
  const back = await read();
  assert.deepEqual(back.clientes, [B]);
  assert.ok(back.permisos_version > studio.permisos_version, "monotonic: going back to the role of before does not repeat a version");

  // A deactivation in the own login, and its way back.
  await db.run("INSERT INTO oiksys_users VALUES ($1, $2, 'active', 0)", [LOGIN, DEACTIVATED]);
  const active = await read(DEACTIVATED);
  assert.deepEqual(active.clientes, [B]);
  await db.run("UPDATE oiksys_users SET status='disabled' WHERE id=$1", [LOGIN]);
  const deactivated = await read(DEACTIVATED);
  assert.deepEqual(deactivated.clientes, []);
  differ(active, deactivated, "deactivation");
  await db.run("UPDATE oiksys_users SET status='active' WHERE id=$1", [LOGIN]);
  differ(deactivated, await read(DEACTIVATED), "back from the deactivation");

  // A first sign-in, and then a guest.
  await db.run("INSERT INTO role_assignments VALUES ($1, 'paid', $2, 0)", [NEWCOMER, OWNER]);
  const before = await read(NEWCOMER);
  assert.deepEqual(before.clientes, [], "without having signed in, nothing");
  await roles.seen({ id: NEWCOMER, display_name: "Nueva", is_guest: false });
  const joined = await read(NEWCOMER);
  assert.deepEqual(joined.clientes, [B]);
  differ(before, joined, "first sign-in");
  await db.run("UPDATE identities SET is_guest=true WHERE user_id=$1", [NEWCOMER]);
  const guest = await read(NEWCOMER);
  assert.deepEqual(guest.clientes, []);
  differ(joined, guest, "becomes a guest");

  // What does not change the scope does not move the version: coming in again, or changing the name.
  const still = await read();
  await roles.seen({ id: PAID, display_name: "Paid (otro nombre)", is_guest: false });
  await roles.confirm(owner, PAID, "paid", as);
  const same = await read();
  assert.deepEqual([same.registro_version, same.permisos_version], [still.registro_version, still.permisos_version]);

  // What is asked for: the same pair of versions, the same snapshot, for any person.
  const snapshots = new Map();
  for (const body of seen) {
    const key = [body.user_id, body.registro_version, body.permisos_version].join(" ");
    if (snapshots.has(key)) assert.deepEqual(body.clientes, snapshots.get(key), key);
    snapshots.set(key, body.clientes);
  }
  assert.ok((await db.query("SELECT count(*)::int AS n FROM permisos_cambios"))[0].n > 0);
  await assert.rejects(db.run("DELETE FROM permisos_cambios"), "it is only added to");
});

test("with con=proyectos, the current project of each client that this person may see, and of no other", async t => {
  const { get, put, store, registry, A, B, SIN, ARCH } = await setup(t), said = (person = PAID) => store.clients(person, "anuncios", "leer", null, true);
  await put([{ kind: "rol", role: "paid", app: "anuncios", action: "leer", clients: "*" }]);
  const body = await said();
  assert.deepEqual([sorted(body.clientes), body.proyectos], [sorted([A, B, SIN]), { [A]: P2, [B]: P3 }], "not the one it had before, nor the one of an archived client");
  await put([{ kind: "rol", role: "paid", app: "anuncios", action: "leer", clients: [P1, ARCH] }]);
  assert.deepEqual((await said()).proyectos, { [A]: P2 });
  assert.deepEqual((await said(GUEST)).proyectos, {});
  await registry.update(OWNER, A, { version: 2, plane_project_id: null }, async () => true);
  assert.deepEqual((await said()).proyectos, {});
  // The answer of today does not change, and nothing else is taken.
  const ask = more => get({ persona: PAID, app: "anuncios", accion: "leer", ...more }), plain = await ask();
  assert.deepEqual([plain.status, "proyectos" in await plain.json()], [200, false]);
  const refused = await ask({ con: "proyectos" });
  assert.deepEqual([refused.status, await refused.json()], [403, { error: { code: "app_forbidden" } }], "it does not go out: what goes out is in tasks-company");
  for (const con of ["", "nombres", "proyectos,nombres"]) assert.equal((await ask({ con })).status, 400);
  const twice = new URLSearchParams([["persona", PAID], ["app", "anuncios"], ["accion", "leer"], ["con", "proyectos"], ["con", "proyectos"]]);
  assert.equal((await get(twice)).status, 400);
});

test("with con=otros, the clients where somebody else of the team can do the same, without saying who, and only to an installed application", async t => {
  const { get, put, store, db, A, B, SIN } = await setup(t), others = (who, action = "editar") => store.others(who, "anuncios", action);
  const mine = (user_id, action, clients) => ({ kind: "persona", user_id, app: "anuncios", action, clients });
  await put([...["leer", "editar"].map(action => ({ kind: "rol", role: "paid", app: "anuncios", action, clients: "*" })), { ...mine(OWNER, "leer", "*"), app: "clientes" }, mine(OWNER, "leer", [A]), mine(OWNER, "editar", [A, B])]);
  // Somebody else of the same area can do it in all of them, until they are not of the team any more.
  assert.deepEqual(await others(PAID), sorted([A, B, SIN]));
  await db.run("INSERT INTO oiksys_users (id, status, created) VALUES ($1, 'disabled', 0)", [DEACTIVATED]);
  assert.deepEqual(await others(PAID), [A], "whoever edits B does not read it");
  // Only of what the one it is asked about reads.
  assert.deepEqual([await others(OWNER), await others(GUEST), await others(NO_PERSON)], [[A], [], []]);
  await put([mine(PAID, "editar", null), { kind: "rol", role: "paid", app: "anuncios", action: "editar", clients: null }]);
  assert.deepEqual([await others(OWNER), await others(PAID)], [[], [A]], "without having it, they are told that somebody else has");
  const refused = await get({ persona: PAID, app: "anuncios", accion: "leer", con: "otros" });
  assert.deepEqual([refused.status, await refused.json()], [403, { error: { code: "app_forbidden" } }]);
});
