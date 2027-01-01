// The way out of an application and the keys it uses (docs/contracts/oiksys-way-out-v1.md), called directly, without an
// application: the real program, with an invented portal and an invented Plane.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash, generateKeyPairSync, randomUUID, sign } from "node:crypto";
import { copyFileSync, existsSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { createServer as createSecureServer } from "node:https";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { gzipSync } from "node:zlib";
import { DAY, openKeep, RECORD, YEAR } from "../deploy/server/way-out/keep.mjs";
import { repeated, wayOut } from "../deploy/server/way-out/way-out.mjs";
import { inventedPlane, listening, stateId, task, uuid } from "../test-support/invented-plane.mjs";
import { tempDir } from "../test-support/tmp.mjs";

const [olga, hugo, ada, guest] = [1, 2, 3, 4].map((n) => uuid(1, n)), [olgaThere, hugoThere, adaThere, botThere] = [1, 2, 3, 4].map((n) => uuid(2, n));
const [mill, bakery, archived, nobody] = [1, 2, 3, 4].map((n) => uuid(3, n)), generation = (n) => uuid(8, n);
const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 }), other = generateKeyPairSync("rsa", { modulusLength: 2048 });
const jwk = { ...publicKey.export({ format: "jwk" }), kid: "test" }, NOW = Date.parse("2026-12-28T12:00:00Z"), ORIGIN = "https://portal.example.test", CREDENTIAL = "5".repeat(80);
const MARKED = "plane_api_marked_1234567890", PATCHES = { state: "terminar", assignees: "pasar" };
const people = [{ id: olgaThere, name: "Olga", email: "olga@example.test", key: MARKED }, { id: olgaThere, name: "Olga", email: "olga@example.test", key: "key-olga-2" }, { id: hugoThere, name: "Hugo", email: "hugo@example.test", key: "key-hugo" },
  { id: adaThere, name: "Ada", email: "ada@example.test", key: "key-ada" }, { id: botThere, name: "Bot", email: "bot@example.test", key: "key-bot" }];
const READS = JSON.parse(readFileSync(new URL("../deploy/plane-tasks/oiksys-modulo.json", import.meta.url))).agent_operations;
const DECLARED = {
  programa: "Plane",
  rutas: [
    { metodo: "GET", ruta: "/api/v1/workspaces/{espacio}/projects/{proyecto}/work-items/", accion: "leer" },
    { metodo: "GET", ruta: "/api/v1/workspaces/{espacio}/projects/{proyecto}/work-items/*/", accion: "leer" },
    { metodo: "GET", ruta: "/api/v1/workspaces/{espacio}/projects/{proyecto}/states/", accion: "terminar" },
    { metodo: "PATCH", ruta: "/api/v1/workspaces/{espacio}/projects/{proyecto}/work-items/*/", campos: PATCHES },
  ],
  clave: { de: "persona", cabecera: "X-Api-Key", quien: { ruta: "/api/v1/users/me/", id: "id", nombre: "display_name", correo: "email", rechazo: { detail: "Given API token is not valid" } }, crear: "/settings/profile/api-tokens/", pasos: ["Crea una clave.", "Cópiala."] },
};
const LIST = (project) => `/api/v1/workspaces/demo/projects/${project}/work-items/`;

