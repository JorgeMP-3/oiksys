// Register of clients of OikSys (oiksys.client-registry.v1).
import { test } from "node:test";
import assert from "node:assert/strict";
import { ClientRegistry, CLIENT_ID, newClientId, parseRegistryServices, registryService, RegistryError } from "../src/clients.mjs";
import { createHash } from "node:crypto";
import { auditLog } from "../src/audit-log.mjs";
import { testDb } from "../test-support/pg.mjs";
import { readFile } from "node:fs/promises";
import { available, migrate, schemaVersion, splitStatements } from "../src/db.mjs";

const P1 = "11111111-1111-4111-8111-111111111111", P2 = "22222222-2222-4222-8222-222222222222";
const ADMIN = "00000000-0000-4000-8000-000000000001";
const yes = async () => true;
async function fails(promise, status, code) {
  await assert.rejects(promise, error => error instanceof RegistryError && error.status === status && error.code === code);
}
async function setup(t) {
  let clock = 1_761_900_000_000;
  const db = await testDb(t);
  return { db, registry: new ClientRegistry(db, () => clock++) };
}

test("the ID: cl_ + 26 of Crockford's base32, 128 bits, different on each creation and never a UUID", () => {
  assert.equal(newClientId(Buffer.alloc(16)), "cl_" + "0".repeat(26));
  assert.equal(newClientId(Buffer.alloc(16, 0xff)), "cl_7" + "z".repeat(25));
  const ids = new Set(Array.from({ length: 500 }, () => newClientId()));
  assert.equal(ids.size, 500);
  for (const id of ids) assert.match(id, CLIENT_ID);
  assert.doesNotMatch(P1, CLIENT_ID);
  assert.doesNotMatch("cl_" + "i".repeat(26), CLIENT_ID, "no i, l, o or u");
});

test("creation, read and revision: the link in force and what a module sees", async t => {
  const { registry } = await setup(t);
  assert.deepEqual(await registry.list(), { schema_version: "oiksys.client-registry.v1", revision: 0, clients: [] });
  const a = await registry.create(ADMIN, { name: "  Óptica A ", plane_project_id: P1.toUpperCase() }, yes);
  const b = await registry.create(ADMIN, { name: "Sin Plane" }, yes);
  assert.match(a.id, CLIENT_ID);
  assert.equal(a.name, "Óptica A");
  assert.deepEqual(a.plane, { project_id: P1, link_version: 1, linked_at: a.created_at });
  assert.equal(b.plane, null);
  assert.equal(a.version, 1);
  const list = await registry.list();
  assert.equal(list.revision, 2);
  assert.deepEqual(list.clients.map(c => c.id), [a.id, b.id].sort());
});

test("validation of the creation and of the change: 400 invalid_client", async t => {
  const { registry } = await setup(t);
  for (const body of [null, [], {}, { name: "" }, { name: "  " }, { name: "a@b" }, { name: "x".repeat(201) }, { name: "a\nb" },
    { name: "A", plane_project_id: "no-uuid" }, { name: "A", plane_project_id: "cl_" + "0".repeat(26) }, { name: "A", extra: 1 },
    { name: "A", reason: "r".repeat(501) }])
    await fails(registry.create(ADMIN, body, yes), 400, "invalid_client");
  const a = await registry.create(ADMIN, { name: "A" }, yes);
  for (const body of [{ name: "B" }, { version: "1", name: "B" }, { version: 1 }, { version: 1, name: "A" }, { version: 1, state: "borrado" },
    { version: 1, plane_project_id: null }, { version: 1, id: "x" }])
    await fails(registry.update(ADMIN, a.id, body, yes), 400, "invalid_client");
  await fails(registry.update(ADMIN, P1, { version: 1, name: "B" }, yes), 404, "not_found");
  await fails(registry.update(ADMIN, newClientId(), { version: 1, name: "B" }, yes), 404, "not_found");
  assert.equal((await registry.list()).revision, 1, "what is rejected does not raise the revision");
});

