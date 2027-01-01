import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import { PermissionsStore, createPermissionsService, parseServices, tokenHash, scope } from "../src/permissions.mjs";
import { RoleStore } from "../src/roles.mjs";
import { auditLog } from "../src/audit-log.mjs";
import { testDb } from "../test-support/pg.mjs";
import { Membership, seedMembership } from '../src/membership.mjs';
import { currentActor } from '../src/access.mjs';
import { ClientRegistry } from '../src/clients.mjs';
import { wholeList } from "../test-support/whole-list.mjs";

const matrix = JSON.parse(await readFile(new URL("../content/roles.json", import.meta.url), "utf8"));
const OWNER = "00000000-0000-4000-8000-000000000001", PAID = "00000000-0000-4000-8000-000000000002",
  OTHER = "00000000-0000-4000-8000-000000000003", GUEST = "00000000-0000-4000-8000-000000000004",
  ADMIN2 = "00000000-0000-4000-8000-000000000005";
const C1 = "11111111-1111-4111-8111-111111111111", C2 = "22222222-2222-4222-8222-222222222222";
const owner = { id: OWNER, is_owner: true, role: "admin", can_manage_roles: true };

async function setup(t) {
  const db = await testDb(t), roles = new RoleStore(db, matrix, [OWNER]);
  for (const [id, name, is_guest] of [[OWNER, "Propietaria", false], [PAID, "Paid", false], [OTHER, "Otra", false], [GUEST, "Cliente", true], [ADMIN2, "Gestión", false]])
    await roles.seen({ id, display_name: name, is_guest });
  for (const [id, role] of [[PAID, "paid"], [ADMIN2, "management"]])
    await db.run("INSERT INTO role_assignments VALUES ($1, $2, $3, 0)", [id, role, OWNER]);
  const store = new PermissionsStore(db, matrix, roles, () => 1000);
  // authorized: the actor's role in force, as currentActor does in the server.
  const as = actor => tx => roles.effective({ id: actor.id, is_guest: false }, tx).then(me => me.can_manage_roles ? me : null);
  const put = (actor, version, changes) => store.update(actor, { version, changes }, as(actor));
  return { db, roles, store, put };
}

test('local membership controls permission resolution and transactional admin authorization', async t => {
  const { db, roles, store } = await setup(t);
  roles.membership = new Membership(db, '1');
  await roles.membership.prepare();
  await db.run("INSERT INTO local_membership VALUES ($1,'team'),($2,'client')", [OWNER, PAID]);
  await db.run('UPDATE identities SET is_guest=true WHERE user_id=$1', [OWNER]);
  await db.run("INSERT INTO sessions (id,tokens,csrf,expires) VALUES ('synthetic','synthetic','synthetic',9999)");
  assert.equal((await store.person(OWNER)).member_type, 'team');
  assert.equal((await store.person(PAID)).member_type, 'client');
  assert.equal(await store.person(OTHER), null);
  const actor = () => db.tx(tx => currentActor(tx, roles, owner, 'synthetic', 1000, async () => true));
  assert.equal((await actor()).can_manage_roles, true);
  const before = await store.clients(OWNER, 'anuncios', 'leer');
  await db.run("UPDATE local_membership SET member_type='client' WHERE user_id=$1", [OWNER]);
  assert.equal(await actor(), null);
  assert.equal((await store.person(OWNER)).member_type, 'client');
  assert.ok((await store.clients(OWNER, 'anuncios', 'leer')).permisos_version > before.permisos_version);
});

test('with membership off a seed advances the permissions version but leaves lists and access unchanged', async t => {
  const { db, roles, store, put } = await setup(t);
  await wholeList(db, { roles: ['paid'] });
  roles.membership = new Membership(db, '0');
  const client = await new ClientRegistry(db, () => 1).create(OWNER, { name: 'Synthetic client' }, async () => true);
  assert.equal((await put(owner, 0, [{ kind: 'rol', role: 'paid', app: 'anuncios', action: 'leer', clients: '*' }])).status, 200);
  const before = await store.clients(PAID, 'anuncios', 'leer'), access = await store.check(PAID, 'anuncios', 'leer', C1);
  assert.deepEqual(before.clientes, [client.id]);
  const { before: counts } = await seedMembership(db);
  const after = await store.clients(PAID, 'anuncios', 'leer');
  assert.equal(after.permisos_version, before.permisos_version + counts.total);
  assert.deepEqual({ ...after, permisos_version: before.permisos_version }, before);
  assert.deepEqual(await store.check(PAID, 'anuncios', 'leer', C1), access);
});

test('scope accepts unique client IDs and UUIDs, with only global grants for non-client apps', () => {
  assert.equal(scope("anuncios", "*"), "*");
  assert.deepEqual(scope("anuncios", [C2, C1.toUpperCase()]), [C1, C2]);
  const cl = 'cl_00000000000000000000000001';
  assert.deepEqual(scope('anuncios', [C1.toUpperCase(), cl]), [C1, cl].sort());
  assert.equal(scope('anuncios', [cl, cl]), undefined);
  assert.equal(scope('anuncios', [cl.toUpperCase()]), undefined);
  assert.deepEqual(scope("anuncios", []), []);
  for (const bad of [[C1, C1], ["x"], "todos", null, {}]) assert.equal(scope("anuncios", bad), undefined, JSON.stringify(bad));
  assert.equal(scope("mcp", [C1]), undefined);
  assert.deepEqual(scope("mcp", []), [], "withdrawing is also valid in an app that does not go by client");
  assert.equal(scope("mcp", "*"), "*");
  assert.equal(scope("correo", "*"), undefined, "the mail is its own connector");
});

