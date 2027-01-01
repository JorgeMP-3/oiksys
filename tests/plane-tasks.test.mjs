// Tareas (docs/contracts/oiksys-plane-tasks-v1.md): seeing, finishing and handing over. The real server of the application, with a portal, a way out
// and a Plane that are invented.
import assert from "node:assert/strict";
import { generateKeyPairSync, randomUUID, sign } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { planeTasks } from "../deploy/plane-tasks/server/application.mjs";
import t_ from "../deploy/plane-tasks/server/es.mjs";
import { readKinds } from "../deploy/plane-tasks/server/kinds.mjs";
import { planeReader } from "../deploy/plane-tasks/server/plane.mjs";
import { tempDir } from "../test-support/tmp.mjs";
import { openRecord, recordAt } from "../deploy/plane-tasks/server/record.mjs";
import { priceLike, pricesIn, textFor, told } from "../deploy/plane-tasks/server/text.mjs";
import { foundOf } from "../public/_frame/v1/application-work.js";
import { applicationRows, listsOf } from "../public/_frame/v1/home-model.js";
import { inventedPlane, largeProject, listening, shortName, standInWayOut, stateId, task, uuid } from "../test-support/invented-plane.mjs";

const [olga, hugo] = [uuid(1, 1), uuid(1, 2)], [olgaThere, hugoThere] = [uuid(2, 1), uuid(2, 2)], [mill, bakery, choir] = [uuid(3, 1), uuid(3, 2), uuid(3, 3)];
const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 }), jwk = { ...publicKey.export({ format: "jwk" }), kid: "test" };
const NOW = Date.parse("2026-12-28T12:00:00Z"), ORIGIN = "https://portal.example.test", YEAR = "2027-12-20T00:00:00Z";
const people = [{ id: olgaThere, name: "Olga", email: "olga@example.test", key: "key-olga" }, { id: hugoThere, name: "Hugo", email: "hugo@example.test", key: "key-hugo" }];

function passFor(person, more = {}) {
  const at = Math.floor(NOW / 1000), claims = { sub: person, aud: "plane-tasks", iss: ORIGIN, iat: at, nbf: at, exp: at + 15, member_type: "team", authorization_version: "v1", jti: randomUUID(), ...more };
  const text = [{ alg: "RS256", kid: "test", typ: "oiksys.identity.v1+jwt" }, claims].map((value) => Buffer.from(JSON.stringify(value)).toString("base64url")).join(".");
  return text + "." + sign("RSA-SHA256", Buffer.from(text), privateKey).toString("base64url");
}
/** Everything together. `can`, which clients each person may read, `finishes`, on which they may finish, `hands`, on which they may hand over, and `makes`, on which they may create; `kinds`, the file of the company; `linked`, the project of each client; `agentSees`, the clients that the portal lets the agent of whoever asks look in; `clock`, which moves the time of the application. */
async function company(t, { projects, recordPath, can = { [olga]: ["cl_a"] }, linked = { cl_a: mill, cl_b: bakery }, accounts = {}, granted = "*", perMinute, reader, finishes = {}, hands = {}, makes = {}, kinds, parts, times } = {}) {
  const world = { can, finishes, hands, makes, kinds, linked, granted, clock: NOW, portalDown: null, portalAsked: [] };
  world.plane = await inventedPlane(t, { people, projects, perMinute, now: () => world.clock });
  world.accounts = { [olga]: { account: olgaThere, state: "connected", until: YEAR, key: "key-olga" }, [hugo]: { account: hugoThere, state: "connected", until: YEAR, key: "key-hugo" }, ...accounts };
  world.written = new DatabaseSync(":memory:");
  world.record = recordPath ? recordAt(recordPath, { retention: 730 }) : openRecord(world.written, { retention: 730, now: () => world.clock });
  world.lines = () => world.written.prepare("SELECT person, action, client, project, task, receiver, result FROM changes ORDER BY n").all().map((one) => Object.values(one));
  const portal = await listening(t, createServer((req, res) => {
    const url = new URL(req.url, "http://portal"), person = url.searchParams.get("persona") ?? "", say = (body) => res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(body));
    world.portalAsked.push(req.url);
    if (world.portalDown && url.pathname.includes(world.portalDown)) return res.writeHead(503).end();
    if (world.ended && url.pathname.includes(world.ended)) return res.writeHead(401).end();
    if (url.pathname === "/identity/v1/me") { const { sub } = JSON.parse(Buffer.from(req.headers["x-oiksys-identity"].split(".")[1], "base64url")); return say({ user: { id: sub, member_type: "team" }, authorization_version: "v1", ...(world.agentSees ? { clientes: world.agentSees.map((id) => ({ id, nivel: "read" })), proyectos: world.agentProjects } : {}) }); }
    if (url.pathname.startsWith("/permisos/v1/personas/")) return say({ permisos: world.granted ? { "plane-tasks": { leer: world.granted } } : {} });
    const action = url.searchParams.get("accion");
    assert.deepEqual([url.pathname, url.searchParams.get("app"), url.searchParams.get("con"), req.headers.authorization], ["/permisos/v1/clientes", "plane-tasks", "proyectos", "Bearer service"]);
    if (action === "terminar" && world.finishDown) return res.writeHead(503).end();
    const more = { terminar: world.finishes, pasar: world.hands, crear: world.makes }[action], open = (world.can[person] ?? []).filter((id) => !more || more[person]?.includes(id));
    return say({ clientes: open, proyectos: Object.fromEntries(open.filter((id) => world.linked[id]).map((id) => [id, world.linked[id]])) });
  }));
  const own = await listening(t, createServer(planeTasks({ app: "plane-tasks", issuer: ORIGIN, jwk, authorization: "Bearer service", outside: "https://plane.example.test/demo", base: portal + "/", wayOut: await standInWayOut(t, world.plane, world.accounts) + "/", now: () => world.clock, record: world.record, kinds: () => (typeof world.kinds === "function" ? world.kinds() : world.kinds ?? null), ...(parts ? { parts } : {}), ...(times ? { times } : {}), ...(reader ? { reader: planeReader({ now: () => world.clock, ...reader }) } : {}) })));
  world.ask = async (path, { person = olga, method = "GET", pass = {}, body } = {}) => {
    const at = Math.floor(world.clock / 1000), response = await fetch(own + path, { method, body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body), redirect: "manual", headers: { "x-oiksys-identity": passFor(person, { iat: at, nbf: at, exp: at + 15, ...pass }) } }), text = await response.text();
    return { status: response.status, headers: response.headers, body: response.headers.get("content-type")?.includes("json") ? JSON.parse(text) : text };
  };
  world.list = async (person) => (await world.ask("/api/tareas/v1/lista", { person })).body;
  world.home = async (person) => (await world.ask("/api/tareas/v1/inicio", { person })).body;
  /** Presses «Terminar» on a task: the number of it in the mill. What comes back is the status and the code. */
  world.finish = async (n, { person = olga, project = mill, revision = "2026-12-28T10:00:00.000000Z", ...more } = {}) => { const { status, body } = await world.ask("/api/tareas/v1/inicio", { person, method: "POST", body: { id: `${project}.${uuid(7, n)}`, revision, done: true }, ...more }); return [status, body.error?.code ?? body.done]; };
  /** Hands a task over: the number of it in the mill, to Hugo. What comes back is the status and the code. */
  world.hand = async (n, { person = olga, project = mill, revision = "2026-12-28T10:00:00.000000Z", to = hugo, ...more } = {}) => { const { status, body } = await world.ask("/api/tareas/v1/pasar", { person, method: "POST", body: { item: `${project}.${uuid(7, n)}`, revision, to }, ...more }); return [status, body.error?.code ?? body.done]; };
  world.whom = async (n, { person = olga, project = mill } = {}) => { const { status, body } = await world.ask(`/api/tareas/v1/personas?item=${project}.${uuid(7, n)}`, { person }); return body.people?.map(({ name }) => name) ?? [status, body.error.code]; };
  world.of = (n, project = mill) => world.plane.projects[project].tasks.find(({ id }) => id === uuid(7, n)).assignees;
  world.sent = () => world.plane.asked.filter(({ method }) => method === "PATCH");
  world.state = (n, project = mill) => world.plane.projects[project].tasks.find(({ id }) => id === uuid(7, n)).state;
  return world;
}
const OPERATIONS = JSON.parse(readFileSync(new URL("../deploy/plane-tasks/oiksys-modulo.json", import.meta.url))).agent_operations;
const titles = ({ items }) => items.map(({ title }) => title), project = (tasks, members = { [olgaThere]: 15, [hugoThere]: 15 }) => ({ members, tasks });

test("each person sees the open tasks they have, of the clients they may read and the projects where they are", async (t) => {
  const mine = { assignees: [olgaThere] }, his = { assignees: [hugoThere] };
  const world = await company(t, { can: { [olga]: ["cl_a", "cl_b"], [hugo]: ["cl_a"] }, projects: {
    [mill]: project([task(1, { ...mine, name: "Presupuesto", target_date: "2026-12-30", state: "En curso", priority: "high" }), task(2, { ...his, name: "De Hugo" }), task(3, { assignees: [olgaThere, hugoThere], name: "De los dos" }),
      task(4, { ...mine, state: "Hecha" }), task(5, { ...mine, state: "Cancelada" }), task(6, { ...mine, archived: true }), task(7), task(8, { ...mine, name: "Ayer", target_date: "2026-12-27" })]),
    [bakery]: project([task(20, { ...mine, name: "Fotos del pan", target_date: "2026-12-29" }), task(21, { ...his, name: "Pan de Hugo" })]),
    [choir]: project([task(30, { ...mine, name: "De nadie" })]) } });
  assert.deepEqual(titles(await world.list(olga)), ["Ayer", "Fotos del pan", "Presupuesto", "De los dos"], "by day, and what has none, last");
  assert.deepEqual(titles(await world.list(hugo)), ["De Hugo", "De los dos"], "he may not read the bakery");
  const [, , first] = (await world.list(olga)).items;
  assert.deepEqual(first, { id: `${mill}.${uuid(7, 1)}`, title: "Presupuesto", due: "2026-12-30", state: "En curso", priority: "high", open: true, shared: false, revision: "2026-12-28T10:00:00.000000Z", client: "cl_a" });
  assert.ok(!world.plane.asked.some((one) => one.project === choir), "nobody asks for the project of no client");
  // The four combinations of the two that have to say yes.
  world.clock += 31_000; world.plane.projects[bakery].members = { [hugoThere]: 15 };
  const without = await world.list(olga);
  assert.deepEqual([titles(without), without.outside, without.unread], [["Ayer", "Presupuesto", "De los dos"], ["cl_b"], []], "Plane says no");
  world.can[olga] = ["cl_b"];
  assert.deepEqual([(await world.list(olga)).items, (await world.list(olga)).outside], [[], ["cl_b"]], "neither of them");
  world.can[olga] = [];
  assert.deepEqual([(await world.list(olga)).items, (await world.list(olga)).waiting], [[], "company"]);
  assert.ok(world.plane.asked.every(({ method }) => method === "GET"));
});

test("what Inicio gets can be drawn, and what is not a task is in the group of today and before it", async (t) => {
  const mine = { assignees: [olgaThere] }, rows = async (world, incomplete) => {
    const said = await world.home(olga);
    assert.deepEqual(said.incomplete, incomplete, "whether this person may have more tasks");
    const read = applicationRows(said, { id: "plane-tasks", href: "/tareas/", label: "Tareas", icon: "apps" }), groups = listsOf(read, { now: new Date(NOW), timeZone: "Europe/Madrid" }).mine;
    return Object.fromEntries(groups.map((group) => [group.id, group.rows.map(({ title }) => title)]));
  };
  const world = await company(t, { can: { [olga]: ["cl_a", "cl_b"] }, projects: { [mill]: project([task(1, { ...mine, name: "Para hoy", target_date: "2026-12-28" }), task(2, { ...mine, name: "Sin día" }), task(3, { ...mine, name: "  " })]), [bakery]: project([]) } });
  assert.deepEqual(await rows(world), { today: ["Para hoy"], undated: ["Sin día", "Tarea sin nombre"] });
  world.clock += 31_000; world.plane.fault = ({ project: one }) => (one === bakery ? 500 : null);
  assert.deepEqual(await rows(world, true), { today: ["Faltan tareas: no se ha podido leer todo de Plane", "Para hoy"], undated: ["Sin día", "Tarea sin nombre"] });
  world.clock += 31_000; world.plane.fault = ({ project: one }) => (one === bakery ? 403 : null);
  assert.deepEqual(await rows(world, ["cl_b"]), { today: ["Para hoy"], undated: ["Sin día", "Tarea sin nombre"] }, "one project is closed to them: nobody knows what there is, and they cannot solve it");
  world.clock += 31_000; world.plane.fault = () => 403;
  assert.deepEqual(await rows(world, ["cl_a", "cl_b"]), { today: ["Plane no te deja ver ninguno de tus proyectos"] }, "never an empty list");
  world.plane.fault = () => null; world.accounts[olga].until = "2027-01-05T10:00:00Z";
  assert.deepEqual((await rows(world)).today, ["Renueva tu conexión con Plane antes del 5 de enero de 2027", "Para hoy"]);
  for (const [state, said] of [["not_named", "Tus tareas de Plane aún no están conectadas"], ["named", "Conecta tu cuenta de Plane"], ["refused", "Vuelve a conectar con Plane"], ["ended", "Vuelve a conectar con Plane"]]) {
    world.accounts[olga].state = state;
    assert.deepEqual(await rows(world, ["cl_a", "cl_b"]), { today: [said] }, state);
  }
  world.accounts[olga].state = "connected"; world.can[olga] = [];
  assert.deepEqual(await rows(world), {}, "nor without clients");
  world.can[olga] = ["cl_a"]; world.clock += 31_000;
  world.plane.projects[mill] = project(Array.from({ length: 201 }, (_, n) => task(n + 1, { ...mine, name: "Tarea" })));
  assert.equal((await world.home(olga)).items.length, 202, "two hundred, the row that says it and the one of the renewal");
  assert.deepEqual(Object.keys(await rows(world, ["cl_a"])), ["today", "undated"]);
});

test("the page is told why there is nothing, one case for each row of the contract", async (t) => {
  const world = await company(t, { can: { [olga]: ["cl_a", "cl_c"] }, projects: { [mill]: project([]) } }), said = async () => { const { state, unlinked, waiting, items, unread, outside } = await world.list(olga); return { state, unlinked, waiting, tasks: items.length, unread, outside }; };
  const nothing = { state: "connected", unlinked: ["cl_c"], waiting: null, tasks: 0, unread: [], outside: [] };
  assert.deepEqual(await said(), nothing, "a client without a project is said");
  for (const state of ["not_named", "named", "refused", "ended"]) { world.accounts[olga].state = state; assert.deepEqual(await said(), { ...nothing, state }); }
  world.accounts[olga].state = "connected"; world.can[olga] = [];
  assert.equal((await said()).waiting, "company");
  world.granted = ["cl_a"];
  assert.equal((await said()).waiting, "person");
  world.granted = null;
  assert.equal((await world.ask("/api/tareas/v1/lista")).status, 403);
  const page = await world.ask("/tareas/");
  assert.deepEqual([page.status, page.headers.get("location")], [302, "/_shell/sin-acceso/plane-tasks/"]);
  world.granted = ["cl_a"];
  assert.match((await world.ask("/tareas/")).body, /<meta name="referrer" content="same-origin">/, "without it Plane refuses the sign-in of whoever opens a task in a new tab of Safari");
});

