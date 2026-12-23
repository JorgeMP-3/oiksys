// Puente de permisos del tiempo 1 (oiksys-app#297): «comprobar» acepta un UUID de proyecto de Plane o un ID de
// cliente `cl_`, y los reduce, con la lista guardada, a la clave canónica del registro de clientes (#272).
import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import { PermisosStore, createPermisosService, parseServices, tokenHash } from "../src/permisos.mjs";
import { ClientRegistry } from "../src/clientes.mjs";
import { RoleStore } from "../src/roles.mjs";
import { testDb } from "../test-support/pg.mjs";

const matrix = JSON.parse(await readFile(new URL("../content/roles.json", import.meta.url), "utf8"));
const OWNER = "00000000-0000-4000-8000-000000000001", PAID = "00000000-0000-4000-8000-000000000002";
const owner = { id: OWNER, is_owner: true, role: "admin", can_manage_roles: true };
// P1 → P2: el cliente A cambia de proyecto. P3 es de B. SIN no tiene proyecto. HUERFANO no es de nadie.
const P1 = "11111111-1111-4111-8111-111111111111", P2 = "22222222-2222-4222-8222-222222222222",
  P3 = "33333333-3333-4333-8333-333333333333", HUERFANO = "44444444-4444-4444-8444-444444444444";
const NADIE = "cl_00000000000000000000000000";

async function setup(t) {
  const db = await testDb(t), roles = new RoleStore(db, matrix, [OWNER]);
  for (const [id, name] of [[OWNER, "Propietaria"], [PAID, "Paid"]]) await roles.seen({ id, display_name: name, is_guest: false });
  await db.run("INSERT INTO role_assignments VALUES ($1, 'paid', $2, 0)", [PAID, OWNER]);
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
  return { db, store, put, A: A.id, B: B.id, SIN: SIN.id };
}
const leer = (store, client) => store.check(PAID, "anuncios", "leer", client).then(r => r.permitido);

test("puente: el mismo cliente por UUID (también el de antes del cambio de proyecto) o por cl_", async t => {
  const { store, put, A } = await setup(t);
  assert.equal(await leer(store, A), false, "de fábrica, nada");
  await put([{ kind: "rol", role: "paid", app: "anuncios", action: "leer", clients: [P1] }]);
  for (const client of [P1, P2, A, P1.toUpperCase()]) assert.equal(await leer(store, client), true, client);
  // La lista nombra el proyecto nuevo: abre también el viejo y el cl_, porque son el mismo cliente.
  await put([{ kind: "rol", role: "paid", app: "anuncios", action: "leer", clients: [P2] }]);
  for (const client of [P1, P2, A]) assert.equal(await leer(store, client), true, client);
});

test("puente: un permiso sobre A nunca abre B, se pregunte por UUID o por cl_", async t => {
  const { store, put, A, B } = await setup(t);
  await put([{ kind: "rol", role: "paid", app: "anuncios", action: "leer", clients: [P1] }]);
  for (const client of [P3, B]) assert.equal(await leer(store, client), false, client);
  await put([{ kind: "rol", role: "paid", app: "anuncios", action: "leer", clients: [P3] }]);
  for (const client of [P1, P2, A]) assert.equal(await leer(store, client), false, client);
  for (const client of [P3, B]) assert.equal(await leer(store, client), true, client);
});

test('registry IDs and UUID aliases in stored grants resolve without rewriting or widening', async t => {
  const { db, store, put, A, B, SIN } = await setup(t);
  const grant = clients => put([{ kind: 'rol', role: 'paid', app: 'anuncios', action: 'leer', clients }]);
  await grant([A, P1, SIN, NADIE]);
  for (const client of [A, P1, P2, SIN]) assert.equal(await leer(store, client), true, client);
  for (const client of [B, P3, NADIE, HUERFANO]) assert.equal(await leer(store, client), false, client);
  assert.deepEqual((await store.clients(PAID, 'anuncios', 'leer')).clientes, [A, SIN].sort());
  const [row] = await db.query("SELECT clients FROM permisos_rol WHERE role='paid' AND app='anuncios' AND action='leer'");
  assert.deepEqual(JSON.parse(row.clients), [A, P1, SIN, NADIE].sort(), 'both aliases remain stored');
  await grant([NADIE]);
  assert.deepEqual((await store.clients(PAID, 'anuncios', 'leer')).clientes, []);
  assert.equal(await leer(store, NADIE), false);
  await grant([A]);
  for (const client of [A, P1, P2]) assert.equal(await leer(store, client), true, client);
  await grant('*');
  assert.equal(await leer(store, SIN), true);
  assert.equal(await leer(store, NADIE), false);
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
  const { store, put, A, SIN } = await setup(t);
  await put([{ kind: "rol", role: "paid", app: "anuncios", action: "leer", clients: [HUERFANO] }]);
  assert.equal(await leer(store, HUERFANO), true, "como hasta ahora");
  for (const client of [A, P1, SIN, NADIE]) assert.equal(await leer(store, client), false, client);
  await put([{ kind: "rol", role: "paid", app: "anuncios", action: "leer", clients: [P1, P3] }]);
  assert.equal(await leer(store, HUERFANO), false, "un huérfano no lo abre la lista de otros");
  assert.equal(await leer(store, SIN), false, "sin proyecto, ninguna lista de UUID lo nombra");
  await put([{ kind: "rol", role: "paid", app: "anuncios", action: "leer", clients: "*" }]);
  for (const client of [SIN, A, HUERFANO, P3]) assert.equal(await leer(store, client), true, client);
});