test("versioned link: change, unlink, return; a project belongs to its first client for ever", async t => {
  const { registry } = await setup(t);
  const a = await registry.create(ADMIN, { name: "A", plane_project_id: P1 }, yes);
  const b = await registry.create(ADMIN, { name: "B" }, yes);
  await assert.rejects(registry.create(ADMIN, { name: "C", plane_project_id: P1 }, yes),
    error => error.status === 409 && error.code === "plane_project_taken" && error.extra.client_id === a.id);
  await fails(registry.update(ADMIN, b.id, { version: 1, plane_project_id: P1 }, yes), 409, "plane_project_taken");
  const archived = await registry.update(ADMIN, a.id, { version: 1, state: "archived" }, yes);
  assert.equal(archived.state, "archived");
  assert.deepEqual(archived.plane.project_id, P1, "archiving does not release the link");
  await fails(registry.update(ADMIN, b.id, { version: 1, plane_project_id: P1 }, yes), 409, "plane_project_taken");
  const moved = await registry.update(ADMIN, a.id, { version: 2, plane_project_id: P2, reason: "proyecto nuevo" }, yes);
  assert.deepEqual([moved.version, moved.plane.project_id, moved.plane.link_version], [3, P2, 2]);
  assert.deepEqual(moved.plane_history, [P1, P2].sort(), "P1 is still A's even though it is no longer their link");
  const unlinked = await registry.update(ADMIN, a.id, { version: 3, plane_project_id: null }, yes);
  assert.equal(unlinked.plane, null);
  assert.deepEqual(unlinked.plane_history, [P1, P2].sort());
  // Neither unlinked nor with another project: P1 and P2 never pass to B (the data a module kept under them is A's).
  for (const project of [P1, P2])
    await assert.rejects(registry.update(ADMIN, b.id, { version: 1, plane_project_id: project }, yes),
      error => error.code === "plane_project_taken" && error.extra.client_id === a.id);
  await assert.rejects(registry.create(ADMIN, { name: "C", plane_project_id: P2 }, yes), error => error.code === "plane_project_taken");
  // A can return to their earlier project.
  const back = await registry.update(ADMIN, a.id, { version: 4, plane_project_id: P1 }, yes);
  assert.deepEqual([back.plane.project_id, back.plane.link_version], [P1, 4]);
  assert.deepEqual((await registry.list()).clients.find(c => c.id === b.id).plane_history, []);
  const history = await registry.history(a.id);
  assert.equal(history.schema_version, "oiksys.client-registry.links.v1");
  assert.deepEqual(history.links.map(l => [l.link_version, l.project_id, l.to === null, l.actor, l.reason]),
    [[4, P1, true, ADMIN, null], [3, null, false, ADMIN, null], [2, P2, false, ADMIN, "proyecto nuevo"], [1, P1, false, ADMIN, null]]);
  await fails(registry.history("cl_nada"), 404, "not_found");
});

test("409 version_conflict with the version in force; it is never overwritten", async t => {
  const { registry } = await setup(t);
  const a = await registry.create(ADMIN, { name: "A" }, yes);
  await registry.update(ADMIN, a.id, { version: 1, name: "B" }, yes);
  await assert.rejects(registry.update(ADMIN, a.id, { version: 1, name: "C" }, yes),
    error => error.code === "version_conflict" && error.extra.version === 2);
  assert.equal((await registry.list()).clients[0].name, "B");
});

test("the authority is checked inside the transaction: without it nothing is written", async t => {
  const { db, registry } = await setup(t);
  let seen = null;
  const no = async tx => { seen = (await tx.query("SELECT count(*)::int AS n FROM oiksys_clients"))[0].n; return false; };
  await fails(registry.create(ADMIN, { name: "A", plane_project_id: P1 }, no), 403, "forbidden");
  assert.equal(seen, 0, "authorized receives the transaction");
  assert.equal((await registry.list()).revision, 0);
  assert.equal((await db.query("SELECT count(*)::int AS n FROM oiksys_client_audit"))[0].n, 0);
});

test("the audit goes into oiksys.audit.v1 with kind cliente", async t => {
  const { db, registry } = await setup(t);
  const a = await registry.create(ADMIN, { name: "A", plane_project_id: P1 }, yes);
  await registry.update(ADMIN, a.id, { version: 1, name: "B", state: "archived" }, yes);
  const log = await auditLog(db, { limit: 50, before: null });
  const mine = log.entries.filter(e => e.kind === "cliente");
  assert.deepEqual(mine.map(e => e.action).sort(), ["client_archived", "client_created", "client_renamed", "plane_linked"]);
  const renamed = mine.find(e => e.action === "client_renamed");
  assert.deepEqual([renamed.client, renamed.before, renamed.after, renamed.actor.id], [{ id: a.id, name: "B" }, "A", "B", ADMIN]);
  const page = await auditLog(db, { limit: 2, before: null });
  assert.match(page.next, /^\d+:cliente:\d+$/);
});

