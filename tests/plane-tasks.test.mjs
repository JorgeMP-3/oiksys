// Tareas (docs/contracts/oiksys-plane-tasks-v1.md), step 1: seeing. The real server of the application, with a portal, a way out
// and a Plane that are invented.
import assert from "node:assert/strict";
import { generateKeyPairSync, randomUUID, sign } from "node:crypto";
import { createServer } from "node:http";
import { test } from "node:test";
import { planeTasks } from "../deploy/plane-tasks/server/application.mjs";
import { planeReader } from "../deploy/plane-tasks/server/plane.mjs";
import { applicationRows, listsOf } from "../public/_frame/v1/home-model.js";
import { inventedPlane, largeProject, listening, standInWayOut, task, uuid } from "../test-support/invented-plane.mjs";

const [olga, hugo] = [uuid(1, 1), uuid(1, 2)], [olgaThere, hugoThere] = [uuid(2, 1), uuid(2, 2)], [mill, bakery, choir] = [uuid(3, 1), uuid(3, 2), uuid(3, 3)];
const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 }), jwk = { ...publicKey.export({ format: "jwk" }), kid: "test" };
const NOW = Date.parse("2026-12-28T12:00:00Z"), ORIGIN = "https://portal.example.test", YEAR = "2027-12-20T00:00:00Z";
const people = [{ id: olgaThere, name: "Olga", email: "olga@example.test", key: "key-olga" }, { id: hugoThere, name: "Hugo", email: "hugo@example.test", key: "key-hugo" }];

