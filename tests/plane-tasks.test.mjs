// Tareas (docs/contracts/oiksys-plane-tasks-v1.md): seeing, finishing and handing over. The real server of the application, with a portal, a way out
// and a Plane that are invented.
import assert from "node:assert/strict";
import { generateKeyPairSync, randomUUID, sign } from "node:crypto";
import { createServer } from "node:http";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { planeTasks } from "../deploy/plane-tasks/server/application.mjs";
import { planeReader } from "../deploy/plane-tasks/server/plane.mjs";
import { openRecord } from "../deploy/plane-tasks/server/record.mjs";
import { applicationRows, listsOf } from "../public/_frame/v1/home-model.js";
import { inventedPlane, largeProject, listening, standInWayOut, stateId, task, uuid } from "../test-support/invented-plane.mjs";

const [olga, hugo] = [uuid(1, 1), uuid(1, 2)], [olgaThere, hugoThere] = [uuid(2, 1), uuid(2, 2)], [mill, bakery, choir] = [uuid(3, 1), uuid(3, 2), uuid(3, 3)];
const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 }), jwk = { ...publicKey.export({ format: "jwk" }), kid: "test" };
const NOW = Date.parse("2026-12-28T12:00:00Z"), ORIGIN = "https://portal.example.test", YEAR = "2027-12-20T00:00:00Z";
const people = [{ id: olgaThere, name: "Olga", email: "olga@example.test", key: "key-olga" }, { id: hugoThere, name: "Hugo", email: "hugo@example.test", key: "key-hugo" }];

function passFor(person, more = {}) {
  const at = Math.floor(NOW / 1000), claims = { sub: person, aud: "plane-tasks", iss: ORIGIN, iat: at, nbf: at, exp: at + 15, member_type: "team", authorization_version: "v1", jti: randomUUID(), ...more };
  const text = [{ alg: "RS256", kid: "test", typ: "oiksys.identity.v1+jwt" }, claims].map((value) => Buffer.from(JSON.stringify(value)).toString("base64url")).join(".");
  return text + "." + sign("RSA-SHA256", Buffer.from(text), privateKey).toString("base64url");
}
/** Everything together. `can`, which clients each person may read, `finishes`, on which they may finish, and `hands`, on which they may hand over; `linked`, the project of each client; `clock`, which moves the time of the application. */
async function company(t, { projects, can = { [olga]: ["cl_a"] }, linked = { cl_a: mill, cl_b: bakery }, accounts = {}, granted = "*", perMinute, reader, finishes = {}, hands = {}, times } = {}) {
  const world = { can, finishes, hands, linked, granted, clock: NOW, portalDown: null, portalAsked: [] };
  world.plane = await inventedPlane(t, { people, projects, perMinute, now: () => world.clock });
  world.accounts = { [olga]: { account: olgaThere, state: "connected", until: YEAR, key: "key-olga" }, [hugo]: { account: hugoThere, state: "connected", until: YEAR, key: "key-hugo" }, ...accounts };
  world.written = new DatabaseSync(":memory:");
  world.record = openRecord(world.written, { retention: 730, now: () => world.clock });
  world.lines = () => world.written.prepare("SELECT person, action, client, project, task, receiver, result FROM changes ORDER BY n").all().map((one) => Object.values(one));
  const portal = await listening(t, createServer((req, res) => {
    const url = new URL(req.url, "http://portal"), person = url.searchParams.get("persona") ?? "", say = (body) => res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(body));
    world.portalAsked.push(req.url);
    if (world.portalDown && url.pathname.includes(world.portalDown)) return res.writeHead(503).end();
    if (world.ended && url.pathname.includes(world.ended)) return res.writeHead(401).end();
    if (url.pathname === "/identity/v1/me") { const { sub } = JSON.parse(Buffer.from(req.headers["x-oiksys-identity"].split(".")[1], "base64url")); return say({ user: { id: sub, member_type: "team" }, authorization_version: "v1" }); }
    if (url.pathname.startsWith("/permisos/v1/personas/")) return say({ permisos: world.granted ? { "plane-tasks": { leer: world.granted } } : {} });
    const action = url.searchParams.get("accion");
    assert.deepEqual([url.pathname, url.searchParams.get("app"), url.searchParams.get("con"), req.headers.authorization], ["/permisos/v1/clientes", "plane-tasks", "proyectos", "Bearer service"]);
    if (action === "terminar" && world.finishDown) return res.writeHead(503).end();
    const more = { terminar: world.finishes, pasar: world.hands }[action], open = (world.can[person] ?? []).filter((id) => !more || more[person]?.includes(id));
    return say({ clientes: open, proyectos: Object.fromEntries(open.filter((id) => world.linked[id]).map((id) => [id, world.linked[id]])) });
  }));
  const own = await listening(t, createServer(planeTasks({ app: "plane-tasks", issuer: ORIGIN, jwk, authorization: "Bearer service", outside: "https://plane.example.test/demo", base: portal + "/", wayOut: await standInWayOut(t, world.plane, world.accounts) + "/", now: () => world.clock, record: world.record, ...(times ? { times } : {}), ...(reader ? { reader: planeReader({ now: () => world.clock, ...reader }) } : {}) })));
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
  assert.deepEqual(first, { id: `${mill}.${uuid(7, 1)}`, title: "Presupuesto", due: "2026-12-30", state: "En curso", priority: "high", open: true, shared: false, revision: "2026-12-28T10:00:00.000000Z", client: "cl_a", url: `https://plane.example.test/demo/projects/${mill}/issues/${uuid(7, 1)}` });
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
  assert.deepEqual((await rows(world)).today, ["Renueva tu conexión con Plane antes del 5 de enero", "Para hoy"]);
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
  world.plane.before = () => new Promise((go) => setTimeout(go, 20));
  for (const [n, [, id]] of many.entries()) world.plane.projects[id] = project([task(1000 + n, { assignees: [olgaThere] })]);
  assert.equal((await world.list(olga)).items.length, 20);
  assert.equal(world.plane.most, 6);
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