test("of a large project only the open tasks are read, one page after another, and six projects at a time", async (t) => {
  const world = await company(t, { projects: { [mill]: project(largeProject(20_000, [[olgaThere, 20]], 1_100)) } }), { items, unread } = await world.list(olga);
  assert.deepEqual([items.length, new Set(items.map(({ id }) => id)).size, unread, world.plane.asked.map(({ page }) => page)], [20, 20, [], [0, 1, 2, 3, 4]]);
  await world.list(olga);
  assert.equal(world.plane.asked.length, 5, "for thirty seconds it is not read again");
  world.clock += 30_000;
  await world.list(olga);
  assert.equal(world.plane.asked.length, 10);
  // Not one more than there are when the last page is full, and one with nothing in it is only empty.
  for (const [size, pages] of [[500, 2], [0, 1]]) {
    world.clock += 61_000; world.plane.asked.length = 0; world.plane.projects[mill] = project(largeProject(size, size ? [[olgaThere, 3]] : []));
    assert.deepEqual([(await world.list(olga)).unread, world.plane.asked.length], [[], pages], `${size} tasks`);
  }
  const many = Array.from({ length: 20 }, (_, n) => [`cl_${n}`, uuid(4, n)]);
  world.clock += 61_000; world.linked = Object.fromEntries(many); world.can[olga] = many.map(([client]) => client);
  // Long enough for a busy machine to have the six at once.
  world.plane.before = () => new Promise((go) => setTimeout(go, 200));
  for (const [n, [, id]] of many.entries()) world.plane.projects[id] = project([task(1000 + n, { assignees: [olgaThere] })]);
  assert.equal((await world.list(olga)).items.length, 20);
  assert.equal(world.plane.most, 6);
});

test("the open steps of a piece are found in any page of a large project, and it is read again if something moved meanwhile", async (t) => {
  const tasks = largeProject(900, [], 600), open = tasks.filter(({ state }) => state !== "Hecha"), piece = uuid(7, 5000), steps = [open[590], open[300], open[2]];
  for (const one of steps) one.parent = piece;
  tasks.find(({ state }) => state === "Hecha").parent = piece;
  const plane = await inventedPlane(t, { people: [{ id: uuid(2, 1), key: "plane_api_olga" }], projects: { [uuid(3, 1)]: { members: { [uuid(2, 1)]: 20 }, tasks } }, perMinute: 1000 });
  const ask = async (path, signal) => { const answer = await fetch(`${plane.address}/api/v1/workspaces/demo/projects/${path}`, { signal, headers: { "x-api-key": "plane_api_olga" } }); return { status: answer.status, body: await answer.json() }; };
  const read = async () => { const before = plane.asked.length, found = await planeReader().unfinished({ project: uuid(3, 1), ask, end: AbortSignal.timeout(8000) }); return [[...found], plane.asked.length - before]; };
  const names = steps.map(({ name }) => name).reverse();
  assert.deepEqual(await read(), [[[piece, names]], 3], "nothing after the first closed one");
  // One of the first page is finished while the second one is on its way, and pushes a step out of sight.
  let moved = false;
  plane.after = ({ page }) => { if (page === 0 && !moved) { moved = true; open[599].state = "Hecha"; } };
  assert.deepEqual((await read())[0], [[piece, names]]);
  // If it never stops, it is not said that there are none.
  plane.after = () => { tasks.push({ ...open[1], id: uuid(7, 6000 + tasks.length), created: 6000 + tasks.length }); };
  await assert.rejects(read(), { status: 503, code: "unavailable" });
});

test("what could not be read is said, and forty requests are the most", async (t) => {
  const mine = [[olgaThere, 50]], world = await company(t, { can: { [olga]: ["cl_a", "cl_b"] }, projects: { [mill]: project(largeProject(50_000, mine)), [bakery]: project([task(900_001, { name: "Del pan", assignees: [olgaThere] })]) } });
  const huge = await world.list(olga);
  assert.deepEqual([huge.unread, world.plane.asked.length, huge.items.some(({ title }) => title === "Del pan"), huge.items.length > 5], [["cl_a"], 40, true, true], "the first page of each project goes before the second of any");
  // Nothing at all is a fault and not a day without tasks.
  world.plane.fault = () => 500; world.clock += 61_000;
  assert.deepEqual([(await world.ask("/api/tareas/v1/lista")).status, (await world.ask("/api/tareas/v1/inicio")).status], [503, 503]);
});

test("when Plane says that it is too much nothing else is asked, and what does not make sense is not a task of nobody", async (t) => {
  const world = await company(t, { can: { [olga]: ["cl_a", "cl_b"] }, projects: { [mill]: project(largeProject(20_000, [[olgaThere, 20]])), [bakery]: project([task(900_001, { assignees: [olgaThere] })]) } });
  world.plane.fault = ({ page }) => (page === 3 ? 429 : null);
  assert.deepEqual((await world.list(olga)).unread, ["cl_a"]);
  assert.ok(world.plane.asked.length < 15, `${world.plane.asked.length} asked`);
  for (const wrong of [[{ assignees: null }], [{ state: "Otro" }], [{ state: "Hecha" }, { state: null }]]) {
    world.clock += 61_000; world.plane.fault = () => null; world.plane.projects[mill].tasks = wrong.map((one, n) => task(9 - n, one));
    assert.deepEqual((await world.list(olga)).unread, ["cl_a"], JSON.stringify(wrong));
  }
  world.clock += 61_000; world.plane.fault = ({ project: one }) => (one === mill ? "garbage" : null);
  assert.deepEqual((await world.list(olga)).unread, ["cl_a"]);
});

test("something that moves between two pages is noticed, also when the count stays the same", async (t) => {
  // The last two of the first page are of this person too: they are the ones that come twice.
  const start = () => { const tasks = largeProject(600, [[olgaThere, 5]]); for (const n of [350, 351]) tasks[n].assignees.push(olgaThere); return tasks; }, world = await company(t, { projects: { [mill]: project(start()) } });
  const moving = (change, times) => { let left = times; world.clock += 61_000; world.plane.projects[mill].tasks = start(); world.plane.asked.length = 0; world.plane.before = ({ page }) => { if (page === 1 && left-- > 0) change(world.plane.projects[mill].tasks); }; };
  const born = (tasks) => tasks.push(task(9000 + tasks.length));
  // One that had not been read leaves and another comes in first: as many as before, and nobody has seen the new one.
  const swapped = (tasks) => { tasks.find(({ archived }) => !archived).archived = true; born(tasks); };
  // One that was read leaves, and the first one of the next page takes a place that nobody looks at again.
  const left = (tasks) => { tasks.findLast(({ archived }) => !archived).archived = true; };
  for (const [name, change] of [["one is created", born], ["one is archived and another comes in", swapped], ["one that was read is archived", left]]) {
    moving(change, 1);
    assert.deepEqual([(await world.list(olga)).unread, world.plane.asked.length], [[], 6], name + ": it is read again");
    moving(change, 2);
    const twice = await world.list(olga);
    assert.deepEqual([twice.unread, world.plane.asked.length, new Set(twice.items.map(({ id }) => id)).size === twice.items.length && twice.items.length >= 5], [["cl_a"], 6, true], name + " again: it is incomplete, and what was read is there");
  }
  // Plane counts after it reads: one that is created in between is counted and is not there.
  const [short] = await planeReader().list({ person: olga, account: olgaThere, projects: new Map([["cl_a", mill]]), ask: async () => ({ status: 200, body: { results: [], total_count: 1, next_page_results: false } }) });
  assert.equal(short.why, "unread");
});

test("a Plane that does not answer is waited for so long and no longer, and the rest is shown", { timeout: 20_000 }, async (t) => {
  const world = await company(t, { can: { [olga]: ["cl_a", "cl_b"] }, reader: { time: 600 }, projects: { [mill]: project([task(1, { assignees: [olgaThere] })]), [bakery]: project([task(2, { name: "Del pan", assignees: [olgaThere] })]) } });
  world.plane.fault = ({ project: one }) => (one === mill ? "hang" : null);
  const began = Date.now(), { items, unread } = await world.list(olga);
  assert.deepEqual([items.map(({ title }) => title), unread], [["Del pan"], ["cl_a"]]);
  assert.ok(Date.now() - began < 3000);
});

test("a key that dies while its tasks are read says so, and does not leave an empty list", async (t) => {
  const world = await company(t, { projects: { [mill]: project([task(1, { assignees: [olgaThere] })]) } });
  world.plane.dead.add("key-olga");
  assert.deepEqual((await world.home(olga)).items.map(({ title }) => title), ["Plane no te deja ver ninguno de tus proyectos"], "before the way out has asked whose it is");
  world.accounts[olga].notices = true;
  assert.deepEqual((await world.home(olga)).items.map(({ title }) => title), ["Vuelve a conectar con Plane"]);
  assert.equal((await world.list(olga)).state, "refused");
});

test("a permission that is taken away counts on the next request, also with what was read still in memory", async (t) => {
  const world = await company(t, { can: { [olga]: ["cl_a", "cl_b"] }, projects: { [mill]: project([task(1, { name: "Del molino", assignees: [olgaThere] })]), [bakery]: project([task(2, { name: "Del pan", assignees: [olgaThere] })]) } }), item = `${mill}.${uuid(7, 1)}`;
  assert.equal((await world.list(olga)).items.length, 2);
  world.can[olga] = ["cl_b"];
  assert.deepEqual([titles(await world.list(olga)), (await world.home(olga)).items.length, (await world.ask("/api/tareas/v1/tarea?item=" + item)).status], [["Del pan"], 1, 404]);
  // The memory is of one person: nobody else gets it.
  world.can[hugo] = ["cl_b"];
  assert.deepEqual((await world.list(hugo)).items, []);
});

test("whoever looks for a task finds the open ones that are theirs, by its words, its state or its client, also the ones that wait for another step", async (t) => {
  const mine = { assignees: [olgaThere] }, his = { assignees: [hugoThere] };
  const world = await company(t, { can: { [olga]: ["cl_a", "cl_b"], [hugo]: ["cl_a"] }, projects: {
    [mill]: project([task(1, { ...mine, name: "Presupuesto de la cámara", target_date: "2026-12-30", state: "En curso" }), task(2, { ...his, name: "Presupuesto de Hugo" }), task(3, { ...mine, name: "Presupuesto cerrado", state: "Hecha" }), task(4, { ...mine, name: "\u3164" })]),
    [bakery]: project([task(20, { ...mine, name: "Fotos del pan", target_date: "2026-12-29" })]), [choir]: project([task(30, { ...mine, name: "Presupuesto de nadie" })]) } });
  const look = async (words, person = olga) => { const { status, body } = await world.ask("/api/tareas/v1/buscar?" + new URLSearchParams(words.map((word) => ["word", word])), { person }); return status === 200 ? body : [status, body.error.code]; };
  const all = await look(["presupuesto"]);
  assert.deepEqual(all, { schema_version: "oiksys-work.v1", more: false, found: [{ id: `${mill}.${uuid(7, 1)}`, title: "Presupuesto de la cámara", client: { id: "cl_a" }, state: "En curso", due: "2026-12-30" }] });
  assert.deepEqual(foundOf(all, { id: "plane-tasks", label: "Tareas", icon: "apps", search: "/api/tareas/v1/buscar", href: "/tareas/" }).found.map(({ title, href }) => [title, href]), [["Presupuesto de la cámara", `/tareas/?item=${mill}.${uuid(7, 1)}`]]);
  for (const [words, titles_] of [[["camara", "presupuesto"], ["Presupuesto de la cámara"]], [["curso"], ["Presupuesto de la cámara"]], [["obrador cl_b"], ["Fotos del pan"]], [["obrador cl_b", "camara"], []], [["tarea"], ["Fotos del pan", "Presupuesto de la cámara", "Tarea sin nombre"]], [["presupuesto cl_choir"], ["Presupuesto de la cámara"]]])
    assert.deepEqual((await look(words)).found.map(({ title }) => title), titles_, String(words));
  assert.deepEqual((await look(["presupuesto"], hugo)).found.map(({ title }) => title), ["Presupuesto de Hugo"]);
  // Plane was asked once for each project and person, however many letters they wrote, and what Inicio reads is never older than thirty seconds.
  assert.equal(world.plane.asked.length, 3);
  world.clock += 60_000; await look(["pan"]); assert.equal(world.plane.asked.length, 3);
  await world.home(olga); assert.equal(world.plane.asked.length, 5);
  world.clock += 5 * 60_000; await Promise.all(["p", "pa", "pan"].map((word) => look([word]))); assert.equal(world.plane.asked.length, 7, "three at once are one reading");
  // What was finished or taken away from here is not found, and a client that they lose, neither.
  world.finishes[olga] = ["cl_b"]; assert.deepEqual(await world.finish(20, { project: bakery }), [200, true]);
  assert.deepEqual((await look(["pan"])).found, []);
  world.can[olga] = ["cl_b"]; assert.deepEqual((await look(["presupuesto"])).found, []);
  // What is not right, who has no account and who has no permission.
  assert.deepEqual([await look([]), await look([" cl_a"]), await look(["a".repeat(101)])], Array(3).fill([422, "invalid_request"]));
  assert.equal((await world.ask("/api/tareas/v1/buscar?word=pan", { method: "POST", body: {} })).status, 405);
  for (const state of ["not_named", "named", "refused", "ended"]) { world.accounts[hugo].state = state; assert.deepEqual(await look(["presupuesto"], hugo), { schema_version: "oiksys-work.v1", more: false, found: [] }, state); }
  world.granted = null; world.can[hugo] = []; assert.deepEqual(await look(["presupuesto"], hugo), [403, "forbidden"]);
});

test("a search that could not read everything says so, does not ask Plane at every letter, and with nothing read it is a failure", async (t) => {
  const mine = { assignees: [olgaThere] }, look = async (word) => { const { status, body } = await world.ask("/api/tareas/v1/buscar?word=" + word); return [status, body.incomplete, body.more, body.found?.length]; };
  const world = await company(t, { can: { [olga]: ["cl_a", "cl_b"] }, projects: { [mill]: project(Array.from({ length: 12 }, (_, n) => task(n + 1, { ...mine, name: "Cartel " + n }))), [bakery]: project([]) } });
  world.plane.fault = ({ project: one }) => (one === bakery ? 500 : null);
  assert.deepEqual([await look("cartel"), await look("carteles")], [[200, true, true, 10], [200, true, false, 0]]);
  const asked = world.plane.asked.length;
  await look("car"); assert.equal(world.plane.asked.length, asked, "it rests for ten seconds");
  world.clock += 11_000; world.plane.fault = () => null;
  assert.deepEqual(await look("cartel"), [200, undefined, true, 10]);
  world.clock += 6 * 60_000; world.plane.fault = () => 500;
  assert.deepEqual(await look("cartel"), [503, undefined, undefined, undefined]);
  world.clock += 11_000; world.plane.fault = ({ project: one }) => (one === bakery ? 403 : null);
  assert.deepEqual(await look("cartel"), [200, undefined, true, 10], "a project where they are not: nobody can solve it here");
});

test("one task is opened as it is in Plane at that moment, and only if it is of this person", async (t) => {
  const world = await company(t, { projects: { [mill]: project([task(1, { name: "Mía", assignees: [olgaThere] }), task(2, { assignees: [hugoThere] })]), [choir]: project([task(3, { assignees: [olgaThere] })]) } }), open = (item) => world.ask("/api/tareas/v1/tarea?item=" + item), mine = `${mill}.${uuid(7, 1)}`;
  await world.list(olga);
  world.plane.projects[mill].tasks[0].state = "Hecha";
  const { status, body } = await open(mine);
  assert.deepEqual([status, body.title, body.state, body.open, body.client, body.today, body.url], [200, "Mía", "Hecha", false, "cl_a", "2026-12-28", `https://plane.example.test/demo/browse/${shortName(mill)}-1/`], "the address that also works for whoever still has to sign in to Plane");
  for (const item of [`${mill}.${uuid(7, 2)}`, `${mill}.${uuid(7, 99)}`, `${choir}.${uuid(7, 3)}`, mill, `${mill}.x`, `${mine}.1`, ""]) assert.equal((await open(item)).status, 404, item);
  world.plane.projects[mill].tasks[0].assignees = [hugoThere];
  assert.equal((await open(mine)).status, 404, "it was handed over in Plane");
  world.plane.fault = () => 500;
  assert.equal((await open(mine)).status, 503, "a fault is not that it is gone");
  world.accounts[olga].state = "refused";
  assert.equal((await open(mine)).status, 409);
});

