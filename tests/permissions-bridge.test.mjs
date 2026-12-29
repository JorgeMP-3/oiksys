// Permissions bridge: «comprobar» accepts a Plane project UUID or a client id `cl_`, and reduces them,
// with the saved list, to the canonical key of the register of clients.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import { PermissionsStore, createPermissionsService, parseServices, tokenHash } from "../src/permissions.mjs";
import { ClientRegistry } from "../src/clients.mjs";
import { RoleStore } from "../src/roles.mjs";
import { testDb } from "../test-support/pg.mjs";
import { wholeList } from "../test-support/whole-list.mjs";

const matrix = JSON.parse(await readFile(new URL("../content/roles.json", import.meta.url), "utf8"));
const OWNER = "00000000-0000-4000-8000-000000000001", PAID = "00000000-0000-4000-8000-000000000002";
const owner = { id: OWNER, is_owner: true, role: "admin", can_manage_roles: true };
// P1 → P2: client A changes project. P3 is B's. UNLINKED has no project. ORPHAN is nobody's.
const P1 = "11111111-1111-4111-8111-111111111111", P2 = "22222222-2222-4222-8222-222222222222",
  P3 = "33333333-3333-4333-8333-333333333333", ORPHAN = "44444444-4444-4444-8444-444444444444";
const NO_CLIENT = "cl_00000000000000000000000000";

async function setup(t) {
  const db = await testDb(t), roles = new RoleStore(db, matrix, [OWNER]);
  for (const [id, name] of [[OWNER, "Propietaria"], [PAID, "Paid"]]) await roles.seen({ id, display_name: name, is_guest: false });
  await db.run("INSERT INTO role_assignments VALUES ($1, 'paid', $2, 0)", [PAID, OWNER]);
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
  return { db, store, put, A: A.id, B: B.id, SIN: UNLINKED.id };
}
const mayRead = (store, client) => store.check(PAID, "anuncios", "leer", client).then(r => r.permitido);

test("bridge: the same client by UUID (also the one from before it changed project) or by cl_", async t => {
  const { store, put, A } = await setup(t);
  assert.equal(await mayRead(store, A), false, "from the factory, nothing");
  await put([{ kind: "rol", role: "paid", app: "anuncios", action: "leer", clients: [P1] }]);
  for (const client of [P1, P2, A, P1.toUpperCase()]) assert.equal(await mayRead(store, client), true, client);
  // The list names the new project: it also opens the old one and the cl_, because they are the same client.
  await put([{ kind: "rol", role: "paid", app: "anuncios", action: "leer", clients: [P2] }]);
  for (const client of [P1, P2, A]) assert.equal(await mayRead(store, client), true, client);
});

test("bridge: a permission on A never opens B, whether asked by UUID or by cl_", async t => {
  const { store, put, A, B } = await setup(t);
  await put([{ kind: "rol", role: "paid", app: "anuncios", action: "leer", clients: [P1] }]);
  for (const client of [P3, B]) assert.equal(await mayRead(store, client), false, client);
  await put([{ kind: "rol", role: "paid", app: "anuncios", action: "leer", clients: [P3] }]);
  for (const client of [P1, P2, A]) assert.equal(await mayRead(store, client), false, client);
  for (const client of [P3, B]) assert.equal(await mayRead(store, client), true, client);
});

test('registry IDs and UUID aliases in stored grants resolve without rewriting or widening', async t => {
  const { db, store, put, A, B, SIN: UNLINKED } = await setup(t);
  const grant = clients => put([{ kind: 'rol', role: 'paid', app: 'anuncios', action: 'leer', clients }]);
  await grant([A, P1, UNLINKED, NO_CLIENT]);
  for (const client of [A, P1, P2, UNLINKED]) assert.equal(await mayRead(store, client), true, client);
  for (const client of [B, P3, NO_CLIENT, ORPHAN]) assert.equal(await mayRead(store, client), false, client);
  assert.deepEqual((await store.clients(PAID, 'anuncios', 'leer')).clientes, [A, UNLINKED].sort());
  const [row] = await db.query("SELECT clients FROM permisos_rol WHERE role='paid' AND app='anuncios' AND action='leer'");
  assert.deepEqual(JSON.parse(row.clients), [A, P1, UNLINKED, NO_CLIENT].sort(), 'both aliases remain stored');
  await grant([NO_CLIENT]);
  assert.deepEqual((await store.clients(PAID, 'anuncios', 'leer')).clientes, []);
  assert.equal(await mayRead(store, NO_CLIENT), false);
  await grant([A]);
  for (const client of [A, P1, P2]) assert.equal(await mayRead(store, client), true, client);
  await grant('*');
  assert.equal(await mayRead(store, UNLINKED), true);
  assert.equal(await mayRead(store, NO_CLIENT), false);
});

