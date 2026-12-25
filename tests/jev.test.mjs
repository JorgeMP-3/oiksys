// oiksys.jev-lectura.v1: the settings of the reading of Jev in the BFF, its service read and the state left by
// the producer of the host. Synthetic identities; no live host or database.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import { SettingsStore } from "../src/admin-settings.mjs";
import { JevStore, createJevService, validState, STATE_SCHEMA, FRESHNESS_MS } from "../src/jev.mjs";
import { PermissionsStore, authenticatedService, createPermissionsService, parseServices, tokenHash } from "../src/permissions.mjs";
import { parseRegistryServices } from "../src/clients.mjs";
import { createDirectoryService } from "../src/directory.mjs";
import { RoleStore } from "../src/roles.mjs";
import { auditLog } from "../src/audit-log.mjs";
import { testDb } from "../test-support/pg.mjs";

const matrix = JSON.parse(await readFile(new URL("../content/roles.json", import.meta.url), "utf8"));
const OWNER = "00000000-0000-4000-8000-000000000001";
const owner = { id: OWNER, is_owner: true, can_manage_roles: true }, nobody = { id: "00000000-0000-4000-8000-000000000002", can_manage_roles: false };
const tokens = { jev: "jev-" + "j".repeat(40), anuncios: "anuncios-" + "a".repeat(40) };
const SERVICES = JSON.stringify({
  "jev-productor": { token_sha256: tokenHash(tokens.jev), apps: [], jev: "productor" },
  anuncios: { token_sha256: tokenHash(tokens.anuncios), apps: ["anuncios"], directorio: "read", client_registry: "read" },
});
const NOW = Date.parse("2026-11-05T14:36:00+01:00");

const state = (over = {}) => ({
  schema_version: STATE_SCHEMA, generado_en: "2026-11-05T14:35:10+01:00",
  pasada: { id: "2026-11-05T14:30:00+01:00", perfil: "analysis-jev.v2-images.v1" },
  ajustes: { origen: "bff", imagenes: true, fotogramas: false },
  presupuestos: [{ id: "mensual", gastado_nano: 1_234_000_000, limite_nano: 38e9, techo_nano: null },
    { id: "visual_mensual", gastado_nano: 400_000_000, limite_nano: 15e9, techo_nano: 15e9 },
    { id: "visual_diario", gastado_nano: 20_000_000, limite_nano: 500_000_000, techo_nano: 500_000_000 }],
  experimentos: [{ id: "fotogramas", gastado_nano: 1e9, techo_nano: 1e9 }],
  resultado: { estado: "budget_exhausted", clientes: 8, agotadas: 2, fallidas: 0 },
  ...over,
});

async function setup(t, { now = () => NOW } = {}) {
  const db = await testDb(t), settings = new SettingsStore(db, matrix, now);
  return { db, settings, store: new JevStore(db, settings, now) };
}

async function serve(t, store, { proxy = true, services = parseServices(SERVICES) } = {}) {
  const handler = createJevService({ store, services, isProxy: async (req, purpose) => purpose === "proxy" && proxy, authenticate: authenticatedService });
  const server = createServer(async (req, res) => { if (!await handler(req, res)) res.writeHead(418).end(); });
  server.listen(0, "127.0.0.1"); await once(server, "listening"); t.after(() => new Promise(r => server.close(r)));
  const origin = `http://127.0.0.1:${server.address().port}`;
  return (path, { token = tokens.jev, method = "GET", body, type = "application/json" } = {}) => fetch(origin + path, { method,
    headers: { ...(token ? { authorization: "Bearer " + token } : {}), ...(body !== undefined ? { "content-type": type } : {}) },
    body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body) });
}

test("jev: the credential of the producer only has its scope; the others are still valid without it", () => {
  const services = parseServices(SERVICES);
  assert.deepEqual([services.get("jev-productor").apps, services.get("jev-productor").jev], [[], true]);
  assert.equal(services.get("anuncios").jev, false);
  assert.equal(parseRegistryServices(SERVICES).get("jev-productor").read, false, "it does not read the registry of clients");
  for (const value of ["read", "escritor", true, ["productor"], null])
    assert.throws(() => parseServices(JSON.stringify({ x: { token_sha256: "b".repeat(64), apps: [], jev: value } })), /invalid_permisos_services/);
  assert.throws(() => parseServices(JSON.stringify({ x: { token_sha256: "b".repeat(64), apps: [] } })), /invalid_permisos_services/,
    "with no apps, no scopes and no jev it is still not valid");
});