test("first load: a trial that writes nothing, then idempotent by project and warns of a different name", async t => {
  const { registry } = await setup(t);
  const entries = [{ plane_project_id: P1, name: "A" }, { plane_project_id: P2, name: "B" }];
  const rehearsal = await registry.seed(entries);
  assert.deepEqual(rehearsal.map(r => r.action), ["created", "created"]);
  assert.equal((await registry.list()).clients.length, 0, "the trial leaves nothing");
  const first = await registry.seed(entries, { apply: true });
  const again = await registry.seed([{ plane_project_id: P1, name: "A" }, { plane_project_id: P2, name: "Otro" }], { apply: true });
  assert.deepEqual(again.map(r => [r.action, r.id]), [["exists", first[0].id], ["exists_other_name", first[1].id]]);
  const list = await registry.list();
  assert.equal(list.clients.length, 2);
  assert.deepEqual(list.clients.map(c => c.plane.project_id).sort(), [P1, P2]);
  // A project that the client no longer has in force is still theirs: another client is not created for it.
  await registry.update(ADMIN, first[0].id, { version: 1, plane_project_id: null }, yes);
  assert.deepEqual((await registry.seed([{ plane_project_id: P1, name: "A" }], { apply: true })).map(r => [r.action, r.id]), [["exists", first[0].id]]);
  for (const bad of [[], [{ plane_project_id: P1, name: "A" }, { plane_project_id: P1, name: "B" }], [{ name: "A" }]])
    await fails(registry.seed(bad), 400, "invalid_client");
});

test("service credentials: the permissions file with client_registry; only the hash", () => {
  const hash = token => createHash("sha256").update(token).digest("hex");
  const services = parseRegistryServices(JSON.stringify({
    anuncios: { token_sha256: hash("token-anuncios-sintetico"), apps: ["anuncios"], client_registry: "read" },
    tableros: { token_sha256: hash("token-tableros-sintetico"), apps: ["tableros"] } }));
  assert.equal(registryService(services, "Bearer token-anuncios-sintetico").read, true);
  assert.equal(registryService(services, "Bearer token-tableros-sintetico").read, false);
  for (const header of [undefined, "", "Bearer otro-token-cualquiera", "Basic token-anuncios-sintetico", "Bearer corto"])
    assert.equal(registryService(services, header), null);
  for (const bad of [{}, [], { A: { token_sha256: hash("x") } }, { a: { token_sha256: "nohex" } }, { a: { token_sha256: hash("x"), client_registry: "write" } },
    { a: { token_sha256: hash("x") }, b: { token_sha256: hash("x") } }])
    assert.throws(() => parseRegistryServices(JSON.stringify(bad)));
});

test("permissions bridge: a cl_ that does not exist is denied before the wildcard; no crossed membership", async () => {
  const { clientAllowed, registryIndex } = await import("../src/clients.mjs");
  const A = newClientId(), B = newClientId(), UNLINKED = newClientId(), NOBODY = newClientId();
  const P3 = "33333333-3333-4333-8333-333333333333", ORPHAN = "44444444-4444-4444-8444-444444444444";
  // A had P1 and now has P2; B has P3; UNLINKED has no project.
  const index = registryIndex([{ id: A, plane_history: [P1, P2] }, { id: B, plane_history: [P3] }, { id: UNLINKED, plane_history: [] }]);
  const allowed = (scope, asked) => clientAllowed(scope, asked, index);
  // The client that does not exist: not with "*", nor with lists, nor named as it is.
  for (const scope of ["*", [NOBODY], [P1, NOBODY], []]) assert.equal(allowed(scope, NOBODY), false, JSON.stringify(scope));
  for (const asked of ["cl_mal", "", null, 42, "no-uuid"]) assert.equal(allowed("*", asked), false);
  // "*" grants the existing ones and the orphan UUID (compatible with today's).
  for (const asked of [A, B, UNLINKED, P1, P3, ORPHAN]) assert.equal(allowed("*", asked), true);
  // The four combinations of UUID and cl_ on the same client; P1 is still A's after the change to P2.
  for (const [scope, asked] of [[[A], A], [[A], P2], [[P2], A], [[P1], A], [[P1], P2], [[P2.toUpperCase()], P1]]) assert.equal(allowed(scope, asked), true);
  // Crossed membership: a permission on A never opens B, in any form.
  for (const scope of [[A], [P1], [P2]]) for (const asked of [B, P3]) assert.equal(allowed(scope, asked), false);
  // A client with no project: only "*" or its cl_. An orphan UUID: only itself, never a cl_ or the other way round.
  assert.equal(allowed([P1, P3], UNLINKED), false); assert.equal(allowed([UNLINKED], UNLINKED), true);
  assert.equal(allowed([ORPHAN], ORPHAN), true); assert.equal(allowed([ORPHAN], A), false); assert.equal(allowed([A], ORPHAN), false);
  // Denied by default: an empty scope, a malformed one or one with a cl_ that does not exist and matches nothing.
  for (const scope of [[], null, undefined, "todo", [NOBODY]]) assert.equal(allowed(scope, A), false);
});