test('Ads, CRM and board service checks return the same scope for either stored alias', async t => {
  const { store, put, A, B } = await setup(t);
  for (const app of ['anuncios', 'crm', 'tableros']) {
    for (const stored of [P1, A]) {
      await put([{ kind: 'rol', role: 'paid', app, action: 'leer', clients: [stored] }]);
      for (const requested of [P1, P2, A])
        assert.equal((await store.check(PAID, app, 'leer', requested)).permitido, true, `${app}: ${stored} → ${requested}`);
      assert.equal((await store.check(PAID, app, 'leer', B)).permitido, false);
      assert.deepEqual((await store.clients(PAID, app, 'leer')).clientes, [A]);
    }
  }
});

test("bridge: orphan UUID compatibility and an unlinked client with legacy UUID grants", async t => {
  const { store, put, A, SIN: UNLINKED } = await setup(t);
  await put([{ kind: "rol", role: "paid", app: "anuncios", action: "leer", clients: [ORPHAN] }]);
  assert.equal(await mayRead(store, ORPHAN), true, "as before");
  for (const client of [A, P1, UNLINKED, NO_CLIENT]) assert.equal(await mayRead(store, client), false, client);
  await put([{ kind: "rol", role: "paid", app: "anuncios", action: "leer", clients: [P1, P3] }]);
  assert.equal(await mayRead(store, ORPHAN), false, "the list of others does not open an orphan");
  assert.equal(await mayRead(store, UNLINKED), false, "with no project, no list of UUIDs names it");
  await put([{ kind: "rol", role: "paid", app: "anuncios", action: "leer", clients: "*" }]);
  for (const client of [UNLINKED, A, ORPHAN, P3]) assert.equal(await mayRead(store, client), true, client);
});

test("bridge: a cl_ that does not exist is denied, also with \"*\"", async t => {
  const { store, put } = await setup(t);
  await put([{ kind: "rol", role: "paid", app: "anuncios", action: "leer", clients: "*" }]);
  assert.deepEqual(await store.check(PAID, "anuncios", "leer", NO_CLIENT), { permitido: false, fuente: "rol" });
  assert.deepEqual(await store.check(PAID, "anuncios", "leer"), { permitido: true, fuente: "rol" }, "without a client it stays the same");
});