test("permissions: a person's exception comes before their role, and with neither it is denied; guests and deactivated people get nothing", async t => {
  const { db, store, put } = await setup(t);
  await wholeList(db, { roles: ["paid"], people: [OTHER] });
  assert.deepEqual((await store.check(PAID, "anuncios", "leer", C1)), { permitido: false, fuente: "ninguna" }, "nothing is given from the start");
  // Except one thing, which opens no data by itself: the team may connect an agent, to read. A guest may not.
  assert.deepEqual([await store.check(PAID, "mcp", "leer"), await store.check(OTHER, "mcp", "leer"), await store.check(GUEST, "mcp", "leer")],
    [{ permitido: true, fuente: "rol" }, { permitido: true, fuente: "rol" }, { permitido: false, fuente: "ninguna" }]);
  assert.deepEqual([await store.check(PAID, "mcp", "editar"), await store.check(PAID, "mcp", "borrar")], Array(2).fill({ permitido: false, fuente: "ninguna" }));
  assert.equal((await put(owner, 0, [
    { kind: "rol", role: "paid", app: "anuncios", action: "leer", clients: "*" },
    { kind: "rol", role: "paid", app: "anuncios", action: "editar", clients: [C1] },
    { kind: "rol", role: "paid", app: "mcp", action: "editar", clients: "*" },
  ])).status, 200);
  assert.deepEqual(await store.check(PAID, "anuncios", "leer", C2), { permitido: true, fuente: "rol" });
  assert.deepEqual(await store.check(PAID, "anuncios", "leer"), { permitido: true, fuente: "rol" }, "\"*\" is valid with no client");
  assert.deepEqual(await store.check(PAID, "anuncios", "editar", C1), { permitido: true, fuente: "rol" });
  assert.deepEqual(await store.check(PAID, "anuncios", "editar", C2), { permitido: false, fuente: "rol" });
  assert.deepEqual(await store.check(PAID, "anuncios", "editar"), { permitido: false, fuente: "rol" }, "a list is not valid with no client");
  assert.deepEqual(await store.check(PAID, "anuncios", "borrar", C1), { permitido: false, fuente: "ninguna" }, "editing does not imply deleting");
  assert.deepEqual(await store.check(OTHER, "anuncios", "leer", C1), { permitido: false, fuente: "ninguna" }, "no role, no template");

  // The exception replaces the template: it gives more, or removes with [].
  assert.equal((await put(owner, 3, [
    { kind: "persona", user_id: PAID, app: "anuncios", action: "editar", clients: [C1, C2] },
    { kind: "persona", user_id: PAID, app: "anuncios", action: "leer", clients: [] },
    { kind: "persona", user_id: OTHER, app: "crm", action: "borrar", clients: [C2] },
  ])).status, 200);
  assert.deepEqual(await store.check(PAID, "anuncios", "editar", C2), { permitido: true, fuente: "persona" });
  assert.deepEqual(await store.check(PAID, "anuncios", "leer", C1), { permitido: false, fuente: "persona" });
  assert.deepEqual(await store.check(OTHER, "crm", "borrar", C2), { permitido: true, fuente: "persona" });
  const paid = await store.person(PAID);
  assert.deepEqual(paid.permisos, { clientes: { leer: "*" }, anuncios: { editar: [C1, C2] }, mcp: { leer: "*", editar: "*" } }, "what was removed is not listed as granted");
  assert.equal(paid.role, "paid");

  // null goes back to the template.
  assert.equal((await put(owner, 6, [{ kind: "persona", user_id: PAID, app: "anuncios", action: "leer", clients: null }])).status, 200);
  assert.deepEqual(await store.check(PAID, "anuncios", "leer", C1), { permitido: true, fuente: "rol" });

  // Guests: never, even with rows written by hand. Unknown and deactivated people: neither.
  await db.run("INSERT INTO permisos_persona VALUES ($1, 'anuncios', 'leer', '\"*\"', $1, 0)", [GUEST]);
  assert.deepEqual(await store.check(GUEST, "anuncios", "leer", C1), { permitido: false, fuente: "ninguna" });
  assert.equal((await store.person(GUEST)).member_type, "client");
  assert.equal(await store.person("00000000-0000-4000-8000-0000000000ff"), null);
  await db.run("INSERT INTO oiksys_users VALUES ($1, $2, 'disabled', 0)", ["99999999-9999-4999-8999-999999999999", PAID]);
  assert.deepEqual(await store.check(PAID, "anuncios", "leer", C1), { permitido: false, fuente: "ninguna" }, "deactivated");

  // Rows that are no longer valid grant nothing.
  await db.run("INSERT INTO permisos_rol VALUES ('agile', 'grapheus', 'leer', '\"*\"', $1, 0), ('agile', 'anuncios', 'leer', '[\"roto\"]', $1, 0)", [OWNER]);
  assert.deepEqual((await store.templates()).agile, { mcp: { leer: "*" } });
  await db.run("INSERT INTO permisos_rol VALUES ('agile', 'mcp', 'leer', '[\"roto\"]', $1, 0)", [OWNER]);
  assert.deepEqual((await store.templates()).agile, { mcp: { leer: [] } }, "one that cannot be read does not leave the default standing");
});