function passFor(person, at, more = {}, { key = privateKey, head = {} } = {}) {
  const seconds = Math.floor(at / 1000), claims = { sub: person, aud: "plane-tasks", iss: ORIGIN, iat: seconds, nbf: seconds, exp: seconds + 15, member_type: "team", authorization_version: "v1", jti: randomUUID(), ...more };
  const text = [{ alg: "RS256", kid: "test", typ: "oiksys.identity.v1+jwt", ...head }, claims].map((value) => Buffer.from(JSON.stringify(value)).toString("base64url")).join(".");
  return text + "." + sign("RSA-SHA256", Buffer.from(text), key).toString("base64url");
}
/** An installed way out. `address` changes the outside, `salida` what is declared. */
async function installed(t, { address, salida = DECLARED, operations = READS, perMinute = 1000, wait } = {}) {
  const world = { clock: NOW, asked: [], portal: null, team: new Map([olga, hugo, ada].map((id, n) => [id, { member_type: "team", role: id === ada ? "admin" : "member", permisos: { "plane-tasks": { leer: "*" } }, agents_generation: generation(n + 1) }])),
    may: { leer: { cl_mill: mill, cl_bakery: bakery } } };
  world.team.set(guest, { member_type: "client", role: null, permisos: {}, agents_generation: generation(9) });
  const members = { [olgaThere]: 15, [hugoThere]: 15, [adaThere]: 20 }, project = (n) => ({ members, tasks: [task(n, { name: "Tarea de " + n })] });
  world.plane = await inventedPlane(t, { people, perMinute, now: () => world.clock, projects: { [mill]: project(1), [bakery]: project(2), [archived]: project(3), [nobody]: project(4) } });
  const portal = await listening(t, createServer(async (req, res) => {
    const url = new URL(req.url, "http://portal"), say = (body, status = 200) => res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body));
    world.asked.push(req.url);
    const wrong = await world.portal?.(url);
    if (wrong) return typeof wrong === "number" ? say({ error: {} }, wrong) : say(wrong);
    if (url.pathname === "/identity/v1/me") {
      const { sub, aud } = JSON.parse(Buffer.from(req.headers["x-oiksys-identity"].split(".")[1], "base64url")), one = world.team.get(sub);
      return aud === "clave:plane-tasks" && Object.keys(one.permisos).length ? say({ user: { id: sub, member_type: one.member_type }, capabilities: { manage_people: one.role === "admin" } }) : say({ error: {} }, 403);
    }
    assert.equal(req.headers.authorization, "Bearer " + CREDENTIAL);
    const person = url.pathname.startsWith("/permisos/v1/personas/") ? url.pathname.split("/").at(-1) : url.searchParams.get("persona"), one = world.team.get(person) ?? { member_type: null, role: null, permisos: {}, agents_generation: null };
    if (url.pathname.startsWith("/permisos/v1/personas/")) return say({ schema_version: "oiksys.permisos.v1", user_id: person, ...one });
    assert.deepEqual([url.pathname, url.searchParams.get("app"), url.searchParams.get("con")], ["/permisos/v1/clientes", "plane-tasks", "proyectos"]);
    const projects = (person in world.may ? world.may[person] : world.may)[url.searchParams.get("accion")] ?? {};
    return say({ todos: true, clientes: Object.keys(projects), proyectos: projects });
  }));
  world.folder = await tempDir(t, "way-out-");
  world.db = new DatabaseSync(":memory:");
  world.start = async ({ credential = CREDENTIAL, at = (address ?? world.plane.address) + "/demo" } = {}) => {
    world.keep = openKeep({ folder: world.folder, db: world.db, credential, application: "plane-tasks", address: at, now: () => world.clock });
    world.way = wayOut({ application: "plane-tasks", path: "tareas", issuer: ORIGIN, jwk, credential: CREDENTIAL, address: at, salida, operations, keep: world.keep, base: portal + "/", ...(wait ? { wait } : {}) });
    world.own = await listening(t, createServer(world.way));
  };
  await world.start();
  world.ask = async (path, { person = olga, method = "GET", body, headers = {}, pass = passFor(person, world.clock, /\/_key\//.test(path) ? { aud: "clave:plane-tasks" } : {}) } = {}) => {
    const response = await fetch(world.own + path, { method, redirect: "manual", headers: { "x-oiksys-identity": pass, ...headers }, ...(body === undefined ? {} : { body: typeof body === "string" ? body : JSON.stringify(body) }) }), text = await response.text();
    return { status: response.status, code: response.headers.get("x-oiksys-way-out"), headers: response.headers, text, body: text && response.headers.get("content-type")?.includes("json") ? JSON.parse(text) : null };
  };
  world.out = (person = olga, project = mill, more = {}) => world.ask("/out" + LIST(project) + "?per_page=5", { person, ...more });
  world.me = (person = olga, more = {}) => world.ask("/api/tareas/_key/me", { person, ...more });
  world.name = (person, account, by = ada) => world.ask("/api/tareas/_key/people/" + person, { person: by, method: "PUT", body: { account } });
  world.connect = (person, key) => world.me(person, { method: "PUT", body: { key } });
  world.ready = async (person = olga, account = "olga@example.test", key = MARKED) => { assert.equal((await world.name(person, account)).status, 200); const done = await world.connect(person, key); assert.equal(done.status, 200, done.text); return done.body; };
  world.keys = () => readdirSync(world.folder).sort();
  world.lines = () => world.keep.left().map(({ person, reason }) => [person, reason]);
  return world;
}
const said = ({ status, code }) => [status, code], end = (world, person, more = {}) => Object.assign(world.team.get(person), { agents_generation: randomUUID() }, more);
/** The outside was asked for something that is not whose a key is. */
const went = (world) => world.plane.asked.filter(({ path }) => path !== "/api/v1/users/me/");

test("a pass is good when it first comes and for fifteen seconds more, and only the one of this application", async (t) => {
  const world = await installed(t);
  await world.ready();
  const pass = passFor(olga, world.clock);
  world.clock += 14_000;
  assert.equal((await world.out(olga, mill, { pass })).status, 200, "it comes for the first time with one second left");
  world.clock += 14_000;
  assert.equal((await world.out(olga, mill, { pass })).status, 200, "known since fourteen seconds ago");
  world.clock += 2000;
  assert.deepEqual(said(await world.out(olga, mill, { pass })), [401, "authentication_required"], "sixteen");
  const late = passFor(olga, world.clock);
  world.clock += 15_000;
  assert.deepEqual(said(await world.out(olga, mill, { pass: late })), [401, "authentication_required"], "it comes late the first time");
  const before = world.plane.asked.length, now = () => passFor(olga, world.clock);
  for (const [bad, why] of [["", "none"], ["a.b.c", "nonsense"], [now() + ".more", "four parts"], [passFor(olga, world.clock, { aud: "citas" }), "of another application"], [passFor(olga, world.clock, { aud: "clave:plane-tasks" }), "of the key"],
    [passFor(olga, world.clock, {}, { key: other.privateKey }), "signed by somebody else"], [passFor(olga, world.clock, {}, { head: { alg: "none" } }), "of another kind"], [passFor(olga, world.clock, {}, { head: { kid: "old" } }), "of another key"],
    [passFor(olga, world.clock, { iss: "https://other.example.test" }), "of another portal"], [passFor(olga, world.clock, { exp: Math.floor(world.clock / 1000) + 3600 }), "too long"], [passFor(olga, world.clock + 5000), "of later"]]) {
    for (const path of ["/_account", "/_accounts", "/out" + LIST(mill)]) assert.deepEqual(said(await world.ask(path, { pass: bad })), [401, "authentication_required"], why);
  }
  assert.equal(world.plane.asked.length, before, "nothing left");
});

test("no tool, personal key, agent or guest goes out with the key of a person", async (t) => {
  const world = await installed(t);
  await world.ready();
  const before = world.plane.asked.length;
  for (const more of [{ canal: "token_personal" }, { canal: "herramienta", herramienta: randomUUID() }, { canal: "agente" }, { canal: null }, { member_type: "client" }, { member_type: undefined }]) {
    const pass = passFor(olga, world.clock, more);
    for (const path of ["/_account", "/_accounts", "/out" + LIST(mill)]) assert.deepEqual(said(await world.ask(path, { pass })), [403, "forbidden"], JSON.stringify(more));
    const key = passFor(olga, world.clock, { ...more, aud: "clave:plane-tasks" });
    assert.equal((await world.me(olga, { pass: key })).status, 403);
  }
  assert.equal(world.plane.asked.length, before);
});

test("the portal says which projects each person may ask for, for each action", async (t) => {
  const world = await installed(t);
  await world.ready();
  assert.equal((await world.out()).body.results[0].name, "Tarea de 1");
  const before = went(world).length, states = `/out/api/v1/workspaces/demo/projects/${mill}/states/`;
  // `"*"` opens the clients that there are, and neither an archived one nor a project of nobody is one of them.
  for (const project of [archived, nobody]) assert.deepEqual(said(await world.out(olga, project)), [403, "forbidden"]);
  world.may = { leer: { cl_mill: mill } };
  assert.deepEqual(said(await world.out(olga, bakery)), [403, "forbidden"], "of another client");
  const pass = passFor(olga, world.clock);
  assert.equal((await world.out(olga, mill, { pass })).status, 200);
  assert.deepEqual(said(await world.ask(states, { pass })), [403, "forbidden"], "a yes to reading does not serve for the route that asks for another action");
  assert.equal(went(world).length, before + 1);
  // One pass asks once for each thing, however many pages it reads.
  const asked = world.asked.length;
  await Promise.all(Array.from({ length: 6 }, () => world.out(olga, mill, { pass })));
  assert.equal(world.asked.length, asked);
  world.team.get(olga).permisos = {};
  assert.deepEqual(said(await world.out()), [403, "forbidden"], "without any permission");
  assert.deepEqual(said(await world.ask("/_account")), [403, "forbidden"]);
});

test("if the portal does not say, the answer is no and nothing is erased", async (t) => {
  const world = await installed(t);
  await world.ready();
  const before = went(world).length;
  for (const wrong of [500, 401, 403, { user_id: olga }, { user_id: hugo, member_type: "team", permisos: {}, agents_generation: generation(1) }, { user_id: olga, member_type: "team", permisos: {} }]) {
    world.portal = ({ pathname }) => (pathname.includes("personas") ? wrong : null);
    assert.deepEqual(said(await world.out()), [503, "unavailable"], JSON.stringify(wrong));
    assert.deepEqual(said(await world.ask("/_account")), [503, "unavailable"]);
    assert.deepEqual(said(await world.ask("/_accounts")), [503, "unavailable"], "and nobody is taken for somebody who cannot receive");
    await world.way.round();
    assert.deepEqual([world.keys(), world.keep.row(olga).state], [[olga], "connected"]);
  }
  world.portal = ({ pathname }) => (pathname.includes("clientes") ? { clientes: ["cl_mill"] } : null);
  assert.deepEqual(said(await world.out()), [503, "unavailable"], "an answer without the projects is not that there are none");
  assert.equal(went(world).length, before);
  world.portal = null;
  assert.equal((await world.out()).status, 200);
});

test("the accounts of the others are the ones that are connected and whose access goes on, without a key or an e-mail", async (t) => {
  const world = await installed(t), all = async (person) => (await world.ask("/_accounts", { person })).body.accounts?.map(({ user_id, account, name, ...more }) => [user_id, account, name, ...Object.keys(more)]);
  world.team.get(hugo).name = "Hugo Prado";
  await world.ready(); await world.ready(hugo, "hugo@example.test", "key-hugo"); await world.ready(ada, "ada@example.test", "key-ada");
  const everybody = [[ada, adaThere, null], [hugo, hugoThere, "Hugo Prado"], [olga, olgaThere, null]];
  assert.deepEqual(await all(olga), everybody);
  // Whoever lost every permission does not come, whoever came in again since then has to be named again, and whoever cannot use it asks for nothing.
  world.team.get(ada).permisos = {};
  assert.deepEqual([await all(olga), said(await world.ask("/_accounts", { person: ada }))], [everybody.slice(1), [403, "forbidden"]]);
  world.team.get(hugo).agents_generation = generation(7);
  assert.deepEqual([await all(olga), world.keys()], [everybody.slice(2), [olga, ada].sort()], "and the key of an access that ended is erased there and then");
  assert.equal((await world.ask("/_accounts", { method: "POST" })).status, 404);
});

test("only what is declared goes out", async (t) => {
  const world = await installed(t);
  world.may.terminar = world.may.pasar = world.may.leer;
  await world.ready();
  const before = world.plane.asked.length, one = LIST(mill) + uuid(7, 1) + "/";
  for (const method of ["PATCH", "POST", "PUT", "DELETE"]) for (const route of [one, LIST(mill)]) for (const body of [{ state: "x" }, { assignees: [] }, { name: "x" }, {}]) {
    if (method === "PATCH" && route === one && (body.state || body.assignees)) continue;
    assert.deepEqual(said(await world.ask("/out" + route, { method, body, headers: { "content-type": "application/json" } })), [403, "not_declared"], method + route);
  }
  for (const body of ["", "null", "[]", '["state"]', '"state"', "{", '{"state":"x","name":"y"}', '{"__proto__":{"state":"x"}}', '{"toString":"x"}', JSON.stringify({ state: "x".repeat(16 * 1024) })])
    assert.deepEqual(said(await world.ask("/out" + one, { method: "PATCH", body })), [403, "not_declared"], body.slice(0, 40));
  assert.deepEqual(said(await world.ask("/out" + one, { method: "HEAD" })), [403, "not_declared"]);
  for (const route of ["/api/v1/users/me/", "/", "/api/v1/workspaces/demo/projects/", `/api/v1/workspaces/other/projects/${mill}/work-items/`, LIST(mill).slice(0, -1), LIST(mill) + "a/b/", LIST(mill) + "%2e%2e/", LIST(mill) + "/", "/" + LIST(mill),
    LIST(mill) + "a.b/", LIST("%2e%2e"), LIST(mill) + "x".repeat(65) + "/", LIST(mill) + "x%0d%0aX-Other:1/", "//elsewhere.example.test/", "@elsewhere.example.test/"])
    assert.ok([403, 404].includes((await world.ask("/out" + route)).status), route);
  // fetch tidies `..` before it leaves, so this one goes by hand.
  const raw = await new Promise((resolve, reject) => import("node:http").then(({ request }) => request(world.own, { path: "/out" + LIST(mill) + "../../../../users/me/", headers: { "x-oiksys-identity": passFor(olga, world.clock) } }, (res) => { res.resume(); resolve(res.statusCode); }).on("error", reject).end()));
  assert.equal(raw, 403);
  assert.equal(world.plane.asked.length, before);
  assert.equal((await world.ask("/out" + one)).body.name, "Tarea de 1");
});

const change = (world, body, { person = olga, project = mill, n = 1, ...more } = {}) => world.ask(`/out${LIST(project)}${uuid(7, n)}/?expand=state`, { person, method: "PATCH", body, ...more });
const changes = (world) => world.plane.asked.filter(({ method }) => method === "PATCH");

test("a change goes out once, as it was checked and with the key of whoever asks", async (t) => {
  const world = await installed(t);
  world.may.terminar = { cl_mill: mill };
  await world.ready(); await world.ready(hugo, "hugo@example.test", "key-hugo");
  const done = await change(world, `{ "state": "nothing", "state": "${stateId("Hecha")}" }`, { person: hugo });
  assert.deepEqual([done.status, done.body.state.name, done.body.updated_by], [200, "Hecha", hugoThere]);
  assert.deepEqual(changes(world).map(({ text, type, key }) => [text, type, key]), [[JSON.stringify({ state: stateId("Hecha") }), "application/json", "key-hugo"]], "a field twice is one");
  // What Plane refuses comes back as it is, and one that nobody answers is not tried again.
  assert.deepEqual([(await change(world, { state: "nothing" })).status, (await change(world, { state: stateId("Hecha") }, { n: 9 })).status], [400, 404]);
  world.plane.fault = ({ method }) => (method === "PATCH" ? 500 : null);
  assert.deepEqual(said(await change(world, { state: stateId("Hecha") })), [500, null]);
  world.plane.asked.length = 0; world.plane.fault = ({ method }) => (method === "PATCH" ? "hang" : null);
  const cut = change(world, { state: stateId("Hecha") });
  while (!changes(world).length) await new Promise((next) => setTimeout(next, 5));
  world.plane.cut();
  assert.deepEqual(said(await cut), [502, "outside_failed"]);
  await new Promise((next) => setTimeout(next, 100));
  assert.equal(changes(world).length, 1);
});

test("a change asks the portal each time, for the action of each field", async (t) => {
  const world = await installed(t), pass = passFor(olga, world.clock), state = { state: stateId("Hecha") }, assignees = { assignees: [hugoThere] };
  await world.ready();
  assert.equal((await world.out(olga, mill, { pass })).status, 200);
  assert.deepEqual(said(await change(world, state, { pass })), [403, "forbidden"], "with only `leer`");
  world.may.terminar = { cl_mill: mill };
  assert.deepEqual(said(await change(world, assignees, { pass })), [403, "forbidden"], "with only `terminar`");
  assert.deepEqual(said(await change(world, { ...state, ...assignees }, { pass })), [403, "forbidden"], "one of the two is not enough");
  for (const project of [bakery, archived, nobody]) assert.deepEqual(said(await change(world, state, { project, n: 2, pass })), [403, "forbidden"], "of another client, archived and of nobody");
  assert.equal(changes(world).length, 0);
  assert.equal((await change(world, state, { pass })).status, 200);
  world.may.terminar = {};
  assert.deepEqual(said(await change(world, state, { pass })), [403, "forbidden"], "the yes to the one before is not kept, with the same pass");
  world.may.terminar = { cl_mill: mill };
  world.team.get(olga).permisos = {};
  assert.deepEqual(said(await change(world, state, { pass })), [403, "forbidden"], "nor what is known of the person");
  world.portal = () => 500;
  assert.deepEqual(said(await change(world, state, { pass })), [503, "unavailable"]);
  assert.equal(changes(world).length, 1);
});

test("a key that is cut while the portal answers about a change does not go out", async (t) => {
  const world = await installed(t);
  world.may.terminar = { cl_mill: mill };
  await world.ready();
  let answer, asked;
  const held = new Promise((go) => { answer = go; }), question = new Promise((go) => { asked = go; });
  world.portal = async ({ pathname, searchParams }) => { if (pathname.includes("clientes") && searchParams.get("accion") === "terminar") { asked(); await held; } return null; };
  const doing = change(world, { state: stateId("Hecha") });
  await question;
  assert.equal((await world.ask("/api/tareas/_key/people/" + olga, { person: ada, method: "DELETE" })).status, 200);
  answer();
  assert.deepEqual([said(await doing), changes(world).length], [[409, "no_key"], 0]);
});

test("a change that waited for its place asks when it is about to leave, and one that nobody waits for does not leave", async (t) => {
  const world = await installed(t);
  world.may.terminar = { cl_mill: mill };
  await world.ready(); await world.ready(hugo, "hugo@example.test", "key-hugo");
  let waiting = 0, go, full;
  const together = new Promise((resolve) => { go = resolve; }), sixteen = new Promise((resolve) => { full = resolve; });
  world.plane.before = ({ path, method }) => { if (path === "/api/v1/users/me/" || method === "PATCH") return undefined; if (++waiting === 16) full(); return together; };
  const first = Array.from({ length: 16 }, () => world.out(hugo));
  await sixteen;
  const refused = change(world, { state: stateId("Hecha") }), given = new AbortController();
  const left = fetch(`${world.own}/out${LIST(mill)}${uuid(7, 1)}/`, { method: "PATCH", signal: given.signal, headers: { "x-oiksys-identity": passFor(hugo, world.clock) }, body: JSON.stringify({ state: stateId("Hecha") }) }).catch(({ name }) => name);
  await new Promise((next) => setTimeout(next, 200));
  given.abort();
  assert.equal(await left, "AbortError");
  await new Promise((next) => setTimeout(next, 50));
  world.may[olga] = { leer: world.may.leer };
  go();
  assert.ok((await Promise.all(first)).every(({ status }) => status === 200));
  assert.deepEqual(said(await refused), [403, "forbidden"], "the permission went while it waited");
  await new Promise((next) => setTimeout(next, 100));
  assert.equal(changes(world).length, 0);
});

test("once nobody waits for an answer, the request to the outside is cut", async (t) => {
  let arrived, cut;
  const [there, ended] = [new Promise((resolve) => { arrived = resolve; }), new Promise((resolve) => { cut = resolve; })];
  const slow = await outsideOf(t, (req, res) => { arrived(); res.on("close", () => cut(res.writableEnded)); }), world = await installed(t, { address: slow.address }), given = new AbortController();
  world.may.terminar = { cl_mill: mill };
  await world.ready();
  const left = fetch(`${world.own}/out${LIST(mill)}${uuid(7, 1)}/`, { method: "PATCH", signal: given.signal, headers: { "x-oiksys-identity": passFor(olga, world.clock) }, body: JSON.stringify({ state: stateId("Hecha") }) }).catch(({ name }) => name);
  await there;
  given.abort();
  const late = new Promise((resolve) => { setTimeout(resolve, 2000, "still there").unref(); });
  assert.deepEqual([await left, await Promise.race([ended, late])], ["AbortError", false]);
});

test("each person goes with their own key, also two at once", async (t) => {
  const world = await installed(t);
  await world.ready();
  await world.ready(hugo, "hugo@example.test", "key-hugo");
  world.plane.projects[mill].tasks = [task(1, { name: "De Olga", created_by: olgaThere }), task(2, { name: "De Hugo", created_by: hugoThere })];
  world.plane.projects[mill].members = { [olgaThere]: 5, [hugoThere]: 5 };
  const answers = await Promise.all(Array.from({ length: 200 }, (_, n) => world.out(n % 2 ? hugo : olga)));
  answers.forEach(({ status, body }, n) => assert.deepEqual([status, body?.results.map(({ name }) => name)], [200, [n % 2 ? "De Hugo" : "De Olga"]]));
});

/** An outside that answers what the test says, and writes down what it gets. `who`: whose a key is. */
async function outsideOf(t, answer, server = createServer, who = () => ({ id: olgaThere, email: "Olga@Example.test" })) {
  const got = [], address = await listening(t, server((req, res) => {
    got.push(req);
    if (req.url === "/api/v1/users/me/") return res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(who(req.headers["x-api-key"])));
    return answer(req, res);
  }));
  return { got, address };
}
test("it goes with what it has to and brings back what it has to, and follows nobody", async (t) => {
  const trap = await outsideOf(t, (req, res) => res.end("{}"));
  const outside = await outsideOf(t, (req, res) => (req.url.includes("per_page") ? res.writeHead(302, { location: trap.address + "/", "set-cookie": "a=b" }).end()
    : res.writeHead(429, { "content-type": "application/json; charset=utf-8", "retry-after": "7", "set-cookie": "a=b", "x-other": "1" }).end('{"detail":"slow"}')));
  const world = await installed(t, { address: outside.address });
  await world.ready();
  assert.equal((await world.out()).status, 302);
  assert.equal(trap.got.length, 0, "the key does not arrive at the other place");
  const answer = await world.ask("/out" + LIST(mill) + "?cursor=5:1:0", { headers: { accept: "application/json", "content-type": "text/x", cookie: "session=1", authorization: "Bearer x", "x-csrf-token": "y" } });
  assert.deepEqual([answer.status, answer.code, answer.body, answer.headers.get("retry-after"), answer.headers.get("set-cookie"), answer.headers.get("x-other")], [429, null, { detail: "slow" }, "7", null, null]);
  const { url, headers } = outside.got.at(-1);
  assert.deepEqual([url, headers["x-api-key"], headers.accept, headers.cookie, headers.authorization, headers["x-csrf-token"], headers["x-oiksys-identity"]], [LIST(mill) + "?cursor=5:1:0", MARKED, "application/json", undefined, undefined, undefined, undefined]);
});