test("without who asks, what they may do or whose account it is, nothing is asked of Plane", async (t) => {
  const world = await company(t, { projects: { [mill]: project([task(1, { assignees: [olgaThere] })]) } }), at = Math.floor(NOW / 1000), status = async (o) => (await world.ask("/api/tareas/v1/lista", o)).status;
  for (const part of ["identity", "clientes"]) { world.portalDown = part; assert.equal(await status(), 503, part); }
  world.portalDown = null; world.accounts[olga].down = true;
  assert.equal(await status(), 503);
  world.accounts[olga].down = false;
  for (const [pass, expected] of [[{ aud: "appointments" }, 401], [{ iss: "https://other.example.test" }, 401], [{ iat: at - 20, nbf: at - 20, exp: at - 5 }, 401], [{ exp: at + 60 }, 401], [{ member_type: "client" }, 403], [{ canal: "herramienta" }, 403], [{ canal: "token_personal" }, 403]])
    assert.equal(await status({ pass }), expected, JSON.stringify(pass));
  assert.equal(world.plane.asked.length, 0);
  assert.equal(await status(), 200);
  // What is not an address of this application is not there, and a reading changes nothing.
  for (const [path, method, expected] of [["terminar", "POST", 404], ["personas", "POST", 405], ["lista", "POST", 405]]) assert.equal((await world.ask("/api/tareas/v1/" + path, { method })).status, expected, path);
  assert.ok(world.plane.asked.every(({ method }) => method === "GET"));
});

test("whoever opens the page with a pass that ran out on its way goes for another, and never reads a code", async (t) => {
  const world = await company(t, { projects: { [mill]: project([task(1, { assignees: [olgaThere] })]) } }), at = Math.floor(NOW / 1000), late = { iat: at - 16, nbf: at - 16, exp: at - 1 }, item = `/tareas/?item=${mill}.${uuid(7, 1)}`;
  const ask = async (path, o) => { const { status, headers } = await world.ask(path, o); return [status, headers.get("location")]; };
  assert.deepEqual(await ask(item), [200, null]);
  for (const path of [item, "/tareas/page.js"]) assert.deepEqual(await ask(path, { pass: late }), [302, path]);
  // It ran out between this application and the portal.
  world.ended = "identity";
  assert.deepEqual(await ask(item), [302, item]);
  // The credential of the application is no reason to ask again, and neither is a pass that never was good.
  world.ended = "clientes";
  assert.deepEqual(await ask(item), [401, null]);
  world.ended = null;
  for (const wrong of [{ aud: "appointments" }, { iss: "https://other.example.test" }]) assert.deepEqual(await ask(item, { pass: { ...late, ...wrong } }), [401, null], JSON.stringify(wrong));
  // With it nothing is read and nothing is written.
  assert.deepEqual([await ask("/api/tareas/v1/lista", { pass: late }), await world.finish(1, { pass: late }), world.plane.asked.length], [[401, null], [401, "expired"], 0]);
});

const HERS = { assignees: [olgaThere] }, tasksOf = () => ({ [mill]: project([task(1, { ...HERS, name: "Presupuesto" }), task(2, { ...HERS, state: "Hecha" }), task(3, { assignees: [hugoThere] }), task(4, { assignees: [olgaThere, hugoThere], name: "De los dos" })]), [bakery]: project([task(20, HERS)]), [choir]: project([task(30, HERS)]) });
const all = { can: { [olga]: ["cl_a", "cl_b"], [hugo]: ["cl_a"] }, finishes: { [olga]: ["cl_a"], [hugo]: ["cl_a"] } };

test("whoever may finish has how to, on those clients alone, and the task is finished in Plane with their key", async (t) => {
  const world = await company(t, { projects: tasksOf(), ...all }), offered = async (person) => Object.fromEntries((await world.home(person)).items.map(({ title, completion }) => [title, completion?.label]));
  world.accounts[hugo].until = "2027-01-05T10:00:00Z";
  assert.deepEqual([await offered(olga), await offered(hugo)], [{ Presupuesto: "Terminar", "De los dos": "Terminar", "Tarea 20": undefined }, { "Renueva tu conexión con Plane antes del 5 de enero de 2027": undefined, "Tarea 3": "Terminar", "De los dos": "Terminar" }]);
  const { items: [{ revision, ...row }] } = await world.home(olga);
  assert.deepEqual(row.completion, { label: "Terminar", past: "Terminada", about: "Queda terminada en Plane para todo el equipo, con tu nombre." });
  assert.equal(applicationRows(await world.home(olga), { id: "plane-tasks", href: "/tareas/", home: "/api/tareas/v1/inicio", label: "Tareas" })[0].actions[0], "finish");
  world.plane.asked.length = 0;
  assert.deepEqual(await world.finish(1, { revision }), [200, true]);
  assert.deepEqual([world.state(1), world.sent().map(({ key, text }) => [key, text]), world.plane.asked.map(({ method, path }) => method + " " + path.split("/").at(path.endsWith("states/") ? -2 : -3))],
    ["Hecha", [["key-olga", JSON.stringify({ state: stateId("Hecha") })]], ["GET states", "GET work-items", "PATCH work-items", "GET work-items"]], "the states before the task, and the task again at the end");
  assert.deepEqual(world.lines(), [[olga, "terminar", "cl_a", mill, uuid(7, 1), null, "done"]]);
  // It is not in the next answer, nor in the one of whoever else had it, with the thirty seconds of the memory still running.
  assert.deepEqual([titles(await world.home(olga)), await world.finish(4), titles(await world.home(hugo)).includes("De los dos")], [["De los dos", "Tarea 20"], [200, true], false]);
});

test("whoever comes second reads at once what there is now, also with the memory full", async (t) => {
  const world = await company(t, { projects: tasksOf(), ...all }), { tasks } = world.plane.projects[mill];
  assert.deepEqual(titles(await world.home(olga)), ["De los dos", "Presupuesto", "Tarea 20"]);
  // In Plane, one is finished, and the other is handed over.
  Object.assign(tasks[0], { state: "Hecha", updated_at: "2026-12-28T10:30:00.000000Z" });
  assert.deepEqual([await world.finish(1), titles(await world.home(olga))], [[409, "changed"], ["De los dos", "Tarea 20"]]);
  tasks[3].assignees = [hugoThere];
  assert.deepEqual([await world.finish(4), titles(await world.home(olga))], [[404, "not_found"], ["Tarea 20"]]);
});

test("what cannot be finished is said as it is, and Plane receives nothing", async (t) => {
  const world = await company(t, { projects: tasksOf(), ...all }), wrong = async (body, method = "POST") => { const { status, body: said } = await world.ask("/api/tareas/v1/inicio", { method, body }); return [status, said.error.code]; };
  for (const [n, more, answer] of [[2, {}, [409, "changed"]], [3, {}, [404, "not_found"]], [9, {}, [404, "not_found"]], [1, { revision: "2026-12-28T09:00:00.000000Z" }, [409, "changed"]], [20, { project: bakery }, [403, "forbidden"]], [30, { project: choir }, [404, "not_found"]], [20, { project: bakery, person: hugo }, [404, "not_found"]]])
    assert.deepEqual(await world.finish(n, more), answer, JSON.stringify([n, more]));
  const id = `${mill}.${uuid(7, 1)}`, revision = "2026-12-28T10:00:00.000000Z";
  for (const body of ["", "[]", "{", { id, revision }, { id, revision, done: false }, { id, revision: 7, done: true }, { id: [id], revision, done: true }, { id, revision, done: true, more: "x".repeat(8192) }]) assert.deepEqual(await wrong(body), [422, "invalid_request"], JSON.stringify(body).slice(0, 60));
  for (const item of ["aviso.conectar", id + ".x", `${mill}.x/../y`, "", "."]) assert.deepEqual(await wrong({ id: item, revision, done: true }), [404, "not_found"], item);
  for (const method of ["PUT", "PATCH", "DELETE"]) assert.deepEqual(await wrong({ id, revision, done: true }, method), [405, "method_not_allowed"]);
  for (const path of ["lista", "tarea"]) assert.equal((await world.ask("/api/tareas/v1/" + path, { method: "POST", body: {} })).status, 405);
  for (const canal of ["agente", "token_personal", null]) assert.deepEqual(await world.finish(1, { pass: { canal } }), [403, "forbidden"], "no tool nor agent finishes the task of a person");
  // No state in which to finish it, and two: which one, only a person knows.
  for (const states of [["Pendiente", "Por hacer"], ["Por hacer", "Hecha", "Archivada"]]) { world.plane.projects[mill].states = states; assert.deepEqual(await world.finish(1), [409, "only_inside"]); }
  delete world.plane.projects[mill].states;
  // The permission goes between seeing and pressing: as the application asks, and as the way out does by itself.
  world.finishes[olga] = [];
  assert.deepEqual(await world.finish(1), [403, "forbidden"]);
  world.finishes[olga] = ["cl_a"]; world.accounts[olga].may = () => false;
  assert.deepEqual(await world.finish(1), [403, "forbidden"]);
  delete world.accounts[olga].may; world.portalDown = "clientes";
  assert.deepEqual(await world.finish(1), [503, "unavailable"]);
  world.portalDown = null; world.finishDown = true;
  assert.deepEqual([await world.finish(1), (await world.home(olga)).items.some(({ completion }) => completion)], [[503, "unavailable"], false], "what is not known is not offered");
  world.finishDown = false;
  for (const state of ["refused", "ended", "named", "not_named"]) { world.accounts[olga].state = state; assert.deepEqual(await world.finish(1), [409, "no_key"], state); }
  world.accounts[olga].state = "connected";
  for (const what of ["states", "work-items"]) { world.plane.fault = (request) => (request.path.includes(what) ? 500 : null); assert.deepEqual(await world.finish(1), [503, "unavailable"], what); }
  world.plane.fault = () => null;
  assert.deepEqual([world.sent().length, world.lines(), world.state(1)], [0, [], "Por hacer"]);
  // What cannot be written down is not sent.
  world.written.exec("DROP TABLE changes");
  assert.deepEqual([await world.finish(1), world.sent().length], [[503, "unavailable"], 0]);
});

test("what became of a change is looked at in Plane, and it is never sent twice", async (t) => {
  const fails = (fault) => ({ method }) => (method === "PATCH" ? fault : null);
  for (const [fault, answer, result, state] of [[400, [503, "unavailable"], "refused", "Por hacer"], [403, [403, "forbidden"], "refused", "Por hacer"], [404, [503, "unavailable"], "refused", "Por hacer"], [429, [503, "unavailable"], "refused", "Por hacer"],
    [500, [502, "result_unknown"], "unknown", "Por hacer"], ["hang", [502, "result_unknown"], "unknown", "Por hacer"], ["garbage", [502, "result_unknown"], "unknown", "Por hacer"], ["lost", [200, true], "done", "Hecha"]]) {
    const world = await company(t, { projects: tasksOf(), ...all, times: { before: 5000, change: 300, after: 1000 } });
    world.plane.fault = fails(fault);
    assert.deepEqual([await world.finish(1), world.lines()[0].at(-1), world.state(1), world.sent().length], [answer, result, state, 1], String(fault));
  }
  // Plane does it and says nothing, neither then nor when the task is looked at.
  const world = await company(t, { projects: tasksOf(), ...all, times: { before: 5000, change: 300, after: 300 } });
  world.plane.fault = ({ method }) => (method === "PATCH" ? "lost" : world.sent().length ? "hang" : null);
  assert.deepEqual([await world.finish(1), world.lines()[0].at(-1), world.state(1)], [[502, "result_unknown"], "unknown", "Hecha"]);
  // The key dies in the middle: Plane refused it, so nothing was saved.
  const other = await company(t, { projects: tasksOf(), ...all });
  other.plane.fault = fails(403); other.accounts[olga].notices = true;
  assert.deepEqual([await other.finish(1), other.lines()[0].at(-1)], [[409, "no_key"], "refused"]);
});

test("Tareas still opens when its record cannot be opened, and no change leaves", async t => {
  const dir = await tempDir(t, "tasks-"), damaged = dir + "/tasks.db";
  writeFileSync(damaged, "damaged");
  for (const recordPath of [dir, damaged]) {
    const world = await company(t, { projects: tasksOf(), ...all, hands: all.finishes, makes: all.finishes, recordPath });
    assert.equal(world.record, null);
    const list = await world.list(olga), home = await world.home(olga);
    assert.deepEqual([list.readOnly, list.creates, list.unfinished], [true, false, []]);
    assert.deepEqual(titles(list), titles(home));
    assert.ok(titles(list).includes("Presupuesto"));
    assert.deepEqual(titles(await world.list(hugo)).sort(), ["De los dos", "Tarea 3"]);
    const see = id => world.ask("/api/tareas/v1/tarea?item=" + mill + "." + uuid(7, id));
    const { body: item } = await see(1);
    assert.deepEqual([item.title, item.hand, item.copies, (await see(3)).status], ["Presupuesto", false, false, 404]);
    assert.deepEqual(await world.finish(1), [503, "unavailable"]);
    assert.deepEqual(await world.hand(1), [503, "unavailable"]);
    assert.equal((await world.ask("/api/tareas/v1/crear", { method: "POST", body: piece(1) })).status, 503);
    assert.ok(world.plane.asked.every(({ method }) => method === "GET"));
    assert.equal(world.state(1), "Por hacer");
  }
  assert.equal(readFileSync(damaged, "utf8"), "damaged");
});

test("a change that is late does not leave", async (t) => {
  const world = await company(t, { projects: tasksOf(), ...all, times: { before: 200, change: 4000, after: 2000 } });
  world.plane.before = ({ path }) => (path.includes("states") ? new Promise((next) => setTimeout(next, 400)) : undefined);
  assert.deepEqual([await world.finish(1), world.sent().length, world.lines()], [[503, "unavailable"], 0, []]);
});

test("two people who finish the same task at once: one does it, and the other is told that it has changed", async (t) => {
  const world = await company(t, { projects: tasksOf(), ...all });
  world.plane.before = () => new Promise((next) => setTimeout(next, 20));
  assert.deepEqual((await Promise.all([world.finish(4), world.finish(4, { person: hugo })])).sort(), [[200, true], [409, "changed"]]);
  assert.deepEqual([world.sent().length, world.lines().length], [1, 1]);
});

test("what began to be read before the result was known brings nothing back", async (t) => {
  const world = await company(t, { projects: tasksOf(), ...all }), here = async () => titles(await world.home(olga)).includes("Presupuesto"), hold = () => { let go; const held = new Promise((done) => { go = done; }); return [held, go]; };
  // The change is on its way. Plane reads the list, with the task still open, and its answer comes once the change is done.
  const [saving, save] = hold(), [reading, arrive] = hold(), [left, sent] = hold(), [asked, read] = hold();
  world.plane.before = ({ method }) => { if (method === "PATCH") { sent(); return saving; } return undefined; };
  world.plane.after = ({ path }) => { if (!path.endsWith("work-items/")) return undefined; read(); world.plane.after = () => {}; return reading; };
  const finishing = world.finish(1);
  await left;
  const list = here();
  await asked;
  save();
  assert.deepEqual(await finishing, [200, true]);
  arrive();
  assert.deepEqual([await list, await here()], [false, false], "neither that one nor the next");
  // Nobody knows what became of the other one: nothing of that project is kept until Plane can no longer save it.
  world.plane.before = () => {}; world.plane.fault = ({ method }) => (method === "PATCH" ? 500 : null);
  assert.deepEqual(await world.finish(4), [502, "result_unknown"]);
  world.plane.fault = () => null; world.plane.asked.length = 0;
  const pages = () => world.plane.asked.filter((one) => one.project === mill).length;
  await world.home(olga); await world.home(olga);
  assert.equal(pages(), 2, "read each time");
  world.clock += 31_000;
  await world.home(olga); await world.home(olga);
  assert.equal(pages(), 3, "and then kept again");
});

test("a no because the task had changed takes what is kept from whoever got it, and from nobody else", async (t) => {
  const world = await company(t, { projects: tasksOf(), ...all, finishes: { [olga]: ["cl_a"] } }), count = (key) => world.plane.asked.filter((one) => one.key === key && one.project === mill && one.path.endsWith("work-items/")).length;
  const hold = () => { let go; const held = new Promise((done) => { go = done; }); return [held, go]; };
  await world.home(olga); await world.home(hugo);
  assert.deepEqual([count("key-olga"), count("key-hugo")], [1, 1]);
  // Hugo may only see. He asks for the same again and again, also while Olga is reading.
  for (let n = 0; n < 3; n++) { assert.deepEqual(await world.finish(4, { person: hugo, revision: "old" }), [409, "changed"]); await world.home(olga); await world.home(hugo); }
  assert.deepEqual([count("key-olga"), count("key-hugo")], [1, 4]);
  world.clock += 31_000;
  const [reading, arrive] = hold(), [asked, read] = hold();
  world.plane.after = ({ path }) => { if (!path.endsWith("work-items/")) return undefined; read(); world.plane.after = () => {}; return reading; };
  const list = world.home(olga);
  await asked;
  await world.finish(4, { person: hugo, revision: "old" });
  arrive(); await list; await world.home(olga);
  assert.equal(count("key-olga"), 2, "hers goes on, and is kept");
});