// Migration 9 is applied on a database that is already at the previous one and has data, without touching
// anything from before. It uses the real migrations of the tree: the chain 1…8 → 9.
test("migration 9 is applied on a database at the previous version, with data, and does not touch what there was", async t => {
  const db = await testDb(t, { empty: true });
  const all = await available();
  assert.equal(all.find(m => m.version === 9).name, "9_client_registry.sql");
  await db.tx(async tx => {
    await tx.query("CREATE TABLE schema_migrations (version integer PRIMARY KEY, name text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())");
    for (const { version, name } of all.filter(m => m.version <= 8)) {
      for (const statement of splitStatements(await readFile(new URL(`../src/migrations/${name}`, import.meta.url), "utf8"))) await tx.query(statement);
      await tx.query("INSERT INTO schema_migrations (version, name) VALUES ($1, $2)", [version, name]);
    }
  });
  assert.equal(await schemaVersion(db), 8);
  await db.run("INSERT INTO settings (key, value, updated_by, updated_at) VALUES ('x', '\"1\"', $1, 1)", [ADMIN]);
  await db.run("INSERT INTO identities (user_id, name, is_guest) VALUES ($1, 'Ana', false)", [ADMIN]);
  const tables = "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' ORDER BY 1";
  const before = (await db.query(tables)).map(row => row.table_name);
  const dump = async () => JSON.stringify([await db.query("SELECT * FROM settings"), await db.query("SELECT user_id, name, is_guest FROM identities")]);
  const rows = await dump();

  assert.deepEqual(await migrate(db), [9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40, 41, 42, 43, 44, 45, 46, 47, 48, 49, 50, 51, 52, 53, 54, 55, 56, 57, 58, 59]);
  assert.deepEqual(await migrate(db), [], "repeating does nothing");
  assert.equal(await schemaVersion(db), 59);
  const after = (await db.query(tables)).map(row => row.table_name);
  assert.deepEqual(after.filter(name => !before.includes(name)).sort(),
    ["adopted_resend_audit", "adopted_resend_requests", "agent_audit", "agent_grants", "agent_subjects", "departure_checks", "departure_programs", "emergency_codes", "emergency_issuances", "eventos_avisos", "eventos_salida", "eventos_salida_poda", "invitation_audit", "invitations", "jev_estado", "legacy_tool_person_grants", "legacy_tool_role_grants", "local_membership", "local_membership_audit", "local_membership_mode", "local_membership_seed", "mcp_consent_bindings", "mcp_consent_receipts", "mfa_people_audit", "mfa_required_people", "mfa_sync_queue", "oiksys_app_read_grants", "oiksys_app_reads", "oiksys_client_audit", "oiksys_client_cards", "oiksys_client_contacts", "oiksys_client_contacts_removed", "oiksys_client_plane_links", "oiksys_client_registry", "oiksys_clients", "oiksys_clients_list", "oiksys_context", "oiksys_context_confirmations", "oiksys_context_deletions", "oiksys_context_reads", "oiksys_context_versions", "oiksys_handover_attempts", "oiksys_photos", "oiksys_plane_owners", "oiksys_proposal_log", "oiksys_proposal_parts", "oiksys_proposals", "oiksys_request_log", "oiksys_requests", "oiksys_task_proposal_log", "oiksys_task_proposals", "oiksys_tool_returns", "pending_recoveries", "permisos_cambios", "permisos_herramientas_persona", "permisos_herramientas_rol", "personal_token_audit", "personal_token_rates", "personal_tokens", "plane_confirmations", "problem_deletions", "problem_messages", "problem_pictures", "problem_receipts", "problems", "project_departures", "sonda_principales", "sonda_sesiones", "team_action_attempts", "team_action_confirmations", "team_action_rate", "tool_bundles", "tool_connection_audit", "tool_registry", "view_choices", "view_defaults", "view_defaults_audit", "views", "whatsapp_binding_audit", "whatsapp_bindings"]);
  assert.ok(before.every(name => after.includes(name)));
  assert.equal(await dump(), rows, "the data of 1…8 stays the same");
  const registry = new ClientRegistry(db, () => 1);
  const a = await registry.create(ADMIN, { name: "A", plane_project_id: P1 }, yes);
  assert.deepEqual((await registry.list()).clients.map(c => c.id), [a.id]);
});
