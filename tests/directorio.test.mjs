// oiksys.directorio.v1 (#446): recipients of the mail of a module, through the internal listener and with its own
// scope.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import { PermisosStore, parseServices, tokenHash } from "../src/permisos.mjs";
import { parseRegistryServices } from "../src/clientes.mjs";
import { createDirectorioService } from "../src/directorio.mjs";
import { RoleStore } from "../src/roles.mjs";
import { IdentityMap } from "../src/auth-oidc/identity-map.mjs";
import { testDb } from "../test-support/pg.mjs";

const matrix = JSON.parse(await readFile(new URL("../content/roles.json", import.meta.url), "utf8"));
const ISSUER = "https://id.oiksys.test/application/o/oiksys-app/", OTHER_ISSUER = "https://otro.oiksys.test/o/";
const OWNER = "00000000-0000-4000-8000-000000000001", PAID = "00000000-0000-4000-8000-000000000002",
  NOROLE = "00000000-0000-4000-8000-000000000003", GUEST = "00000000-0000-4000-8000-000000000004",
  BAJA = "00000000-0000-4000-8000-000000000005", NOMAIL = "00000000-0000-4000-8000-000000000006",
  FOREIGN = "00000000-0000-4000-8000-000000000007", ADMIN = "00000000-0000-4000-8000-0000000000aa";
const C1 = "11111111-1111-4111-8111-111111111111", C2 = "22222222-2222-4222-8222-222222222222";
const owner = { id: OWNER, is_owner: true, role: "admin", can_manage_roles: true };
const PATH = "/internal/directorio/v1/destinatarios";
const ask = (app = "anuncios", accion = "leer") => `${PATH}?${new URLSearchParams({ app, accion })}`;
const tokens = { anuncios: "anuncios-" + "a".repeat(40), mcp: "mcp-" + "m".repeat(40), crm: "crm-" + "c".repeat(40) };
// The entry «anuncios» as the kit installs it (#432), with no other credential.
const KIT1 = { token_sha256: tokenHash(tokens.anuncios), apps: ["anuncios", "plane"], client_registry: "read",
  directorio: "read", scopes: ["identidad:resolve"] };
const SERVICES = JSON.stringify({ anuncios: KIT1,
  mcp: { token_sha256: tokenHash(tokens.mcp), apps: ["*"], scopes: ["identidad:resolve"], client_registry: "read" },
  crm: { token_sha256: tokenHash(tokens.crm), apps: ["crm"], directorio: "read" } });
const mail = id => `p${id.slice(-2)}@ejemplo.test`;
// What the callback of the own login does: resolve the link and save the address tied to what was resolved.
const login = async (map, issuer, subject, claims) => map.recordEmail(issuer, subject, claims, await map.resolve(issuer, subject));