test("the record keeps who, what and what became of it for the days that are declared, and never the title", async (t) => {
  const world = await company(t, { projects: tasksOf(), ...all });
  await world.finish(1);
  assert.doesNotMatch(JSON.stringify(world.written.prepare("SELECT * FROM changes").all()), /Presupuesto/);
  // One that is cut in the middle stays as it was sent.
  world.record.sent({ person: olga, action: "terminar", client: "cl_a", project: mill, task: uuid(7, 4) });
  assert.deepEqual(world.lines().map((line) => line.at(-1)), ["done", "sent"]);
  world.clock += 729 * 86400_000; world.record.forget();
  assert.equal(world.lines().length, 2);
  world.clock += 2 * 86400_000; world.record.forget();
  assert.equal(world.lines().length, 0);
});

const [ivy, vera, robot, guest] = [3, 4, 5, 6].map((n) => uuid(1, n)), there = (person) => person.replace(/^0{7}1/, "00000002");
people.push({ id: there(robot), name: "Robot", email: "robot@example.test", key: robot, bot: true });
/** Olga may hand over in the mill. Besides Hugo, who can receive: Ivy does not see that client, Vera is no longer in the project, and there are a program and a guest. */
const handing = () => ({ projects: { ...tasksOf(), [mill]: { ...tasksOf()[mill], members: { [olgaThere]: 20, [hugoThere]: 15, [there(ivy)]: 15, [there(vera)]: 15, [there(robot)]: 20, [there(guest)]: 5 }, left: [there(vera)] } },
  can: { [olga]: ["cl_a", "cl_b"], [hugo]: ["cl_a"], [ivy]: ["cl_b"], [vera]: ["cl_a"], [robot]: ["cl_a"], [guest]: ["cl_a"] }, hands: { [olga]: ["cl_a"] },
  accounts: Object.fromEntries([ivy, vera, robot, guest].map((person) => [person, { account: there(person), state: "connected", until: YEAR, key: person }])) });

test("a task that is only of one person goes to another one, with the key of whoever hands it over", async (t) => {
  const world = await company(t, handing()), one = async (n, person = olga) => (await world.ask(`/api/tareas/v1/tarea?item=${mill}.${uuid(7, n)}`, { person })).body;
  assert.deepEqual([(await one(1)).hand, (await one(4)).hand, (await one(4)).shared, (await one(2)).hand, (await one(3, hugo)).hand], [true, true, true, false, false], "only where they may, and one that is open");
  assert.deepEqual(await world.whom(1), ["Hugo"], "only who has connected, is in the project, may work in it and sees this client");
  assert.doesNotMatch(JSON.stringify((await world.ask(`/api/tareas/v1/personas?item=${mill}.${uuid(7, 1)}`)).body), /@|key|00000002-/, "nothing else of them");
  assert.deepEqual([titles(await world.list(olga)), titles(await world.list(hugo))], [["De los dos", "Presupuesto", "Tarea 20"], ["De los dos", "Tarea 3"]]);
  world.plane.asked.length = 0;
  const { revision } = await one(1);
  assert.deepEqual(await world.hand(1, { revision }), [200, true]);
  assert.deepEqual([world.of(1), world.sent().map(({ key, text }) => [key, text]), world.lines()], [[hugoThere], [["key-olga", JSON.stringify({ assignees: [hugoThere] })]], [[olga, "pasar", "cl_a", mill, uuid(7, 1), hugo, "done"]]]);
  // It leaves one list and is in the other one at once, with the thirty seconds of the memory still running.
  assert.deepEqual([titles(await world.list(olga)), titles(await world.list(hugo))], [["De los dos", "Tarea 20"], ["De los dos", "Presupuesto", "Tarea 3"]]);
  assert.deepEqual([await world.hand(1), (await one(1)).error.code, (await one(9)).error.code], [[404, "handed_over"], "handed_over", "not_found"], "whoever opens it again is told what became of it");
});

test("what cannot be handed over is said as it is, and Plane receives nothing", async (t) => {
  const world = await company(t, handing()), id = `${mill}.${uuid(7, 1)}`, revision = "2026-12-28T10:00:00.000000Z", wrong = async (body, method = "POST") => { const { status, body: said } = await world.ask("/api/tareas/v1/pasar", { method, body }); return [status, said.error.code]; };
  for (const [n, more, answer] of [[4, {}, [409, "shared"]], [2, {}, [409, "changed"]], [3, {}, [404, "not_found"]], [1, { revision: "2026-12-28T09:00:00.000000Z" }, [409, "changed"]], [20, { project: bakery }, [403, "forbidden"]], [30, { project: choir }, [404, "not_found"]], [3, { person: hugo, to: olga }, [403, "forbidden"]]])
    assert.deepEqual(await world.hand(n, more), answer, JSON.stringify([n, more]));
  // To nobody, to oneself, to who does not see the client, to who is no longer there or may not work in the project, and to who has no key that works.
  for (const to of [uuid(1, 9), "x", olga, ivy, vera, guest]) assert.deepEqual(await world.hand(1, { to }), [409, "cannot_receive"], to);
  for (const state of ["named", "refused", "ended", "not_named"]) { world.accounts[hugo].state = state; assert.deepEqual([await world.hand(1), await world.whom(1)], [[409, "cannot_receive"], []], state); }
  world.accounts[hugo].state = "connected";
  for (const body of ["", "[]", { item: id, revision }, { item: id, to: hugo }, { item: id, revision, to: [hugo] }, { item: 7, revision, to: hugo }]) assert.deepEqual(await wrong(body), [422, "invalid_request"], JSON.stringify(body));
  for (const method of ["GET", "PUT", "DELETE"]) assert.deepEqual(await wrong(method === "GET" ? undefined : {}, method), [405, "method_not_allowed"]);
  assert.deepEqual([await world.whom(20, { project: bakery }), await world.whom(30, { project: choir }), await world.whom(3, { person: hugo })], [[403, "forbidden"], [404, "not_found"], [403, "forbidden"]]);
  // Each of the two permissions goes in the last moment, after the task was read.
  const after = (change) => { world.plane.after = ({ path }) => { if (path.includes("work-items")) change(); }; };
  after(() => { world.hands[olga] = []; });
  assert.deepEqual(await world.hand(1), [403, "forbidden"]);
  world.hands[olga] = ["cl_a"]; after(() => { world.can[hugo] = []; });
  assert.deepEqual(await world.hand(1), [409, "cannot_receive"]);
  world.can[hugo] = ["cl_a"];
  // So does the account: it is not given to the one they had.
  const his = world.accounts[hugo];
  for (const other of [{ ...his, state: "named" }, { ...his, account: there(ivy) }]) { world.accounts[hugo] = his; after(() => { world.accounts[hugo] = other; }); assert.deepEqual(await world.hand(1), [409, "cannot_receive"], JSON.stringify(other)); }
  world.accounts[hugo] = his; world.plane.after = () => {};
  world.accounts[olga].may = () => false;
  assert.deepEqual([await world.hand(1), await world.whom(1)], [[403, "forbidden"], [403, "forbidden"]]);
  delete world.accounts[olga].may;
  for (const what of ["project-members-lite", "work-items"]) { world.plane.fault = ({ path }) => (path.includes(what) ? 500 : null); assert.deepEqual(await world.hand(1), [503, "unavailable"], what); }
  assert.deepEqual([world.sent().length, world.lines(), world.of(1)], [0, [], [olgaThere]]);
});

test("two people who are called the same in Plane are told apart by their name in OikSys, and never by an e-mail", async (t) => {
  const world = await company(t, handing()), one = { id: there(ivy), name: "Ivy", email: "ivy@example.test", key: ivy };
  people.push(one);
  t.after(() => { people.splice(people.indexOf(one), 1); });
  Object.assign(world.accounts[hugo], { name: "Hugo Prado" }); Object.assign(world.accounts[ivy], { name: "Hugo Vega" });
  world.can[ivy] = ["cl_a"];
  assert.deepEqual(await world.whom(1), ["Hugo", "Ivy"]);
  one.name = "hugo";
  assert.deepEqual(await world.whom(1), ["Hugo (Hugo Prado)", "hugo (Hugo Vega)"]);
  one.name = "";
  assert.deepEqual(await world.whom(1), ["Hugo", "Hugo Vega"]);
  world.accounts[ivy].name = null;
  assert.deepEqual(await world.whom(1), ["Hugo", "Persona sin nombre en Plane"]);
});

test("a hand-over that nobody knows about is looked at, and later it is said that it is no longer theirs", async (t) => {
  const times = { before: 5000, change: 300, after: 300 }, item = `/api/tareas/v1/tarea?item=${mill}.${uuid(7, 1)}`;
  // Plane saves it and says nothing, neither then nor when it is looked at.
  const world = await company(t, { ...handing(), times });
  world.plane.fault = ({ method }) => (method === "PATCH" ? "lost" : world.sent().length ? "hang" : null);
  assert.deepEqual([await world.hand(1), world.lines()[0].at(-1), world.of(1)], [[502, "result_unknown"], "unknown", [hugoThere]]);
  world.plane.fault = () => null;
  const { status, body } = await world.ask(item);
  assert.deepEqual([status, body.error.code], [404, "handed_over"]);
  // Plane saves something else: somebody put more people meanwhile.
  const other = await company(t, { ...handing(), times });
  other.plane.after = ({ method }) => { if (method === "PATCH") other.plane.projects[mill].tasks[0].assignees = [hugoThere, olgaThere]; };
  assert.deepEqual([await other.hand(1), other.lines()[0].at(-1), (await other.ask(item)).status], [[502, "result_unknown"], "unknown", 200]);
  // It refuses: nothing was saved, and the task is not said to be of somebody else.
  const third = await company(t, { ...handing(), times });
  third.plane.fault = ({ method }) => (method === "PATCH" ? 400 : null);
  assert.deepEqual([await third.hand(1), third.lines()[0].at(-1)], [[503, "unavailable"], "refused"]);
  third.plane.fault = () => null; third.plane.projects[mill].tasks[0].assignees = [hugoThere];
  assert.equal((await third.ask(item)).body.error.code, "not_found");
});

test("one task is not finished and handed over at the same time", async (t) => {
  const world = await company(t, { ...handing(), finishes: { [olga]: ["cl_a"] } });
  world.plane.before = () => new Promise((next) => setTimeout(next, 20));
  const [finished, handed] = await Promise.all([world.finish(1), world.hand(1)]);
  assert.deepEqual([finished, handed, world.sent().length, world.of(1)], [[200, true], [409, "changed"], 1, [olgaThere]]);
});

test("team tasks read all projects concurrently, with one deadline and no false zero", async t => {
  const path = "/api/tareas/v1/equipo", pass = { canal: "agent", connection_id: randomUUID(), operation: "plane-tasks.team@1" };
  const linked = Object.fromEntries(Array.from({ length: 12 }, (_, i) => ["cl_" + i, uuid(3, i)]));
  const projects = Object.fromEntries(Object.values(linked).map((id, i) => [id, project([task(i + 1, { target_date: "2026-12-27" })])]));
  const world = await company(t, { can: { [olga]: Object.keys(linked) }, linked, projects, reader: { time: 900 } });
  world.agentSees = Object.keys(linked);
  world.agentProjects = linked;
  for (const url of ["/api/tareas/v1/inicio", "/api/tareas/v1/lista", path + "?client=cl_1"]) assert.equal((await world.ask(url, { pass })).status, 403);
  for (const operation of ["plane-tasks.mine@1", "plane-tasks.home@1", "plane-tasks.search@1"]) assert.equal((await world.ask(path, { pass: { ...pass, operation } })).status, 403);
  assert.equal(world.plane.asked.length, 0);
  world.plane.fault = () => "hang";
  assert.deepEqual((await world.ask(path)).body, { status: "incomplete", unread: Object.keys(linked) });
  assert.equal(world.plane.most, 6);
  world.plane.fault = () => null;
  projects[linked.cl_0].tasks = largeProject(251);
  projects[linked.cl_0].tasks[0].target_date = "2026-12-27";
  const team = (await world.ask(path, { pass })).body;
  assert.deepEqual([team.status, team.items.length, team.unread], ["incomplete", 200, ["cl_0"]]);
  assert.ok(team.items.slice(0, 12).every(row => row.due === "2026-12-27"), "the oldest due dates, including page two, come first");
  assert.deepEqual((await world.ask(path)).body, { status: "complete", late: 12, assignees: [], unassigned: true });
  world.plane.fault = ({ page }) => page === 1 ? 403 : null;
  const revoked = (await world.ask(path, { pass })).body;
  assert.deepEqual([revoked.status, revoked.items.length, revoked.unread], ["incomplete", 11, ["cl_0"]], "a revoked project loses even its first page");
  assert.deepEqual((await world.ask(path)).body, { status: "incomplete", unread: ["cl_0"], late: 11, assignees: [], unassigned: true });
});

test("the agent can never use a task pass for details, a page or a change", async t => {
  const world = await company(t, { projects: { [mill]: project([]) } });
  const pass = { canal: "agent", connection_id: randomUUID(), operation: "plane-tasks.mine@1" };
  for (const path of ["/tareas/", "/api/tareas/v1/lista", "/api/tareas/v1/tarea", "/api/tareas/v1/personas", "/api/tareas/v1/copiar", "/api/tareas/v1/crear", "/api/tareas/v1/inicio?x"])
    assert.equal((await world.ask(path, { pass })).status, 403);
  for (const path of ["/api/tareas/v1/inicio", "/api/tareas/v1/pasar", "/api/tareas/v1/crear"])
    assert.equal((await world.ask(path, { pass, method: "POST" })).status, 403);
  assert.deepEqual([world.portalAsked, world.plane.asked], [[], []]);
});

test("the search of an agent finds the same as its person, only in the clients that the portal lets it look in, and opens nothing else", async (t) => {
  const mine = { assignees: [olgaThere] }, world = await company(t, { can: { [olga]: ["cl_a", "cl_b"] }, projects: { [mill]: project([task(1, { ...mine, name: "Cartel de enero" }), task(2, { assignees: [hugoThere], name: "Cartel de Hugo" })]), [bakery]: project([task(20, { ...mine, name: "Cartel del pan" })]) } });
  const pass = { canal: "agent", connection_id: randomUUID(), operation: "plane-tasks.search@1" }, look = async (more = {}) => { const { status, body } = await world.ask("/api/tareas/v1/buscar?word=cartel", { pass, ...more }); return status === 200 ? body.found.map(({ title }) => title) : [status, body.error.code]; };
  const lists = () => world.plane.asked.filter(({ path }) => path.endsWith("/work-items/")).length;
  world.agentSees = ["cl_a", "cl_b"];
  assert.deepEqual(await look(), ["Cartel de enero", "Cartel del pan"]);
  assert.ok(world.plane.asked.every(({ query }) => query === OPERATIONS[0].salida.query), "the list of the agents, that is what the way out lets it read");
  await look(); assert.equal(lists(), 2, "Plane is not asked again");
  // What it read serves no page: a page says what each task waits for.
  await world.list(olga); assert.equal(lists(), 4);
  world.clock += 60_000; await look(); assert.equal(lists(), 4, "and what its person read serves the agent");
  // The portal has closed one to it, or to its person, and one that is only of the agent is not of the person.
  world.agentSees = ["cl_a"]; assert.deepEqual(await look(), ["Cartel de enero"]);
  world.agentSees = ["cl_a", "cl_b"]; world.can[olga] = ["cl_b"]; assert.deepEqual(await look(), ["Cartel del pan"]);
  world.agentSees = []; assert.deepEqual(await look(), []);
  world.agentSees = undefined; assert.deepEqual(await look(), [403, "forbidden"]);
  world.agentSees = ["cl_a", "cl_b"]; world.can[olga] = ["cl_a", "cl_b"]; world.clock += 6 * 60_000; world.plane.fault = () => 429;
  assert.deepEqual(await look(), [429, "try_later"]);
  world.plane.fault = () => null;
  const before = [world.portalAsked.length, world.plane.asked.length];
  for (const path of ["/tareas/", "/api/tareas/v1/inicio", "/api/tareas/v1/lista", "/api/tareas/v1/buscar/", "/api/tareas/v1/tarea?item=x", "/api/tareas/v1/propuesta"]) assert.equal((await world.ask(path, { pass })).status, 403, path);
  for (const [path, more] of [["/api/tareas/v1/buscar?word=cartel", { operation: "plane-tasks.mine@1" }], ["/api/tareas/v1/buscar?word=cartel", { canal: "approved" }], ["/api/tareas/v1/buscar?word=cartel", { connection_id: "x" }]]) assert.equal((await world.ask(path, { pass: { ...pass, ...more } })).status, 403, JSON.stringify(more));
  assert.equal((await world.ask("/api/tareas/v1/buscar?word=cartel", { pass, method: "POST", body: {} })).status, 403);
  assert.deepEqual([world.portalAsked.length, world.plane.asked.length], before, "nobody is asked for what a pass does not open");
});