test("permissions: an exception that cannot be read denies instead of falling back to the role, shows in the panel and can be repaired", async t => {
  const { db, store, put } = await setup(t);
  await wholeList(db, { roles: ["paid"] });
  assert.equal((await put(owner, 0, [{ kind: "rol", role: "paid", app: "anuncios", action: "leer", clients: "*" }])).status, 200);
  assert.deepEqual(await store.check(PAID, "anuncios", "leer", C1), { permitido: true, fuente: "rol" });
  // The table no longer admits what is neither "*" nor a list…
  await assert.rejects(db.run("INSERT INTO permisos_persona VALUES ($1, 'anuncios', 'leer', 'roto', $2, 0)", [PAID, OWNER]));
  // …but a list that the BFF does not understand (for example after a migration) is still a present exception.
  await db.run("INSERT INTO permisos_persona VALUES ($1, 'anuncios', 'leer', '[\"no-es-un-id\"]', $2, 0)", [PAID, OWNER]);
  assert.deepEqual(await store.check(PAID, "anuncios", "leer", C1), { permitido: false, fuente: "persona" }, "it denies: the template does not apply");
  assert.deepEqual(await store.check(PAID, "anuncios", "leer"), { permitido: false, fuente: "persona" });
  assert.deepEqual((await store.person(PAID)).permisos, { clientes: { leer: "*" }, mcp: { leer: "*" } }, "nor among those in force");
  const read = (await store.read(owner)).body;
  assert.deepEqual(read.invalid, [{ user_id: PAID, app: "anuncios", action: "leer" }]);
  assert.deepEqual(read.exceptions[PAID].anuncios.leer, []);
  // Repair: asking for the same as it already denies ([]) rewrites it; null deletes it and the template returns.
  assert.deepEqual((await put(owner, 1, [{ kind: "persona", user_id: PAID, app: "anuncios", action: "leer", clients: [] }])).body, { version: 2 });
  assert.equal((await db.query("SELECT clients FROM permisos_persona WHERE user_id=$1", [PAID]))[0].clients, "[]");
  assert.deepEqual((await store.read(owner)).body.invalid, []);
  await db.run("UPDATE permisos_persona SET clients='[\"no-es-un-id\"]' WHERE user_id=$1", [PAID]);
  assert.deepEqual((await put(owner, 2, [{ kind: "persona", user_id: PAID, app: "anuncios", action: "leer", clients: null }])).body, { version: 3 });
  assert.equal((await db.query("SELECT count(*)::int AS n FROM permisos_persona"))[0].n, 0, "null deletes it even when it cannot be read");
  assert.deepEqual(await store.check(PAID, "anuncios", "leer", C1), { permitido: true, fuente: "rol" });
  // The one of a role is named too, and is taken away in the same way.
  await db.run("UPDATE permisos_rol SET clients='[\"no-es-un-id\"]' WHERE role='paid' AND app='anuncios'");
  assert.deepEqual((await store.read(owner)).body.invalid, [{ role: "paid", app: "anuncios", action: "leer" }]);
  assert.equal((await store.check(PAID, "anuncios", "leer", C1)).permitido, false);
  assert.deepEqual((await put(owner, 3, [{ kind: "rol", role: "paid", app: "anuncios", action: "leer", clients: null }])).body, { version: 4 });
  assert.deepEqual([(await store.read(owner)).body.invalid, (await db.query("SELECT count(*)::int AS n FROM permisos_rol WHERE app='anuncios'"))[0].n], [[], 0]);
});

test("permissions: a «No» for one person in the MCP is saved and removes what the role gives", async t => {
  const { store, put } = await setup(t);
  assert.equal((await put(owner, 0, [{ kind: "rol", role: "paid", app: "mcp", action: "leer", clients: null }])).status, 200);
  assert.deepEqual(await store.check(PAID, "mcp", "leer"), { permitido: false, fuente: "rol" }, "for a role, null is nothing, also here");
  assert.deepEqual((await put(owner, 1, [{ kind: "rol", role: "paid", app: "mcp", action: "leer", clients: "*" }])).body, { version: 2 });
  assert.deepEqual(await store.check(PAID, "mcp", "leer"), { permitido: true, fuente: "rol" });
  assert.deepEqual((await put(owner, 2, [{ kind: "persona", user_id: PAID, app: "mcp", action: "leer", clients: [] }])).body, { version: 3 });
  assert.deepEqual(await store.check(PAID, "mcp", "leer"), { permitido: false, fuente: "persona" });
  assert.deepEqual((await store.person(PAID)).permisos, {}, "nor among those in force");
  assert.deepEqual((await store.read(owner)).body.exceptions[PAID].mcp.leer, []);
  // null goes back to the template.
  assert.deepEqual((await put(owner, 3, [{ kind: "persona", user_id: PAID, app: "mcp", action: "leer", clients: null }])).body, { version: 4 });
  assert.deepEqual(await store.check(PAID, "mcp", "leer"), { permitido: true, fuente: "rol" });
});

test("permissions: the PUT validates, versions, audits and lets nobody give permissions to themselves", async t => {
  const { db, store, put } = await setup(t);
  const one = { kind: "rol", role: "paid", app: "anuncios", action: "leer", clients: "*" };
  for (const changes of [[], [{ ...one, role: "client" }], [{ ...one, app: "correo" }], [{ ...one, action: "ver" }],
    [{ ...one, clients: "todos" }], [{ ...one, app: "mcp", clients: [C1] }], [one, { ...one, clients: [C1] }],
    [{ kind: "persona", user_id: GUEST, app: "anuncios", action: "leer", clients: "*" }],
    [{ kind: "persona", user_id: "00000000-0000-4000-8000-0000000000ff", app: "anuncios", action: "leer", clients: "*" }],
    [{ kind: "otro", app: "anuncios", action: "leer", clients: "*" }]])
    assert.deepEqual((await put(owner, 0, changes)).body, { error: "invalid_permissions" }, JSON.stringify(changes));
  assert.equal((await store.update({ ...owner, can_manage_roles: false }, { version: 0, changes: [one] }, () => null)).status, 403);
  assert.equal((await store.update(owner, { version: 0, changes: [one] }, async () => null)).status, 403, "the authority is read again inside the transaction");

  assert.deepEqual((await put(owner, 0, [one])).body, { version: 1 });
  assert.deepEqual((await put(owner, 0, [one])).body, { error: "version_conflict", version: 1 });
  assert.deepEqual((await put(owner, 1, [one])).body, { version: 1 }, "with no real change there is no audit line");

  // management administers (administran.roles by default) but is not an owner.
  const manager = { id: ADMIN2, is_owner: false, role: "management", can_manage_roles: true };
  assert.deepEqual((await put(manager, 1, [{ kind: "persona", user_id: ADMIN2, app: "crm", action: "leer", clients: "*" }])).body, { error: "own_permissions" });
  assert.deepEqual((await put(manager, 1, [{ ...one, role: "management" }])).body, { error: "own_permissions" });
  assert.deepEqual((await put(manager, 1, [{ kind: "persona", user_id: PAID, app: "crm", action: "leer", clients: [C1] }])).body, { version: 2 });
  assert.deepEqual((await put(owner, 2, [{ kind: "persona", user_id: OWNER, app: "crm", action: "leer", clients: "*" }])).body, { version: 3 }, "an owner may");

  const read = (await store.read(owner)).body;
  assert.equal(read.schema_version, "oiksys.permisos.v1"); assert.equal(read.version, 3);
  const start = { mcp: { leer: "*" } };
  assert.deepEqual(read.team_default, start);
  assert.deepEqual(read.templates, { ...Object.fromEntries(read.roles.map(r => [r.id, start])), paid: { ...start, anuncios: { leer: "*" } } });
  assert.deepEqual(read.exceptions, { [PAID]: { crm: { leer: [C1] } }, [OWNER]: { crm: { leer: "*" } } });
  assert.ok(!read.roles.some(r => r.id === "client"));
  assert.equal((await store.read({ can_manage_roles: false })).status, 403);

  const { entries } = await auditLog(db, { limit: 10, before: null });
  const changed = entries.filter(e => e.kind === "permiso");
  assert.equal(changed.length, 3);
  const byManager = changed.find(e => e.actor.id === ADMIN2);
  assert.deepEqual({ ...byManager, at: 0 }, { at: 0, kind: "permiso", action: "permission_changed", actor: { id: ADMIN2, display_name: "Gestión" },
    target: { id: PAID, display_name: "Paid" }, scope: "persona", app: "crm", operation: "leer", before: null, after: [C1] });
  const template = changed.find(e => e.scope === "rol");
  assert.deepEqual([template.role, template.target, template.after], ["paid", null, "*"]);
  await assert.rejects(db.run("DELETE FROM permisos_audit"), "the audit cannot be deleted");
});