async function setup(t) {
  const db = await testDb(t), roles = new RoleStore(db, matrix, [OWNER]), map = new IdentityMap({ db });
  for (const [id, name, is_guest] of [[OWNER, "Propietaria", false], [PAID, "Paid", false], [NOROLE, "Sin rol", false],
    [GUEST, "Cliente", true], [BAJA, "De baja", false], [NOMAIL, "sin@correo.test", false], [FOREIGN, "Otro emisor", false]])
    await roles.seen({ id, display_name: name, is_guest });
  await db.run("INSERT INTO role_assignments VALUES ($1, 'paid', $2, 0)", [PAID, OWNER]);
  // All with a native link; the verified address, from their last login.
  for (const id of [OWNER, PAID, NOROLE, GUEST, BAJA, NOMAIL, FOREIGN]) {
    const issuer = id === FOREIGN ? OTHER_ISSUER : ISSUER;
    await map.linkPlaneUser(issuer, "sub-" + id, id, ADMIN);
    if (id !== NOMAIL) await login(map, issuer, "sub-" + id, { email: mail(id), email_verified: true });
  }
  await map.setStatus(BAJA, "disabled", ADMIN);
  const store = new PermisosStore(db, matrix, roles, () => 1000);
  const as = actor => tx => roles.effective({ id: actor.id, is_guest: false }, tx).then(me => me.can_manage_roles ? me : null);
  const put = async changes => assert.equal((await store.update(owner, { version: await store.version(), changes }, as(owner))).status, 200);
  // Template of the role paid: anuncios · leer on C1. Exceptions: the owner, everything; whoever has no role, C2; the
  // deactivated one, the one with no address and that of the other issuer, everything.
  await put([{ kind: "rol", role: "paid", app: "anuncios", action: "leer", clients: [C1] },
    ...[OWNER, BAJA, NOMAIL, FOREIGN].map(user_id => ({ kind: "persona", user_id, app: "anuncios", action: "leer", clients: "*" })),
    { kind: "persona", user_id: NOROLE, app: "anuncios", action: "editar", clients: [C2] }]);
  // The panel gives no permissions to a guest; a row put by hand does not bring them out either.
  await db.run("INSERT INTO permisos_persona VALUES ($1, 'anuncios', 'leer', '\"*\"', $2, 0)", [GUEST, OWNER]);
  return { db, store, map, put };
}

async function serve(t, store, { proxy = true, services = parseServices(SERVICES), issuer = ISSUER } = {}) {
  const handler = createDirectorioService({ store, services, isProxy: async (req, purpose) => purpose === "proxy" && proxy, issuer: () => issuer });
  const server = createServer(async (req, res) => { if (!await handler(req, res)) res.writeHead(418).end(); });
  server.listen(0, "127.0.0.1"); await once(server, "listening"); t.after(() => new Promise(r => server.close(r)));
  const origin = `http://127.0.0.1:${server.address().port}`;
  return (path, token, headers = {}, method = "GET") => fetch(origin + path,
    { method, headers: { ...(token ? { authorization: "Bearer " + token } : {}), ...headers } });
}

// Everything the process writes to the console or to stdout/stderr while `work` runs.
async function captured(work) {
  const out = [], saved = {};
  for (const name of ["log", "info", "warn", "error", "debug"]) { saved[name] = console[name]; console[name] = (...args) => out.push(args.join(" ")); }
  const write = { out: process.stdout.write, err: process.stderr.write };
  process.stdout.write = chunk => (out.push(String(chunk)), true); process.stderr.write = chunk => (out.push(String(chunk)), true);
  try { await work(); } finally { Object.assign(console, saved); process.stdout.write = write.out; process.stderr.write = write.err; }
  return out.join("\n");
}

test("directorio: la entrada del kit 1 la aceptan los dos analizadores, sin otra credencial", () => {
  const anuncios = parseServices(SERVICES).get("anuncios");
  assert.deepEqual([anuncios.apps, anuncios.scopes, anuncios.directorio], [["anuncios", "plane"], ["identidad:resolve"], true]);
  assert.equal(parseRegistryServices(SERVICES).get("anuncios").read, true);
  assert.equal(parseServices(SERVICES).get("mcp").directorio, false, "apps: [\"*\"] no lo da");
  // Today's entries, without the key, are still valid.
  const today = { crm: { token_sha256: "c".repeat(64), apps: ["crm"], client_registry: "read" },
    mcp: { token_sha256: "d".repeat(64), apps: ["*"], scopes: ["identidad:resolve"], client_registry: "read" },
    anuncios: { token_sha256: "e".repeat(64), apps: ["anuncios", "plane"], client_registry: "read" } };
  assert.deepEqual([...parseServices(JSON.stringify(today)).values()].map(s => s.directorio), [false, false, false]);
  for (const value of ["write", "lectura", true, ["read"], null])
    assert.throws(() => parseServices(JSON.stringify({ x: { token_sha256: "f".repeat(64), apps: ["anuncios"], directorio: value } })), undefined, JSON.stringify(value));
});