test("an agent reads the rows of Inicio as its person has them, of the clients that the portal lets it, and opens nothing else with that pass", async (t) => {
  const mine = { assignees: [olgaThere] }, world = await company(t, { can: { [olga]: ["cl_a", "cl_b"] }, projects: { [mill]: project([task(1, { ...mine, name: "Cartel de enero" }), task(2, { assignees: [hugoThere], name: "Cartel de Hugo" })]), [bakery]: project([task(20, { ...mine, name: "Cartel del pan" })]) } });
  const HOME = "/api/tareas/v1/inicio", pass = { canal: "agent", connection_id: randomUUID(), operation: "plane-tasks.home@1" }, ask = async (more = {}) => { const { status, body } = await world.ask(HOME, { pass, ...more }); return status === 200 ? body.items.map(({ title }) => title).sort() : [status, body.error.code]; };
  world.agentSees = ["cl_a", "cl_b"];
  assert.deepEqual((await world.ask(HOME, { pass })).body, (await world.ask(HOME, { pass: {} })).body, "the same as the page, whole");
  assert.deepEqual(await ask(), ["Cartel de enero", "Cartel del pan"]);
  world.agentSees = ["cl_a"]; assert.deepEqual(await ask(), ["Cartel de enero"]);
  world.agentSees = ["cl_a", "cl_b"]; world.can[olga] = ["cl_b"]; assert.deepEqual(await ask(), ["Cartel del pan"]);
  world.agentSees = undefined; assert.deepEqual(await ask(), [403, "forbidden"]);
  const before = [world.portalAsked.length, world.plane.asked.length];
  for (const path of ["/tareas/", HOME + "/", HOME + "?client=cl_a", "/api/tareas/v1/lista", "/api/tareas/v1/buscar?word=cartel", "/api/tareas/v1/tarea?item=x", "/api/tareas/v1/propuesta"]) assert.equal((await world.ask(path, { pass })).status, 403, path);
  for (const more of [{ operation: "plane-tasks.search@1" }, { operation: "plane-tasks.home@2" }, { canal: "approved" }, { connection_id: "x" }]) assert.equal((await world.ask(HOME, { pass: { ...pass, ...more } })).status, 403, JSON.stringify(more));
  assert.equal((await world.ask(HOME, { pass, method: "POST", body: {} })).status, 403, "it finishes nothing");
  assert.deepEqual([world.portalAsked.length, world.plane.asked.length], before, "nobody is asked for what a pass does not open");
});

test("what was read of a project is of no use to anybody once Plane says that this person is no longer in it, or that their key no longer works", async (t) => {
  const mine = { assignees: [olgaThere] }, pass = { canal: "agent", connection_id: randomUUID(), operation: "plane-tasks.search@1" };
  const start = async () => {
    const world = await company(t, { can: { [olga]: ["cl_a", "cl_b"] }, projects: { [mill]: project([task(1, { ...mine, name: "Cartel de enero" })]), [bakery]: project([task(20, { ...mine, name: "Cartel del pan" })]) } }), look = async (more) => (await world.ask("/api/tareas/v1/buscar?word=cartel", more)).body.found.map(({ title }) => title);
    world.agentSees = ["cl_a", "cl_b"];
    return { world, hers: () => look(), agent: () => look({ pass }), lists: () => world.plane.asked.filter(({ path }) => path.endsWith("/work-items/")).length, leave: () => { delete world.plane.projects[mill].members[olgaThere]; } };
  };
  const both = ["Cartel de enero", "Cartel del pan"];
  // Her agent had read, and she looks: Plane is asked then, and says no.
  { const { hers, agent, leave } = await start(); assert.deepEqual(await agent(), both); leave(); assert.deepEqual([await agent(), await hers(), await agent()], [both, ["Cartel del pan"], ["Cartel del pan"]]); }
  // She had read, and opens it from what she finds: it is not there. Of the other project nothing is asked again.
  { const { world, hers, agent, leave, lists } = await start(); assert.deepEqual(await hers(), both); leave(); const before = lists();
    assert.equal((await world.ask(`/api/tareas/v1/tarea?item=${mill}.${uuid(7, 1)}`)).status, 404); assert.deepEqual([await hers(), await agent()], [["Cartel del pan"], ["Cartel del pan"]]); assert.equal(lists(), before + 2, "each of the two asks once more, and only of the one that she left"); }
  // She had read, and opens her tasks a minute later.
  { const { world, hers, agent, leave } = await start(); assert.deepEqual(await hers(), both); leave(); world.clock += 60_000; assert.deepEqual((await world.list(olga)).outside, ["cl_a"]); assert.deepEqual([await hers(), await agent()], [["Cartel del pan"], ["Cartel del pan"]]); }
  // Her key, in a search that only had to read one of the two again: with it goes everything that had been read. Once it works again, both are read.
  { const { world, hers, agent, lists } = await start(); assert.deepEqual(await hers(), both); await world.ask(`/api/tareas/v1/tarea?item=${mill}.${uuid(7, 99)}`);
    world.plane.dead.add("key-olga"); world.accounts[olga].notices = true; assert.deepEqual([await hers(), await agent()], [[], []]);
    world.plane.dead.delete("key-olga"); world.accounts[olga].state = "connected"; const before = lists(); assert.deepEqual([await hers(), lists() - before], [both, 2]); }
});

// ---- Creating a piece, and copying it to another client

const KINDS = readKinds(JSON.stringify({ schema_version: "oiksys.plane-tasks.kinds.v1", kinds: [{ id: "image", name: "Imagen", steps: ["Diseño"] }, { id: "video", name: "Vídeo", labels: ["Vídeo"], steps: ["Diseño", "Montaje"] }],
  choices: [{ name: "Sale en", prefix: "Sale en: " }], carried: ["Formato: "] }));
const LABELS = (kind) => Object.fromEntries(["Vídeo", "Sale en: web", "Sale en: escaparate", "Formato: vertical", "Estado: publicado"].map((name, n) => [name, uuid(kind, n + 1)]));
/** Two clients, and two people who are in the project of both. `makes`: Olga in both and Hugo in the bakery alone, unless it is said otherwise. */
const studio = (t, more = {}) => company(t, { kinds: KINDS, can: { [olga]: ["cl_a", "cl_b"], [hugo]: ["cl_a", "cl_b"] }, makes: { [olga]: ["cl_a", "cl_b"], [hugo]: ["cl_b"] },
  projects: { [mill]: { ...project([]), labels: LABELS(41) }, [bakery]: { ...project([]), labels: LABELS(42) } }, ...more });
const piece = (n, more = {}) => ({ id: uuid(60, n), client: "cl_a", kind: "video", title: "Anuncio de enero", due: "2027-01-07", labels: [LABELS(41)["Sale en: web"]], steps: [{ name: "Diseño", people: [hugoThere] }, { name: "Montaje", people: [olgaThere] }], ...more });
const post = async (world, body, person = olga) => { const { status, body: said } = await world.ask("/api/tareas/v1/crear", { person, method: "POST", body }); return status === 200 ? said : [status, said.error.code]; };
const inPlane = (world, where = mill) => world.plane.projects[where].tasks.map(({ name, assignees, target_date, labels = [], parent = null, created_by, description_html = null }) => ({ name, assignees, day: target_date, labels, parent, by: created_by, text: description_html }));
const posts = (world) => world.plane.asked.filter(({ method }) => method === "POST").length;

test("a piece that is already in Plane is answered with the other address if its short name does not come", async (t) => {
  const world = await studio(t);
  world.plane.fault = ({ method, path }) => (method === "GET" && /work-items\/[^/]+\/$/.test(path) ? 500 : null);
  const said = await post(world, piece(1));
  assert.deepEqual([said.done, said.url], [true, `https://plane.example.test/demo/projects/${mill}/issues/${said.item.split(".")[1]}`]);
});

test("a piece is created with its steps, under the name of whoever creates it, and is in their list at once", async (t) => {
  const world = await studio(t);
  assert.equal((await world.list(olga)).creates, true);
  const { people: some, choices, kinds } = (await world.ask("/api/tareas/v1/crear?client=cl_a")).body;
  assert.deepEqual([some, choices, kinds.map(({ id, steps, missing }) => [id, steps, missing])], [[{ id: hugoThere, name: "Hugo" }, { id: olgaThere, name: "Olga" }], [{ name: "Sale en", options: [{ id: uuid(41, 3), name: "escaparate", on: false }, { id: uuid(41, 2), name: "web", on: false }] }], [["image", ["Diseño"], []], ["video", ["Diseño", "Montaje"], []]]]);
  assert.doesNotMatch(JSON.stringify(some), /@/, "never an e-mail");
  const said = await post(world, piece(1)), [first, ...steps] = inPlane(world), id = said.item.split(".")[1];
  assert.deepEqual([said.done, said.made, said.of, said.given, said.url], [true, 3, 3, [], `https://plane.example.test/demo/browse/${shortName(mill)}-${world.plane.projects[mill].tasks[0].created}/`]);
  assert.deepEqual(first, { name: "Anuncio de enero", assignees: [olgaThere], day: "2027-01-07", labels: ["Sale en: web", "Vídeo"], parent: null, by: olgaThere, text: null }, "it is of whoever creates it, and has the label of its kind");
  assert.deepEqual(steps, [["Diseño", hugoThere], ["Montaje", olgaThere]].map(([step, who]) => ({ name: `${step} · Anuncio de enero`, assignees: [who], day: "2027-01-07", labels: [], parent: id, by: olgaThere, text: null })), "each step has the name and the day of its piece");
  assert.deepEqual(titles(await world.list(olga)), ["Anuncio de enero", "Montaje · Anuncio de enero"]);
  assert.deepEqual(titles(await world.list(hugo)), ["Diseño · Anuncio de enero"]);
  assert.equal((await world.ask("/api/tareas/v1/tarea?item=" + said.item)).body.title, "Anuncio de enero");
});

test("two people and two clients: whoever may not create in one does not create there, and does not learn that it can be done", async (t) => {
  const world = await studio(t), clients = async (person) => (await world.ask("/api/tareas/v1/crear", { person })).body.clients, form = async (person, client) => (await world.ask("/api/tareas/v1/crear?client=" + client, { person })).status;
  assert.deepEqual([await clients(olga), await clients(hugo)], [["cl_a", "cl_b"], ["cl_b"]]);
  assert.deepEqual([await form(olga, "cl_a"), await form(olga, "cl_b"), await form(hugo, "cl_a"), await form(hugo, "cl_b"), await form(hugo, "cl_nothing")], [200, 200, 404, 200, 404]);
  assert.deepEqual([await post(world, piece(1), hugo), await post(world, piece(2, { client: "cl_nothing" }), hugo)], [[404, "not_found"], [404, "not_found"]], "the same as one that does not exist");
  // To create without reading would leave a piece that whoever made it does not see.
  world.can[hugo] = ["cl_a"];
  assert.deepEqual([await clients(hugo), await post(world, piece(3, { client: "cl_b" }), hugo)], [[], [404, "not_found"]]);
  assert.equal(posts(world), 0);
  world.makes = {};
  assert.deepEqual([await clients(olga), (await world.list(olga)).creates, await post(world, piece(4))], [[], false, [404, "not_found"]]);
  world.makes = { [olga]: ["cl_a"] }; world.accounts[olga].may = ({ method }) => method !== "POST";
  assert.deepEqual(await post(world, piece(5)), [403, "forbidden"], "the way out asks the last");
  assert.deepEqual([inPlane(world), inPlane(world, bakery)], [[], []]);
});

test("a permission that is taken away while it is looked at creates nothing", async (t) => {
  const world = await studio(t);
  world.plane.before = ({ path }) => { if (path.endsWith("/labels/")) world.makes = {}; };
  assert.deepEqual([await post(world, piece(1)), posts(world)], [[403, "forbidden"], 0]);
});

test("one that is cut half way is one piece, however many times it is asked for and by whichever page", async (t) => {
  const world = await studio(t);
  // Plane saves the second part and nobody hears it.
  world.plane.fault = ({ method, text }) => (method === "POST" && text.includes("Diseño ·") && posts(world) === 2 ? "lost" : null);
  const first = await studioWait(world, piece(1));
  assert.deepEqual([first.done, inPlane(world).length], [true, 3], "it is looked for at once");
  world.plane.fault = ({ method, text }) => (method === "POST" && text.includes("Montaje ·") ? 500 : null);
  const half = await post(world, piece(2, { title: "Otra" }));
  assert.deepEqual([half.done, half.made, half.of, half.wait], [false, 2, 3, 3]);
  world.plane.fault = () => null;
  const { unfinished } = await world.list(olga);
  assert.deepEqual(unfinished, [{ id: uuid(60, 2), client: "cl_a", title: "Otra", made: 2, of: 3 }], "the list says it after closing the page");
  assert.deepEqual([(await world.list(hugo)).unfinished, await post(world, { id: uuid(60, 2) }, hugo)], [[], [404, "not_found"]], "and only to whoever asked for it");
  assert.deepEqual([(await post(world, { id: uuid(60, 2) })).done, inPlane(world).length], [false, 5], "Plane may still save what nobody knows about");
  world.clock += 31_000;
  assert.deepEqual([(await post(world, { id: uuid(60, 2) })).done, inPlane(world).length, (await world.list(olga)).unfinished], [true, 6, []]);
  assert.deepEqual([(await post(world, piece(2, { title: "Otra" }))).done, inPlane(world).length], [true, 6], "asked for again when it is whole");
  assert.deepEqual(await post(world, piece(2, { title: "Con otro título" })), [409, "different"]);
  assert.ok(!JSON.stringify(world.written.prepare("SELECT * FROM creations").all()).includes("Otra"), "what was written is not kept once it is whole");
});
const studioWait = async (world, body) => { for (let n = 0; n < 5; n++) { const said = await post(world, body); if (Array.isArray(said) || said.done) return said; world.clock += 1000; } throw Error("it does not end"); };

test("the same one asked for twice at once is one, and two different ones are two", async (t) => {
  const world = await studio(t);
  const both = await Promise.all([post(world, piece(1)), post(world, piece(1))]);
  assert.deepEqual([both.map(({ done }) => done), both[0].item === both[1].item, inPlane(world).length], [[true, true], true, 3]);
  await Promise.all([post(world, piece(2)), post(world, piece(3))]);
  assert.equal(inPlane(world).length, 9);
  // Another person with the same identifier, which nobody should know, does not get the first one.
  world.makes[hugo] = ["cl_a"];
  assert.notEqual((await post(world, piece(1), hugo)).item, both[0].item);
});

test("what does not fit in one request is asked for again, and nothing leaves that nobody would wait for", async (t) => {
  const world = await studio(t, { parts: { last: 250, change: 4000, after: 1500 } });
  world.plane.before = ({ method }) => (method === "POST" ? new Promise((go) => setTimeout(go, 300)) : null);
  const said = [];
  for (let n = 0; n < 5 && !said.at(-1)?.done; n++) said.push(await post(world, n ? { id: uuid(60, 1) } : piece(1)));
  assert.deepEqual([said.map(({ made }) => made), inPlane(world).length], [[1, 2, 3], 3]);
});