test("jev: the producer gets nothing of permissions or of the directory", async t => {
  const db = await testDb(t), roles = new RoleStore(db, matrix, [OWNER]), store = new PermissionsStore(db, matrix, roles, () => 1);
  const services = parseServices(SERVICES), isProxy = async () => true;
  for (const handler of [createPermissionsService({ store, services, isProxy }), createDirectoryService({ store, services, isProxy })]) {
    const server = createServer(async (req, res) => { if (!await handler(req, res)) res.writeHead(418).end(); });
    server.listen(0, "127.0.0.1"); await once(server, "listening"); t.after(() => new Promise(r => server.close(r)));
    const base = `http://127.0.0.1:${server.address().port}`, auth = { authorization: "Bearer " + tokens.jev };
    for (const path of [`/internal/permisos/v1/personas/${OWNER}`, `/internal/permisos/v1/comprobar?persona=${OWNER}&app=anuncios&accion=leer`,
      "/internal/directorio/v1/destinatarios?app=anuncios&accion=leer"]) {
      const response = await fetch(base + path, { headers: auth });
      if (response.status !== 418) assert.equal(response.status, 403, path);
    }
  }
});

test("jev: from the factory, images on and video frames off; the next pass reads the change of the panel", async t => {
  const { settings, store, db } = await setup(t), ask = await serve(t, store);
  let response = await ask("/internal/jev/v1/ajustes");
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  assert.deepEqual(await response.json(), { schema_version: "oiksys.jev-lectura.v1", version: 0, ajustes: { imagenes: true, fotogramas: false } });
  // Whoever administers switches on the video frames: the next read of the producer already sees them.
  assert.equal((await settings.update(owner, { version: 0, values: { "jev.fotogramas": true } })).status, 200);
  response = await ask("/internal/jev/v1/ajustes");
  assert.deepEqual((await response.json()).ajustes, { imagenes: true, fotogramas: true });
  // And it stays in Registro with who, when, before and after.
  const log = await auditLog(db, { limit: 10, before: null });
  const entry = log.entries.find(e => e.kind === "ajuste" && e.key === "jev.fotogramas");
  assert.deepEqual([entry.actor.id, entry.before, entry.after, entry.at], [OWNER, false, true, NOW]);
});

test("jev: the video frames need the images, also with what is already saved", async t => {
  const { settings } = await setup(t);
  assert.deepEqual((await settings.update(owner, { version: 0, values: { "jev.imagenes": false, "jev.fotogramas": true } })).body,
    { error: "invalid_settings", key: "jev.fotogramas" });
  assert.equal((await settings.update(owner, { version: 0, values: { "jev.fotogramas": true } })).status, 200);
  assert.deepEqual((await settings.update(owner, { version: 1, values: { "jev.imagenes": false } })).body,
    { error: "invalid_settings", key: "jev.fotogramas" }, "switching the images off with the video frames on is not accepted");
  assert.equal((await settings.update(owner, { version: 1, values: { "jev.imagenes": false, "jev.fotogramas": false } })).status, 200);
  assert.equal((await settings.read(nobody)).status, 403);
  assert.equal((await settings.update(nobody, { version: 2, values: { "jev.imagenes": true } })).status, 403);
});

test("jev: only through the internal listener, with its Bearer, its scope and the verb of each route", async t => {
  const { store } = await setup(t);
  const outside = await serve(t, store, { proxy: false });
  assert.equal((await outside("/internal/jev/v1/ajustes")).status, 404);
  const ask = await serve(t, store);
  assert.equal((await ask("/internal/jev/v1/ajustes", { token: null })).status, 401);
  assert.equal((await ask("/internal/jev/v1/ajustes", { token: "otro-" + "x".repeat(40) })).status, 401);
  assert.equal((await ask("/internal/jev/v1/ajustes", { token: tokens.anuncios })).status, 403, "another service does not have the scope");
  assert.equal((await ask("/internal/jev/v1/ajustes", { method: "PUT", body: {} })).status, 405, "the settings are not written from here");
  assert.equal((await ask("/internal/jev/v1/estado")).status, 405);
  assert.equal((await ask("/internal/jev/v1/ajustes?x=1")).status, 400);
  assert.equal((await ask("/internal/jev/v1/otra")).status, 404);
});

test("jev: the state is saved whole, touches neither the settings nor the Registro, and is replaced", async t => {
  const { store, settings, db } = await setup(t), ask = await serve(t, store);
  const before = [await settings.values(), await settings.version()];
  let response = await ask("/internal/jev/v1/estado", { method: "PUT", body: state() });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { schema_version: "oiksys.jev-recibo.v1", recibido_en: NOW });
  // Even if the document says other switches, the settings do not change: the state is telemetry.
  await ask("/internal/jev/v1/estado", { method: "PUT", body: state({ ajustes: { origen: "ultimo_bueno", imagenes: false, fotogramas: true } }) });
  assert.deepEqual([await settings.values(), await settings.version()], before);
  assert.equal((await auditLog(db, { limit: 10, before: null })).entries.length, 0, "the PUT of a state is not audited");
  const read = await store.read(owner);
  assert.equal(read.body.estado.ajustes.origen, "ultimo_bueno", "the last PUT replaces the one before");
  assert.equal((await db.query("SELECT count(*)::int AS n FROM jev_estado"))[0].n, 1);
});