test("directorio: personas del equipo con la acción, su alcance efectivo y su correo verificado; nadie más", async t => {
  const { store, put } = await setup(t);
  const get = await serve(t, store);
  const response = await get(ask(), tokens.anuncios);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "private, no-cache");
  assert.deepEqual(await response.json(), { schema_version: "oiksys.directorio.v1", app: "anuncios", accion: "leer",
    personas: [{ user_id: OWNER, display_name: "Propietaria", email: mail(OWNER), clientes: "*" },
      { user_id: PAID, display_name: "Paid", email: mail(PAID), clientes: [C1] }],
    // With no verified address of the own login: whoever never had one and whoever only has it from another issuer.
    sin_correo: [NOMAIL, FOREIGN].sort() });

  // The exception by person changes `clientes`; removing with [] takes them out.
  await put([{ kind: "persona", user_id: PAID, app: "anuncios", action: "leer", clients: [C2, C1] },
    { kind: "persona", user_id: OWNER, app: "anuncios", action: "leer", clients: [] }]);
  const after = await (await get(ask(), tokens.anuncios)).json();
  assert.deepEqual(after.personas, [{ user_id: PAID, display_name: "Paid", email: mail(PAID), clientes: [C1, C2] }]);

  // Another action, another list: «editar» is only given by the exception of whoever has no role.
  const editar = await (await get(ask("anuncios", "editar"), tokens.anuncios)).json();
  assert.deepEqual(editar.personas, [{ user_id: NOROLE, display_name: "Sin rol", email: mail(NOROLE), clientes: [C2] }]);
  assert.deepEqual(editar.sin_correo, []);
  // Neither the guest nor the deactivated one ever come out, not even in sin_correo.
  for (const body of [after, editar]) for (const id of [GUEST, BAJA]) assert.ok(!JSON.stringify(body).includes(id), id);
});

test("directorio: el correo es el del último login verificado del vínculo nativo, y cae con el vínculo", async t => {
  const { store, map } = await setup(t);
  const get = await serve(t, store);
  const list = async () => (await get(ask(), tokens.anuncios)).json();
  await login(map, ISSUER, "sub-" + PAID, { email: mail(PAID), email_verified: false });
  assert.ok((await list()).sin_correo.includes(PAID), "sin verificar, a sin_correo");
  await login(map, ISSUER, "sub-" + PAID, { email: "Nueva@Ejemplo.TEST", email_verified: true });
  assert.equal((await list()).personas.find(p => p.user_id === PAID).email, "nueva@ejemplo.test");
  await map.unlink(ISSUER, "sub-" + PAID, ADMIN);
  await map.linkPlaneUser(ISSUER, "sub-" + PAID, PAID, ADMIN);
  assert.ok((await list()).sin_correo.includes(PAID), "el vínculo recreado no hereda el correo");
  // Sin login propio configurado, nadie tiene correo.
  const off = await serve(t, store, { issuer: null });
  const none = await (await off(ask(), tokens.anuncios)).json();
  assert.deepEqual([none.personas, none.sin_correo.length], [[], 4]);
});