test("one task is opened as it is in Plane at that moment, and only if it is of this person", async (t) => {
  const world = await company(t, { projects: { [mill]: project([task(1, { name: "Mía", assignees: [olgaThere] }), task(2, { assignees: [hugoThere] })]), [choir]: project([task(3, { assignees: [olgaThere] })]) } }), open = (item) => world.ask("/api/tareas/v1/tarea?item=" + item), mine = `${mill}.${uuid(7, 1)}`;
  await world.list(olga);
  world.plane.projects[mill].tasks[0].state = "Hecha";
  const { status, body } = await open(mine);
  assert.deepEqual([status, body.title, body.state, body.open, body.client, body.today, body.url], [200, "Mía", "Hecha", false, "cl_a", "2026-12-28", `https://plane.example.test/demo/projects/${mill}/issues/${uuid(7, 1)}`]);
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
  assert.deepEqual([await offered(olga), await offered(hugo)], [{ Presupuesto: "Terminar", "De los dos": "Terminar", "Tarea 20": undefined }, { "Renueva tu conexión con Plane antes del 5 de enero": undefined, "Tarea 3": "Terminar", "De los dos": "Terminar" }]);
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

test("the agent can never use a task pass for details, a page or a change", async t => {
  const world = await company(t, { projects: { [mill]: project([]) } });
  const pass = { canal: "agent", connection_id: randomUUID(), operation: "plane-tasks.mine@1" };
  for (const path of ["/tareas/", "/api/tareas/v1/lista", "/api/tareas/v1/tarea", "/api/tareas/v1/personas", "/api/tareas/v1/inicio?x"])
    assert.equal((await world.ask(path, { pass })).status, 403);
  for (const path of ["/api/tareas/v1/inicio", "/api/tareas/v1/pasar"])
    assert.equal((await world.ask(path, { pass, method: "POST" })).status, 403);
  assert.deepEqual([world.portalAsked, world.plane.asked], [[], []]);
});
