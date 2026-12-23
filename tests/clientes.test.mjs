// Registro de clientes de OikSys (oiksys.client-registry.v1, #261).
import { test } from "node:test";
import assert from "node:assert/strict";
import { ClientRegistry, CLIENT_ID, newClientId, parseRegistryServices, registryService, RegistryError } from "../src/clientes.mjs";
import { createHash } from "node:crypto";
import { auditLog } from "../src/registro.mjs";
import { testDb } from "../test-support/pg.mjs";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { available, fromPglite, migrate, schemaVersion, splitStatements } from "../src/db.mjs";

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

test("el ID: cl_ + 26 base32 de Crockford, de 128 bits, distinto en cada alta y nunca un UUID", () => {
  assert.equal(newClientId(Buffer.alloc(16)), "cl_" + "0".repeat(26));
  assert.equal(newClientId(Buffer.alloc(16, 0xff)), "cl_7" + "z".repeat(25));
  const ids = new Set(Array.from({ length: 500 }, () => newClientId()));
  assert.equal(ids.size, 500);
  for (const id of ids) assert.match(id, CLIENT_ID);
  assert.doesNotMatch(P1, CLIENT_ID);
  assert.doesNotMatch("cl_" + "i".repeat(26), CLIENT_ID, "sin i, l, o ni u");
});

test("alta, lectura y revisión: el vínculo vigente y lo que ve un módulo", async t => {
  const { registry } = await setup(t);
  assert.deepEqual(await registry.list(), { schema_version: "oiksys.client-registry.v1", revision: 0, clients: [] });
  const a = await registry.create(ADMIN, { name: "  Concesionario A ", plane_project_id: P1.toUpperCase() }, yes);
  const b = await registry.create(ADMIN, { name: "Sin Plane" }, yes);
  assert.match(a.id, CLIENT_ID);
  assert.equal(a.name, "Concesionario A");
  assert.deepEqual(a.plane, { project_id: P1, link_version: 1, linked_at: a.created_at });
  assert.equal(b.plane, null);
  assert.equal(a.version, 1);
  const list = await registry.list();
  assert.equal(list.revision, 2);
  assert.deepEqual(list.clients.map(c => c.id), [a.id, b.id].sort());
});

test("validación del alta y del cambio: 400 invalid_client", async t => {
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
  assert.equal((await registry.list()).revision, 1, "lo rechazado no sube la revisión");
});

test("vínculo versionado: cambiar, desvincular, volver; un proyecto es de su primer cliente para siempre", async t => {
  const { registry } = await setup(t);
  const a = await registry.create(ADMIN, { name: "A", plane_project_id: P1 }, yes);
  const b = await registry.create(ADMIN, { name: "B" }, yes);
  await assert.rejects(registry.create(ADMIN, { name: "C", plane_project_id: P1 }, yes),
    error => error.status === 409 && error.code === "plane_project_taken" && error.extra.client_id === a.id);
  await fails(registry.update(ADMIN, b.id, { version: 1, plane_project_id: P1 }, yes), 409, "plane_project_taken");
  const archived = await registry.update(ADMIN, a.id, { version: 1, state: "archived" }, yes);
  assert.equal(archived.state, "archived");
  assert.deepEqual(archived.plane.project_id, P1, "archivar no suelta el vínculo");
  await fails(registry.update(ADMIN, b.id, { version: 1, plane_project_id: P1 }, yes), 409, "plane_project_taken");
  const moved = await registry.update(ADMIN, a.id, { version: 2, plane_project_id: P2, reason: "proyecto nuevo" }, yes);
  assert.deepEqual([moved.version, moved.plane.project_id, moved.plane.link_version], [3, P2, 2]);
  assert.deepEqual(moved.plane_history, [P1, P2].sort(), "P1 sigue siendo de A aunque ya no sea su vínculo");
  const unlinked = await registry.update(ADMIN, a.id, { version: 3, plane_project_id: null }, yes);
  assert.equal(unlinked.plane, null);
  assert.deepEqual(unlinked.plane_history, [P1, P2].sort());
  // Ni desvinculado ni con otro proyecto: P1 y P2 nunca pasan a B (los datos que un módulo guardó bajo ellos son de A).
  for (const project of [P1, P2])
    await assert.rejects(registry.update(ADMIN, b.id, { version: 1, plane_project_id: project }, yes),
      error => error.code === "plane_project_taken" && error.extra.client_id === a.id);
  await assert.rejects(registry.create(ADMIN, { name: "C", plane_project_id: P2 }, yes), error => error.code === "plane_project_taken");
  // A sí puede volver a su proyecto de antes.
  const back = await registry.update(ADMIN, a.id, { version: 4, plane_project_id: P1 }, yes);
  assert.deepEqual([back.plane.project_id, back.plane.link_version], [P1, 4]);
  assert.deepEqual((await registry.list()).clients.find(c => c.id === b.id).plane_history, []);
  const history = await registry.history(a.id);
  assert.equal(history.schema_version, "oiksys.client-registry.links.v1");
  assert.deepEqual(history.links.map(l => [l.link_version, l.project_id, l.to === null, l.actor, l.reason]),
    [[4, P1, true, ADMIN, null], [3, null, false, ADMIN, null], [2, P2, false, ADMIN, "proyecto nuevo"], [1, P1, false, ADMIN, null]]);
  await fails(registry.history("cl_nada"), 404, "not_found");
});