test("bridge: if the register cannot be read, «comprobar» fails (503) and never allows", async t => {
  const { db, store, put, A } = await setup(t);
  await put([{ kind: "rol", role: "paid", app: "anuncios", action: "leer", clients: "*" }]);
  const tokens = { anuncios: "anuncios-" + "a".repeat(40) };
  const services = parseServices(JSON.stringify({ anuncios: { token_sha256: tokenHash(tokens.anuncios), apps: ["anuncios"] } }));
  const handler = createPermissionsService({ store, services, isProxy: async (req, purpose) => purpose === "proxy" });
  const server = createServer(async (req, res) => { if (!await handler(req, res)) res.writeHead(418).end(); });
  server.listen(0, "127.0.0.1"); await once(server, "listening"); t.after(() => new Promise(r => server.close(r)));
  const ask = client => fetch(`http://127.0.0.1:${server.address().port}/internal/permisos/v1/comprobar?` +
    new URLSearchParams({ persona: PAID, app: "anuncios", accion: "leer", cliente: client }), { headers: { authorization: "Bearer " + tokens.anuncios } });

  const ok = await ask(A);
  assert.equal(ok.status, 200);
  assert.deepEqual(await ok.json(), { schema_version: "oiksys.permisos.v1", permitido: true, fuente: "rol" });
  for (const bad of ["cl_corto", A.toUpperCase(), "plane:" + P1, "x"]) assert.equal((await ask(bad)).status, 400, bad);

  await db.run("ALTER TABLE oiksys_plane_owners RENAME TO oiksys_plane_owners_fuera");
  const down = await ask(A);
  assert.equal(down.status, 503);
  assert.deepEqual(await down.json(), { error: { code: "unavailable" } });
  // Also when the answer was going to be «no»: a breakdown is not dressed up as a decision.
  const never = await fetch(`http://127.0.0.1:${server.address().port}/internal/permisos/v1/comprobar?` +
    new URLSearchParams({ persona: PAID, app: "anuncios", accion: "borrar", cliente: A }), { headers: { authorization: "Bearer " + tokens.anuncios } });
  assert.equal(never.status, 503, "a permission that was never given");
  await db.run("ALTER TABLE oiksys_plane_owners_fuera RENAME TO oiksys_plane_owners");
  await put([{ kind: "persona", user_id: PAID, app: "anuncios", action: "leer", clients: [] }]);
  assert.equal((await ask(A)).status, 200, "with the register back, it answers");
  await db.run("ALTER TABLE oiksys_plane_owners RENAME TO oiksys_plane_owners_fuera");
  assert.equal((await ask(A)).status, 503, "a permission withdrawn by an exception");
  assert.equal((await ask(ORPHAN)).status, 503, "also with a UUID");
  assert.deepEqual(await store.check(PAID, "anuncios", "leer"), { permitido: false, fuente: "persona" }, "without a client the register is not read");
});

test("bridge: a UUID with capital letters is the same project", async t => {
  const { db, store, put } = await setup(t);
  const yes = async () => true, P = "abcdef01-2345-4abc-9def-0123456789ab";
  const C = await new ClientRegistry(db, () => 2).create(OWNER, { name: "Con letras", plane_project_id: P.toUpperCase() }, yes);
  await put([{ kind: "rol", role: "paid", app: "anuncios", action: "leer", clients: [P.toUpperCase()] }]);
  for (const client of [P, P.toUpperCase(), C.id]) assert.equal(await mayRead(store, client), true, client);
});

test('agent grants use the same client registry bridge and fail closed', async t => {
  const { db, store, put, A, B } = await setup(t);
  const id = 'ag_aaaaaaaaaaaaaaaaaaaa';
  await store.setAgent(id, 'Synthetic', 'active');
  await put([{kind:'agente', agent_id:id, app:'anuncios', action:'leer', clients:[P1]}]);
  for (const client of [P1, P2, A]) assert.equal((await store.checkAgent(id, 'anuncios', 'leer', client)).permitido, true);
  for (const client of [B, P3, NO_CLIENT]) assert.equal((await store.checkAgent(id, 'anuncios', 'leer', client)).permitido, false);
  await db.run('DROP TABLE oiksys_plane_owners CASCADE');
  await assert.rejects(store.checkAgent(id, 'anuncios', 'leer', A));
});

const ADMIN = "00000000-0000-4000-8000-000000000003", AGENT = "ag_aaaaaaaaaaaaaaaaaaaa", PAUSED = "ag_bbbbbbbbbbbbbbbbbbbb";
const grant = (clients, app = "anuncios", agent_id = AGENT) => ({ kind: "agente", agent_id, app, action: "leer", clients });
const access = (app, clients) => ({ kind: "persona", user_id: ADMIN, app, action: "leer", clients });
const denied = { status: 403, body: { error: "agent_grant_out_of_scope" } };
async function agents(t) {
  const company = await setup(t), { db, store, put, A } = company;
  await store.roles.seen({ id: ADMIN, display_name: "Dirección", is_guest: false });
  await db.run("INSERT INTO role_assignments VALUES ($1,'management',$2,0)", [ADMIN, OWNER]);
  await store.setAgent(AGENT, "Informe", "active");
  await store.setAgent(PAUSED, "Avisos", "paused");
  await put([{ kind: "rol", role: "management", app: "anuncios", action: "leer", clients: "*" }, access("clientes", [A])]);
  const as = tx => store.roles.effective({ id: ADMIN, is_guest: false }, tx);
  const edit = async (changes, version) => store.update({ id: ADMIN, ...await as(db) }, { version: version ?? await store.version(), changes }, as);
  return { ...company, edit };
}