test("an answer that is too large, too slow or cut is none", async (t) => {
  let how = "bomb";
  const outside = await outsideOf(t, (req, res) => {
    if (how === "bomb") return res.writeHead(200, { "content-type": "application/json", "content-encoding": "gzip" }).end(gzipSync(Buffer.alloc(5 * 1024 * 1024, 32)));
    if (how === "right") return res.writeHead(200, { "content-type": "application/json", "content-encoding": "gzip" }).end(gzipSync(JSON.stringify({ text: "x".repeat(3 * 1024 * 1024) })));
    if (how === "cut") { res.writeHead(200, { "content-length": "100" }); res.write("{"); return setTimeout(() => res.destroy(), 20); }
    return how === "drip" ? void (res.writeHead(200), res.write("{")) : undefined;
  });
  // Only what never ends has a short wait: opening 3 MB takes longer than that on a busy machine.
  const patient = await installed(t, { address: outside.address }), world = await installed(t, { address: outside.address, wait: 400 });
  await patient.ready(); await world.ready();
  assert.deepEqual(said(await patient.out()), [502, "outside_failed"], "small until it is opened");
  how = "right"; assert.equal((await patient.out()).body.text.length, 3 * 1024 * 1024);
  how = "cut"; assert.deepEqual(said(await patient.out()), [502, "outside_failed"]);
  how = "drip"; assert.deepEqual(said(await world.out()), [504, "outside_timeout"], "it began and does not end");
  how = "silent"; assert.deepEqual(said(await world.out()), [504, "outside_timeout"]);
  const count = outside.got.length;
  how = "drip"; assert.equal((await world.out()).status, 504); assert.deepEqual(outside.got.slice(count).map(req => req.url), ["/api/v1/users/me/", LIST(mill) + "?per_page=5"], "one ownership check and one request");
});

test("an outside that repeats the key it received gives it to nobody", async (t) => {
  const key = "plane_api_" + "0f1e2d3c4b5a69788796a5b4c3d2e1f0", person = { id: olgaThere, email: "olga@example.test" };
  let how = () => ({}), asWho = () => person;
  const outside = await outsideOf(t, (req, res) => {
    const { status = 200, headers = {}, body = "[]" } = how(req.headers["x-api-key"]);
    res.writeHead(status, { "content-type": "application/json", ...headers }).end(body);
  }, createServer, (k) => asWho(k));
  const world = await installed(t, { address: outside.address });
  await world.ready(olga, "olga@example.test", key);
  assert.equal((await world.out()).status, 200);
  for (const [where, answer] of Object.entries({
    body: (k) => ({ status: 500, body: "debug: " + JSON.stringify({ "x-api-key": k }) }),
    "content-type": (k) => ({ headers: { "content-type": "text/plain; k=" + k } }),
    "retry-after": (k) => ({ status: 429, headers: { "retry-after": k } }),
    "the end of a large body": (k) => ({ body: JSON.stringify(["x".repeat(3 * 1024 * 1024), k]) }),
    "cut short": (k) => ({ status: 400, body: "bad key " + k.slice(0, 20) + "…" }),
    base64: (k) => ({ body: Buffer.from("user:" + k).toString("base64") }),
  })) {
    how = answer;
    const got = await world.out();
    assert.deepEqual([...said(got), got.text, got.headers.get("content-type"), got.headers.get("retry-after")], [502, "outside_failed", '{"error":{"code":"outside_failed"}}', "application/json", null], where);
  }
  // Nor as the account of a person, which the application is told and whoever administers reads. In the rest of that answer it does no harm.
  how = () => ({});
  asWho = (k) => ({ ...person, id: k });
  assert.deepEqual(said(await world.connect(olga, key)), [503, "outside_unavailable"]);
  assert.deepEqual(said(await world.ask("/_account")), [503, "unavailable"]);
  assert.equal(world.keep.row(olga).account, olgaThere);
  asWho = (k) => ({ ...person, token: k });
  assert.equal((await world.connect(olga, key)).status, 200);
  // What only looks like it is an answer like any other.
  asWho = () => person;
  how = () => ({ body: JSON.stringify(["plane_api_", key.slice(0, 15), key.slice(10, 25)]) });
  assert.equal((await world.out()).status, 200);
});

test("a key is found in any piece of an answer, written in the ways a program does", () => {
  const long = "plane_api_" + "0f1e2d3c4b5a69788796a5b4c3d2e1f0", odd = 'k/1+"2"=ñ€';
  const has = (key, ...pieces) => { const look = repeated(key); return pieces.map((piece) => look(piece)).includes(true); };
  for (let from = 0; from + 16 <= long.length; from++) assert.ok(has(long, "x " + long.slice(from, from + 16) + " y"), "from " + from);
  for (let at = 0; at <= long.length; at++) assert.ok(has(long, "x" + long.slice(0, at), long.slice(at) + "y"), "cut at " + at);
  assert.ok(has(long, ...("x" + long)) && has(long, long.toUpperCase()));
  for (const before of ["", "a", "ab", "abc"]) for (const code of ["base64", "base64url"]) assert.ok(has(long, Buffer.from(before + long + "z").toString(code)), code + before.length);
  for (const text of [odd, encodeURIComponent(odd), JSON.stringify({ odd })]) assert.ok(has(odd, "x " + text), text);
  for (const [key, text] of [[long, long.slice(0, 15)], [long, "plane_api_ plane_api_"], [odd, odd.slice(0, -1)]]) assert.ok(!has(key, "x " + text + " y"), text);
});

test("no more than sixteen go out at a time, and the rest wait their turn", async (t) => {
  const world = await installed(t);
  await world.ready();
  // Plane answers nobody until sixteen are waiting, and a while later: a seventeenth would have time to come.
  let waiting = 0, go;
  const together = new Promise((resolve) => { go = resolve; });
  world.plane.before = () => { if (++waiting === 16) setTimeout(go, 100); return together; };
  assert.ok((await Promise.all(Array.from({ length: 60 }, () => world.out()))).every(({ status }) => status === 200));
  assert.equal(world.plane.most, 16);
});

test("whoever is cut while a request waits its turn does not go out any more", async (t) => {
  const world = await installed(t);
  await world.ready(); await world.ready(hugo, "hugo@example.test", "key-hugo");
  let waiting = 0, go, full;
  const together = new Promise((resolve) => { go = resolve; }), sixteen = new Promise((resolve) => { full = resolve; });
  world.plane.before = ({ path }) => { if (path === "/api/v1/users/me/") return undefined; if (++waiting === 16) full(); return together; };
  const first = Array.from({ length: 16 }, () => world.out(hugo));
  await sixteen;
  const last = world.out(olga);
  // The way out has asked the portal about the last one, and has it waiting.
  while (!world.asked.some((url) => url.startsWith("/permisos/v1/clientes") && url.includes(olga))) await new Promise((next) => setTimeout(next, 5));
  await new Promise((next) => setTimeout(next, 100));
  assert.equal((await world.ask("/api/tareas/_key/people/" + olga, { person: ada, method: "DELETE" })).status, 200);
  go();
  assert.ok((await Promise.all(first)).every(({ status }) => status === 200));
  assert.deepEqual([said(await last), went(world).filter(({ key }) => key === MARKED).length], [[409, "no_key"], 0]);
});

test("a key does not go to a place that cannot show who it is", async (t) => {
  const dir = await tempDir(t, "way-out-tls-");
  const openssl = (...args) => execFileSync("openssl", args, { cwd: dir, stdio: "pipe" });
  openssl("req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", "ca.key", "-out", "ca.pem", "-days", "2", "-subj", "/CN=Invented");
  const made = (name, alt, ...dates) => {
    openssl("req", "-new", "-newkey", "rsa:2048", "-nodes", "-keyout", name + ".key", "-out", name + ".csr", "-subj", "/CN=" + name);
    writeFileSync(join(dir, name + ".ext"), "subjectAltName=" + alt);
    openssl("x509", "-req", "-in", name + ".csr", "-CA", "ca.pem", "-CAkey", "ca.key", "-CAcreateserial", "-out", name + ".pem", "-extfile", name + ".ext", ...dates);
    return { key: readFileSync(join(dir, name + ".key")), cert: readFileSync(join(dir, name + ".pem")) };
  };
  const certificates = { good: made("good", "IP:127.0.0.1", "-days", "2"), other: made("other", "DNS:elsewhere.example.test", "-days", "2"), expired: made("expired", "IP:127.0.0.1", "-not_before", "20200101000000Z", "-not_after", "20200102000000Z") };
  openssl("req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", "alone.key", "-out", "alone.pem", "-days", "2", "-subj", "/CN=alone", "-addext", "subjectAltName=IP:127.0.0.1");
  certificates.alone = { key: readFileSync(join(dir, "alone.key")), cert: readFileSync(join(dir, "alone.pem")) };
  const got = {}, addresses = {};
  for (const [name, pair] of Object.entries(certificates)) {
    got[name] = 0;
    addresses[name] = (await listening(t, createSecureServer(pair, (req, res) => { got[name]++; res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ id: olgaThere, email: "olga@example.test" })); }))).replace("http:", "https:");
  }
  // Its own process, because Node only reads whom it trusts when it starts.
  const program = `import { DatabaseSync } from "node:sqlite"; import { mkdtempSync, rmSync } from "node:fs"; import { createServer } from "node:http";
    import { openKeep } from ${JSON.stringify(new URL("../deploy/server/way-out/keep.mjs", import.meta.url).href)}; import { wayOut } from ${JSON.stringify(new URL("../deploy/server/way-out/way-out.mjs", import.meta.url).href)};
    const { jwk, salida, addresses, passes, person, generation } = JSON.parse(process.env.GIVEN), said = {};
    const portal = createServer((req, res) => res.writeHead(200).end(JSON.stringify(req.url.includes("/me") ? { user: { id: person, member_type: "team" }, capabilities: {} } : { user_id: person, member_type: "team", permisos: { "plane-tasks": { leer: "*" } }, agents_generation: generation })));
    await new Promise((go) => portal.listen(0, "127.0.0.1", go));
    for (const [name, address] of Object.entries(addresses)) {
      const folder = mkdtempSync("${dir}/keys-"), keep = openKeep({ folder, db: new DatabaseSync(":memory:"), credential: "x", application: "plane-tasks", address });
      keep.name({ person, email: "olga@example.test", generation });
      const own = createServer(wayOut({ application: "plane-tasks", path: "tareas", issuer: "${ORIGIN}", jwk, credential: "x", address: address + "/demo", salida, keep, base: "http://127.0.0.1:" + portal.address().port + "/" }));
      await new Promise((go) => own.listen(0, "127.0.0.1", go));
      said[name] = (await fetch("http://127.0.0.1:" + own.address().port + "/api/tareas/_key/me", { method: "PUT", headers: { "x-oiksys-identity": passes[name] }, body: JSON.stringify({ key: "a-key" }) })).status;
      own.closeAllConnections(); own.close();
    }
    portal.closeAllConnections(); portal.close(); console.log(JSON.stringify(said));`;
  const passes = Object.fromEntries(Object.keys(addresses).map((name) => [name, passFor(olga, Date.now(), { aud: "clave:plane-tasks" })]));
  const { promisify } = await import("node:util"), { execFile } = await import("node:child_process");
  const { stdout } = await promisify(execFile)(process.execPath, ["--input-type=module", "-e", program], { env: { PATH: process.env.PATH, NODE_EXTRA_CA_CERTS: join(dir, "ca.pem"), GIVEN: JSON.stringify({ jwk, salida: DECLARED, addresses, passes, person: olga, generation: generation(1) }) } });
  assert.deepEqual(JSON.parse(stdout), { good: 200, other: 503, expired: 503, alone: 503 });
  assert.deepEqual(got, { good: 1, other: 0, expired: 0, alone: 0 }, "nobody else got a request");
});