test("what cannot be created is said before anything leaves", async (t) => {
  const world = await studio(t), left = uuid(2, 9), cases = [
    [{ title: "  " }, 422, "invalid_request"], [{ due: "2027-02-30" }, 422, "invalid_request"], [{ steps: "all" }, 422, "invalid_request"], [{ more: 1 }, 422, "invalid_request"], [{ id: "one" }, 422, "invalid_request"], [{ from: `${mill}.${uuid(7, 1)}` }, 422, "invalid_request"],
    [{ title: "a".repeat(250) }, 422, "title_too_long"], [{ kind: "song" }, 409, "kind_gone"], [{ steps: [{ name: "Diseño", people: [hugoThere] }] }, 409, "kind_gone"],
    [{ labels: [uuid(42, 2)] }, 409, "label_gone"], [{ labels: [uuid(41, 5)] }, 409, "label_gone"], [{ steps: [{ name: "Diseño", people: [left] }, { name: "Montaje", people: [] }] }, 409, "cannot_do_it"]];
  for (const [n, [more, ...answer]] of cases.entries()) assert.deepEqual(await post(world, piece(n + 1, more)), answer, JSON.stringify(more).slice(0, 80));
  delete world.plane.projects[mill].labels["Vídeo"];
  assert.deepEqual([(await world.ask("/api/tareas/v1/crear?client=cl_a")).body.kinds[1].missing, await post(world, piece(20))], [["Vídeo"], [409, "label_missing"]], "without its label the view of the videos would not have it");
  world.plane.projects[mill].members = { [hugoThere]: 15, [olgaThere]: 5 };
  assert.deepEqual([(await world.ask("/api/tareas/v1/crear?client=cl_a")).body.error.code, await post(world, piece(21))], ["outside", [409, "outside"]], "a guest of the project creates nothing in it");
  world.accounts[olga].state = "refused";
  assert.deepEqual(await post(world, piece(22)), [409, "no_key"]);
  assert.deepEqual([posts(world), world.written.prepare("SELECT count(*) AS n FROM creations").get().n], [0, 0]);
});

test("without a file nobody is offered to create, and with one that is not understood, nor do they", async (t) => {
  const world = await studio(t, { kinds: null });
  assert.deepEqual([(await world.list(olga)).creates, (await world.ask("/api/tareas/v1/crear")).body, await post(world, piece(1))], [false, { clients: [] }, [404, "not_found"]]);
  world.kinds = () => { throw Error("kinds: it is not JSON"); };
  assert.deepEqual([(await world.list(olga)).creates, (await world.ask("/api/tareas/v1/crear")).body.error.code], [false, "kinds_unreadable"]);
  const file = (more) => JSON.stringify({ schema_version: "oiksys.plane-tasks.kinds.v1", kinds: [{ id: "a", name: "A", steps: ["Uno"] }], ...more });
  assert.deepEqual(readKinds(file({})), { finishes: {}, kinds: [{ id: "a", name: "A", steps: ["Uno"], labels: [], waits: {} }], choices: [], carried: [] });
  for (const bad of ["{", "[]", file({ schema_version: "2" }), file({ kinds: [] }), file({ kinds: [{ id: "a", name: "A", steps: ["Uno", "Uno"] }] }), file({ kinds: [{ id: "A", name: "A", steps: [] }] }), file({ other: 1 }), file({ choices: [{ name: "Sale en" }] }), file({ carried: [""] }), file({ finishes: { task: "Hecho" } }), file({ finishes: { step: "" } }), file({ finishes: { piece: 1 } }), file({ finishes: null })]) assert.throws(() => readKinds(bad), /^Error: kinds: /, bad);
});

test("three copies read each project once, and when Plane admits no more the page is told that it is that", async (t) => {
  const world = await studio(t), original = (await post(world, piece(1))).item, from = world.plane.asked.length, count = (what) => world.plane.asked.slice(from).filter(({ method, path }) => method === "GET" && path.endsWith(what)).length;
  world.can[olga].push("cl_c");
  world.makes[olga].push("cl_c");
  world.linked.cl_c = choir;
  world.plane.projects[choir] = { ...project([]), labels: LABELS(43) };
  for (const client of ["cl_b", "cl_c"]) assert.equal((await world.ask(`/api/tareas/v1/copiar?item=${original}&client=${client}`)).status, 200);
  const { kind, due, ...copy } = piece(2, { from: original, client: "cl_b", labels: [] });
  for (const [n, client] of ["cl_b", "cl_c"].entries()) assert.equal((await post(world, { ...copy, id: uuid(60, 2 + n), client })).done, true);
  assert.deepEqual([count("/labels/"), count("/project-members-lite/"), count("/work-items/")], [2, 2, 1], "the form had read them");
  // Somebody leaves the project after the form was read: Plane refuses them in their step, that stays without anybody, and it is said.
  world.plane.projects[bakery].left = [hugoThere];
  const late = await post(world, { ...copy, id: uuid(60, 5) });
  assert.deepEqual([late.done, late.kept], [true, ["Diseño"]]);
  world.clock += 60_000;
  assert.deepEqual(await post(world, { ...copy, id: uuid(60, 6) }), [409, "cannot_do_it"]);
  world.plane.fault = () => 429;
  world.clock += 60_000;
  assert.deepEqual(await post(world, { ...copy, id: uuid(60, 7), client: "cl_c" }), [503, "too_many"]);
});

// ---- A step that waits for another one

const WAITS = readKinds(JSON.stringify({ schema_version: "oiksys.plane-tasks.kinds.v1", kinds: [{ id: "image", name: "Imagen", steps: ["Diseño", "Publicar"], waits: { Publicar: ["Diseño"] } },
  { id: "video", name: "Vídeo", labels: ["Vídeo"], steps: ["Diseño", "Publicar", "Vídeo", "Publicar vídeo"], waits: { Publicar: ["Diseño"], "Publicar vídeo": ["Vídeo"] } }], choices: [{ name: "Sale en", prefix: "Sale en: " }] }));
const four = (n, more = {}) => piece(n, { title: "Nimbo", labels: ["Sale en: web", "Sale en: escaparate"].map((name) => LABELS(41)[name]), steps: [["Diseño", hugoThere], ["Publicar", olgaThere], ["Vídeo", hugoThere], ["Publicar vídeo", olgaThere]].map(([name, one]) => ({ name, people: [one] })), ...more });
const within = (world, name, where = mill) => world.plane.projects[where].tasks.find((one) => one.name === name);
/** Somebody moves a task inside Plane: nothing goes by OikSys. What was kept in memory is no longer of use afterwards. */
const inside = (world, name, state = "Hecha", where = mill) => { Object.assign(within(world, name, where), { state, completed_at: state === "Hecha" ? new Date(world.clock).toISOString() : null }); world.clock += 60_000; };
const shown = async (world, person = olga) => (await world.home(person)).items.map(({ title, due, context }) => [title, due, context]);

test("a step appears in Inicio when the one it waits for is finished inside Plane, and the image does not wait for the video", async (t) => {
  const world = await studio(t, { kinds: WAITS }), today = "2026-12-28", hour = (at) => new Date(at).toLocaleTimeString("es-ES", { hour: "numeric", minute: "2-digit" });
  assert.equal((await post(world, four(1))).done, true);
  assert.deepEqual(await shown(world), [], "neither what waits nor the piece with its steps open");
  assert.deepEqual(await shown(world, hugo), [["Diseño · Nimbo", "2027-01-07", "Pendiente"], ["Vídeo · Nimbo", "2027-01-07", "Pendiente"]], "what waits for nobody is as it was");
  const said = async () => (await world.list(olga)).items.map(({ title, waits, left, ready }) => [title, waits ?? left ?? ready?.where]);
  assert.deepEqual(await said(), [["Nimbo", ["Diseño", "Publicar", "Vídeo", "Publicar vídeo"]], ["Publicar · Nimbo", ["Diseño"]], ["Publicar vídeo · Nimbo", ["Vídeo"]]].map(([title, names]) => [title, names]));
  assert.deepEqual((await world.ask("/api/tareas/v1/buscar?word=publicar", { person: olga })).body.found.map(({ title }) => title), ["Publicar · Nimbo", "Publicar vídeo · Nimbo"], "whoever looks for one finds it, although it waits");
  const first = world.clock;
  inside(world, "Diseño · Nimbo");
  assert.deepEqual(await shown(world), [["Publicar · Nimbo", today, `web y escaparate · espera desde las ${hour(first)} · vence el 7 ene 2027`]]);
  assert.deepEqual((await said())[0], ["Publicar · Nimbo", ["web", "escaparate"]], "in the page it goes first");
  world.clock += 3600_000;
  const then = world.clock;
  inside(world, "Vídeo · Nimbo");
  assert.deepEqual((await shown(world)).map(([title, , context]) => [title, context.split(" · ")[1]]), [["Publicar · Nimbo", `espera desde las ${hour(first)}`], ["Publicar vídeo · Nimbo", `espera desde las ${hour(then)}`]], "the one that waits longest goes first");
  // It is opened again: it waits again.
  inside(world, "Diseño · Nimbo", "En curso");
  assert.deepEqual((await shown(world)).map(([title]) => title), ["Publicar vídeo · Nimbo"]);
  for (const name of ["Diseño", "Publicar", "Publicar vídeo"]) inside(world, `${name} · Nimbo`);
  assert.deepEqual(await shown(world), [["Nimbo", "2027-01-07", "Pendiente"]], "with every step finished, the piece is what is left to close");
});

test("what is not known of the other step is not said: it is there as it was before", async (t) => {
  const world = await studio(t, { kinds: WAITS }), plain = ["Publicar · Nimbo", "2027-01-07", "Pendiente"], publish = async () => (await shown(world)).find(([title]) => title === "Publicar · Nimbo");
  await post(world, four(1));
  inside(world, "Diseño · Nimbo", "Cancelada");
  assert.deepEqual(await publish(), plain, "cancelled is not ready");
  inside(world, "Diseño · Nimbo");
  Object.assign(within(world, "Diseño · Nimbo"), { completed_at: null });
  assert.deepEqual(await publish(), plain, "Plane does not say since when");
  const tasks = world.plane.projects[mill].tasks;
  tasks.splice(tasks.indexOf(within(world, "Diseño · Nimbo")), 1);
  world.clock += 60_000;
  assert.deepEqual(await publish(), plain, "it was taken away");
  world.kinds = () => { throw Error("kinds: it is not JSON"); };
  assert.equal((await shown(world)).length, 3, "a file that is not understood hides nothing");
});

test("of a large project, how the other step is and where it goes out are asked once, and with no more than twenty requests", async (t) => {
  const world = await studio(t, { kinds: WAITS });
  for (let n = 1; n <= 13; n++) { await post(world, four(n, { title: "P" + n })); world.clock += 60_000; }
  for (let n = 1; n <= 13; n++) inside(world, `Diseño · P${n}`);
  // So many open ones that what is finished does not come with them.
  world.plane.projects[mill].tasks.push(...Array.from({ length: 260 }, (_, n) => task(2000 + n)), ...Array.from({ length: 300 }, (_, n) => task(3000 + n, { state: "Hecha" })));
  const before = world.plane.asked.length, single = () => world.plane.asked.slice(before).filter(({ path }) => /work-items\/[^/]+\/$/.test(path)).length;
  await world.home(olga);
  assert.equal(single(), 20);
  world.clock += 60_000;
  const said = await shown(world);
  assert.deepEqual([single(), said.length, said.every(([, , context]) => /^web y escaparate · espera desde /.test(context))], [26, 13, true], "the rest comes the next time, and nothing twice");
  world.clock += 60_000;
  await world.home(olga);
  assert.equal(single(), 26);
});

test("a piece made inside Plane is understood by the names of its steps, and what the agent gets does not change", async (t) => {
  const parent = uuid(7, 1), world = await studio(t, { kinds: WAITS, projects: { [bakery]: project([]), [mill]: { ...project([task(1, { name: "Pan", assignees: [olgaThere], labels: ["Sale en: web"] }), task(2, { name: "Diseño", parent, assignees: [hugoThere] }), task(3, { name: "Publicar", parent, assignees: [olgaThere], target_date: "2027-01-07" }),
    task(4, { name: "Publicar", assignees: [olgaThere] }), task(5, { name: "Otra", assignees: [olgaThere] }), task(6, { name: "Una parte", parent: uuid(7, 5) })]), labels: LABELS(41) } } });
  assert.deepEqual((await shown(world)).map(([title]) => title), ["Otra", "Publicar"], "one without a piece is a task like any other, and so is one whose parts are no steps");
  inside(world, "Diseño");
  assert.match((await shown(world))[0].join(), /^Publicar,2026-12-28,web · espera desde .* · vence el 7 ene 2027$/);
  const manifest = JSON.parse(readFileSync(new URL("../deploy/plane-tasks/oiksys-modulo.json", import.meta.url))), asked = [];
  const [{ tasks }] = await planeReader().list({ person: olga, account: olgaThere, projects: new Map([["cl_a", mill]]), fresh: true, ask: async (path) => { asked.push(path.split("?")[1]); return { status: 200, body: { results: [{ id: uuid(7, 9), name: "Publicar", target_date: "2027-01-07", state: { name: "Pendiente", group: "backlog" }, assignees: [olgaThere], updated_at: "x" }], total_count: 1, next_page_results: false } }; } });
  assert.deepEqual([asked, tasks.map(({ due, state, around }) => [due, state, around])], [[manifest.agent_operations[0].salida.query], [["2027-01-07", "Pendiente", undefined]]], "what the agent asks for is what its manifest says");
});

test("the file says which step waits for which, and a circle or a step that is not there is refused", () => {
  const file = (waits) => JSON.stringify({ schema_version: "oiksys.plane-tasks.kinds.v1", kinds: [{ id: "a", name: "A", steps: ["Uno", "Dos", "Tres"], waits }] });
  assert.deepEqual(readKinds(file({ Tres: ["Uno", "Dos"], Dos: ["Uno"] })).kinds[0].waits, { Tres: ["Uno", "Dos"], Dos: ["Uno"] });
  for (const bad of [null, [], { Cuatro: ["Uno"] }, { Dos: ["Cuatro"] }, { Dos: [] }, { Dos: "Uno" }, { Dos: ["Dos"] }, { Uno: ["Dos"], Dos: ["Uno"] }, { Dos: ["Uno", "Uno"] }]) assert.throws(() => readKinds(file(bad)), /^Error: kinds: /, JSON.stringify(bad));
});

test("a step ends in the state that the company says, and a piece in another one", async (t) => {
  const more = { finishes: { step: "Hecha", piece: "Archivada" } }, world = await studio(t, { kinds: { ...WAITS, ...more }, finishes: { [olga]: ["cl_a"], [hugo]: ["cl_a"] } }), both = ["Pendiente", "Por hacer", "Hecha", "Archivada"];
  world.plane.projects[mill].states = both;
  await post(world, four(1));
  const finish = async (name, person) => { const { id, updated_at: revision } = within(world, name), { status, body } = await world.ask("/api/tareas/v1/inicio", { person, method: "POST", body: { id: `${mill}.${id}`, revision, done: true } }); return [status, body.error?.code ?? body.done, within(world, name).state]; };
  assert.deepEqual(await finish("Diseño · Nimbo", hugo), [200, true, "Hecha"]);
  assert.deepEqual((await shown(world)).map(([title]) => title), ["Publicar · Nimbo"], "and what waited for it appears at once");
  assert.deepEqual(await finish("Nimbo", olga), [200, true, "Archivada"]);
  // The project lacks it, though there is another one; and what is not known is not chosen.
  world.plane.projects[mill].states = ["Pendiente", "Por hacer", "Archivada"];
  assert.deepEqual(await finish("Publicar · Nimbo", olga), [409, "only_inside", "Pendiente"]);
  world.plane.projects[mill].states = both;
  world.kinds = () => { throw Error("kinds: it is not JSON"); };
  assert.deepEqual(await finish("Publicar · Nimbo", olga), [409, "only_inside", "Pendiente"]);
  world.kinds = WAITS;
  assert.deepEqual(await finish("Publicar · Nimbo", olga), [409, "only_inside", "Pendiente"], "without the company saying it, two are too many, as before");
});