test("company agents: only new clients count, with both old and current Plane projects", async t => {
  const { store, put, edit, A, B } = await agents(t);
  assert.equal((await store.check(OWNER, "anuncios", "leer", B)).permitido, false);
  await put([grant([P3])]); // The owner need not see B.
  const version = await store.version();
  assert.deepEqual(await edit([grant([P3])]), { status: 200, body: { version } });
  assert.equal((await edit([grant([B, P1])])).status, 200, "keeps B and adds a project of A");
  await put([access("anuncios", [])]);
  assert.equal((await edit([grant([P2])])).status, 200, "removes B and keeps A by another name");
  assert.deepEqual(await edit([grant([A, B])]), denied, "undo would give B back");
  assert.equal((await edit([grant(null)])).status, 200);
  assert.deepEqual(await edit([grant([A])]), denied, "revoked access counts now");
  await put([access("anuncios", [P1])]);
  assert.equal((await edit([grant([A])])).status, 200, "the editor holds the old project");
});

test("company agents: a hidden addition rejects the entire batch after the version check", async t => {
  const { store, edit, A, B } = await agents(t);
  const before = await store.read(owner);
  const changes = [{ kind: "persona", user_id: PAID, app: "crm", action: "leer", clients: [B] },
    grant([A]), grant([A, P3], "anuncios", PAUSED)];
  assert.equal((await edit(changes, before.body.version - 1)).status, 409);
  assert.deepEqual(await edit(changes), denied, "«Clientes» limits the wildcard of the role, even for a paused agent");
  assert.deepEqual(await store.read(owner), before, "no grant, exception or audit entry");
  assert.deepEqual(await edit([grant([A], "crm")]), denied, "access to Ads is no access to CRM");
  assert.deepEqual(await edit([grant([NO_CLIENT])]), denied);
});

test("company agents: if Plane history is unreadable no addition is saved and removal still works", async t => {
  const { db, store, put, edit, A, B } = await agents(t);
  await put([grant([B])]);
  const before = await store.read(owner);
  await db.run("ALTER TABLE oiksys_plane_owners RENAME TO missing_history");
  await assert.rejects(edit([grant([A, B])]), /oiksys_plane_owners/);
  assert.deepEqual(await store.read(owner), before);
  assert.equal((await edit([grant(null)])).status, 200);
});

test("company agents: all current clients do not include future ones, and a wildcard may always be reduced", async t => {
  const { put, edit, A, B, SIN } = await agents(t);
  await put([access("clientes", [A, B, SIN])]);
  assert.deepEqual(await edit([grant("*")]), denied);
  await put([access("clientes", "*")]);
  assert.equal((await edit([grant("*")])).status, 200);
  await put([access("clientes", [])]);
  assert.equal((await edit([grant("*")])).status, 200);
  assert.equal((await edit([grant([B])])).status, 200);
  assert.deepEqual(await edit([grant("*")]), denied);
  assert.equal((await edit([grant([])])).status, 200);
});

test("company agents: first load cannot expand an orphan grant, but keeping a hidden client needs no new access", async t => {
  const { db, store, put, B } = await agents(t), registry = new ClientRegistry(db, Date.now, false, store);
  const project = { plane_project_id: ORPHAN };
  await put([grant([ORPHAN, P3])]);
  const before = await registry.list();
  await assert.rejects(new ClientRegistry(db).seed([{ name: "Nueva", ...project }], { apply: true }), { status: 403, code: denied.body.error });
  assert.deepEqual(await registry.list(), before);
  await registry.update(ADMIN, B, { version: 1, ...project }, async () => true);
  assert.equal((await store.checkAgent(AGENT, "anuncios", "leer", B)).permitido, true);
});