test("which key is kept when it arrives, and which is not", async (t) => {
  const world = await installed(t);
  assert.deepEqual(said(await world.connect(olga, MARKED)), [409, "account_not_named"]);
  assert.equal(world.plane.asked.length, 0, "it does not even go out");
  assert.equal((await world.me()).body.state, "not_named");
  assert.equal((await world.name(olga, " OLGA@example.test ")).status, 200);
  assert.deepEqual([(await world.me()).body.state, (await world.me()).body.named, world.keys()], ["named", "olga@example.test", []]);
  for (const bad of ["", " ", "with space", "ñ", "x".repeat(256), 7, null, undefined, "a\nb"]) assert.deepEqual(said(await world.connect(olga, bad)), [422, "key_refused"]);
  assert.equal(world.plane.asked.length, 0);
  assert.deepEqual(said(await world.connect(olga, "never-existed")), [422, "key_refused"]);
  for (const key of ["key-hugo", "key-bot"]) { const answer = await world.connect(olga, key); assert.deepEqual(said(answer), [409, "another_account"]); assert.ok(!/hugo|bot/i.test(answer.text), "it does not say whose"); }
  assert.deepEqual(world.keys(), []);
  for (const fault of [500, "garbage", 404, 429]) { world.plane.fault = () => fault; assert.deepEqual(said(await world.connect(olga, MARKED)), [503, "outside_unavailable"], String(fault)); }
  world.plane.fault = () => null;

  const { body: first } = await world.connect(olga, MARKED);
  assert.deepEqual([first.state, first.named, first.account, first.since, first.until, first.pending, first.still_works], ["connected", "olga@example.test", olgaThere, "2026-12-28T12:00:00.000Z", "2027-12-28T12:00:00.000Z", [], false]);
  assert.deepEqual(world.keys(), [olga]);
  const file = readFileSync(join(world.folder, olga));
  assert.ok(!file.includes(MARKED) && !file.includes("marked"));
  // With any other answer than yes, the one there was stays and works.
  for (const [key, code] of [["never-existed", "key_refused"], ["key-hugo", "another_account"], ["ñ", "key_refused"]]) {
    assert.equal((await world.connect(olga, key)).code, code);
    assert.deepEqual(readFileSync(join(world.folder, olga)), file);
    assert.equal((await world.out()).status, 200);
  }
  world.clock += DAY;
  assert.equal((await world.connect(olga, MARKED)).body.since, first.since, "the same one again");
  const { body: second } = await world.connect(olga, "key-olga-2");
  assert.deepEqual([second.since, world.lines()], ["2026-12-29T12:00:00.000Z", [[olga, "replaced"]]], "the one before still works in Plane");
  assert.equal((await world.out()).status, 200);
  assert.equal(went(world).at(-1).key, "key-olga-2");

  assert.equal(statSync(join(world.folder, olga)).mode & 0o777, 0o600, "of nobody else in the server");

  // The account is of one person, whoever names it.
  assert.deepEqual(said(await world.name(hugo, "olga@example.test")), [409, "account_taken"]);
  assert.deepEqual(said(await world.name(hugo, "not an address")), [422, "invalid_request"]);
  assert.deepEqual(said(await world.name(uuid(1, 77), "x@example.test")), [404, "not_found"]);
  assert.deepEqual(said(await world.name(guest, "x@example.test")), [404, "not_found"]);
});

test("of two people who connect the same account at the same moment, one of them gets it", async (t) => {
  const world = await installed(t);
  await world.name(olga, "olga@example.test"); await world.name(hugo, "shared@example.test");
  // Between one answer of Plane and the other, the address of the account changed there: each of them is told their own.
  people.push({ id: botThere, email: "olga@example.test", key: "first" }, { id: botThere, email: "shared@example.test", key: "second" });
  t.after(() => people.splice(-2));
  let waiting = 0, go;
  const together = new Promise((resolve) => { go = resolve; });
  world.plane.before = () => { if (++waiting === 2) go(); return together; };
  const both = await Promise.all([world.connect(olga, "first"), world.connect(hugo, "second")]);
  assert.deepEqual(both.map(({ status, code }) => code ?? status).sort(), [200, "account_taken"]);
  assert.equal(world.keys().length, 1);
});

test("whoever connects two keys at once, or loses the access meanwhile, leaves none that nobody knows of", async (t) => {
  const world = await installed(t);
  await world.name(olga, "olga@example.test");
  world.plane.before = () => new Promise((go) => setTimeout(go, 50));
  const both = await Promise.all([world.connect(olga, MARKED), world.connect(olga, "key-olga-2")]);
  assert.deepEqual([both.map(({ status }) => status), world.keys(), world.lines()], [[200, 200], [olga], [[olga, "replaced"]]], "one works, and the other is in the list");
  // Plane takes a while to say whose a key is, and in the meantime they lose the permission.
  await world.name(hugo, "hugo@example.test");
  world.plane.before = () => { world.team.get(hugo).permisos = {}; };
  assert.deepEqual([said(await world.connect(hugo, "key-hugo")), world.keys()], [[403, "forbidden"], [olga]]);
});

test("an account is tied to the person the first time, and naming it starts again", async (t) => {
  const world = await installed(t), one = people.find(({ key }) => key === "key-ada");
  t.after(() => { one.email = "ada@example.test"; });
  await world.ready();
  // The e-mail on its own cannot replace a bound account.
  one.email = "olga@example.test";
  assert.deepEqual(said(await world.connect(olga, "key-ada")), [409, "another_account"]);
  const again = await world.name(olga, "olga@example.test");
  assert.deepEqual([again.body, world.keys(), world.lines(), (await world.me()).body.state, (await world.me()).body.account], [{ still_works: true }, [], [[olga, "named_again"]], "named", null]);
  assert.deepEqual(said(await world.out()), [409, "no_key"]);
  assert.equal((await world.connect(olga, "key-ada")).body.account, adaThere);
});

test("a reassigned personal account stops reads, changes and reconnection without exposing its new owner", async t => {
  const world = await installed(t), one = people[0], email = one.email, pass = passFor(olga, world.clock);
  t.after(() => { one.email = email; });
  world.may.terminar = { cl_mill: mill };
  await world.ready();
  one.email = email.toUpperCase();
  assert.equal((await world.ask("/_account", { pass })).body.state, "connected");
  assert.equal((await world.out(olga, mill, { pass })).status, 200);
  const sent = went(world).length;
  one.email = "replacement@example.test";
  assert.deepEqual(said(await change(world, { state: stateId("Hecha") }, { pass })), [409, "no_key"]);
  assert.deepEqual(said(await world.out()), [409, "no_key"]);
  assert.deepEqual(said(await world.connect(olga, MARKED)), [409, "account_not_named"]);
  assert.deepEqual([went(world).length, world.keys(), world.lines()], [sent, [], [[olga, "account_changed"]]]);
  const list = await world.ask("/api/tareas/_key/people", { person: ada });
  assert.deepEqual(list.body.pending.map(({ user_id, account, reason }) => [user_id, account, reason]), [[olga, email, "account_changed"]]);
  assert.ok(!JSON.stringify([list.body, world.keep.record(), (await world.me()).body]).includes(one.email));
  for (const tryIt of [() => world.out(), () => world.connect(olga, MARKED)]) {
    one.email = email;
    await world.ready();
    one.email = "replacement@example.test";
    assert.equal((await tryIt()).status, 409);
    assert.deepEqual(world.keys(), []);
  }
  assert.equal(went(world).length, sent);
});

test("a failed identity lookup blocks reading and signing, then the same key works again", async t => {
  const world = await installed(t);
  world.may.terminar = { cl_mill: mill };
  await world.ready();
  for (const failure of [503, "garbage"]) {
    world.plane.fault = ({ path }) => path.endsWith("/users/me/") ? failure : null;
    assert.deepEqual(said(await world.out()), [503, "unavailable"]);
    assert.deepEqual(said(await change(world, { state: stateId("Hecha") })), [503, "unavailable"]);
    assert.deepEqual([went(world).length, world.keys(), world.lines()], [0, [olga], []]);
  }
  world.plane.fault = () => null;
  assert.equal((await world.out()).status, 200);
});

test("an agent cannot read under the name of the new owner of the connected account", async t => {
  const world = await installed(t), one = people[0], email = one.email;
  t.after(() => { one.email = email; });
  await world.ready();
  const pass = passFor(olga, world.clock, { canal: "agent", connection_id: randomUUID(), operation: "plane-tasks.mine@1" });
  world.portal = url => url.pathname === "/identity/v1/me" ? {
    user: { id: olga, member_type: "team" }, authorization_version: "v1", agents_generation: generation(1),
    clientes: [{ id: "cl_mill" }], proyectos: { cl_mill: mill }
  } : null;
  await world.ask("/_account", { pass });
  one.email = "replacement@example.test";
  assert.deepEqual(said(await world.ask("/out" + LIST(mill) + "?" + READS[0].salida.query, { pass })), [409, "no_key"]);
  assert.deepEqual([went(world).length, world.keys(), world.lines()], [0, [], [[olga, "account_changed"]]]);
});

test("no answer gives a key back, and no file opens for another person, account or address", async (t) => {
  const world = await installed(t), seen = [];
  const { ask } = world; world.ask = async (...all) => { const answer = await ask(...all); seen.push(answer.text + JSON.stringify([...answer.headers])); return answer; };
  await world.ready(); await world.ready(hugo, "hugo@example.test", "key-hugo");
  for (const path of ["/_account", "/out" + LIST(mill), "/tareas/_key/", "/tareas/_key/page.js", "/api/tareas/_key/me"]) await world.ask(path);
  await world.ask("/api/tareas/_key/people", { person: ada }); await world.connect(olga, "key-hugo"); await world.connect(olga, MARKED); await world.connect(olga, "key-olga-2"); await world.connect(olga, MARKED);
  assert.ok(seen.length > 10 && !seen.some((text) => text.includes(MARKED) || text.includes("marked") || text.includes("key-hugo")));
  const tables = ["people", "outside", "record", "rounds"].map((name) => JSON.stringify(world.db.prepare("SELECT * FROM " + name).all())).join();
  assert.ok(tables.includes("replaced") && !tables.includes(MARKED) && !tables.includes("key-"), "nor does the database, which the copies have");

  copyFileSync(join(world.folder, hugo), join(world.folder, olga));
  assert.deepEqual(said(await world.out()), [409, "no_key"], "the file of somebody else");
  assert.deepEqual([world.keys(), world.keep.row(olga).state, world.lines().at(-1)], [[hugo], "named", [olga, "unreadable"]]);
  assert.ok(!went(world).slice(-1)[0] || went(world).at(-1).key !== "key-hugo");
  await world.connect(olga, MARKED);
  await world.start({ at: "https://elsewhere.example.test/demo" });
  assert.equal(world.keep.keyOf(world.keep.row(olga)), null, "at another address");
  await world.start({ credential: "6".repeat(80) });
  assert.equal(world.keep.keyOf(world.keep.row(olga)), null, "with another credential");
  await world.start();
  assert.equal(world.keep.keyOf(world.keep.row(olga)), MARKED);
});