test("what a row says of a step that is ready fits in it, and says that there are more places", () => {
  const today = "2026-12-28", at = (text) => new Date(text).toISOString(), where = Array.from({ length: 12 }, (_, n) => "Escaparate número " + n);
  assert.equal(t_.ready({ since: at("2026-12-28T13:05:00"), where: ["web"] }, null, today), "web · espera desde las 13:05 · sin fecha");
  assert.equal(t_.ready({ since: at("2026-12-27T01:05:00"), where: [] }, today, today), "espera desde ayer a la 1:05 · vence hoy");
  assert.equal(t_.ready({ since: at("2026-12-20T09:00:00"), where: [] }, "2026-12-27", today), "espera desde el 20 dic · venció el 27 dic");
  assert.equal(t_.day("2025-12-28", today), "28 de diciembre de 2025");
  assert.equal(t_.day("2026-01-07", today), "7 de enero");
  assert.match(t_.renew("2027-01-05", today), /5 de enero de 2027/);
  const old = { since: at("2025-12-31T09:00:00"), where: [] };
  assert.equal(t_.ready(old, "2024-12-27", today), "espera desde el 31 dic 2025 · venció el 27 dic 2024");
  assert.equal(t_.readyShort(old, "2026-01-01"), "Te espera desde el 31 de diciembre de 2025");
  const long = t_.ready({ since: at("2026-12-28T13:05:00"), where }, "2027-01-07", today, 120);
  assert.ok(long.length <= 120 && long.includes(", y más · espera desde las 13:05 · vence el 7 ene 2027"), long);
});

test("Plane refuses a part: what is there is said, and nothing is asked for again by itself", async (t) => {
  const world = await studio(t);
  world.plane.fault = ({ method }) => (method === "POST" ? 400 : null);
  assert.deepEqual([await post(world, piece(1)), (await world.list(olga)).unfinished], [[409, "refused"], []], "of the first one nothing is left to go on with");
  world.plane.fault = ({ method, text }) => (method === "POST" && text.includes("Montaje ·") ? 400 : null);
  assert.deepEqual([await post(world, piece(1, { title: "Cambiado" })), (await world.list(olga)).unfinished.map(({ made, of }) => [made, of])], [[409, "half_refused"], [[2, 3]]]);
  assert.deepEqual([await post(world, { id: uuid(60, 1), leave: true }), (await world.list(olga)).unfinished, inPlane(world).length], [{ done: true, left: true }, [], 2], "and it can be left as it is");
  world.plane.fault = ({ method }) => (method === "POST" ? 429 : null);
  assert.deepEqual(await post(world, piece(2)), [503, "too_many"]);
  world.plane.fault = ({ method, text }) => (method === "POST" && text.includes("Montaje ·") ? 429 : null);
  const slow = await post(world, piece(3));
  assert.deepEqual([slow.done, slow.made, slow.wait], [false, 2, 20], "Plane asks to wait");
});

test("a step without anybody can be created, and it is said if Plane gives it to somebody", async (t) => {
  const world = await studio(t), steps = [{ name: "Diseño", people: [] }, { name: "Montaje", people: [hugoThere] }];
  assert.deepEqual([(await post(world, piece(1, { steps }))).given, inPlane(world)[1].assignees], [[], []]);
  world.plane.projects[mill].normally = hugoThere;
  assert.deepEqual([(await post(world, piece(2, { steps }))).given, inPlane(world)[4].assignees], [["Diseño"], [hugoThere]]);
});

/** A piece in the mill with everything that must not go with it. */
const original = (more = {}) => [task(1, { name: "Paseo", assignees: [olgaThere], target_date: "2026-12-30", start_date: "2026-12-20", state: "Hecha", labels: ["Vídeo", "Sale en: web", "Formato: vertical", "Estado: publicado"], priority: "high",
  description_html: `<p>Con el <strong>coche azul</strong>.</p><image-component src="abc"></image-component><ul><li data-checked="true"><p>Hecho</p></li></ul>`, ...more }),
  task(2, { name: "Diseño · Paseo", parent: uuid(7, 1), assignees: [hugoThere], state: "Hecha", target_date: "2026-12-28" }), task(3, { name: "Montaje · Nombre de antes", parent: uuid(7, 1), assignees: [olgaThere, hugoThere] }), task(4, { name: "De otra", parent: uuid(7, 9), assignees: [olgaThere] })];
const FROM = `${mill}.${uuid(7, 1)}`, look = async (world, client = "cl_b", { item = FROM, person = olga } = {}) => { const { status, body } = await world.ask(`/api/tareas/v1/copiar?item=${item}${client ? "&client=" + client : ""}`, { person }); return status === 200 ? body : [status, body.error.code]; };
const copied = (said, n = 1, more = {}) => ({ id: uuid(61, n), client: said.client, from: FROM, title: said.title, labels: said.choices.flatMap(({ options }) => options).filter(({ on }) => on).map(({ id }) => id), steps: said.steps.map(({ name, people: who }) => ({ name, people: who })), ...more });

test("a piece is copied to another client: its steps start again with their people, and nothing says where it comes from", async (t) => {
  const world = await studio(t, { projects: { [mill]: { ...project(original()), labels: LABELS(41) }, [bakery]: { ...project([]), labels: LABELS(42) } } });
  assert.equal((await world.ask("/api/tareas/v1/tarea?item=" + FROM)).body.copies, true);
  assert.deepEqual(await look(world, null), { clients: ["cl_b"] }, "not to its own");
  const said = await look(world);
  assert.deepEqual([said.title, said.left, said.steps, said.choices[0].options.map(({ name, on }) => [name, on])], ["Paseo", ["Estado: publicado"], [{ name: "Diseño", people: [hugoThere], away: [] }, { name: "Montaje", people: [olgaThere, hugoThere], away: [] }], [["escaparate", false], ["web", true]]]);
  const made = await post(world, copied(said));
  assert.equal(made.done, true);
  const [first, ...steps] = inPlane(world, bakery), id = made.item.split(".")[1];
  assert.deepEqual(first, { name: "Paseo", assignees: [olgaThere], day: null, labels: ["Sale en: web", "Vídeo", "Formato: vertical"], parent: null, by: olgaThere, text: '<p>Con el <strong>coche azul</strong>.</p><ul><li data-checked="false"><p>Hecho</p></li></ul>' });
  assert.deepEqual(steps.map(({ name, assignees, day, parent }) => [name, assignees, day, parent]), [["Diseño · Paseo", [hugoThere], null, id], ["Montaje · Paseo", [olgaThere, hugoThere], null, id]]);
  assert.ok(world.plane.projects[bakery].tasks.every(({ state, start_date, priority }) => state === "Pendiente" && start_date === undefined && priority === "none"));
  const raw = JSON.stringify(world.plane.projects[bakery]);
  assert.ok([mill, uuid(7, 1), "cl_a"].every((one) => !raw.includes(one)), "whoever sees the copy does not learn of the original");
  assert.equal(inPlane(world).length, 4, "and the original stays as it was");
});

test("whoever may not create in the other client cannot copy there, and does not learn that it exists", async (t) => {
  const world = await studio(t, { makes: { [olga]: ["cl_a"], [hugo]: ["cl_b"] }, projects: { [mill]: { ...project(original()), labels: LABELS(41) }, [bakery]: { ...project([]), labels: LABELS(42) } } }), body = copied({ client: "cl_b", title: "Paseo", choices: [], steps: [] });
  assert.equal((await world.ask("/api/tareas/v1/tarea?item=" + FROM)).body.copies, false);
  assert.deepEqual([await look(world, null), await look(world), await look(world, "cl_nothing"), await post(world, body)], [{ clients: [] }, [404, "not_found"], [404, "not_found"], [404, "not_found"]]);
  // Hugo may create there, but the piece is of Olga; and the client of the original may be one that he does not see.
  assert.deepEqual([await look(world, "cl_b", { person: hugo }), await post(world, body, hugo)], [[404, "not_found"], [404, "not_found"]]);
  world.plane.projects[mill].tasks[0].assignees.push(hugoThere); world.can[hugo] = ["cl_b"];
  assert.deepEqual([await look(world, "cl_b", { person: hugo }), await post(world, body, hugo)], [[404, "not_found"], [404, "not_found"]]);
  world.can[hugo] = ["cl_a", "cl_b"];
  assert.equal((await post(world, body, hugo)).done, true, "with both, he copies it, and it is his");
  assert.deepEqual([inPlane(world, bakery).map(({ assignees, by }) => [assignees, by]), posts(world)], [[[[hugoThere], hugoThere]], 1]);
});

test("what a copy cannot take is said before anything leaves, and what is missing of a project is not left out in silence", async (t) => {
  const long = `<p>${"ñ".repeat(9000)}</p>`, world = await studio(t, { projects: { [mill]: { ...project(original({ description_html: long })), labels: LABELS(41) }, [bakery]: { members: { [olgaThere]: 15 }, tasks: [], labels: {} } } });
  const said = await look(world);
  assert.deepEqual([said.steps.map(({ people: who, away }) => [who, away]), said.choices, said.left.length], [[[[], ["Hugo"]], [[olgaThere], ["Hugo"]]], [], 4], "who is not there is said by their name");
  assert.deepEqual([await post(world, copied(said)), posts(world)], [[409, "text_too_long"], 0]);
  assert.deepEqual(await look(world, "cl_b", { item: `${mill}.${uuid(7, 4)}` }), [409, "is_a_step"]);
  world.plane.fault = ({ path, project: one }) => (one === mill && path.endsWith("/work-items/") ? 500 : null);
  world.clock += 20_000;
  assert.deepEqual(await look(world), [503, "unavailable"]);
});

test("the text of a copy has no image and no address of this Plane, and mentions only who is there", () => {
  const more = { outside: "https://plane.example.test/demo", people: new Map([["here", {}]]) }, of = (html) => textFor(html, more);
  assert.equal(of('<p>Ver <a target="_blank" href="https://plane.example.test/demo/browse/MOL-1/">la otra</a> y <a href="https://example.test/a">esta</a></p>'), '<p>Ver la otra y <a href="https://example.test/a">esta</a></p>');
  assert.equal(of("<p>https://plane.example.test/demo/browse/MOL-1/ y ya</p>"), "<p>… y ya</p>");
  assert.equal(of('<p><mention-component entity_identifier="here" entity_name="user_mention"></mention-component><mention-component entity_identifier="gone"></mention-component></p>'), '<p><mention-component entity_identifier="here" entity_name="user_mention"></mention-component></p>');
  assert.deepEqual([of('<p>a<img src="x"></p>'), of('<input type="checkbox" checked="">'), of(null), of("")], ["<p>a</p>", '<input type="checkbox">', "<p></p>", "<p></p>"]);
});

test("what is read before a yes says all that would be created, and with something that it does not know how to say there is nothing to read", () => {
  const of = (html) => told(textFor(html, { outside: "https://plane.example.test/demo", people: new Map([["here", {}]]) }), () => "Lucía <b>");
  assert.equal(of('<p><a href="https://example.test/a?b=1&amp;c=2">aquí</a></p><p><mention-component entity_identifier="here" entity_name="user_mention"></mention-component></p>'), "aquí (https://example.test/a?b=1&c=2)\n@Lucía <b>");
  assert.equal(of('<ol start="3"><li>a</li></ol><ul data-type="taskList"><li data-type="taskItem" data-checked="true"><input type="checkbox" checked>b</li></ul>'), "• a\n\n• ☐ b");
  for (const html of ['<p title="x">a</p>', '<a href="https://example.test/a" class="x">a</a>', '<mention-component entity_identifier="x" entity_name="issue_mention"></mention-component>', '<img src="x">']) assert.throws(() => told(html, () => "x"), /would not be read/, html);
  // The emojis are as they are drawn; what hides beside them is not.
  assert.equal(textFor("<p>❤️ 1️⃣ 👍🏽 a\ufe0f\u{e0101}b\u200bc\u2800</p>", { outside: "https://plane.example.test/demo", people: new Map() }), "<p>❤️ 1️⃣ 👍🏽 abc</p>");
  // Many spaces are drawn as one, so their number would be read by nobody. In what is drawn as it is written, they stay.
  assert.equal(textFor("<p>1\ufe0f❤️\ufe0f a \u2003\u2009 b&nbsp;€</p><pre>a   b</pre>", { outside: "https://plane.example.test/demo", people: new Map() }), "<p>1❤️ a b&nbsp;€</p><pre>a   b</pre>");
});

/** Who may also hand over in the client where it is created. */
const giving = (t, more = {}) => studio(t, { hands: { [olga]: ["cl_a", "cl_b"] }, ...more }), left = (world) => world.written.prepare("SELECT people FROM parts ORDER BY rowid").all().map(({ people: one }) => one);

test("whoever may also hand over sets the people of the steps afterwards, so that Plane tells them, and nobody else does", async (t) => {
  const world = await giving(t);
  const during = [];
  world.plane.before = ({ method, text }) => { if (method === "PATCH") during.push([inPlane(world).length, JSON.parse(text).assignees]); };
  const said = await post(world, piece(1));
  assert.deepEqual([said.done, said.kept, inPlane(world).map(({ assignees }) => assignees)], [true, [], [[olgaThere], [hugoThere], [olgaThere]]]);
  assert.deepEqual(during, [[3, [hugoThere]]], "when everything is there, and nothing is set of what is hers");
  assert.deepEqual(world.plane.asked.filter(({ method }) => method === "POST").map(({ text }) => JSON.parse(text).assignees), [[olgaThere], [], [olgaThere]], "Plane would tell Hugo that she leaves it");
  // She may in one client and not in the other: there they go in the first request.
  world.hands = { [olga]: ["cl_a"] };
  assert.equal((await post(world, piece(2, { client: "cl_b", labels: [] }))).done, true);
  assert.deepEqual([during.length, inPlane(world, bakery).map(({ assignees }) => assignees)], [1, [[olgaThere], [hugoThere], [olgaThere]]]);
  assert.equal((await post(world, piece(3, { client: "cl_b", labels: [], steps: [{ name: "Diseño", people: [olgaThere] }, { name: "Montaje", people: [] }] }), hugo)).done, true, "and so does Hugo");
  assert.equal(during.length, 1);
});

test("one that is cut before its people are set goes on from there, and undoes nothing that somebody did meanwhile", async (t) => {
  const world = await giving(t), steps = [{ name: "Diseño", people: [hugoThere] }, { name: "Montaje", people: [hugoThere, olgaThere] }];
  world.plane.fault = ({ method }) => (method === "PATCH" ? 500 : null);
  const half = await post(world, piece(1, { steps }));
  assert.deepEqual([half.done, half.made, half.of, half.wait, inPlane(world).map(({ assignees }) => assignees)], [false, 3, 3, 3, [[olgaThere], [], []]]);
  assert.deepEqual((await world.list(olga)).unfinished.map(({ made, of }) => [made, of]), [[3, 3]]);
  world.plane.fault = () => null;
  // Somebody gave the first one to another person in Plane.
  world.plane.projects[mill].tasks[1].assignees = [olgaThere];
  assert.deepEqual((({ done, kept }) => [done, kept])(await post(world, { id: uuid(60, 1) })), [true, ["Diseño"]]);
  assert.deepEqual([inPlane(world).map(({ assignees }) => assignees), posts(world), (await world.list(olga)).unfinished], [[[olgaThere], [olgaThere], [hugoThere, olgaThere]], 3, []]);
  // Plane saves it and nobody hears it: it is looked at, and not sent again.
  world.plane.fault = ({ method }) => (method === "PATCH" ? "lost" : null);
  const quick = await giving(t, { parts: { last: 6000, change: 600, after: 1500 } });
  quick.plane.fault = ({ method }) => (method === "PATCH" ? "lost" : null);
  assert.equal((await post(quick, piece(2))).done, false);
  assert.deepEqual([(await post(quick, { id: uuid(60, 2) })).done, quick.sent().length, inPlane(quick)[1].assignees], [true, 1, [hugoThere]]);
  quick.plane.fault = ({ method }) => (method === "PATCH" ? 429 : null);
  assert.deepEqual([(await post(quick, piece(3))).wait, left(quick).slice(3)], [20, [null, "sent", null]]);
});

test("a permission to hand over that is taken away in between leaves the step without anybody, and says so", async (t) => {
  const world = await giving(t);
  world.accounts[olga].may = ({ method }) => method !== "PATCH";
  const said = await post(world, piece(1));
  assert.deepEqual([said.done, said.kept, inPlane(world)[1].assignees, world.sent().length], [true, ["Diseño"], [], 0]);
  assert.deepEqual((await post(world, piece(1))).kept, ["Diseño"], "also if the first answer was lost");
  world.accounts[olga].may = undefined;
  world.plane.fault = ({ method }) => (method === "PATCH" ? 400 : null);
  assert.deepEqual((await post(world, piece(2))).kept, ["Diseño"], "somebody who is no longer in the project");
  // If it is not known whether they may, nothing is created.
  world.portalDown = "clientes";
  assert.equal((await post(world, piece(3)))[0], 503);
});