async function service(t, store, { proxy = true, services } = {}) {
  const configured = services !== null;
  const tokens = { mcp: "mcp-" + "m".repeat(40), anuncios: "anuncios-" + "a".repeat(40), identity: "identity-" + "i".repeat(40), agente: "agent-" + "g".repeat(40) };
  services = configured ? parseServices(JSON.stringify({ mcp: { token_sha256: tokenHash(tokens.mcp), apps: ["*"] },
    anuncios: { token_sha256: tokenHash(tokens.anuncios), apps: ["anuncios"] },
    agente: { token_sha256: tokenHash(tokens.agente), apps: ["plane", "agente"], agent_subjects: "write" },
    identity: { token_sha256: tokenHash(tokens.identity), apps: [], scopes: ["identidad:resolve"] } })) : null;
  const handler = createPermissionsService({ store, services, isProxy: async (req, purpose) => purpose === "proxy" && proxy });
  const server = createServer(async (req, res) => { if (!await handler(req, res)) res.writeHead(418).end(); });
  server.listen(0, "127.0.0.1"); await once(server, "listening"); t.after(() => new Promise(r => server.close(r)));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const get = (path, token, headers = {}) => fetch(origin + path,
    { headers: { ...(token ? { authorization: "Bearer " + token } : {}), ...headers } });
  return { get, tokens, origin };
}

test("permissions: the service API asks for a credential, gives each service only its apps, and answers with ETag and 304", async t => {
  const { store, put } = await setup(t);
  await put(owner, 0, [{ kind: "rol", role: "paid", app: "anuncios", action: "leer", clients: [C1] },
    { kind: "rol", role: "paid", app: "mcp", action: "editar", clients: "*" }]);
  const { get, tokens, origin } = await service(t, store);

  const all = await get(`/internal/permisos/v1/personas/${PAID}`, tokens.mcp);
  assert.equal(all.status, 200); assert.equal(all.headers.get("cache-control"), "private, no-cache");
  assert.deepEqual(await all.json(), { schema_version: "oiksys.permisos.v1", user_id: PAID, member_type: "team", role: "paid",
    permisos: { anuncios: { leer: [C1] }, mcp: { leer: "*", editar: "*" } } });
  const etag = all.headers.get("etag");
  assert.equal((await get(`/internal/permisos/v1/personas/${PAID}`, tokens.mcp, { "if-none-match": etag })).status, 304);
  const mine = await (await get(`/internal/permisos/v1/personas/${PAID}`, tokens.anuncios)).json();
  assert.deepEqual(mine.permisos, { anuncios: { leer: [C1] } }, "anuncios only sees its own");
  const noApps = await get(`/internal/permisos/v1/personas/${PAID}`, tokens.identity);
  assert.equal(noApps.status, 403);
  assert.deepEqual(await noApps.json(), { error: { code: 'app_forbidden' } });

  // A change changes the ETag.
  await put(owner, 2, [{ kind: "persona", user_id: PAID, app: "anuncios", action: "leer", clients: [] }]);
  const after = await get(`/internal/permisos/v1/personas/${PAID}`, tokens.mcp, { "if-none-match": etag });
  assert.equal(after.status, 200); assert.notEqual(after.headers.get("etag"), etag);

  const ask = q => `/internal/permisos/v1/comprobar?${new URLSearchParams(q)}`;
  assert.deepEqual(await (await get(ask({ persona: PAID, app: "mcp", accion: "editar" }), tokens.mcp)).json(),
    { schema_version: "oiksys.permisos.v1", permitido: true, fuente: "rol" });
  assert.deepEqual(await (await get(ask({ persona: PAID, app: "anuncios", accion: "leer", cliente: C1 }), tokens.anuncios)).json(),
    { schema_version: "oiksys.permisos.v1", permitido: false, fuente: "persona" });
  const guest = await (await get(`/internal/permisos/v1/personas/${GUEST}`, tokens.mcp)).json();
  assert.deepEqual([guest.member_type, guest.role, guest.permisos], ["client", null, {}]);
  assert.deepEqual(await (await get(ask({ persona: GUEST, app: "anuncios", accion: "leer", cliente: C1 }), tokens.mcp)).json(),
    { schema_version: "oiksys.permisos.v1", permitido: false, fuente: "ninguna" });

  const status = async (path, token, init) => (await get(path, token, init)).status;
  assert.equal(await status(ask({ persona: PAID, app: "mcp", accion: "leer" }), tokens.anuncios), 403, "an app outside its list");
  assert.equal(await status(ask({ persona: PAID, app: "mcp", accion: "leer" })), 401);
  assert.equal(await status(ask({ persona: PAID, app: "mcp", accion: "leer" }), "x".repeat(40)), 401);
  for (const q of [{ persona: PAID, app: "mcp", accion: "leer", cliente: C1 }, { persona: PAID, app: "anuncios" }, { persona: "yo", app: "anuncios", accion: "leer" },
    { persona: PAID, app: "anuncios", accion: "leer", extra: "1" }, { persona: PAID, app: "correo", accion: "leer" }])
    assert.equal(await status(ask(q), tokens.mcp), 400, JSON.stringify(q));
  assert.equal(await status(`/internal/permisos/v1/personas/${PAID}?x=1`, tokens.mcp), 400);
  assert.equal(await status("/internal/permisos/v1/otra", tokens.mcp), 404);
  assert.equal((await fetch(origin + "/internal/permisos/v1/comprobar", { method: "POST" })).status, 405);
});