test("409 version_conflict con la versión vigente; nunca se pisa", async t => {
  const { registry } = await setup(t);
  const a = await registry.create(ADMIN, { name: "A" }, yes);
  await registry.update(ADMIN, a.id, { version: 1, name: "B" }, yes);
  await assert.rejects(registry.update(ADMIN, a.id, { version: 1, name: "C" }, yes),
    error => error.code === "version_conflict" && error.extra.version === 2);
  assert.equal((await registry.list()).clients[0].name, "B");
});

test("la autoridad se comprueba dentro de la transacción: sin ella no se escribe nada", async t => {
  const { db, registry } = await setup(t);
  let seen = null;
  const no = async tx => { seen = (await tx.query("SELECT count(*)::int AS n FROM oiksys_clients"))[0].n; return false; };
  await fails(registry.create(ADMIN, { name: "A", plane_project_id: P1 }, no), 403, "forbidden");
  assert.equal(seen, 0, "authorized recibe la transacción");
  assert.equal((await registry.list()).revision, 0);
  assert.equal((await db.query("SELECT count(*)::int AS n FROM oiksys_client_audit"))[0].n, 0);
});

test("la auditoría entra en oiksys.audit.v1 con kind cliente", async t => {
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

test("alta inicial: ensayo sin escribir, después idempotente por proyecto y avisa del nombre distinto", async t => {
  const { registry } = await setup(t);
  const entries = [{ plane_project_id: P1, name: "A" }, { plane_project_id: P2, name: "B" }];
  const rehearsal = await registry.seed(entries);
  assert.deepEqual(rehearsal.map(r => r.action), ["created", "created"]);
  assert.equal((await registry.list()).clients.length, 0, "el ensayo no deja nada");
  const first = await registry.seed(entries, { apply: true });
  const again = await registry.seed([{ plane_project_id: P1, name: "A" }, { plane_project_id: P2, name: "Otro" }], { apply: true });
  assert.deepEqual(again.map(r => [r.action, r.id]), [["exists", first[0].id], ["exists_other_name", first[1].id]]);
  const list = await registry.list();
  assert.equal(list.clients.length, 2);
  assert.deepEqual(list.clients.map(c => c.plane.project_id).sort(), [P1, P2]);
  // Un proyecto que el cliente ya no tiene vigente sigue siendo suyo: no se crea otro cliente para él.
  await registry.update(ADMIN, first[0].id, { version: 1, plane_project_id: null }, yes);
  assert.deepEqual((await registry.seed([{ plane_project_id: P1, name: "A" }], { apply: true })).map(r => [r.action, r.id]), [["exists", first[0].id]]);
  for (const bad of [[], [{ plane_project_id: P1, name: "A" }, { plane_project_id: P1, name: "B" }], [{ name: "A" }]])
    await fails(registry.seed(bad), 400, "invalid_client");
});

test("credenciales de servicio: el fichero de permisos con client_registry; solo el hash", () => {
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

test("puente de permisos: un cl_ inexistente se deniega antes del comodín; sin pertenencia cruzada", async () => {
  const { clientAllowed, registryIndex } = await import("../src/clientes.mjs");
  const A = newClientId(), B = newClientId(), SIN = newClientId(), NADIE = newClientId();
  const P3 = "33333333-3333-4333-8333-333333333333", HUERFANO = "44444444-4444-4444-8444-444444444444";
  // A tuvo P1 y ahora tiene P2; B tiene P3; SIN no tiene proyecto.
  const index = registryIndex([{ id: A, plane_history: [P1, P2] }, { id: B, plane_history: [P3] }, { id: SIN, plane_history: [] }]);
  const allowed = (scope, asked) => clientAllowed(scope, asked, index);
  // El cliente inexistente: ni con "*", ni con listas, ni nombrado tal cual.
  for (const scope of ["*", [NADIE], [P1, NADIE], []]) assert.equal(allowed(scope, NADIE), false, JSON.stringify(scope));
  for (const asked of ["cl_mal", "", null, 42, "no-uuid"]) assert.equal(allowed("*", asked), false);
  // "*" concede los existentes y el UUID huérfano (compatibilidad con lo de hoy).
  for (const asked of [A, B, SIN, P1, P3, HUERFANO]) assert.equal(allowed("*", asked), true);
  // Las cuatro combinaciones UUID/cl_ sobre el mismo cliente; P1 sigue siendo de A tras el cambio a P2.
  for (const [scope, asked] of [[[A], A], [[A], P2], [[P2], A], [[P1], A], [[P1], P2], [[P2.toUpperCase()], P1]]) assert.equal(allowed(scope, asked), true);
  // Pertenencia cruzada: un permiso sobre A nunca abre B, en ninguna forma.
  for (const scope of [[A], [P1], [P2]]) for (const asked of [B, P3]) assert.equal(allowed(scope, asked), false);
  // Cliente sin proyecto: solo "*" o su cl_. UUID huérfano: solo él mismo, nunca un cl_ ni al revés.
  assert.equal(allowed([P1, P3], SIN), false); assert.equal(allowed([SIN], SIN), true);
  assert.equal(allowed([HUERFANO], HUERFANO), true); assert.equal(allowed([HUERFANO], A), false); assert.equal(allowed([A], HUERFANO), false);
  // Denegación por defecto: alcance vacío, mal formado o con un cl_ inexistente que no coincide con nada.
  for (const scope of [[], null, undefined, "todo", [NADIE]]) assert.equal(allowed(scope, A), false);
});

// Plataforma (#272): la 9 se aplica sobre una base que ya está en la anterior y tiene datos, sin tocar nada de
// lo de antes. Usa las migraciones reales del árbol: la cadena 1…8 → 9 de producción (7_acceso, 8_permisos de #276).
test("la 9 se aplica sobre la base en la versión anterior, con datos, y no toca lo que había", async t => {
  const base = await PGlite.create({ parsers: { 20: Number } });
  t.after(() => base.close());
  const db = fromPglite(base);
  const all = await available();
  assert.equal(all.find(m => m.version === 9).name, "9_registro_clientes.sql");
  await db.tx(async tx => {
    await tx.query("CREATE TABLE schema_migrations (version integer PRIMARY KEY, name text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())");
    for (const { version, name } of all.filter(m => m.version <= 8)) {
      for (const statement of splitStatements(await readFile(new URL(`../src/migraciones/${name}`, import.meta.url), "utf8"))) await tx.query(statement);
      await tx.query("INSERT INTO schema_migrations (version, name) VALUES ($1, $2)", [version, name]);
    }
  });
  assert.equal(await schemaVersion(db), 8);
  await db.run("INSERT INTO settings (key, value, updated_by, updated_at) VALUES ('x', '\"1\"', $1, 1)", [ADMIN]);
  await db.run("INSERT INTO identities (user_id, name, is_guest) VALUES ($1, 'Ana', false)", [ADMIN]);
  const tables = "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' ORDER BY 1";
  const before = (await db.query(tables)).map(row => row.table_name);
  const dump = async () => JSON.stringify([await db.query("SELECT * FROM settings"), await db.query("SELECT * FROM identities")]);
  const rows = await dump();

  assert.deepEqual(await migrate(db), [9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32]);
  assert.deepEqual(await migrate(db), [], "repetir no hace nada");
  assert.equal(await schemaVersion(db), 32);
  const after = (await db.query(tables)).map(row => row.table_name);
  assert.deepEqual(after.filter(name => !before.includes(name)).sort(),
    ["adopted_resend_audit", "adopted_resend_requests", "agent_grants", "agent_subjects", "emergency_codes", "emergency_issuances", "eventos_avisos", "eventos_salida", "eventos_salida_poda", "invitation_audit", "invitations", "jev_estado", "legacy_tool_person_grants", "legacy_tool_role_grants", "local_membership", "local_membership_audit", "local_membership_mode", "local_membership_seed", "mcp_consent_bindings", "mcp_consent_receipts", "mfa_people_audit", "mfa_required_people", "mfa_sync_queue", "oiksys_client_audit", "oiksys_client_plane_links", "oiksys_client_registry", "oiksys_clients", "oiksys_plane_owners", "permisos_cambios", "permisos_herramientas_persona", "permisos_herramientas_rol", "personal_token_audit", "personal_token_rates", "personal_tokens", "sonda_principales", "sonda_sesiones", "team_action_attempts", "team_action_confirmations", "team_action_rate", "tool_bundles", "tool_registry", "view_choices", "view_defaults", "view_defaults_audit", "views", "whatsapp_binding_audit", "whatsapp_bindings"]);
  assert.ok(before.every(name => after.includes(name)));
  assert.equal(await dump(), rows, "los datos de 1…8 siguen igual");
  const registry = new ClientRegistry(db, () => 1);
  const a = await registry.create(ADMIN, { name: "A", plane_project_id: P1 }, yes);
  assert.deepEqual((await registry.list()).clients.map(c => c.id), [a.id]);
});