test("directorio: alcance propio, credencial, peer, método y parámetros", async t => {
  const { store } = await setup(t);
  const get = await serve(t, store);
  const fails = async (path, token, status, code, method) => {
    const response = await get(path, token, {}, method);
    assert.equal(response.status, status, `${path} ${status}`);
    assert.equal(response.headers.get("cache-control"), "private, no-store");
    assert.deepEqual(await response.json(), { error: { code } });
  };
  await fails(ask(), tokens.mcp, 403, "scope_forbidden");
  await fails(ask(), undefined, 401, "invalid_service");
  await fails(ask(), "x".repeat(40), 401, "invalid_service");
  await fails(ask(), tokens.anuncios, 405, "method_not_allowed", "POST");
  await fails(ask(), tokens.crm, 403, "app_forbidden");
  await fails("/internal/directorio/v1/otra", tokens.anuncios, 404, "not_found");
  for (const query of ["app=mcp&accion=leer", "app=correo&accion=leer", "app=anuncios&accion=ver", "app=anuncios",
    "app=anuncios&accion=leer&extra=1", "app=anuncios&app=anuncios&accion=leer", ""])
    await fails(`${PATH}?${query}`, tokens.anuncios, 400, "invalid_request");
  assert.equal((await get(ask("crm"), tokens.crm)).status, 200, "crm, con su alcance, lee su app");

  const outside = await serve(t, store, { proxy: false });
  assert.equal((await outside(ask(), tokens.anuncios)).status, 404, "fuera del listener interno no existe");
  const off = await serve(t, store, { services: null });
  assert.equal((await off(ask(), tokens.anuncios)).status, 404, "sin credenciales configuradas no existe");
  assert.equal((await off("/otra/ruta")).status, 418, "lo demás sigue su camino");
});

// #466: the names to say who wrote a comment. The same people who would have some action of the app, only with their
// name: never the address, the scope, a guest or a deactivated person.
const NOMBRES = "/internal/directorio/v1/nombres";
test("directorio: nombres de quienes tienen alguna acción de la app, sin correo ni alcance", async t => {
  const { store, put } = await setup(t);
  const get = await serve(t, store);
  const response = await get(`${NOMBRES}?app=anuncios`, tokens.anuncios);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "private, no-cache");
  assert.ok(response.headers.get("etag"));
  const body = await response.json();
  // With read or with edit; with or without an address (without an own login too); whoever has no name to show (here,
  // an address as the name) does not come out.
  assert.deepEqual(body, { schema_version: "oiksys.directorio.v1", app: "anuncios",
    personas: [{ user_id: OWNER, display_name: "Propietaria" }, { user_id: PAID, display_name: "Paid" },
      { user_id: NOROLE, display_name: "Sin rol" }, { user_id: FOREIGN, display_name: "Otro emisor" }] });
  for (const id of [GUEST, BAJA]) assert.ok(!JSON.stringify(body).includes(id), id);
  assert.ok(!JSON.stringify(body).includes("@ejemplo.test"), "sin correo");
  const off = await serve(t, store, { issuer: null });
  assert.deepEqual(await (await off(`${NOMBRES}?app=anuncios`, tokens.anuncios)).json(), body, "no depende del login propio");
  // With no action of the app, out.
  await put([{ kind: "persona", user_id: NOROLE, app: "anuncios", action: "editar", clients: [] }]);
  assert.ok(!(await (await get(`${NOMBRES}?app=anuncios`, tokens.anuncios)).json()).personas.some(p => p.user_id === NOROLE));
  assert.deepEqual((await (await get(`${NOMBRES}?app=crm`, tokens.crm)).json()).personas, [], "crm, con su alcance, lee su app");
});

test("directorio: nombres recorta el nombre y deja fuera a quien solo tiene espacios (NO APTO de #509 a e530372)", async t => {
  const { db, store } = await setup(t);
  await db.run("UPDATE identities SET name = $2 WHERE user_id = $1", [PAID, "  Paid con espacios  "]);
  await db.run("UPDATE identities SET name = $2 WHERE user_id = $1", [NOROLE, "   "]);
  const get = await serve(t, store);
  const personas = (await (await get(`${NOMBRES}?app=anuncios`, tokens.anuncios)).json()).personas;
  assert.deepEqual(personas.find(p => p.user_id === PAID), { user_id: PAID, display_name: "Paid con espacios" });
  assert.ok(!personas.some(p => p.user_id === NOROLE), "solo espacios: fuera");
  assert.ok(personas.every(p => typeof p.display_name === "string" && p.display_name === p.display_name.trim() && p.display_name));
});