const both = (more) => ({ projects: { [mill]: { ...project(original()), labels: LABELS(41) }, [bakery]: { ...project([]), labels: LABELS(42) }, [choir]: { ...project([]), labels: LABELS(43) } }, linked: { cl_a: mill, cl_b: bakery, cl_c: choir }, can: { [olga]: ["cl_a", "cl_b", "cl_c"], [hugo]: ["cl_b"] }, makes: { [olga]: ["cl_a", "cl_b", "cl_c"] }, ...more });
const origin = async (world, item, person = olga) => { const { status, body } = await world.ask("/api/tareas/v1/tarea?item=" + item, { person }); return status === 200 ? body.origin : status; };
const partOf = (world, where, n) => `${where}.${world.plane.projects[where].tasks[n].id}`;

test("the page of a copy and of its steps leads to the first one, and only for whoever may read it now", async (t) => {
  const world = await studio(t, both()), made = await post(world, copied(await look(world))), there = { title: "Paseo", client: "cl_a", url: `https://plane.example.test/demo/browse/${shortName(mill)}-1/` };
  assert.deepEqual([await origin(world, made.item), await origin(world, partOf(world, bakery, 2)), await origin(world, FROM)], [there, there, null], "the copy, a step of hers, and the original");
  // A copy of the copy leads to the first one.
  const second = await post(world, copied(await look(world, "cl_c", { item: made.item }), 2, { from: made.item }));
  assert.deepEqual([second.done, await origin(world, second.item)], [true, there]);
  // Hugo has a step of the copy and may not read the client of the original: it looks like any other task.
  const his = partOf(world, bakery, 1), before = world.plane.asked.length;
  assert.equal(await origin(world, his, hugo), null);
  assert.ok(!world.plane.asked.slice(before).some((one) => one.project === mill), "and Plane is not even asked");
  world.can[hugo] = ["cl_a", "cl_b"];
  assert.deepEqual(await origin(world, his, hugo), there, "it does not matter whose it is");
  // He may in OikSys and not in Plane; and she may no longer in OikSys.
  world.plane.projects[mill].members = { [olgaThere]: 15 };
  assert.equal(await origin(world, his, hugo), null);
  world.can[olga] = ["cl_b", "cl_c"];
  assert.equal(await origin(world, made.item), null);
  world.can[olga] = ["cl_a", "cl_b", "cl_c"];
  world.plane.fault = ({ project: one }) => (one === mill ? 500 : null);
  assert.equal(await origin(world, made.item), null, "without knowing, it is not said, and the task is still opened");
  const raw = JSON.stringify([world.plane.projects[bakery], world.plane.projects[choir]]);
  assert.ok([mill, uuid(7, 1), "cl_a"].every((one) => !raw.includes(one)), "in Plane nothing says it");
});

const rows = (world) => world.written.prepare("SELECT client, part, step, kind, origin FROM pieces ORDER BY rowid").all().map((one) => Object.values(one));

test("which one it comes from, of which kind it is and which step is each outlast finishing, two years and an update", async (t) => {
  const world = await studio(t, both({ finishes: { [olga]: ["cl_b"] } })), made = await post(world, copied(await look(world)));
  await post(world, piece(5, { kind: "image", steps: [{ name: "Diseño", people: [hugoThere] }] }));
  const kept = [["cl_b", 0, null, "video", FROM], ["cl_b", 1, "Diseño", "video", FROM], ["cl_b", 2, "Montaje", "video", FROM], ["cl_a", 0, null, "image", null], ["cl_a", 1, "Diseño", "image", null]];
  assert.deepEqual(rows(world), kept, "the copy is of the only kind whose labels the original has");
  const [project_, id] = made.item.split("."), { revision } = (await world.ask("/api/tareas/v1/tarea?item=" + made.item)).body;
  assert.equal((await world.ask("/api/tareas/v1/inicio", { method: "POST", body: { id: made.item, revision, done: true } })).status, 200);
  assert.equal((await origin(world, made.item)).title, "Paseo");
  world.clock += 800 * 86400_000;
  world.record.forget();
  assert.deepEqual([world.written.prepare("SELECT count(*) AS n FROM creations").get().n, rows(world), world.record.origin(project_, id)], [0, kept, FROM]);
  assert.deepEqual(rows({ written: (openRecord(world.written, { retention: 730 }), world.written) }), kept, "opened again");
  assert.ok(!JSON.stringify(world.written.prepare("SELECT * FROM pieces").all()).match(new RegExp([olga, hugo, olgaThere, hugoThere].join("|"))), "it says nothing of anybody");
});

test("what was created with 1.3.0 is taken by the record of now", () => {
  const db = new DatabaseSync(":memory:");
  db.exec(`CREATE TABLE creations (person TEXT NOT NULL, id TEXT NOT NULL, at INTEGER NOT NULL, client TEXT NOT NULL, project TEXT NOT NULL, source TEXT, digest TEXT NOT NULL, asked TEXT, over INTEGER, PRIMARY KEY (person, id));
    CREATE TABLE parts (person TEXT NOT NULL, id TEXT NOT NULL, part INTEGER NOT NULL, sent INTEGER, task TEXT, result TEXT CHECK (result IN ('sent', 'done', 'refused', 'unknown')), PRIMARY KEY (person, id, part));
    INSERT INTO creations VALUES ('p', '1', 1, 'cl_b', 'B', 'A.first', '', NULL, 2), ('q', '2', 2, 'cl_c', 'C', 'B.b0', '', NULL, 3), ('p', '3', 3, 'cl_a', 'A', NULL, '', '{"kind":"video","title":"Otra","steps":[{"name":"Diseño"},{"name":"Montaje"}]}', NULL);
    INSERT INTO parts VALUES ('p', '1', 0, 1, 'b0', 'done'), ('p', '1', 1, 1, 'b1', 'done'), ('q', '2', 0, 1, 'c0', 'done'), ('p', '3', 0, 1, 'a0', 'done'), ('p', '3', 1, 1, 'a1', 'done'), ('p', '3', 2, NULL, NULL, NULL);`);
  const record = openRecord(db, { retention: 730, now: () => 5 });
  assert.deepEqual([record.origin("B", "b1"), record.origin("C", "c0"), record.origin("A", "a0"), record.kindOf("A", "a0")], ["A.first", "A.first", null, "video"]);
  assert.deepEqual([record.unfinished("p").map(({ tasks }) => tasks), rows({ written: db }).slice(-2)], [[["a0", "a1", null]], [["cl_a", 0, null, "video", null], ["cl_a", 1, "Diseño", "video", null]]]);
  record.made({ person: "p", id: "3", part: 2, task: "a2" });
  assert.deepEqual(rows({ written: db }).at(-1), ["cl_a", 2, "Montaje", "video", null], "and one that was half way goes on");
});

test("no form of an address, an identifier or something embedded of the first client is left in the text of a copy", () => {
  const O = "https://plane.example.test/demo", P = mill, I = uuid(7, 1), url = `${O}/projects/${P}/issues/${I}`, path = `/demo/projects/${P}/issues/${I}`, more = { outside: O, people: new Map([["here", {}]]) }, of = (html) => textFor(html, more);
  // The first ones are what Plane 1.5.1 keeps of a link, a file and a callout, looked at in its own `validate_html_content`. It takes an embedded task away, and it is here in case another version does not.
  const forms = [`<p><a target="_blank" class="x" href="${url}" rel="noopener noreferrer">x</a></p>`, `<a href="${path}">x</a>`, `<a href="//plane.example.test${path}">x</a>`, `<div data-type="attachment-component" data-name="Contrato.pdf"></div>`, `<div data-block-type="callout-component" data-emoji-url="${url}"><p>x</p></div>`,
    `<issue-embed-component entity_identifier="${I}" project_identifier="${P}"></issue-embed-component>`, `<attachment-component src="${I}" data-file-name="Contrato.pdf"></attachment-component>`, `<image-component src="${I}" />`, `<mention-component entity_identifier="${I}" entity_name="issue_mention"></mention-component>`,
    ...[url.replace("https", "http"), url.toUpperCase(), url.replace(".test/", ".test:443/"), url.replace(".test/", ".test./"), url.replace("/demo/", "/%64emo/"), url.replace("plane.", "%70lane."), `https://plane.example.test/api/assets/v2/workspaces/demo/projects/${P}/`, `https://other.example.test/?u=${encodeURIComponent(url)}`, `https://plane.example.test@other.example.test/${P}`].flatMap((one) => [`<a href='${one}'>x</a>`, `<a\nhref = ${one}>x</a>`]),
    `<p>${url}</p>`, `<p>plane.example.test${path}</p>`, `<p>demo/projects/${P}</p>`, `<p>${O}<br>/projects/${P}</p>`, `<p>${url.replace("example", "exa\u200bmple")}</p>`, `<p>${url.replaceAll("/", "&#x2F;")}</p>`, `<p>${P.replaceAll("-", "")}</p>`, `<p title="${url}" data-url="${path}">x</p>`, `<im<img x>g src="${path}">`, `<a title=">" href="${path}">x</a>`, `<a href="${path}"><a href="${path}">x</a></a>`, `<!-- ${url} --><p>x</p>`, `<script>${url}</script>`, `<a href="${path}`];
  for (const html of forms) assert.doesNotMatch(of("<p>a</p>" + html).replaceAll("-", ""), new RegExp([P, I].map((one) => one.replaceAll("-", "")).join("|") + "|plane\\.example|Contrato|MOL-", "i"), html);
  // What is written by whoever knows, stays.
  const same = '<h2>Uno</h2><p>Con <strong>negrita</strong>, <em>cursiva</em> &amp; 3 &lt; 4&nbsp;€</p><ol start="3"><li><p>a</p></li></ol><ul data-type="taskList"><li data-type="taskItem" data-checked="false"><p>b</p></li></ul><table><tbody><tr><td><p>c</p></td></tr></tbody></table><hr><p>d<br>e</p>';
  assert.equal(of(same), same);
  assert.equal(of('<p class="x" style="color:red" onclick="y()">a</p><td colspan="2">b</td>'), "<p>a</p><td>b</td>");
  assert.equal(of(`<p>(${url}), y <a href="https://files.example.test/${uuid(9, 9)}?a=1&amp;b=2">esto</a> https://files.example.test/${uuid(9, 9)}</p>`), `<p>(…), y <a href="https://files.example.test/${uuid(9, 9)}?a=1&amp;b=2">esto</a> https://files.example.test/${uuid(9, 9)}</p>`, "an address of another place stays");
  assert.equal(of("<p>a<strong>b"), "<p>a<strong>b</strong></p>");
  assert.deepEqual(['<a href="javascript:x()">a</a>', '<a href="mailto:a@example.test">a</a>', "1 < 2 <3", "<b><i>x</b>y</i>"].map(of), ["a", "a", "1 &lt; 2 &lt;3", "<b><i>x</i></b>y"]);
});

test("a long text made on purpose does not hold everybody back", () => {
  const more = { outside: "https://plane.example.test/demo", people: new Map() };
  for (const one of ["<input ", '<input value="  ', "<a ", '<a href="x">', "<img ", "<!--", "<script>", "&#x", "%2", "<", "plane.example.test/", "<p>Una frase.</p>"]) {
    // The time of this process, not of the clock: other work of the machine is not counted. It takes one second at most. A pattern that looks again
    // from every beginning takes from 6 to 95.
    const began = process.cpuUsage();
    told(textFor(one.repeat(256 * 1024 / one.length), more), String);
    const { user, system } = process.cpuUsage(began), spent = Math.round((user + system) / 1000);
    assert.ok(spent < 5000, `${one}: 256 KB in ${spent} ms`);
  }
});

test("the name of a step and the title of a copy say no address either", async (t) => {
  const world = await studio(t, both()), address = `https://plane.example.test/demo/projects/${mill}`;
  Object.assign(world.plane.projects[mill].tasks[0], { name: `Paseo ${address}` }); world.plane.projects[mill].tasks[1].name = `Diseño de ${address} · Paseo ${address}`;
  const said = await look(world);
  assert.deepEqual([said.title, said.steps[0].name], ["Paseo …", "Diseño de …"]);
  // Nor when whoever asks is not the page.
  assert.equal((await post(world, copied(said, 1, { title: `Paseo ${address}`, steps: [{ name: `Diseño ${address}`, people: [] }] }))).done, true);
  assert.deepEqual(inPlane(world, bakery).map(({ name }) => name), ["Paseo …", "Diseño … · Paseo …"]);
});

test("a permission to read that is taken away half way stops what is missing, and the people too", async (t) => {
  const world = await giving(t);
  world.plane.after = ({ method }) => { if (method === "POST") world.can[olga] = ["cl_b"]; };
  assert.deepEqual([await post(world, piece(1)), inPlane(world).length], [[403, "forbidden"], 1]);
  world.can[olga] = ["cl_a", "cl_b"]; world.plane.after = ({ method, text }) => { if (method === "POST" && text.includes("Montaje ·")) world.can[olga] = ["cl_b"]; };
  assert.deepEqual([await post(world, { id: uuid(60, 1) }), inPlane(world).length, world.sent().length], [[403, "forbidden"], 3, 0]);
  world.can[olga] = ["cl_a", "cl_b"]; world.plane.after = () => {};
  assert.deepEqual([(await post(world, { id: uuid(60, 1) })).done, inPlane(world)[1].assignees], [true, [hugoThere]]);
});

test("what somebody does in Plane while a piece is created is not undone, and one whose person left ends", async (t) => {
  const world = await giving(t);
  world.plane.after = ({ method, text }) => { if (method === "POST" && text.includes("Montaje ·")) world.plane.projects[mill].tasks.at(-2).assignees = [olgaThere]; };
  assert.deepEqual([(await post(world, piece(1))).kept, inPlane(world)[1].assignees], [["Diseño"], [olgaThere]]);
  // Plane gives it by default to somebody: that is nobody's decision, and the one who was chosen has it.
  world.plane.after = () => {}; world.plane.projects[mill].normally = olgaThere;
  assert.deepEqual([(await post(world, piece(2))).kept, inPlane(world).at(-2).assignees], [[], [hugoThere]]);
  // Without the permission to hand over, the step of somebody who is no longer there is created without them.
  world.hands = {}; delete world.plane.projects[mill].normally;
  world.plane.after = ({ method }) => { if (method === "POST") world.plane.projects[mill].left = [hugoThere]; };
  const said = await post(world, piece(3));
  assert.deepEqual([said.done, said.made, said.kept, inPlane(world).slice(-2).map(({ assignees }) => assignees)], [true, 3, ["Diseño"], [[], [olgaThere]]]);
});

test("of one that was left half way it is said how many parts there are", async (t) => {
  const world = await studio(t);
  world.plane.fault = ({ method, text }) => (method === "POST" && text.includes("Diseño ·") ? 400 : null);
  await post(world, piece(1));
  await post(world, { id: uuid(60, 1), leave: true });
  assert.deepEqual((({ done, made, of }) => [done, made, of])(await post(world, { id: uuid(60, 1) })), [true, 1, 3]);
});

test("the only price of a text is found as it is written, and a number alone keeps its euros", () => {
  for (const [text, ...prices] of [["Desde 39 € el metro, o 39\u00a0€", "39 €"], ["1.250,50 € y €45", "1.250,50 €", "€45"], ["12 euros", "12 euros"], ["CP 28001, 20 europeos, 3 km", ], ["3\n200 €", "200 €"], ["1.2.3 €", ]]) assert.deepEqual(pricesIn([text]), prices, text);
  assert.deepEqual([priceLike("1.250 €", "1.300"), priceLike("€39", " 45,50 "), priceLike("39 €", "45 euros"), priceLike("39 €", "gratis")], ["1.300 €", "€45,50", "45 euros", "gratis"]);
  const start = performance.now();
  pricesIn(["9 ".repeat(200_000), "1".repeat(400_000)]);
  assert.ok(performance.now() - start < 2000, "a long text takes as long as it is long");
});
