// oiksys.jev-lectura.v1 (#634): los ajustes de la lectura de Jev en el BFF, su lectura de servicio y el estado que deja
// el productor del host. Identidades sintéticas; ningún host ni base viva.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { SettingsStore } from "../src/ajustes.mjs";
import { JevStore, createJevService, validEstado, ESTADO_SCHEMA, FRESCURA_MS } from "../src/jev.mjs";
import { PermisosStore, authenticatedService, createPermisosService, parseServices, tokenHash } from "../src/permisos.mjs";
import { parseRegistryServices } from "../src/clientes.mjs";
import { createDirectorioService } from "../src/directorio.mjs";
import { RoleStore } from "../src/roles.mjs";
import { auditLog } from "../src/registro.mjs";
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

const estado = (over = {}) => ({
  schema_version: ESTADO_SCHEMA, generado_en: "2026-11-05T14:35:10+01:00",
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

test("jev: la credencial del productor solo tiene su alcance; las de hoy siguen valiendo sin él", () => {
  const services = parseServices(SERVICES);
  assert.deepEqual([services.get("jev-productor").apps, services.get("jev-productor").jev], [[], true]);
  assert.equal(services.get("anuncios").jev, false);
  assert.equal(parseRegistryServices(SERVICES).get("jev-productor").read, false, "no lee el registro de clientes");
  for (const value of ["read", "escritor", true, ["productor"], null])
    assert.throws(() => parseServices(JSON.stringify({ x: { token_sha256: "b".repeat(64), apps: [], jev: value } })), /invalid_permisos_services/);
  assert.throws(() => parseServices(JSON.stringify({ x: { token_sha256: "b".repeat(64), apps: [] } })), /invalid_permisos_services/,
    "sin apps, sin scopes y sin jev sigue sin valer");
});

test("jev: el productor no consigue nada de permisos ni del directorio", async t => {
  const db = await testDb(t), roles = new RoleStore(db, matrix, [OWNER]), store = new PermisosStore(db, matrix, roles, () => 1);
  const services = parseServices(SERVICES), isProxy = async () => true;
  for (const handler of [createPermisosService({ store, services, isProxy }), createDirectorioService({ store, services, isProxy })]) {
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

test("jev: los ajustes de fábrica son los del config.json del 05-11, y la pasada siguiente lee el cambio del panel", async t => {
  const { settings, store, db } = await setup(t), ask = await serve(t, store);
  let response = await ask("/internal/jev/v1/ajustes");
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  assert.deepEqual(await response.json(), { schema_version: "oiksys.jev-lectura.v1", version: 0, ajustes: { imagenes: true, fotogramas: false } });
  // Quien administra enciende los fotogramas: la siguiente lectura del productor ya los ve.
  assert.equal((await settings.update(owner, { version: 0, values: { "jev.fotogramas": true } })).status, 200);
  response = await ask("/internal/jev/v1/ajustes");
  assert.deepEqual((await response.json()).ajustes, { imagenes: true, fotogramas: true });
  // Y queda en el Registro con quién, cuándo, antes y después.
  const log = await auditLog(db, { limit: 10, before: null });
  const entry = log.entries.find(e => e.kind === "ajuste" && e.key === "jev.fotogramas");
  assert.deepEqual([entry.actor.id, entry.before, entry.after, entry.at], [OWNER, false, true, NOW]);
});

test("jev: los fotogramas necesitan las imágenes, también con lo ya guardado", async t => {
  const { settings } = await setup(t);
  assert.deepEqual((await settings.update(owner, { version: 0, values: { "jev.imagenes": false, "jev.fotogramas": true } })).body,
    { error: "invalid_settings", key: "jev.fotogramas" });
  assert.equal((await settings.update(owner, { version: 0, values: { "jev.fotogramas": true } })).status, 200);
  assert.deepEqual((await settings.update(owner, { version: 1, values: { "jev.imagenes": false } })).body,
    { error: "invalid_settings", key: "jev.fotogramas" }, "apagar las imágenes con los fotogramas encendidos no vale");
  assert.equal((await settings.update(owner, { version: 1, values: { "jev.imagenes": false, "jev.fotogramas": false } })).status, 200);
  assert.equal((await settings.read(nobody)).status, 403);
  assert.equal((await settings.update(nobody, { version: 2, values: { "jev.imagenes": true } })).status, 403);
});

test("jev: solo por el listener interno, con su Bearer, su alcance y el verbo de cada ruta", async t => {
  const { store } = await setup(t);
  const outside = await serve(t, store, { proxy: false });
  assert.equal((await outside("/internal/jev/v1/ajustes")).status, 404);
  const ask = await serve(t, store);
  assert.equal((await ask("/internal/jev/v1/ajustes", { token: null })).status, 401);
  assert.equal((await ask("/internal/jev/v1/ajustes", { token: "otro-" + "x".repeat(40) })).status, 401);
  assert.equal((await ask("/internal/jev/v1/ajustes", { token: tokens.anuncios })).status, 403, "otro servicio no tiene el alcance");
  assert.equal((await ask("/internal/jev/v1/ajustes", { method: "PUT", body: {} })).status, 405, "los ajustes no se escriben por aquí");
  assert.equal((await ask("/internal/jev/v1/estado")).status, 405);
  assert.equal((await ask("/internal/jev/v1/ajustes?x=1")).status, 400);
  assert.equal((await ask("/internal/jev/v1/otra")).status, 404);
});

test("jev: el estado se guarda entero, no toca los ajustes ni el Registro, y se sustituye", async t => {
  const { store, settings, db } = await setup(t), ask = await serve(t, store);
  const before = [await settings.values(), await settings.version()];
  let response = await ask("/internal/jev/v1/estado", { method: "PUT", body: estado() });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { schema_version: "oiksys.jev-recibo.v1", recibido_en: NOW });
  // Aunque el documento diga otros interruptores, los ajustes no cambian: el estado es telemetría.
  await ask("/internal/jev/v1/estado", { method: "PUT", body: estado({ ajustes: { origen: "ultimo_bueno", imagenes: false, fotogramas: true } }) });
  assert.deepEqual([await settings.values(), await settings.version()], before);
  assert.equal((await auditLog(db, { limit: 10, before: null })).entries.length, 0, "el PUT de estado no se audita");
  const read = await store.read(owner);
  assert.equal(read.body.estado.ajustes.origen, "ultimo_bueno", "el último PUT sustituye al anterior");
  assert.equal((await db.query("SELECT count(*)::int AS n FROM jev_estado"))[0].n, 1);
});

test("jev: un estado que no cumple el esquema da 400 y no se guarda", async t => {
  const { store } = await setup(t), ask = await serve(t, store);
  assert.equal((await ask("/internal/jev/v1/estado", { method: "PUT", body: estado() })).status, 200);
  const bad = [
    estado({ extra: 1 }),
    estado({ schema_version: "oiksys.jev-estado.v2" }),
    estado({ generado_en: "ayer" }),
    estado({ generado_en: "2026-11-05T14:50:00+01:00" }), // del futuro
    estado({ generado_en: "2026-11-04T12:00:00+01:00" }), // más de 26 h
    estado({ pasada: { id: "persona@ejemplo.test", perfil: "x" } }),
    estado({ pasada: { id: "a", perfil: "x", cliente: "Concesionario" } }),
    estado({ ajustes: { origen: "otro", imagenes: true, fotogramas: false } }),
    estado({ presupuestos: [{ id: "otro", gastado_nano: 1, limite_nano: 1, techo_nano: null }] }),
    estado({ presupuestos: [{ id: "mensual", gastado_nano: 1, limite_nano: 1, techo_nano: null }, { id: "mensual", gastado_nano: 1, limite_nano: 1, techo_nano: null }] }),
    estado({ presupuestos: [{ id: "mensual", gastado_nano: -1, limite_nano: 1, techo_nano: null }] }),
    estado({ presupuestos: [{ id: "mensual", gastado_nano: 1.5, limite_nano: 1, techo_nano: null }] }),
    estado({ experimentos: [{ id: "fotogramas", gastado_nano: 1, techo_nano: null }] }),
    estado({ resultado: { estado: "raro", clientes: 1, agotadas: 0, fallidas: 0 } }),
    estado({ resultado: { estado: "ok", clientes: 1, agotadas: 2, fallidas: 0 } }),
    estado({ resultado: { estado: "ok", clientes: 1, agotadas: 0, fallidas: 0, texto: "secreto" } }),
  ];
  for (const body of bad) assert.equal((await ask("/internal/jev/v1/estado", { method: "PUT", body })).status, 400, JSON.stringify(body).slice(0, 120));
  assert.equal((await ask("/internal/jev/v1/estado", { method: "PUT", body: "{" })).status, 400);
  assert.equal((await ask("/internal/jev/v1/estado", { method: "PUT", body: estado(), type: "text/plain" })).status, 400);
  const big = JSON.stringify(estado()) + " ".repeat(5000);
  assert.equal((await ask("/internal/jev/v1/estado", { method: "PUT", body: big })).status, 400, "más de 4 KiB");
  assert.equal((await store.read(owner)).body.estado.resultado.estado, "budget_exhausted", "sigue el último bueno");
});

test("jev: el panel ve el estado con su hora, y con más de 26 h solo «sin datos recientes»", async t => {
  let clock = NOW;
  const { store } = await setup(t, { now: () => clock });
  assert.equal((await store.read(nobody)).status, 403);
  assert.deepEqual((await store.read(owner)).body, { schema_version: "oiksys.jev-lectura.v1", frescura_horas: 26, reciente: false, generado_en: null, estado: null });
  await store.guardar(estado());
  let body = (await store.read(owner)).body;
  assert.equal(body.reciente, true);
  assert.equal(body.generado_en, "2026-11-05T14:35:10+01:00");
  assert.deepEqual(body.estado.experimentos, [{ id: "fotogramas", gastado_nano: 1e9, techo_nano: 1e9 }]);
  clock = Date.parse("2026-11-05T14:35:10+01:00") + FRESCURA_MS + 1;
  body = (await store.read(owner)).body;
  assert.deepEqual([body.reciente, body.estado, body.generado_en], [false, null, "2026-11-05T14:35:10+01:00"], "sin cifras viejas");
});

test("jev: validEstado acepta el documento de ejemplo del contrato", async () => {
  const text = await readFile(new URL("../docs/contracts/oiksys-jev-lectura-v1.md", import.meta.url), "utf8");
  const sample = JSON.parse(/```json\n(\{\n  "schema_version": "oiksys\.jev-estado\.v1"[\s\S]*?)\n```/.exec(text)[1]);
  assert.ok(validEstado(sample, Date.parse(sample.generado_en)));
  assert.ok(JSON.stringify(sample).length < 4096);
});

test("jev: el proxy solo deja la IP del host, GET de ajustes y PUT de estado", { skip: !process.env.OIKSYS_TEST_CADDY && "falta Caddy para adaptar la configuración" }, () => {
  const env = { ...process.env }; delete env.OIKSYS_JEV_PRODUCTOR_IP;
  const adapted = spawnSync(process.env.OIKSYS_TEST_CADDY, ["adapt", "--config", "deploy/proxy/Caddyfile", "--adapter", "caddyfile"], { encoding: "utf8", env });
  assert.equal(adapted.status, 0, adapted.stderr);
  const matches = [];
  const walk = value => {
    if (!value || typeof value !== "object") return;
    if (value.match?.some?.(item => item.path?.includes("/internal/jev/v1/*"))) matches.push(value);
    for (const child of Object.values(value)) walk(child);
  };
  walk(JSON.parse(adapted.stdout).apps.http.servers);
  assert.equal(matches.length, 1);
  const text = JSON.stringify(matches[0]);
  assert.match(text, /"remote_ip":\{"ranges":\["0\.0\.0\.0"\]\}/, "por defecto, nadie");
  assert.match(text, /"max_size":4096/);
  assert.match(text, /"status_code":405/);
  assert.match(text, /"Cookie"/);
});