test("directorio: nombres pide el mismo alcance, credencial, peer y parámetros", async t => {
  const { store } = await setup(t);
  const get = await serve(t, store);
  const fails = async (path, token, status, code, method) => {
    const response = await get(path, token, {}, method);
    assert.equal(response.status, status, `${path} ${status}`);
    assert.deepEqual(await response.json(), { error: { code } });
  };
  await fails(`${NOMBRES}?app=anuncios`, tokens.mcp, 403, "scope_forbidden");
  await fails(`${NOMBRES}?app=anuncios`, undefined, 401, "invalid_service");
  await fails(`${NOMBRES}?app=anuncios`, tokens.anuncios, 405, "method_not_allowed", "POST");
  await fails(`${NOMBRES}?app=anuncios`, tokens.crm, 403, "app_forbidden");
  for (const query of ["app=mcp", "app=anuncios&accion=leer", "app=anuncios&app=anuncios", ""])
    await fails(`${NOMBRES}?${query}`, tokens.anuncios, 400, "invalid_request");
  const outside = await serve(t, store, { proxy: false });
  assert.equal((await outside(`${NOMBRES}?app=anuncios`, tokens.anuncios)).status, 404);
});

test("directorio: ETag y 304; un cambio de permisos o de correo cambia el ETag", async t => {
  const { store, map, put } = await setup(t);
  const get = await serve(t, store);
  const first = await get(ask(), tokens.anuncios), etag = first.headers.get("etag");
  assert.match(etag, /^"[A-Za-z0-9_-]+"$/);
  const same = await get(ask(), tokens.anuncios, { "if-none-match": etag });
  assert.equal(same.status, 304);
  assert.equal(await same.text(), "");
  await login(map, ISSUER, "sub-" + PAID, { email: "otra@ejemplo.test", email_verified: true });
  const mailChanged = await get(ask(), tokens.anuncios, { "if-none-match": etag });
  assert.equal(mailChanged.status, 200);
  const etag2 = mailChanged.headers.get("etag");
  assert.notEqual(etag2, etag);
  await put([{ kind: "rol", role: "paid", app: "anuncios", action: "leer", clients: [C2] }]);
  assert.equal((await get(ask(), tokens.anuncios, { "if-none-match": etag2 })).status, 200);
});

test("directorio: si no puede resolver, 503 sin lista; el correo nunca va a un error ni a la consola", async t => {
  const { store } = await setup(t);
  const leak = mail(PAID);
  let output = "";
  output += await captured(async () => {
    // The database fails with a message that carries an address: it does not come out in the body or in the console.
    const broken = Object.create(store);
    broken.snapshot = async () => { throw new Error(`fallo de la base con ${leak}`); };
    const get = await serve(t, broken);
    const failed = await get(ask(), tokens.anuncios);
    assert.equal(failed.status, 503);
    assert.equal(failed.headers.get("cache-control"), "private, no-store");
    assert.deepEqual(await failed.json(), { error: { code: "unavailable" } });
    // An error of the database with its own status does not slip through as an expected one either.
    broken.snapshot = async () => { throw Object.assign(new Error(leak), { status: 400, code: leak }); };
    const odd = await get(ask(), tokens.anuncios);
    assert.equal(odd.status, 503);
    assert.ok(!(await odd.text()).includes("@"));
    // Half a resolution (one person who fails) does not give a partial list either.
    const partial = Object.create(store);
    partial.person = async (id, tx) => { if (id === PAID) throw new Error(leak); return store.person(id, tx); };
    const half = await (await serve(t, partial))(ask(), tokens.anuncios);
    assert.equal(half.status, 503);
    assert.ok(!(await half.text()).includes("@"));
    // Los errores previstos tampoco llevan direcciones.
    for (const [token, query] of [[tokens.mcp, ask()], [tokens.anuncios, `${PATH}?app=${encodeURIComponent(leak)}&accion=leer`]])
      assert.ok(!(await (await get(query, token)).text()).includes("ejemplo.test"));
    // And the good answer does carry it, only for the service with scope.
    assert.ok((await (await (await serve(t, store))(ask(), tokens.anuncios)).text()).includes(leak));
  });
  assert.ok(!output.includes("ejemplo.test"), "nada en la consola: " + output);
});