test("puente: un cl_ que no existe se deniega, también con \"*\"", async t => {
  const { store, put } = await setup(t);
  await put([{ kind: "rol", role: "paid", app: "anuncios", action: "leer", clients: "*" }]);
  assert.deepEqual(await store.check(PAID, "anuncios", "leer", NADIE), { permitido: false, fuente: "rol" });
  assert.deepEqual(await store.check(PAID, "anuncios", "leer"), { permitido: true, fuente: "rol" }, "sin cliente sigue igual");
});

test("puente: si el registro no se puede leer, «comprobar» falla (503) y nunca permite", async t => {
  const { db, store, put, A } = await setup(t);
  await put([{ kind: "rol", role: "paid", app: "anuncios", action: "leer", clients: "*" }]);
  const tokens = { anuncios: "anuncios-" + "a".repeat(40) };
  const services = parseServices(JSON.stringify({ anuncios: { token_sha256: tokenHash(tokens.anuncios), apps: ["anuncios"] } }));
  const handler = createPermisosService({ store, services, isProxy: async (req, purpose) => purpose === "proxy" });
  const server = createServer(async (req, res) => { if (!await handler(req, res)) res.writeHead(418).end(); });
  server.listen(0, "127.0.0.1"); await once(server, "listening"); t.after(() => new Promise(r => server.close(r)));
  const ask = cliente => fetch(`http://127.0.0.1:${server.address().port}/internal/permisos/v1/comprobar?` +
    new URLSearchParams({ persona: PAID, app: "anuncios", accion: "leer", cliente }), { headers: { authorization: "Bearer " + tokens.anuncios } });

  const ok = await ask(A);
  assert.equal(ok.status, 200);
  assert.deepEqual(await ok.json(), { schema_version: "oiksys.permisos.v1", permitido: true, fuente: "rol" });
  for (const bad of ["cl_corto", A.toUpperCase(), "plane:" + P1, "x"]) assert.equal((await ask(bad)).status, 400, bad);

  await db.run("ALTER TABLE oiksys_plane_owners RENAME TO oiksys_plane_owners_fuera");
  const down = await ask(A);
  assert.equal(down.status, 503);
  assert.deepEqual(await down.json(), { error: { code: "unavailable" } });
  // También cuando la respuesta iba a ser «no»: una avería no se disfraza de decisión (NO APTO de cxj en 0849da0).
  const nunca = await fetch(`http://127.0.0.1:${server.address().port}/internal/permisos/v1/comprobar?` +
    new URLSearchParams({ persona: PAID, app: "anuncios", accion: "borrar", cliente: A }), { headers: { authorization: "Bearer " + tokens.anuncios } });
  assert.equal(nunca.status, 503, "permiso que nunca se dio");
  await db.run("ALTER TABLE oiksys_plane_owners_fuera RENAME TO oiksys_plane_owners");
  await put([{ kind: "persona", user_id: PAID, app: "anuncios", action: "leer", clients: [] }]);
  assert.equal((await ask(A)).status, 200, "con el registro de vuelta, responde");
  await db.run("ALTER TABLE oiksys_plane_owners RENAME TO oiksys_plane_owners_fuera");
  assert.equal((await ask(A)).status, 503, "permiso retirado por una excepción");
  assert.equal((await ask(HUERFANO)).status, 503, "también con un UUID");
  assert.deepEqual(await store.check(PAID, "anuncios", "leer"), { permitido: false, fuente: "persona" }, "sin cliente no se lee el registro");
});

test("puente: un UUID con letras en mayúsculas es el mismo proyecto", async t => {
  const { db, store, put } = await setup(t);
  const yes = async () => true, P = "abcdef01-2345-4abc-9def-0123456789ab";
  const C = await new ClientRegistry(db, () => 2).create(OWNER, { name: "Con letras", plane_project_id: P.toUpperCase() }, yes);
  await put([{ kind: "rol", role: "paid", app: "anuncios", action: "leer", clients: [P.toUpperCase()] }]);
  for (const client of [P, P.toUpperCase(), C.id]) assert.equal(await leer(store, client), true, client);
});

test('agent grants use the same client registry bridge and fail closed', async t => {
  const { db, store, put, A, B } = await setup(t);
  const id = 'ag_aaaaaaaaaaaaaaaaaaaa';
  await store.setAgent(id, 'Synthetic', 'active');
  await put([{kind:'agente', agent_id:id, app:'anuncios', action:'leer', clients:[P1]}]);
  for (const client of [P1, P2, A]) assert.equal((await store.checkAgent(id, 'anuncios', 'leer', client)).permitido, true);
  for (const client of [B, P3, NADIE]) assert.equal((await store.checkAgent(id, 'anuncios', 'leer', client)).permitido, false);
  await db.run('DROP TABLE oiksys_plane_owners CASCADE');
  await assert.rejects(store.checkAgent(id, 'anuncios', 'leer', A));
});