test("whoever disconnects has no key here, also with Plane down, and knows whether it still works there", async (t) => {
  const world = await installed(t);
  await world.ready();
  world.plane.dead.add(MARKED);
  assert.deepEqual([(await world.me(olga, { method: "DELETE" })).body.still_works, world.lines(), world.keys()], [false, [], []], "deleted there first: nothing is left to do");
  world.plane.dead.clear();
  await world.connect(olga, MARKED);
  const { body } = await world.me(olga, { method: "DELETE" });
  assert.deepEqual([body.still_works, body.state, body.pending.map(({ user_id, reason, account }) => [user_id, reason, account]), world.keys()], [true, "named", [[olga, "disconnected", "olga@example.test"]], []]);
  assert.deepEqual([(await world.me(olga, { method: "DELETE" })).body.still_works, world.lines().length], [false, 1], "again: there was none");
  assert.deepEqual(said(await world.out()), [409, "no_key"]);
  await world.connect(olga, MARKED);
  world.plane.fault = () => 500;
  assert.deepEqual([(await world.me(olga, { method: "DELETE" })).status, world.keys(), world.lines().length], [200, [], 2], "nobody knows whether it still works: it is a line");
  assert.deepEqual((await world.me(hugo)).body.pending, [], "the lines of somebody else are not shown");
  // A refusal of something in front of Plane, which refuses everybody, does not say that the key is dead.
  world.plane.fault = () => null;
  await world.connect(olga, MARKED);
  world.plane.fault = () => 403;
  assert.deepEqual([(await world.me(olga, { method: "DELETE" })).body.still_works, world.keys(), world.lines().length], [true, [], 3]);
  // The line is there before the file goes: a cut between them says too much, and never too little.
  world.plane.fault = () => null;
  await world.connect(olga, MARKED);
  const { remove } = world.keep, seen = [];
  world.keep.remove = (...of) => { seen.push(world.lines().length, existsSync(join(world.folder, olga))); return remove(...of); };
  await world.me(olga, { method: "DELETE" });
  assert.deepEqual(seen, [4, true]);
});

for (const [how, change, back] of [
  ["removed", (world) => end(world, olga, { member_type: null, permisos: {} }), { member_type: "team" }], ["whose sign-in is withdrawn", (world) => end(world, olga), {}], ["who recovers a lost phone", (world) => end(world, olga), {}],
]) test(`a person ${how} has neither key nor name, also if it is undone before the round`, async (t) => {
  const everything = { "plane-tasks": { leer: "*" } };
  for (const undone of [false, true]) {
    const world = await installed(t);
    await world.ready();
    const pass = passFor(olga, world.clock);
    assert.equal((await world.out(olga, mill, { pass })).status, 200);
    change(world);
    if (undone) {
      Object.assign(world.team.get(olga), { ...back, permisos: everything });
      assert.deepEqual(said(await world.out()), [409, "no_key"]);
    } else {
      const { status } = await world.out();
      assert.ok([403, 409].includes(status));
      await world.way.round();
    }
    Object.assign(world.team.get(olga), { ...back, permisos: everything });
    assert.deepEqual([world.keys(), world.lines(), world.keep.row(olga).state], [[], [[olga, "access_ended"]], "ended"], how);
    assert.deepEqual([(await world.ask("/_account")).body, (await world.me()).body.named], [{ user_id: olga, account: olgaThere, state: "ended", until: null }, null]);
    assert.deepEqual(said(await world.connect(olga, MARKED)), [409, "account_not_named"], "they have to be named again");
    await world.ready();
    assert.equal((await world.out()).status, 200);
  }
});

test("whoever becomes a guest or loses every permission loses the file in the round, and keeps the name", async (t) => {
  for (const lost of [{ member_type: "client", permisos: {} }, { permisos: {} }]) {
    const world = await installed(t), before = { ...world.team.get(olga) };
    await world.ready();
    Object.assign(world.team.get(olga), lost);
    assert.deepEqual(said(await world.out()), [403, "forbidden"]);
    assert.deepEqual(world.keys(), [olga]);
    Object.assign(world.team.get(olga), before);
    await world.way.round();
    assert.equal((await world.out()).status, 200, "it came back before the round");
    Object.assign(world.team.get(olga), lost);
    await world.way.round();
    assert.deepEqual([world.keys(), world.lines(), world.keep.row(olga).state, world.keep.row(olga).email], [[], [[olga, "no_permission"]], "named", "olga@example.test"]);
    Object.assign(world.team.get(olga), before);
    assert.equal((await world.connect(olga, MARKED)).status, 200);
  }
});

test("whoever administers cuts a key, and the name goes too", async (t) => {
  const world = await installed(t);
  await world.ready();
  assert.deepEqual((await world.ask("/api/tareas/_key/people/" + olga, { person: ada, method: "DELETE" })).body, { still_works: true });
  assert.deepEqual([world.keys(), world.lines(), said(await world.out()), said(await world.connect(olga, MARKED))], [[], [[olga, "cut"]], [409, "no_key"], [409, "account_not_named"]]);
  assert.deepEqual((await world.ask("/api/tareas/_key/people/" + olga, { person: ada, method: "DELETE" })).body, { still_works: false });
  assert.equal((await world.name(hugo, "olga@example.test")).status, 200, "the account is free");
  // Somebody who is no longer in the team can be cut too.
  await world.ready(ada, "ada@example.test", "key-ada");
  world.team.delete(ada); world.team.set(hugo, { ...world.team.get(hugo), role: "admin" });
  assert.equal((await world.ask("/api/tareas/_key/people/" + ada, { person: hugo, method: "DELETE" })).status, 200);
  assert.deepEqual(world.keys(), []);
});

test("a key that Plane refuses is not used, and one that it takes again comes back", async (t) => {
  const world = await installed(t);
  await world.ready();
  world.plane.projects[mill].members = {};
  const answer = await world.out();
  assert.deepEqual([answer.status, answer.code, answer.body.detail], [403, null, "You do not have permission to perform this action."], "it is about the project");
  assert.equal((await world.ask("/_account")).body.state, "connected");
  world.clock += 60_000;
  const whose = () => world.plane.asked.filter(({ path }) => path === "/api/v1/users/me/").length;
  world.plane.dead.add(MARKED);
  assert.deepEqual(said(await world.out()), [409, "no_key"]);
  assert.deepEqual([(await world.ask("/_account")).body.state, world.keys(), world.lines()], ["refused", [olga], []], "nothing is erased yet");
  const before = [whose(), went(world).length];
  for (let i = 0; i < 5; i++) assert.deepEqual(said(await world.out()), [409, "no_key"]);
  assert.deepEqual([whose(), went(world).length], before, "asked once a minute at most");
  world.plane.dead.clear();
  world.clock += 60_000;
  assert.equal((await world.out()).status, 403, "the fault was outside, and mended itself");
  assert.equal((await world.ask("/_account")).body.state, "connected");
  // Asking which account it is serves to try again too.
  world.clock += 60_000; world.plane.dead.add(MARKED); await world.out(); world.plane.dead.clear(); world.clock += 60_000;
  assert.equal((await world.ask("/_account")).body.state, "refused");
  await new Promise((go) => setTimeout(go, 50));
  assert.equal((await world.ask("/_account")).body.state, "connected");
  // If nobody knows, nothing changes.
  world.clock += 60_000; world.plane.fault = ({ path }) => (path === "/api/v1/users/me/" ? 500 : 403);
  assert.deepEqual([(await world.out()).status, (await world.ask("/_account")).status, world.keep.row(olga).state], [503, 503, "connected"]);
  assert.deepEqual(world.keep.record().filter(({ what }) => what === "refused").length, 2);
  // What Plane says of the key before, once there is another, is not about the new one.
  world.plane.fault = () => null; world.clock += 60_000;
  let speak, asked;
  const held = new Promise((go) => { speak = go; }), arrived = new Promise((go) => { asked = go; });
  world.plane.dead.add(MARKED);
  world.plane.before = ({ path, key }) => { if (path !== "/api/v1/users/me/" || key !== MARKED) return undefined; asked(); return held; };
  const old = world.out();
  await arrived;
  world.clock += 1;
  const connecting = world.connect(olga, "key-olga-2");
  while (world.keep.row(olga).since !== world.clock) await new Promise((go) => setTimeout(go, 5));
  speak();
  await Promise.all([old, connecting]);
  assert.equal((await world.ask("/_account")).body.state, "connected");
});

test("a file that does not open goes, and the person connects again", async (t) => {
  const world = await installed(t);
  await world.ready();
  writeFileSync(join(world.folder, olga), "damaged");
  assert.deepEqual(said(await world.out()), [409, "no_key"]);
  assert.deepEqual([world.keys(), world.lines(), world.keep.row(olga).state], [[], [[olga, "unreadable"]], "named"]);
  assert.equal((await world.connect(olga, MARKED)).status, 200);
  // The same if a new one comes before anybody finds out: nobody knows whether the damaged one still works outside.
  writeFileSync(join(world.folder, olga), "damaged");
  assert.deepEqual([(await world.connect(olga, "key-olga-2")).body.still_works, world.lines()], [true, [[olga, "unreadable"], [olga, "replaced"]]]);
});

test("a key lasts a year at most, and the record and the list, 400 days", async (t) => {
  const world = await installed(t);
  await world.ready();
  world.clock += YEAR - 1000; await world.way.round();
  assert.deepEqual(world.keys(), [olga]);
  world.clock += 1000; await world.way.round();
  assert.deepEqual([world.keys(), world.lines(), world.keep.row(olga).state], [[], [[olga, "a_year"]], "named"]);
  world.clock += RECORD + 1; await world.way.round();
  assert.deepEqual([world.lines(), world.keep.record(), world.keep.row(olga).state], [[], [], "named"]);
});

test("a cut in the middle leaves a key that works or none, and never one that nobody knows of", async (t) => {
  const world = await installed(t), real = world.keep.connect;
  await world.name(olga, "olga@example.test");
  // The file is there and its row does not say it: whoever was connecting was never told that it was kept.
  await world.ready(hugo, "hugo@example.test", "key-hugo");
  copyFileSync(join(world.folder, hugo), join(world.folder, olga)); writeFileSync(join(world.folder, ada + ".new"), "half");
  await world.start(); await world.way.round();
  assert.deepEqual([world.keys(), world.lines()], [[hugo], [[olga, "cut_short"]]]);
  await world.connect(olga, MARKED);
  // Between writing the line of the one before and keeping the new one.
  world.keep.connect = () => { throw Error("cut"); };
  assert.equal((await world.connect(olga, "key-olga-2")).status, 503);
  world.keep.connect = real;
  assert.deepEqual([(await world.out()).status, went(world).at(-1).key, world.lines().at(-1)], [200, MARKED, [olga, "replaced"]], "the one before works, and the list says too much and not too little");
});

test("restoring a copy leaves nobody connected and nobody named", async (t) => {
  const world = await installed(t);
  await world.ready();
  // What the installer does: the database of the copy, no keys, and another generation for everybody.
  for (const name of world.keys()) rmSync(join(world.folder, name));
  for (const id of [olga, hugo, ada]) end(world, id);
  await world.start(); await world.way.round();
  assert.deepEqual([world.keep.row(olga).state, world.lines(), said(await world.connect(olga, MARKED))], ["ended", [[olga, "access_ended"]], [409, "account_not_named"]]);
  assert.equal(world.db.prepare("SELECT at FROM rounds").get().at, world.clock, "what the installer says about the rest");
});

test("the addresses of the key: who may use each one, and what is written down of it", async (t) => {
  const world = await installed(t), api = "/api/tareas/_key/", own = passFor(olga, world.clock);
  for (const [method, path] of [["GET", "me"], ["PUT", "me"], ["DELETE", "me"], ["GET", "people"], ["PUT", "people/" + olga], ["DELETE", "people/" + olga], ["GET", ""]])
    assert.deepEqual(said(await world.ask(api + path, { method, pass: own, ...(method === "PUT" ? { body: {} } : {}) })), [401, "authentication_required"], "the pass that the application gets: " + method + path);
  assert.equal((await world.ask("/tareas/_key/", { pass: own })).status, 401);
  for (const [method, path] of [["GET", "people"], ["PUT", "people/" + olga], ["DELETE", "people/" + olga]]) assert.deepEqual(said(await world.ask(api + path, { method, ...(method === "PUT" ? { body: { account: "olga@example.test" } } : {}) })), [403, "forbidden"], method);
  for (const path of ["me/more", "people/not-one", "people/" + olga + "/more", "pending/1", "else"]) assert.equal((await world.ask(api + path, { person: ada })).status, 404, path);
  for (const path of ["/api/other/_key/me", "/other/_key/"]) assert.equal((await world.ask(path)).status, 404);
  assert.equal((await world.me(olga, { method: "POST", body: {} })).status, 405);
  for (const body of ["", "[]", "7", "{", "x".repeat(5000)]) assert.ok([413, 422].includes((await world.me(olga, { method: "PUT", body })).status));

  const page = await world.ask("/tareas/_key/");
  assert.match(page.text, /<meta name="referrer" content="same-origin">/, "without it the outside program refuses the sign-in of whoever comes from here with Safari");
  assert.ok(page.status === 200 && page.text.includes('data-ok-current="plane-tasks"') && !page.text.includes("{{"));
  assert.match(page.headers.get("content-security-policy"), /frame-ancestors 'none'/);
  for (const file of ["page.js", "page.css", "es.mjs"]) assert.equal((await world.ask("/tareas/_key/" + file)).status, 200);
  assert.equal((await world.ask("/tareas/_key/way-out.mjs")).status, 404);
  const { body: me } = await world.me(ada);
  assert.deepEqual([me.schema_version, me.program, me.create, me.steps, me.administers, (await world.me()).body.administers], ["oiksys.way-out.v1", "Plane", world.plane.address + "/settings/profile/api-tokens/", DECLARED.clave.pasos, true, false]);

  await world.connect(olga, MARKED);
  await world.ready();
  await world.connect(olga, "key-hugo");
  await world.me(olga, { method: "DELETE" });
  await world.ready(ada, "ada@example.test", "key-ada");
  const { body: list } = await world.ask(api + "people", { person: ada });
  assert.deepEqual([list.people.map(({ user_id, account, state }) => [user_id, account, state]), list.pending.map(({ user_id, reason }) => [user_id, reason])], [[[ada, "ada@example.test", "connected"], [olga, "olga@example.test", "named"]], [[olga, "disconnected"]]]);
  assert.deepEqual(world.keep.record().map(({ actor, person, what, detail }) => [actor, person, what, detail]), [
    [ada, olga, "named", "olga@example.test"], [olga, olga, "connected", null], [olga, olga, "refused_on_arrival", "another_account"], [olga, olga, "erased", "disconnected"], [ada, ada, "named", "ada@example.test"], [ada, ada, "connected", null]]);
});