test("permissions: without the proxy as the peer, or with no credentials configured, the service API does not exist", async t => {
  const { store } = await setup(t);
  const outside = await service(t, store, { proxy: false });
  assert.equal((await outside.get(`/internal/permisos/v1/personas/${PAID}`, outside.tokens.mcp)).status, 404);
  const off = await service(t, store, { services: null });
  assert.equal((await off.get(`/internal/permisos/v1/personas/${PAID}`, off.tokens.mcp)).status, 404);
  assert.equal((await off.get("/otra/ruta")).status, 418, "everything else goes on its way");
  for (const bad of ["{}", "[]", JSON.stringify({ mcp: { token_sha256: "x", apps: ["*"] } }), JSON.stringify({ mcp: { token_sha256: "a".repeat(64), apps: ["correo"] } }),
    JSON.stringify({ a: { token_sha256: "a".repeat(64), apps: ["*"] }, b: { token_sha256: "a".repeat(64), apps: ["*"] } })])
    assert.throws(() => parseServices(bad), undefined, bad);
});

// The exceptions of whoever is linked to Plane in the own login and has not come in yet (no row in identities) can be
// given in advance. They are worth nothing until they come in as team.
test("permissions: exceptions can be given in advance to whoever is linked and has not come in yet; they are worth nothing until they come in", async t => {
  const { db, roles, store, put } = await setup(t);
  const LINKED = "00000000-0000-4000-8000-0000000000a1", OFF = "00000000-0000-4000-8000-0000000000a2",
    NOPLANE = "00000000-0000-4000-8000-0000000000a3", GUEST2 = "00000000-0000-4000-8000-0000000000a4",
    OTHER_ID = "00000000-0000-4000-8000-0000000000a5";
  const PLANE_OFF = "00000000-0000-4000-8000-0000000000b2", PLANE_OTHER_ID = "00000000-0000-4000-8000-0000000000b5";
  for (const [id, plane, status] of [[LINKED, LINKED, "active"], [OFF, PLANE_OFF, "disabled"], [NOPLANE, null, "active"],
    [GUEST2, GUEST2, "active"], [GUEST, GUEST, "active"], [OTHER_ID, PLANE_OTHER_ID, "active"]])
    await db.run("INSERT INTO oiksys_users VALUES ($1, $2, $3, 0)", [id, plane, status]);
  const seed = user_id => [{ kind: "persona", user_id, app: "mcp", action: "leer", clients: "*" },
    { kind: "persona", user_id, app: "plane", action: "leer", clients: [C1] }];
  // A deactivated person, whoever has no Plane, whoever is not in the own login and a guest who already came in are
  // still 400. And whoever has an OikSys id that differs from their Plane UUID (create + link): on coming in with Plane
  // it would not reach them.
  for (const id of [OFF, NOPLANE, "00000000-0000-4000-8000-0000000000ff", GUEST, OTHER_ID])
    assert.deepEqual((await put(owner, 0, seed(id))).body, { error: "invalid_permissions" }, id);
  assert.deepEqual((await put(owner, 0, seed(LINKED))).body, { version: 2 }, "linked and not yet in: it is saved and audited");
  assert.deepEqual((await put(owner, 2, seed(GUEST2))).body, { version: 4 });
  assert.deepEqual((await store.read(owner)).body.exceptions[LINKED], { mcp: { leer: "*" }, plane: { leer: [C1] } });
  // Before coming in it is worth nothing: with no identities they are an unknown person.
  assert.equal(await store.person(LINKED), null);
  assert.deepEqual(await store.check(LINKED, "mcp", "leer"), { permitido: false, fuente: "ninguna" });
  // They come in as team (roles.seen on connecting Plane): the exceptions become valid by themselves, with no role.
  await roles.seen({ id: LINKED, display_name: "Sembrada antes", is_guest: false });
  assert.deepEqual(await store.check(LINKED, "mcp", "leer"), { permitido: true, fuente: "persona" });
  assert.deepEqual(await store.check(LINKED, "plane", "leer", C1), { permitido: true, fuente: "persona" });
  assert.deepEqual(await store.check(LINKED, "plane", "leer", C2), { permitido: false, fuente: "persona" });
  // They come in as a guest: client, with no permissions, even with saved exceptions.
  await roles.seen({ id: GUEST2, display_name: "Invitada", is_guest: true });
  assert.deepEqual(await store.check(GUEST2, "mcp", "leer"), { permitido: false, fuente: "ninguna" });
  assert.deepEqual((await store.person(GUEST2)).permisos, {});
  // And what was given in advance is deleted on coming in as a guest, with its audit line: it does not stay latent.
  assert.equal((await store.read(owner)).body.exceptions[GUEST2], undefined);
  assert.deepEqual(await db.query(`SELECT actor_id, target_id, app, action, new_clients FROM permisos_audit
    WHERE actor_id='bff:alta-invitada' ORDER BY app, action`), [
    { actor_id: "bff:alta-invitada", target_id: GUEST2, app: "mcp", action: "leer", new_clients: null },
    { actor_id: "bff:alta-invitada", target_id: GUEST2, app: "plane", action: "leer", new_clients: null }]);
  // If they are deactivated later, they are nobody again.
  await db.run("UPDATE oiksys_users SET status='disabled' WHERE id=$1", [LINKED]);
  assert.equal(await store.person(LINKED), null);
});