test("jev: a state that does not meet the schema gives 400 and is not saved", async t => {
  const { store } = await setup(t), ask = await serve(t, store);
  assert.equal((await ask("/internal/jev/v1/estado", { method: "PUT", body: state() })).status, 200);
  const bad = [
    state({ extra: 1 }),
    state({ schema_version: "oiksys.jev-estado.v2" }),
    state({ generado_en: "ayer" }),
    state({ generado_en: "2026-11-05T14:50:00+01:00" }), // from the future
    state({ generado_en: "2026-11-04T12:00:00+01:00" }), // more than 26 h
    state({ pasada: { id: "persona@ejemplo.test", perfil: "x" } }),
    state({ pasada: { id: "a", perfil: "x", cliente: "Concesionario" } }),
    state({ ajustes: { origen: "otro", imagenes: true, fotogramas: false } }),
    state({ presupuestos: [{ id: "otro", gastado_nano: 1, limite_nano: 1, techo_nano: null }] }),
    state({ presupuestos: [{ id: "mensual", gastado_nano: 1, limite_nano: 1, techo_nano: null }, { id: "mensual", gastado_nano: 1, limite_nano: 1, techo_nano: null }] }),
    state({ presupuestos: [{ id: "mensual", gastado_nano: -1, limite_nano: 1, techo_nano: null }] }),
    state({ presupuestos: [{ id: "mensual", gastado_nano: 1.5, limite_nano: 1, techo_nano: null }] }),
    state({ experimentos: [{ id: "fotogramas", gastado_nano: 1, techo_nano: null }] }),
    state({ resultado: { estado: "raro", clientes: 1, agotadas: 0, fallidas: 0 } }),
    state({ resultado: { estado: "ok", clientes: 1, agotadas: 2, fallidas: 0 } }),
    state({ resultado: { estado: "ok", clientes: 1, agotadas: 0, fallidas: 0, texto: "secreto" } }),
  ];
  for (const body of bad) assert.equal((await ask("/internal/jev/v1/estado", { method: "PUT", body })).status, 400, JSON.stringify(body).slice(0, 120));
  assert.equal((await ask("/internal/jev/v1/estado", { method: "PUT", body: "{" })).status, 400);
  assert.equal((await ask("/internal/jev/v1/estado", { method: "PUT", body: state(), type: "text/plain" })).status, 400);
  const big = JSON.stringify(state()) + " ".repeat(5000);
  assert.equal((await ask("/internal/jev/v1/estado", { method: "PUT", body: big })).status, 400, "more than 4 KiB");
  assert.equal((await store.read(owner)).body.estado.resultado.estado, "budget_exhausted", "the last good one stays");
});

test("jev: the panel sees the state with its time, and after more than 26 h only «sin datos recientes»", async t => {
  let clock = NOW;
  const { store } = await setup(t, { now: () => clock });
  assert.equal((await store.read(nobody)).status, 403);
  assert.deepEqual((await store.read(owner)).body, { schema_version: "oiksys.jev-lectura.v1", frescura_horas: 26, reciente: false, generado_en: null, estado: null });
  await store.save(state());
  let body = (await store.read(owner)).body;
  assert.equal(body.reciente, true);
  assert.equal(body.generado_en, "2026-11-05T14:35:10+01:00");
  assert.deepEqual(body.estado.experimentos, [{ id: "fotogramas", gastado_nano: 1e9, techo_nano: 1e9 }]);
  clock = Date.parse("2026-11-05T14:35:10+01:00") + FRESHNESS_MS + 1;
  body = (await store.read(owner)).body;
  assert.deepEqual([body.reciente, body.estado, body.generado_en], [false, null, "2026-11-05T14:35:10+01:00"], "no old figures");
});

test("jev: validEstado accepts the example document of the contract", async () => {
  const text = await readFile(new URL("../docs/contracts/oiksys-jev-lectura-v1.md", import.meta.url), "utf8");
  const sample = JSON.parse(/```json\n(\{\n  "schema_version": "oiksys\.jev-estado\.v1"[\s\S]*?)\n```/.exec(text)[1]);
  assert.ok(validState(sample, Date.parse(sample.generado_en)));
  assert.ok(JSON.stringify(sample).length < 4096);
});