test("an agent pass only opens this person's account and the exact list, with one budget and no follow-up key check", async t => {
  const world = await installed(t);
  await world.ready();
  const claims = { canal: "agent", connection_id: randomUUID(), operation: "plane-tasks.mine@1" };
  const pass = passFor(olga, world.clock, claims), path = "/out" + LIST(mill);
  const query = "?per_page=250&order_by=state__group&expand=state&fields=id,name,target_date,priority,state,assignees,updated_at";
  const list = path + query, read = (url, more = {}) => world.ask(url, { pass, ...more });
  const me = { user: { id: olga, member_type: "team" }, authorization_version: "v1", agents_generation: generation(1),
    clientes: [{ id: "cl_mill" }], proyectos: { cl_mill: mill } };
  world.portal = url => url.pathname === "/identity/v1/me" ? me : 503;
  const before = world.plane.asked.length;
  assert.equal((await read(list)).status, 403, "no account yet");
  assert.equal((await read("/_account")).body.account, olgaThere);
  for (const url of ["/_accounts", "/_account?other", "/out/api/v1/users/me/", path, list + "&fields=*",
    list + "&cursor=250:0:0", list + "&cursor=250:40:0", list + "&cursor=250:1:0&cursor=250:2:0", list.replace("250", "251"),
    list.replace("name,", ""), list.replace("demo", "other"), list.replace("work-items", "states"), path + uuid(7, 1) + "/" + query,
    list.replace("work-items", "project-members-lite"), path + "%2e%2e/" + query])
    assert.ok([403, 404].includes((await read(url)).status), url);
  for (const method of ["HEAD", "POST", "PUT", "PATCH", "DELETE"]) assert.equal((await read(list, { method })).status, 403);
  for (const more of [{ operation: "other" }, { connection_id: null }, { herramienta: randomUUID() }, { canal: "tool" }])
    assert.equal((await read("/_account", { pass: passFor(olga, world.clock, { ...claims, ...more }) })).status, 403);
  assert.equal((await read("/api/tareas/_key/me")).status, 401);
  assert.equal((await read("/api/tareas/_key/me", { pass: passFor(olga, world.clock, { ...claims, aud: "clave:plane-tasks" }) })).status, 403);
  assert.equal(world.plane.asked.length, before);
  for (let n = 0; n < 39; n++) assert.equal((await read(list + (n ? "&cursor=250:" + n + ":0" : ""))).status, 200);
  assert.deepEqual(said(await read(list + "&cursor=250:39:0")), [429, "try_later"], "the ownership check also counts");
  assert.equal((await read(list)).status, 403);
  const again = passFor(olga, world.clock, claims);
  assert.equal((await read("/_account", { pass: again })).status, 200);
  me.proyectos.cl_mill = bakery;
  assert.equal((await read(list, { pass: again })).status, 403);
  me.proyectos.cl_mill = mill;
  assert.deepEqual(said(await read(list, { pass: again })), [429, "try_later"]);
  assert.equal(world.plane.asked.length - before, 40, "another pass cannot spend the reserved requests");
  world.portal = url => url.pathname === "/identity/v1/me" ? me : null;
  assert.equal((await world.ask(path)).status, 200, "the page can still read");
  world.clock += 60_000;
  const renewed = passFor(olga, world.clock, { ...claims, connection_id: randomUUID() });
  assert.equal((await read("/_account", { pass: renewed })).status, 200);
  world.plane.dead.add(MARKED);
  assert.deepEqual(said(await read(list, { pass: renewed })), [409, "no_key"]);
  assert.equal(world.plane.asked.length - before, 43, "the page spent two and a refused ownership check ends the read");
  world.clock += 15_000;
  assert.equal((await read("/_account", { pass: renewed })).status, 401);
});

test("after queuing an agent must still have a live pass, the same account and the same project", async t => {
  const world = await installed(t);
  await world.ready();
  await world.ready(hugo, "hugo@example.test", "key-hugo");
  const pass = passFor(olga, world.clock, { canal: "agent", connection_id: randomUUID(), operation: "plane-tasks.mine@1" });
  const list = "/out" + LIST(mill) + "?per_page=250&order_by=state__group&expand=state&fields=id,name,target_date,priority,state,assignees,updated_at";
  const me = { user: { id: olga, member_type: "team" }, authorization_version: "v1", agents_generation: generation(1),
    clientes: [{ id: "cl_mill" }], proyectos: { cl_mill: mill } };
  world.portal = url => url.pathname === "/identity/v1/me" ? me : null;
  assert.equal((await world.ask("/_account", { pass })).body.account, olgaThere);
  let count = 0;
  const full = Promise.withResolvers(), release = Promise.withResolvers();
  world.plane.before = () => { if (++count === 16) full.resolve(); return release.promise; };
  const busy = Array.from({ length: 16 }, () => world.out(hugo));
  await full.promise;
  const pending = world.ask(list, { pass });
  await new Promise(resolve => setTimeout(resolve, 50));
  me.proyectos.cl_mill = bakery;
  release.resolve();
  await Promise.all(busy);
  assert.deepEqual(said(await pending), [403, "forbidden"]);
  me.proyectos.cl_mill = mill;
  world.keep.connect({ person: olga, account: adaThere, key: "key-ada" });
  assert.deepEqual(said(await world.ask(list, { pass })), [409, "no_key"]);
  world.portal = () => 403;
  assert.deepEqual(said(await world.ask(list, { pass })), [403, "forbidden"]);
  assert.equal(went(world).length, 16);
});

test("an expired pass of the key asks again only for the page and its files", async t => {
  const world = await installed(t), page = "/tareas/_key/", aud = "clave:plane-tasks";
  const issue = (more = {}, options) => passFor(olga, world.clock, { aud, ...more }, options);
  const pass = issue(), unused = issue(), wrong = [issue({ aud: "plane-tasks" }), issue({ iss: "https://other.example.test" }), issue({}, { key: other.privateKey })];
  assert.equal((await world.ask(page, { pass })).status, 200);
  world.clock += 15_000;
  for (const [url, method] of [[page + "?a=2", "GET"], [page + "page.js", "GET"], [page + "page.css", "HEAD"]]) {
    for (const token of [pass, unused]) {
      const result = await world.ask(url, { method, pass: token });
      assert.deepEqual([result.status, result.headers.get("location"), result.text], [302, url, ""]);
    }
  }
  for (const token of wrong) assert.equal((await world.ask(page, { pass: token })).status, 401);
  assert.equal((await world.ask(page + "unknown", { pass })).status, 401);
  for (const method of ["GET", "PUT", "DELETE"]) assert.deepEqual(said(await world.me(olga, { method, pass })), [401, "expired"]);
  assert.deepEqual([world.asked, world.plane.asked], [[], []]);
});

test("an agent pass needs the installed subset of the way out", async t => {
  for (const operations of [[], [{ ...READS[0], salida: { ...READS[0].salida, maxPages: 41 } }]]) {
    const world = await installed(t, { operations });
    const pass = passFor(olga, world.clock, { canal: "agent", connection_id: randomUUID(), operation: "plane-tasks.mine@1" });
    assert.equal((await world.ask("/_account", { pass })).status, 403);
    assert.deepEqual(world.plane.asked, []);
  }
});

test("the search of an agent reads the same list and nothing else, and only where it is installed", async t => {
  const search = { id: "plane-tasks.search", version: "1", dueno: "plane-tasks", tipo: "busqueda" }, list = "/out" + LIST(mill) + "?" + READS[0].salida.query;
  const wider = { ...READS[0], salida: { ...READS[0].salida, maxPages: 41 } }, reads = READS.filter(({ tipo }) => tipo !== "busqueda");
  for (const [operations, opens] of [[[...reads, search], true], [reads, false], [[search], false], [[wider, search], false], [[...reads, { ...search, version: "2" }], false], [[...reads, { ...search, tipo: "lectura" }], false]]) {
    const world = await installed(t, { operations });
    await world.ready();
    const me = { user: { id: olga, member_type: "team" }, authorization_version: "v1", agents_generation: generation(1), clientes: [{ id: "cl_mill" }], proyectos: { cl_mill: mill } };
    world.portal = url => url.pathname === "/identity/v1/me" ? me : null;
    const pass = passFor(olga, world.clock, { canal: "agent", connection_id: randomUUID(), operation: "plane-tasks.search@1" }), status = async (path, more = {}) => (await world.ask(path, { pass, ...more })).status, before = world.plane.asked.length;
    assert.equal(await status("/_account"), opens ? 200 : 403, JSON.stringify(operations));
    assert.equal(await status(list), opens ? 200 : 403);
    if (!opens) { assert.equal(world.plane.asked.length, before); continue; }
    const spent = world.plane.asked.length;
    for (const path of ["/_accounts", "/out" + LIST(mill), list.replace("updated_at", "updated_at,parent"), "/out" + LIST(mill) + uuid(7, 1) + "/", list.replace("work-items", "states")]) assert.ok([403, 404].includes(await status(path)), path);
    for (const method of ["POST", "PATCH", "DELETE"]) assert.equal(await status(list, { method }), 403, method);
    me.proyectos.cl_mill = bakery;
    assert.equal(await status(list), 403, "a project that the portal does not name now");
    assert.equal(world.plane.asked.length, spent);
  }
});

test("the way out checks coverage once per team read, even when the page reuses the same pass", async t => {
  const world = await installed(t);
  await world.ready();
  const pass = passFor(olga, world.clock), query = READS.find(op => op.id === "plane-tasks.team").salida.query;
  const check = async (project, read = randomUUID()) => {
    const got = await world.ask("/out" + LIST(project) + "?" + query, { pass, headers: { "x-oiksys-team-read": read } });
    assert.equal(got.status, 200);
    assert.doesNotMatch(got.text, /member_role|guest_view_all_features/);
    return got.headers.get("x-oiksys-whole-project");
  };
  const once = randomUUID(), roles = () => world.plane.asked.filter(req => req.path.endsWith("/projects/"));
  assert.deepEqual(await Promise.all([check(mill, once), check(bakery, once)]), ["yes", "yes"]);
  assert.equal(roles().length, 1);
  assert.ok(roles().every(req => req.key === MARKED));
  const project = world.plane.projects[mill];
  project.members = { ...project.members, [olgaThere]: 5 };
  assert.equal(await check(mill), null, "a demotion invalidates the previous answer even within fifteen seconds");
  assert.equal(await check(bakery), "yes");
  project.guest_view_all_features = true;
  assert.equal(await check(mill), "yes");
  for (const reported of [{ member_role: undefined }, { member_role: 99 }, { guest_view_all_features: undefined }, { guest_view_all_features: "true" }]) {
    project.reported = reported;
    assert.equal(await check(mill), null);
  }
  delete project.reported;
  world.plane.fault = req => req.path.endsWith("/projects/") ? 503 : null;
  assert.equal(await check(mill), null);
  const count = roles().length;
  assert.equal((await world.ask("/out" + roles()[0].path + "?" + roles()[0].query, { pass })).status, 403);
  assert.equal((await world.out()).headers.get("x-oiksys-whole-project"), null);
  assert.equal(roles().length, count);
});