// What was given in advance to somebody who then came in as a guest can still be withdrawn (clients: null), and undoing
// the advance uses that PUT. Withdrawing is always valid; granting is not.
test("permissions: what was given in advance to somebody who came in as a guest can be withdrawn, and not granted again", async t => {
  const { db, store, put } = await setup(t);
  const id = "00000000-0000-4000-8000-0000000000a4";
  await db.run("INSERT INTO oiksys_users VALUES ($1, $1, 'active', 0)", [id]);
  const changes = [{ kind: "persona", user_id: id, app: "mcp", action: "leer", clients: "*" }];
  assert.equal((await put(owner, 0, changes)).status, 200);
  await db.run("INSERT INTO identities VALUES ($1, 'Cliente', true)", [id]);
  const version = await store.version();
  const rollback = await put(owner, version, [{ ...changes[0], clients: null }]);
  assert.equal(rollback.status, 200, "the exception given in advance can still be withdrawn");
  assert.equal((await store.read(owner)).body.exceptions[id], undefined);
  // Granting to the guest is still 400.
  assert.deepEqual((await put(owner, rollback.body.version, changes)).body, { error: "invalid_permissions" });
});

test("permissions: withdrawing is valid for anybody and grants nothing; what was given in advance does not come back if the guest becomes team", async t => {
  const { db, roles, store, put } = await setup(t);
  const SEED = "00000000-0000-4000-8000-0000000000a6", OTHER_ID = "00000000-0000-4000-8000-0000000000a7";
  await db.run("INSERT INTO oiksys_users VALUES ($1, $1, 'active', 0), ($2, '00000000-0000-4000-8000-0000000000b7', 'active', 0)", [SEED, OTHER_ID]);
  const retire = user_id => ({ kind: "persona", user_id, app: "mcp", action: "editar", clients: null });
  // With nothing to withdraw, 200 with no change or audit: guest, different ids, with no own login or unknown.
  for (const id of [GUEST, OTHER_ID, "00000000-0000-4000-8000-0000000000ff"])
    assert.deepEqual((await put(owner, 0, [retire(id)])).body, { version: 0 }, id);
  assert.deepEqual((await put(owner, 0, [{ ...retire(SEED), clients: "*" }])).body, { version: 1 });
  // They come in as a guest: it is deleted; if Plane makes them a member later, nothing returns to them without a new
  // grant.
  await roles.seen({ id: SEED, display_name: "Invitada", is_guest: true });
  assert.deepEqual((await put(owner, await store.version(), [retire(SEED)])).body, { version: 2 }, "there was nothing left");
  await roles.seen({ id: SEED, display_name: "Ahora equipo", is_guest: false });
  assert.deepEqual(await store.check(SEED, "mcp", "editar"), { permitido: false, fuente: "ninguna" });
});

// Withdrawing from the guest what was given in advance and a PUT queue on the permissions lock, and the withdrawal
// raises the version: the PUT with the earlier version gives 409, even if it is for another person. With
// OIKSYS_TEST_PG_URL it runs with real connections; without the lock in roles.seen, that PUT would confirm (200).
test("permissions: the withdrawal from the guest and a PUT wait for each other; the PUT with the earlier version gets 409", async t => {
  const { db, roles, store, put } = await setup(t);
  const SEED = "00000000-0000-4000-8000-0000000000a8";
  await db.run("INSERT INTO oiksys_users VALUES ($1, $1, 'active', 0)", [SEED]);
  assert.deepEqual((await put(owner, 0, [{ kind: "persona", user_id: SEED, app: "mcp", action: "leer", clients: "*" }])).body, { version: 1 });
  let release, entered;
  const gate = new Promise(r => { release = r; }), inside = new Promise(r => { entered = r; });
  const original = store.withdrawSeeded.bind(store);
  store.withdrawSeeded = async (tx, id) => { entered(); await gate; return original(tx, id); };
  const seen = roles.seen({ id: SEED, display_name: "Invitada", is_guest: true });
  await inside;   // the withdrawal already has the lock and has not written yet
  const stale = put(owner, 1, [{ kind: "persona", user_id: PAID, app: "mcp", action: "leer", clients: "*" }]);
  await new Promise(r => setTimeout(r, 300));
  release();
  await seen;
  assert.deepEqual(await stale, { status: 409, body: { error: "version_conflict", version: 2 } });
  assert.equal(await store.version(), 2);
  assert.equal((await store.read(owner)).body.exceptions[SEED], undefined);
});

test('agent app actions are independent and absent from wildcard service snapshots', async t => {
  const { store, put } = await setup(t);
  const services = parseServices(JSON.stringify({ mcp: { token_sha256: tokenHash('synthetic-token-for-mcp'), apps: ['*'] },
    agente: { token_sha256: tokenHash('synthetic-token-for-agent'), apps: ['agente'] } }));
  assert.equal(services.get('mcp').apps.includes('agente'), false);
  assert.deepEqual(services.get('agente').apps, ['agente']);
  const read = await store.read(owner);
  assert.deepEqual(read.body.app_actions.agente, ['usar', 'contexto', 'crear', 'administrar']);
  assert.equal((await put(owner, 0, [{ kind: 'rol', role: 'paid', app: 'agente', action: 'leer', clients: '*' }])).status, 400);
  assert.equal((await put(owner, 0, [{ kind: 'rol', role: 'paid', app: 'plane', action: 'usar', clients: '*' }])).status, 400);
  assert.equal((await put(owner, 0, [{ kind: 'rol', role: 'paid', app: 'agente', action: 'usar', clients: '*' }])).status, 200);
  assert.deepEqual(await store.check(PAID, 'agente', 'usar'), { permitido: true, fuente: 'rol' });
  assert.deepEqual(await store.check(PAID, 'agente', 'crear'), { permitido: false, fuente: 'ninguna' });
  assert.equal((await put(owner, 1, [{ kind: 'persona', user_id: PAID, app: 'agente', action: 'usar', clients: [] }])).status, 200);
  assert.deepEqual(await store.check(PAID, 'agente', 'usar'), { permitido: false, fuente: 'persona' });
});