function passFor(person, more = {}) {
  const at = Math.floor(NOW / 1000), claims = { sub: person, aud: "plane-tasks", iss: ORIGIN, iat: at, nbf: at, exp: at + 15, member_type: "team", authorization_version: "v1", jti: randomUUID(), ...more };
  const text = [{ alg: "RS256", kid: "test", typ: "oiksys.identity.v1+jwt" }, claims].map((value) => Buffer.from(JSON.stringify(value)).toString("base64url")).join(".");
  return text + "." + sign("RSA-SHA256", Buffer.from(text), privateKey).toString("base64url");
}
/** Everything together. `can`, which clients each person may read; `linked`, the project of each client; `clock`, which moves the time of the application. */
async function company(t, { projects, can = { [olga]: ["cl_a"] }, linked = { cl_a: mill, cl_b: bakery }, accounts = {}, granted = "*", perMinute, reader } = {}) {
  const world = { can, linked, granted, clock: NOW, portalDown: null, portalAsked: [] };
  world.plane = await inventedPlane(t, { people, projects, perMinute, now: () => world.clock });
  world.accounts = { [olga]: { account: olgaThere, state: "connected", until: YEAR, key: "key-olga" }, [hugo]: { account: hugoThere, state: "connected", until: YEAR, key: "key-hugo" }, ...accounts };
  const portal = await listening(t, createServer((req, res) => {
    const url = new URL(req.url, "http://portal"), person = url.searchParams.get("persona") ?? "", say = (body) => res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(body));
    world.portalAsked.push(req.url);
    if (world.portalDown && url.pathname.includes(world.portalDown)) return res.writeHead(503).end();
    if (url.pathname === "/identity/v1/me") { const { sub } = JSON.parse(Buffer.from(req.headers["x-oiksys-identity"].split(".")[1], "base64url")); return say({ user: { id: sub, member_type: "team" }, authorization_version: "v1" }); }
    if (url.pathname.startsWith("/permisos/v1/personas/")) return say({ permisos: world.granted ? { "plane-tasks": { leer: world.granted } } : {} });
    assert.deepEqual([url.pathname, url.searchParams.get("app"), url.searchParams.get("accion"), url.searchParams.get("con"), req.headers.authorization], ["/permisos/v1/clientes", "plane-tasks", "leer", "proyectos", "Bearer service"]);
    const open = world.can[person] ?? [];
    return say({ clientes: open, proyectos: Object.fromEntries(open.filter((id) => world.linked[id]).map((id) => [id, world.linked[id]])) });
  }));
  const own = await listening(t, createServer(planeTasks({ app: "plane-tasks", issuer: ORIGIN, jwk, authorization: "Bearer service", outside: "https://plane.example.test/demo", base: portal + "/", wayOut: await standInWayOut(t, world.plane, world.accounts) + "/", now: () => world.clock, ...(reader ? { reader: planeReader({ now: () => world.clock, ...reader }) } : {}) })));
  world.ask = async (path, { person = olga, method = "GET", pass = {} } = {}) => {
    const at = Math.floor(world.clock / 1000), response = await fetch(own + path, { method, redirect: "manual", headers: { "x-oiksys-identity": passFor(person, { iat: at, nbf: at, exp: at + 15, ...pass }) } }), text = await response.text();
    return { status: response.status, headers: response.headers, body: response.headers.get("content-type")?.includes("json") ? JSON.parse(text) : text };
  };
  world.list = async (person) => (await world.ask("/api/tareas/v1/lista", { person })).body;
  world.home = async (person) => (await world.ask("/api/tareas/v1/inicio", { person })).body;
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
  assert.deepEqual(first, { id: `${mill}.${uuid(7, 1)}`, title: "Presupuesto", due: "2026-12-30", state: "En curso", priority: "high", open: true, revision: "2026-12-28T10:00:00.000000Z", client: "cl_a", url: `https://plane.example.test/demo/projects/${mill}/issues/${uuid(7, 1)}` });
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
    assert.equal(said.incomplete, incomplete, "whether this person may have more tasks");
    const read = applicationRows(said, { id: "plane-tasks", href: "/tareas/", label: "Tareas", icon: "apps" }), groups = listsOf(read, { now: new Date(NOW), timeZone: "Europe/Madrid" }).mine;
    return Object.fromEntries(groups.map((group) => [group.id, group.rows.map(({ title }) => title)]));
  };
  const world = await company(t, { can: { [olga]: ["cl_a", "cl_b"] }, projects: { [mill]: project([task(1, { ...mine, name: "Para hoy", target_date: "2026-12-28" }), task(2, { ...mine, name: "Sin día" }), task(3, { ...mine, name: "  " })]), [bakery]: project([]) } });
  assert.deepEqual(await rows(world), { today: ["Para hoy"], undated: ["Sin día", "Tarea sin nombre"] });
  world.clock += 31_000; world.plane.fault = ({ project: one }) => (one === bakery ? 500 : null);
  assert.deepEqual(await rows(world, true), { today: ["Faltan tareas: no se ha podido leer todo de Plane", "Para hoy"], undated: ["Sin día", "Tarea sin nombre"] });
  world.clock += 31_000; world.plane.fault = ({ project: one }) => (one === bakery ? 403 : null);
  assert.deepEqual(await rows(world, true), { today: ["Para hoy"], undated: ["Sin día", "Tarea sin nombre"] }, "one project is closed to them: nobody knows what there is, and they cannot solve it");
  world.clock += 31_000; world.plane.fault = () => 403;
  assert.deepEqual(await rows(world, true), { today: ["Plane no te deja ver ninguno de tus proyectos"] }, "never an empty list");
  world.plane.fault = () => null; world.accounts[olga].until = "2027-01-05T10:00:00Z";
  assert.deepEqual((await rows(world)).today, ["Renueva tu conexión con Plane antes del 5 de enero", "Para hoy"]);
  for (const [state, said] of [["named", "Conecta tu cuenta de Plane"], ["refused", "Vuelve a conectar con Plane"], ["ended", "Vuelve a conectar con Plane"]]) {
    world.accounts[olga].state = state;
    assert.deepEqual(await rows(world, true), { today: [said] }, state);
  }
  world.accounts[olga].state = "not_named";
  assert.deepEqual(await rows(world, true), {}, "there is nothing that this person can do, and nobody knows what they have");
  world.accounts[olga].state = "connected"; world.can[olga] = [];
  assert.deepEqual(await rows(world), {}, "nor without clients");
  world.can[olga] = ["cl_a"]; world.clock += 31_000;
  world.plane.projects[mill] = project(Array.from({ length: 201 }, (_, n) => task(n + 1, { ...mine, name: "Tarea" })));
  assert.equal((await world.home(olga)).items.length, 202, "two hundred, the row that says it and the one of the renewal");
  assert.deepEqual(Object.keys(await rows(world, true)), ["today", "undated"]);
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
  assert.match(await (await world.ask("/tareas/")).text(), /<meta name="referrer" content="same-origin">/, "without it Plane refuses the sign-in of whoever opens a task in a new tab of Safari");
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
  // What finishing and handing over will be is not there yet, and nothing can be changed.
  for (const [path, method, expected] of [["terminar", "POST", 404], ["pasar", "POST", 404], ["personas", "GET", 404], ["lista", "POST", 405]]) assert.equal((await world.ask("/api/tareas/v1/" + path, { method })).status, expected, path);
  assert.ok(world.plane.asked.every(({ method }) => method === "GET"));
});