for (const which of ["plane-tasks.team", "plane-tasks.activity"]) test(which + " needs its own installed query, the live project and the personal key", async t => {
  const team = READS.find(op => op.id === which), url = "/out" + LIST(mill) + "?" + team.salida.query;
  const me = { user: { id: olga, member_type: "team" }, authorization_version: "v1", agents_generation: generation(1), clientes: [{ id: "cl_mill" }], proyectos: { cl_mill: mill } };
  for (const operations of [READS, READS.filter(op => op !== team), [{ ...team, salida: READS[0].salida }]]) {
    const world = await installed(t, { operations });
    await world.ready();
    world.portal = url => url.pathname === "/identity/v1/me" ? me : null;
    const pass = operation => passFor(olga, world.clock, { canal: "agent", connection_id: randomUUID(), operation });
    const token = pass(which + "@1"), status = async (path, more) => (await world.ask(path, { pass: token, ...more })).status;
    if (operations !== READS) { assert.equal(await status("/_account"), 403); continue; }
    assert.equal(await status("/_account"), 200);
    assert.equal(await status(url), 200);
    const before = world.plane.asked.length;
    for (const operation of ["plane-tasks.mine@1", "plane-tasks.search@1", "plane-tasks.home@1",
      which === "plane-tasks.team" ? "plane-tasks.activity@1" : "plane-tasks.team@1"]) {
      const personal = pass(operation);
      assert.equal(await status("/_account", { pass: personal }), 200);
      assert.equal(await status(url, { pass: personal }), 403);
    }
    for (const path of ["/_accounts", url + "&cursor=250:40:0", url + ",description", url.replace(mill, bakery), "/out" + LIST(mill) + "?" + READS[0].salida.query]) assert.equal(await status(path), 403);
    assert.equal(await status(url, { method: "POST" }), 403);
    assert.equal(world.plane.asked.length, before);
  }
});

test("what an agent reads of Inicio leaves only by the addresses of its card, whole, and only to read", async t => {
  const home = READS.find(({ tipo }) => tipo === "inicio"), [list, next, one, labels] = home.salida.map(({ query }) => "?" + query), at = "/out" + LIST(mill), me = { user: { id: olga, member_type: "team" }, authorization_version: "v1", agents_generation: generation(1), clientes: [{ id: "cl_mill" }], proyectos: { cl_mill: mill } };
  for (const [operations, opens] of [[READS, true], [READS.filter(({ tipo }) => tipo !== "inicio"), false], [READS.map(op => (op === home ? { ...op, version: "2" } : op)), false]]) {
    const world = await installed(t, { operations });
    await world.ready();
    world.portal = url => url.pathname === "/identity/v1/me" ? me : null;
    const pass = passFor(olga, world.clock, { canal: "agent", connection_id: randomUUID(), operation: "plane-tasks.home@1" }), status = async (path, more = {}) => (await world.ask(path, { pass, ...more })).status, before = world.plane.asked.length;
    assert.equal(await status("/_account"), opens ? 200 : 403);
    if (!opens) { assert.equal(await status(at + list), 403); assert.equal(world.plane.asked.length, before); continue; }
    const its = at + uuid(7, 1) + "/";
    for (const path of [at + list, at + next.replace("{n}", "1"), its + one, its + labels]) assert.equal(await status(path), 200, path);
    const spent = world.plane.asked.length;
    // Nothing that it does not say: not the same address with another query, nor who is in the project, nor a change.
    for (const path of ["/_accounts", at, at + list + "&", at + list.replace("updated_at", "updated_at,description_html"), at + next, at + next.replace("{n}", "40"), its, its + list, at.replace("work-items", "members") + list, "/out" + LIST(bakery) + list]) assert.ok([403, 404].includes(await status(path)), path);
    for (const method of ["POST", "PATCH", "DELETE"]) for (const path of [at + list, its + one, its]) assert.equal(await status(path, { method, body: {} }), 403, method + " " + path);
    assert.equal(await status(at + list, { pass: passFor(olga, world.clock, { canal: "approved", operation: "plane-tasks.home@1", connection_id: randomUUID(), approval: randomUUID(), approved_part: randomUUID() }) }), 403, "there is nothing in it to approve");
    assert.equal(world.plane.asked.length, spent, "nothing of that has left");
  }
});

test("two agents of one person share the remaining Plane requests and cannot exhaust the page", async t => {
  const world = await installed(t, { perMinute: 60 });
  await world.ready();
  await world.ready(hugo, "hugo@example.test", "key-hugo");
  const path = "/out" + LIST(mill);
  const target = path + "?" + READS[0].salida.query;
  const agent = async person => {
    const pass = passFor(person, world.clock, { canal: "agent", connection_id: randomUUID(), operation: "plane-tasks.mine@1" });
    world.portal = url => url.pathname === "/identity/v1/me" ? {
      user: { id: person, member_type: "team" }, authorization_version: "v1", agents_generation: world.team.get(person).agents_generation,
      clientes: [{ id: "cl_mill" }], proyectos: { cl_mill: mill }
    } : null;
    assert.equal((await world.ask("/_account", { pass })).status, 200);
    return () => world.ask(target, { pass });
  };
  const page = passFor(olga, world.clock);
  assert.equal((await world.ask("/_account", { pass: page })).status, 200);
  for (let n = 0; n < 20; n++) assert.equal((await world.ask(path, { pass: page })).status, 200);
  const a = await agent(olga), b = await agent(olga);
  const before = world.plane.asked.length;
  const answers = await Promise.all(Array.from({ length: 34 }, (_, n) => n % 2 ? a() : b()));
  assert.equal(answers.filter(x => x.status === 200).length, 24, "connection, page, 20 pages of results and two agent checks spent 24");
  assert.equal(answers.filter(x => x.status === 429 && x.code === "try_later").length, 10);
  assert.equal(world.plane.asked.length - before, 26);
  for (let n = 0; n < 12; n++) assert.equal((await world.ask(path, { pass: page })).status, 200);
  assert.equal((await (await agent(hugo))()).status, 200);
  world.clock += 59999;
  assert.equal((await (await agent(olga))()).status, 429);
  world.clock++;
  assert.equal((await (await agent(olga))()).status, 200);
});

// docs/contracts/oiksys-proposals-v1.md, section 4. The program is ours, but it is the way out that has the key: whatever the program asks for,
// what leaves is what its person saw.
test("of a part that its person approved nothing leaves that they did not see", async (t) => {
  const world = await installed(t, JSON.parse(readFileSync(new URL("../deploy/plane-tasks/oiksys-modulo.json", import.meta.url))).servidor);
  world.plane.projects[bakery].labels = { "Sale en: web": uuid(42, 2), Urgente: uuid(42, 9) };
  world.may.crear = world.may.pasar = { cl_bakery: bakery };
  await world.ready();
  const [approval, part, connection_id] = [randomUUID(), randomUUID(), randomUUID()], claims = { canal: "approved", operation: "plane-tasks.copy@1", approval, approved_part: part, connection_id };
  const digest = (...what) => createHash("sha256").update(JSON.stringify(what)).digest("hex"), external = createHash("sha256").update(`${olga} ${part}`).digest("hex").slice(0, 32);
  const seal = [{ digest: digest("Cartel", "<p>39 €</p>", "2027-02-01", [uuid(42, 2)]), people: [olgaThere] }, { digest: digest("Guion · Cartel", null, "2027-02-01", []), people: [hugoThere] }];
  const me = { user: { id: olga, member_type: "team" }, authorization_version: "v1", agents_generation: generation(1), clientes: [{ id: "cl_mill" }, { id: "cl_bakery" }], proyectos: { cl_mill: mill, cl_bakery: bakery },
    approval: { id: approval, part, operation: "plane-tasks.copy@1", client: "cl_bakery", project: bakery, seal } };
  world.portal = (url) => (url.pathname === "/identity/v1/me" ? me : null);
  const enter = async (more = {}) => { const pass = passFor(olga, world.clock, { ...claims, ...more }); return { pass, said: await world.ask("/_account", { pass }) }; };
  const { pass, said: account } = await enter();
  assert.equal(account.body.account, olgaThere);
  const send = (body, { project = bakery, method = "POST", at = "", pass: own = pass } = {}) => world.ask("/out" + LIST(project) + at, { pass: own, method, body }).then(({ status }) => status);
  const piece = { name: "Cartel", description_html: "<p>39 €</p>", target_date: "2027-02-01", labels: [uuid(42, 2)], assignees: [olgaThere], external_source: "oiksys", external_id: external + ":0" };
  const step = (parent, more = {}) => ({ name: "Guion · Cartel", target_date: "2027-02-01", assignees: [hugoThere], parent, external_source: "oiksys", external_id: external + ":1", ...more });
  const { target_date, labels, ...undated } = piece;
  for (const [what, body, more] of [["another title", { ...piece, name: "Cartel." }], ["another price", { ...piece, description_html: "<p>29 €</p>" }], ["no day", { ...undated, labels }], ["one more label", { ...piece, labels: [uuid(42, 2), uuid(42, 9)] }], ["no label", { ...undated, target_date }],
    ["somebody else", { ...piece, assignees: [hugoThere] }], ["one more person", { ...piece, assignees: [olgaThere, hugoThere] }], ["nobody, in the piece", { ...piece, assignees: [] }], ["the identifier of another thing", { ...piece, external_id: external + ":1" }], ["a thing that was not seen", { ...piece, external_id: external + ":2" }],
    ["the identifier of another part", { ...piece, external_id: "0".repeat(32) + ":0" }], ["none", { ...piece, external_id: undefined }], ["another mark", { ...piece, external_source: "other" }], ["inside another task", { ...piece, parent: uuid(7, 2) }], ["a step without its piece", step(undefined)], ["a step in a piece that is not of this part", step(uuid(7, 2))],
    ["another client", piece, { project: mill }], ["a task that was already there", { assignees: [hugoThere] }, { method: "PATCH", at: uuid(7, 2) + "/" }], ["its state", { state: stateId("Hecha") }, { method: "PATCH", at: uuid(7, 2) + "/" }], ["erasing", undefined, { method: "DELETE", at: uuid(7, 2) + "/" }], ["a field that no card has", { ...piece, priority: "urgent" }]])
    assert.ok([400, 403, 404].includes(await send(body, more)), what);
  assert.deepEqual(went(world), [], "nothing has left");
  // A pass of another list, of another part or of a change that is not that one, and one of a portal that no longer knows it.
  for (const [what, more] of [["another list", { approval: randomUUID() }], ["another part", { approved_part: randomUUID() }], ["an agent", { canal: "agent", approval: undefined, approved_part: undefined }]]) assert.equal(await send(piece, { pass: (await enter(more)).pass }), 403, what);
  assert.equal((await enter({ operation: "plane-tasks.other@1" })).said.status, 403);
  const { approval: known_, ...unknown } = me;
  world.portal = (url) => (url.pathname === "/identity/v1/me" ? unknown : null);
  assert.equal(await send(piece), 403);
  world.portal = (url) => (url.pathname === "/identity/v1/me" ? 403 : null);
  assert.ok([401, 403].includes(await send(piece)));
  world.portal = (url) => (url.pathname === "/identity/v1/me" ? me : null);
  assert.equal(went(world).filter(({ method }) => method !== "GET").length, 0);
  // What was seen leaves, the step without anybody at first, and then for whoever was seen.
  assert.equal(await send(piece), 201);
  const [, made] = world.plane.projects[bakery].tasks;
  assert.equal(await send(step(made.id, { assignees: [] })), 201);
  const { id } = world.plane.projects[bakery].tasks[2];
  for (const [at, people] of [[id, [olgaThere]], [id, [hugoThere, olgaThere]], [id, []], [made.id, [hugoThere]]]) assert.equal(await send({ assignees: people }, { method: "PATCH", at: at + "/" }), 403);
  assert.equal(await send({ assignees: [hugoThere] }, { method: "PATCH", at: id + "/" }), 200);
  // It reads what the card says, with its whole query, and nothing else.
  const read = (path) => world.ask("/out" + LIST(bakery) + path, { pass }).then(({ status }) => status);
  assert.deepEqual([await read(`?external_source=oiksys&external_id=${external}:0&fields=id`), await read(`?external_source=oiksys&external_id=${"0".repeat(32)}:0&fields=id`), await read("?per_page=1000"), await read(id + "/"), await read(id + "/?fields=id,assignees")], [200, 403, 403, 403, 200]);
});