test('agent subjects have independent grants and deletion revokes them atomically', async t => {
  const { db, store, put } = await setup(t);
  const a = 'ag_aaaaaaaaaaaaaaaaaaaa', b = 'ag_bbbbbbbbbbbbbbbbbbbb';
  await store.setAgent(a, 'Synthetic A', 'active'); await store.setAgent(b, 'Synthetic B', 'paused');
  assert.equal((await put(owner, 0, [{ kind: 'agente', agent_id: a, app: 'plane', action: 'editar', clients: '*' }])).body.error, 'agent_action_not_enabled');
  assert.equal((await put(owner, 0, [{ kind: 'agente', agent_id: a, app: 'mcp', action: 'leer', clients: '*' }])).status, 400);
  assert.equal((await put(owner, 0, [{ kind: 'agente', agent_id: a, app: 'plane', action: 'leer', clients: '*' },
    { kind: 'agente', agent_id: b, app: 'anuncios', action: 'leer', clients: '*' }])).status, 200);
  assert.deepEqual(await store.checkAgent(a, 'plane', 'leer', null), { permitido: true, fuente: 'agente' });
  assert.deepEqual(await store.checkAgent(b, 'anuncios', 'leer', null), { permitido: false, fuente: 'ninguna' });
  assert.deepEqual(await store.checkAgent(a, 'anuncios', 'leer', null), { permitido: false, fuente: 'ninguna' });
  assert.equal((await put(owner, 0, [{kind:'agente', agent_id:a, app:'plane', action:'leer', clients:null}])).status, 409);
  assert.equal((await put(owner, 2, [{kind:'agente', agent_id:a, app:'plane', action:'leer', clients:null}])).status, 200);
  assert.deepEqual(await store.checkAgent(a, 'plane', 'leer', null), { permitido: false, fuente: 'ninguna' });
  assert.equal((await put(owner, 3, [{kind:'agente', agent_id:a, app:'plane', action:'leer', clients:'*'}])).status, 200);
  await store.setAgent(a, 'Synthetic A', 'deleted');
  assert.deepEqual(await store.checkAgent(a, 'plane', 'leer', null), { permitido: false, fuente: 'ninguna' });
  assert.equal((await db.query('SELECT * FROM agent_grants WHERE agent_id=$1', [a])).length, 0);
  assert.equal((await store.read(owner)).body.version, 5);
  assert.equal(await store.setAgent(a, 'Synthetic A', 'active'), false);
});