test("directorio: una dirección que el cliente de Anuncios rechazaría no se guarda; va a sin_correo y no tumba la lista", async t => {
  const { db, store, map } = await setup(t);
  const get = await serve(t, store);
  // The rules of `anuncios.directorio_correo._email`: if only one fails, Anuncios invalidates the whole list.
  for (const bad of ["dos@@ejemplo.test", "sin-dominio@local", "ñandú@ejemplo.test", "con espacio@ejemplo.test",
    "\"comillas\"@ejemplo.test", "a@ejemplo.test>", "[a]@ejemplo.test", "a;b@ejemplo.test", "x".repeat(250) + "@d.test"]) {
    await login(map, ISSUER, "sub-" + PAID, { email: mail(PAID), email_verified: true });
    assert.equal(await login(map, ISSUER, "sub-" + PAID, { email: bad, email_verified: true }), true, bad);
    const body = await (await get(ask(), tokens.anuncios)).json();
    assert.ok(body.sin_correo.includes(PAID) && !body.personas.some(p => p.user_id === PAID), bad);
    assert.equal(body.personas.length, 1, "la propietaria sigue en la lista");
  }
  const [last] = await db.query("SELECT action FROM oiksys_identity_audit ORDER BY id DESC LIMIT 1");
  assert.equal(last.action, "email_cleared_invalid");
});

test("directorio: los claims de un login no van a otro vínculo si cambió entre resolver y guardar (NO APTO de cxj en 2870c1e)", async t => {
  const SUB = "sub-" + PAID, old = "anterior@ejemplo.test";
  // What happens between resolve() and recordEmail() in the callback.
  const races = {
    // The same (issuer, subject) passes to another person.
    "reasignado a otra persona": async map => {
      await map.unlink(ISSUER, SUB, ADMIN); await map.unlink(ISSUER, "sub-" + OWNER, ADMIN);
      await map.linkPlaneUser(ISSUER, SUB, OWNER, ADMIN);
    },
    "retirado": map => map.unlink(ISSUER, SUB, ADMIN),
    "recreado para la misma persona": async map => { await map.unlink(ISSUER, SUB, ADMIN); await map.linkPlaneUser(ISSUER, SUB, PAID, ADMIN); },
    "persona dada de baja": map => map.setStatus(PAID, "disabled", ADMIN),
  };
  for (const [name, race] of Object.entries(races)) {
    const { db, store, map } = await setup(t);
    const audit = async () => JSON.stringify(await db.query("SELECT action FROM oiksys_identity_audit WHERE action LIKE 'email%' ORDER BY id"));
    const resolved = await map.resolve(ISSUER, SUB);
    assert.equal(resolved.id, PAID);
    await race(map);
    const before = await audit();
    await assert.rejects(map.recordEmail(ISSUER, SUB, { email: old, email_verified: true }, resolved), { code: "identity_changed" }, name);
    assert.equal(await audit(), before, name + ": sin auditoría");
    const [row] = await db.query("SELECT email FROM oiksys_identities WHERE issuer=$1 AND subject=$2", [ISSUER, SUB]);
    assert.notEqual(row?.email, old, name);
    const body = await (await (await serve(t, store))(ask(), tokens.anuncios)).text();
    assert.ok(!body.includes(old), name + ": el directorio no da la dirección del login anterior");
    // Without what was resolved, it is not written either.
    await assert.rejects(map.recordEmail(ISSUER, SUB, { email: old, email_verified: true }), { code: "identity_changed" });
  }
});