test("a new task for somebody else leaves only with the words of its person, for whoever they named and as themselves", async (t) => {
  const world = await installed(t, JSON.parse(readFileSync(new URL("../deploy/plane-tasks/oiksys-modulo.json", import.meta.url))).servidor);
  world.may.crear = { cl_bakery: bakery };
  await world.ready(); await world.ready(hugo, "hugo@example.test", "key-hugo");
  const [approval, part, connection_id] = [randomUUID(), randomUUID(), randomUUID()], operation = "plane-tasks.give@1", claims = { canal: "approved", operation, approval, approved_part: part, connection_id };
  const external = createHash("sha256").update(`${olga} ${part}`).digest("hex").slice(0, 32), seal = { title: "Enviar <el> presupuesto", text: "Uno & dos.\nTres.", due: "2027-02-01", to: hugo, by: olgaThere, people: [hugoThere], same: [] };
  let given = [seal], people = [hugo];
  world.portal = (url) => (url.pathname === "/identity/v1/me" ? { user: { id: olga, member_type: "team" }, authorization_version: "v1", agents_generation: generation(1), clientes: [{ id: "cl_bakery" }], proyectos: { cl_bakery: bakery },
    approval: { id: approval, part, operation, client: "cl_bakery", project: bakery, seal: given, people } } : null);
  const pass = passFor(olga, world.clock, claims);
  assert.equal((await world.ask("/_account", { pass })).body.account, olgaThere);
  const send = (body) => world.ask("/out" + LIST(bakery), { pass, method: "POST", body }).then(({ status }) => status);
  const one = { name: seal.title, description_html: "<p>Uno &amp; dos.</p><p>Tres.</p>", target_date: seal.due, assignees: [hugoThere], external_source: "oiksys", external_id: external + ":0" }, { target_date, ...undated } = one, { description_html, ...plain } = one;
  for (const [what, body] of [["another title", { ...one, name: "Enviar el presupuesto" }], ["a text that is not only words", { ...one, description_html: "<p>Uno & dos.</p><p>Tres.</p>" }], ["another text", { ...one, description_html: "<p>Uno</p>" }], ["no text", plain], ["no day", undated], ["another day", { ...one, target_date: "2027-02-02" }],
    ["herself", { ...one, assignees: [olgaThere] }], ["both", { ...one, assignees: [hugoThere, olgaThere] }], ["nobody", { ...one, assignees: [] }], ["inside another task", { ...one, parent: uuid(7, 2) }], ["a label", { ...one, labels: [uuid(42, 2)] }], ["another part", { ...one, external_id: "0".repeat(32) + ":0" }], ["a second one", { ...one, external_id: external + ":1" }]])
    assert.ok([400, 403].includes(await send(body)), what);
  // A yes of when they had another account, for somebody who is not named in it any more, and two in one.
  for (const [what, seals, those] of [["another account", [{ ...seal, by: hugoThere }], [hugo]], ["nobody named", [seal], []], ["for herself", [{ ...seal, to: olga, people: [olgaThere] }], [olga]], ["two", [seal, seal], [hugo]]]) {
    [given, people] = [seals, those];
    assert.equal(await send(one), 403, what);
  }
  [given, people] = [[seal], [hugo]];
  // Whoever was going to have it is no longer connected: nobody knows whose that account is.
  const portal = world.portal;
  world.portal = null;
  assert.equal((await world.me(hugo, { method: "DELETE" })).status, 200);
  world.portal = portal;
  assert.equal(await send(one), 403, "not connected");
  assert.equal(went(world).filter(({ method }) => method !== "GET").length, 0);
  world.portal = null;
  assert.equal((await world.connect(hugo, "key-hugo")).status, 200);
  world.portal = portal;
  assert.equal(await send(one), 201);
});

test("a new task for oneself leaves only for their own account, and with nobody named", async (t) => {
  const world = await installed(t, JSON.parse(readFileSync(new URL("../deploy/plane-tasks/oiksys-modulo.json", import.meta.url))).servidor);
  world.may.crear = { cl_bakery: bakery };
  await world.ready(); await world.ready(hugo, "hugo@example.test", "key-hugo");
  const [approval, part, connection_id] = [randomUUID(), randomUUID(), randomUUID()], operation = "plane-tasks.give@1", external = createHash("sha256").update(`${olga} ${part}`).digest("hex").slice(0, 32);
  const own = { title: "Llamar al molino", text: null, due: null, to: olga, by: olgaThere, people: [olgaThere], same: [] };
  let given = own, people;
  world.portal = (url) => (url.pathname === "/identity/v1/me" ? { user: { id: olga, member_type: "team" }, authorization_version: "v1", agents_generation: generation(1), clientes: [{ id: "cl_bakery" }], proyectos: { cl_bakery: bakery },
    approval: { id: approval, part, operation, client: "cl_bakery", project: bakery, seal: [given], ...(people ? { people } : {}) } } : null);
  const pass = passFor(olga, world.clock, { canal: "approved", operation, approval, approved_part: part, connection_id });
  assert.equal((await world.ask("/_account", { pass })).body.account, olgaThere);
  const one = { name: own.title, assignees: [olgaThere], external_source: "oiksys", external_id: external + ":0" }, send = (body) => world.ask("/out" + LIST(bakery), { pass, method: "POST", body }).then(({ status }) => status);
  // For somebody else, or for both, whatever the seal says of it: nobody was named.
  for (const [what, body, seal, those] of [["for him", { ...one, assignees: [hugoThere] }, own], ["for both", { ...one, assignees: [olgaThere, hugoThere] }, own], ["for him in the seal", { ...one, assignees: [hugoThere] }, { ...own, people: [hugoThere] }], ["he, and nobody named", { ...one, assignees: [hugoThere] }, { ...own, to: hugo, people: [hugoThere] }], ["somebody named", one, own, [hugo]], ["with another account", one, { ...own, by: hugoThere }]]) {
    [given, people] = [seal, those];
    assert.equal(await send(body), 403, what);
  }
  assert.equal(went(world).filter(({ method }) => method !== "GET").length, 0);
  [given, people] = [own, undefined];
  assert.equal(await send(one), 201);
});

test("a task that was already there changes only in what its person saw, and only while it is as they saw it", async (t) => {
  const world = await installed(t, JSON.parse(readFileSync(new URL("../deploy/plane-tasks/oiksys-modulo.json", import.meta.url))).servidor);
  world.may.terminar = world.may.pasar = { cl_mill: mill };
  await world.ready();
  await world.ready(hugo, "hugo@example.test", "key-hugo");
  await world.ready(ada, "ada@example.test", "key-ada");
  const project = world.plane.projects[mill], [one] = project.tasks, READ = "?expand=state&fields=id,name,target_date,priority,state,assignees,updated_at,parent", ended = { state: stateId("Hecha") }, theirs = { assignees: [hugoThere] };
  project.tasks.push(task(8, { assignees: [olgaThere] }));
  one.assignees = [olgaThere];
  /** One part of an approved list, whose person saw the task as it is now. */
  const approved = async (operation, change, more = {}, people) => {
    const [approval, part] = [randomUUID(), randomUUID()], seal = [{ task: one.id, revision: one.updated_at, state: stateId(one.state), people: [...one.assignees].sort(), change, ...more }];
    const me = { user: { id: olga, member_type: "team" }, authorization_version: "v1", agents_generation: generation(1), clientes: [{ id: "cl_mill" }], proyectos: { cl_mill: mill }, approval: { id: approval, part, operation, client: "cl_mill", project: mill, seal, ...(people ? { people } : {}) } };
    world.portal = (url) => (url.pathname === "/identity/v1/me" ? me : null);
    const pass = passFor(olga, world.clock, { canal: "approved", operation, approval, approved_part: part, connection_id: randomUUID() });
    assert.equal((await world.ask("/_account", { pass })).body.account, olgaThere);
    const send = (body, { at = one.id, method = "PATCH" } = {}) => world.ask("/out" + LIST(mill) + at + "/", { pass, method, body }).then(({ status }) => status);
    return { me, send, look: () => world.ask("/out" + LIST(mill) + one.id + "/" + READ, { pass }).then(({ status }) => status), ask: (path) => world.ask(path, { pass }) };
  };
  const refused = async (send, wrong) => { for (const [what, body, more] of wrong) assert.ok([400, 403, 404].includes(await send(body, more)), what); };

  const finish = await approved("plane-tasks.finish@2", ended);
  assert.equal(await finish.send(ended), 403, "nobody has looked at it");
  assert.equal(await finish.look(), 200);
  await refused(finish.send, [["another state", { state: stateId("Cancelada") }], ["somebody else's", theirs], ["both things", { ...ended, ...theirs }], ["its name", { name: "x" }], ["another task", ended, { at: uuid(7, 8) }], ["a new one", { name: "x" }, { at: "", method: "POST" }], ["erasing it", undefined, { method: "DELETE" }]]);
  // It moves between what was seen and what leaves: its words, its state or who has it. The way out looks at how it was when the program asked, in this same part.
  for (const moved of [{ updated_at: "2026-12-28T11:00:00.000000Z" }, { state: "En curso" }, { assignees: [olgaThere, hugoThere] }]) {
    const was = { ...one };
    Object.assign(one, moved);
    assert.equal(await finish.look(), 200);
    assert.equal(await finish.send(ended), 403, JSON.stringify(moved));
    Object.assign(one, was);
  }
  assert.deepEqual([await finish.look(), changes(world).length], [200, 0]);
  assert.equal(await finish.send(ended), 200);
  assert.deepEqual([one.state, changes(world).map(({ key, text }) => [key, text])], ["Hecha", [[MARKED, JSON.stringify(ended)]]]);
  Object.assign(one, { state: "Por hacer" });

  const hand = await approved("plane-tasks.handover@2", theirs, { to: hugo }, [hugo]);
  assert.deepEqual((await hand.ask("/_accounts")).body.accounts.map(({ user_id }) => user_id).sort(), [olga, hugo, ada].sort());
  assert.equal(await hand.look(), 200);
  await refused(hand.send, [["to somebody else", { assignees: [adaThere] }], ["to two", { assignees: [hugoThere, adaThere] }], ["to nobody", { assignees: [] }], ["its state", ended], ["another task", theirs, { at: uuid(7, 8) }]]);
  // Whoever receives it is the one that the portal says now, with the account that they have now.
  for (const people of [undefined, [], [ada]]) { hand.me.approval.people = people; assert.equal(await hand.send(theirs), 403); }
  hand.me.approval.people = [hugo];
  world.db.prepare("UPDATE people SET account=? WHERE person=?").run(uuid(2, 9), hugo);
  assert.equal(await hand.send(theirs), 403, "another account of the same person");
  world.db.prepare("UPDATE people SET account=? WHERE person=?").run(hugoThere, hugo);
  assert.equal(changes(world).length, 1);
  assert.equal(await hand.send(theirs), 200);
  assert.deepEqual([one.assignees, changes(world).length], [[hugoThere], 2]);
  // Another day: that one, and nothing else of the task. Its day is never taken away, and somebody else's task keeps its own.
  Object.assign(one, { assignees: [olgaThere], target_date: "2026-12-30", updated_at: "2026-12-28T11:30:00.000000Z" });
  const monday = { target_date: "2027-01-04" }, day = await approved("plane-tasks.reschedule@1", monday, { due: one.target_date });
  assert.equal(await day.send(monday), 403, "nobody has looked at it");
  assert.equal(await day.look(), 200);
  await refused(day.send, [["another day", { target_date: "2027-01-05" }], ["none", { target_date: null }], ["an hour too", { target_date: "2027-01-04T10:00" }], ["its state", ended], ["who has it", theirs], ["both things", { ...monday, ...ended }], ["when it begins", { start_date: "2027-01-04" }], ["its name", { name: "x" }], ["another task", monday, { at: uuid(7, 8) }]]);
  for (const people of [[hugoThere], [olgaThere, hugoThere]]) {
    Object.assign(one, { assignees: people });
    assert.deepEqual([await day.look(), await day.send(monday)], [200, 403], "it is of somebody else, or also of somebody else");
  }
  Object.assign(one, { assignees: [olgaThere] });
  // With a seal that says to leave it without a day, neither.
  const none = await approved("plane-tasks.reschedule@1", { target_date: null }, { due: one.target_date });
  assert.deepEqual([await none.look(), await none.send({ target_date: null }), changes(world).length], [200, 403, 2]);
  const again = await approved("plane-tasks.reschedule@1", monday, { due: one.target_date });
  assert.deepEqual([await again.look(), await again.send(monday), one.target_date, changes(world).at(-1).text], [200, 200, "2027-01-04", JSON.stringify(monday)]);
  // One that is shared is not taken from the others, whatever the program says that was seen.
  Object.assign(one, { assignees: [olgaThere, adaThere], updated_at: "2026-12-28T12:00:00.000000Z" });
  const shared = await approved("plane-tasks.handover@2", theirs, { to: hugo }, [hugo]);
  assert.deepEqual([await shared.look(), await shared.send(theirs), changes(world).length], [200, 403, 3]);
});