test('agent service routes isolate scopes and check active subjects', async t => {
  const { store, put } = await setup(t), { origin, get, tokens } = await service(t, store);
  const id = 'ag_aaaaaaaaaaaaaaaaaaaa', route = `/internal/permisos/v1/agentes/${id}`;
  const set = token => fetch(origin + route, { method: 'PUT', headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' }, body: JSON.stringify({name:'Synthetic', state:'active'}) });
  assert.equal((await set(tokens.mcp)).status, 403);
  assert.equal((await set(tokens.agente)).status, 204);
  assert.equal((await put(owner, 0, [{kind:'agente', agent_id:id, app:'plane', action:'leer', clients:'*'}])).status, 200);
  assert.deepEqual((await (await get(route, tokens.agente)).json()).permisos, {plane:{leer:'*'}});
  const query = new URLSearchParams({agente:id, app:'plane', accion:'leer'});
  assert.deepEqual(await (await get('/internal/permisos/v1/comprobar?' + query, tokens.mcp)).json(), {schema_version:'oiksys.permisos.v1', permitido:true, fuente:'agente'});
  query.set('persona', PAID); assert.equal((await get('/internal/permisos/v1/comprobar?' + query, tokens.mcp)).status, 400);
  await put(owner, 1, [{kind:'rol', role:'paid', app:'agente', action:'usar', clients:'*'}]);
  const snap = await (await get(`/internal/permisos/v1/personas/${PAID}`, tokens.mcp)).json();
  assert.equal(Object.hasOwn(snap.permisos, 'agente'), false);
});

test("directory grants use active client IDs and agree across the panel, tools and connector", async t => {
  const { db, store, put } = await setup(t);
  const registry = new ClientRegistry(db), create = name => registry.create(OWNER, { name }, async () => true);
  const a = await registry.create(OWNER, { name: "First", plane_project_id: C1 }, async () => true);
  const b = await create("Second"), retired = await create("Former");
  await registry.update(OWNER, retired.id, { version: retired.version, state: "archived" }, async () => true);
  const { get, tokens } = await service(t, store);
  const { myPermissions } = await import("../src/my-permissions.mjs");
  const directory = { app: "clientes", action: "leer" };
  const role = { ...directory, kind: "rol", role: "paid", clients: [a.id] };
  const override = { ...directory, kind: "persona", user_id: OTHER, clients: [b.id] };
  const panel = (await store.read(owner)).body;
  assert.deepEqual(panel.apps.find(app => app.id === "clientes"), { id: "clientes", label: "Clientes", por_cliente: true });
  assert.deepEqual(panel.app_actions.clientes, ["leer"]);
  for (const change of [{ clients: [C1] }, { action: "editar" }, { action: "borrar" }])
    assert.equal((await put(owner, 0, [{ ...role, ...change }])).status, 400);
  assert.equal((await put(owner, 0, [role, override])).status, 200);
  const api = (path, token = tokens.mcp) => get("/internal/permisos/v1/" + path, token);
  const query = persona => new URLSearchParams({ persona, app: "clientes", accion: "leer" });
  for (const [id, granted] of [[PAID, a.id], [OTHER, b.id], [GUEST, null]]) {
    const expected = granted ? [granted] : [];
    const result = await api("clientes?" + query(id));
    assert.equal(result.status, 200);
    assert.deepEqual((await result.json()).clientes, expected);
    if (granted) {
      const tools = await myPermissions(store, id);
      assert.deepEqual(tools.apps.find(app => app.id === "clientes").actions.leer.clients, expected);
    }
    for (const client of [a, b]) {
      const check = await api("comprobar?" + query(id) + "&cliente=" + client.id);
      assert.equal(check.status, 200);
      assert.equal((await check.json()).permitido, client.id === granted);
    }
  }
  assert.equal((await api("clientes?" + query(PAID), tokens.anuncios)).status, 403);
  assert.equal((await api("comprobar?" + query(PAID) + "&cliente=" + C1)).status, 400);
  assert.equal((await api("comprobar?persona=" + PAID + "&app=clientes&accion=editar")).status, 400);
  assert.equal((await put(owner, 2, [{ ...role, clients: "*" }])).status, 200);
  for (const id of [C1, retired.id, "cl_00000000000000000000000000"])
    assert.equal((await store.check(PAID, "clientes", "leer", id)).permitido, false);
  assert.deepEqual((await store.clients(PAID, "clientes", "leer")).clientes, [a.id, b.id].sort());
  assert.equal((await put(owner, 3, [{ ...override, user_id: PAID, clients: [] }])).status, 200);
  assert.equal((await store.check(PAID, "clientes", "leer", a.id)).permitido, false);
});

test("with Plane, two people see exactly their own client in the portal and through the connector", async t => {
  const { db, store } = await setup(t);
  const registry = new ClientRegistry(db);
  const { myClients } = await import("../src/my-clients.mjs");
  const { get, tokens } = await service(t, store);
  const pairs = [[PAID, C1], [OTHER, C2]];
  const clients = [];
  for (const [id, project] of pairs) {
    const client = await registry.create(OWNER, { name: "Shop " + (clients.length + 1), plane_project_id: project }, async () => true);
    clients.push(client);
    await db.run("INSERT INTO permisos_persona VALUES ($1,'plane','leer',$2,$3,0),($1,'clientes','leer',$2,$3,0)", [id, JSON.stringify([client.id]), OWNER]);
  }
  for (const [index, [persona, project]] of pairs.entries()) {
    const visible = await myClients(store, { id: persona, projects: [{ id: project }] }, true);
    assert.deepEqual(visible.clients.map(row => row.id), [clients[index].id]);
    for (const [other, client] of clients.entries()) for (const asked of [client.id, client.plane.project_id]) {
      const query = new URLSearchParams({ persona, cliente: asked, app: "plane", accion: "leer" });
      const response = await get("/internal/permisos/v1/comprobar?" + query, tokens.mcp);
      assert.equal(response.status, 200);
      assert.equal((await response.json()).permitido, other === index);
    }
  }
});

test("a handover checks the disabled assignment, roles, active clients and the whole batch before saving", async t => {
  const { db, roles, store, put } = await setup(t), registry = new ClientRegistry(db);
  const a = (await registry.create(OWNER, { name: "First", plane_project_id: C1 }, async () => true)).id;
  const b = (await registry.create(OWNER, { name: "Second" }, async () => true)).id;
  const { revision } = await registry.list();
  await db.run("INSERT INTO role_assignments VALUES ($1,'studio',$2,0)", [OTHER, OWNER]);
  await db.run("INSERT INTO oiksys_users (id,status,created) VALUES ($1,'disabled',0),($2,'active',0)", [PAID, OTHER]);
  const grant = (user_id, app, clients, action = "leer") => ({ kind: "persona", user_id, app, clients, action });
  const seed = await put(owner, 0, [grant(PAID, "clientes", [a]), grant(PAID, "crm", [C1, b]),
    { kind: "rol", role: "paid", app: "crm", action: "editar", clients: "*" },
    { kind: "rol", role: "studio", app: "crm", action: "leer", clients: [b] }]);
  assert.equal(seed.status, 200);
  const handover = { from: PAID, revision, roles: { [PAID]: "paid", [OTHER]: "studio" } }, version = seed.body.version;
  const give = (changes, more = {}, actor = owner) => store.update(actor, { handover, version, changes, ...more }, tx => roles.effective(actor, tx));
  const list = grant(OTHER, "clientes", [a]), read = grant(OTHER, "crm", [a, b]), edit = grant(OTHER, "crm", [a], "editar");
  assert.equal(await store.person(PAID), null);
  for (const bad of [[read], [list, { ...read, clients: [a] }], [list, { ...edit, action: "borrar" }],
    [list, grant(OTHER, "mcp", "*")], [list, { ...edit, clients: "*" }], [list, { ...edit, clients: [a, b] }],
    [grant(OTHER, "clientes", [b])], [list, grant(GUEST, "clientes", [a])], [list, grant(ADMIN2, "clientes", [a])]]) {
    assert.ok([400, 409].includes((await give(bad)).status));
  }
  assert.equal((await give([list], { handover: { ...handover, revision: revision - 1 } })).status, 409);
  assert.equal((await give([list], { handover: { ...handover, roles: { ...handover.roles, [OTHER]: "paid" } } })).status, 409);
  assert.equal((await give([list], {}, { id: OTHER, can_manage_roles: false })).status, 403);
  const manager = { id: ADMIN2, can_manage_roles: true };
  assert.equal((await give([list, grant(OWNER, "clientes", [a])], {}, manager)).status, 403);
  // Interrupt after the list is written. Its grant and log must roll back with the failing action.
  await db.run("ALTER TABLE permisos_audit ADD CONSTRAINT stop_action CHECK (handover_from IS NULL OR app='clientes')");
  await assert.rejects(give([list, read, edit]), /stop_action/);
  assert.equal(await store.version(), version);
  assert.equal((await store.exceptions())[OTHER], undefined);
  await db.run("ALTER TABLE permisos_audit DROP CONSTRAINT stop_action");
  const saved = await give([list, read, edit]);
  assert.equal(saved.status, 200);
  assert.equal((await give([list, read, edit])).status, 409);
  assert.equal(await store.version(), version + 3);
  assert.deepEqual((await store.person(OTHER)).permisos.crm, { leer: [a], editar: [a] });
  const log = await auditLog(db, { limit: 10, about: OTHER });
  assert.equal(log.entries.length, 3);
  for (const row of log.entries) assert.deepEqual(row.handover, { from: { id: PAID, display_name: "Paid" }, clients: [a] });
});
