// What each agent asked Citas and Tareas for, and what became of each change that it proposed (docs/contracts/oiksys-agent-reads-v1.md): in a
// company with the two applications and an invented Plane, over HTTP. The pages are in tests/agent-record-page.test.mjs.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { after, test } from "node:test";
import { agency, at as place, COPY, grant as inTasks, HAND, PIECE, work } from "../test-support/agency.mjs";
import { agentsOffice, ALL, APP, BOOKS, CAFE, FINISH, grant, HANDED, NEXT, OWN } from "../test-support/agents-office.mjs";
import { validate } from "../devkit/tests/schema.mjs";
import { bookshop, companyWithTasks } from "../test-support/company-with-tasks.mjs";
import { uuid } from "../test-support/invented-plane.mjs";

const start = await companyWithTasks({ after }, { beside: "appointments" }), office = t => agentsOffice(t, start);
const { askedLines, changeLines, folded } = await import("../src/agent-record.mjs");
const HOUR = 3_600_000, DAY = 24 * HOUR;
const askedOf = body => body.asked.lines.map(one => [one.app.name, one.clients.map(client => client.name), one.times]);
const { paths } = JSON.parse(await readFile(new URL("../openapi/bff.v1.json", import.meta.url), "utf8"));
/** What the answer has that the OpenAPI does not say, and the other way round. */
const apart = (path, body) => validate(body, closed(paths[path].get.responses[200].content["application/json"].schema));
const closed = schema => schema?.type === "object" ? { ...schema, additionalProperties: { enum: [] }, properties: Object.fromEntries(Object.entries(schema.properties).map(([name, one]) => [name, closed(one)])) } : schema?.items ? { ...schema, items: closed(schema.items) } : schema;
const statesOf = body => body.changes.lines.map(one => one.state);

test("an agent asks for the tasks, finishes one and has another refused: its person and whoever administers find each thing as it was", async t => {
  const f = await office(t), began = Date.now();
  const [first, second] = await f.tasks();
  await f.ok(f.readApp(f.mine, { operation: NEXT, client: BOOKS }));
  const done = await f.prepare(first);
  assert.deepEqual([statesOf(await f.own()), (await f.own()).changes.lines[0].yes_at], [["waiting"], null], "nobody has said yes yet");
  assert.deepEqual((await f.decide(done)).parts.map(({ outcome }) => outcome), [["done"]]);
  await f.decide(await f.prepare(second), "discard");
  const body = await f.own(), clientsOf = one => one.clients.map(({ name }) => name);
  assert.deepEqual(askedOf(body), [["Citas", [BOOKS], 1], ["Tareas", [CAFE, BOOKS], 1]], "what the portal reads to prepare a change is not something that the agent read");
  assert.deepEqual([body.asked.total, body.changes.total, body.lines], [2, 2, []]);
  const [refused, finished] = body.changes.lines;
  assert.deepEqual([refused.state, refused.yes_at, clientsOf(refused)], ["discarded", null, [second.client.name]]);
  assert.deepEqual(Object.keys(finished), ["id", "day", "agent", "app", "clients", "change", "purpose", "href", "prepared_at", "yes_at", "state", "at"]);
  assert.deepEqual([finished.id, finished.agent, finished.app, finished.change, finished.state], [done.id, { id: f.mine.id, program: "Claude Code" }, { id: APP, name: "Tareas" }, FINISH, "done"]);
  assert.equal(finished.href, null);
  const moments = [finished.prepared_at, finished.yes_at, finished.at].map(Date.parse);
  assert.ok(moments.every((at, i) => at >= (moments[i - 1] ?? began)), "each thing has its own time");
  const all = await f.all();
  assert.deepEqual(all.changes.lines.map(({ person, ...one }) => one), body.changes.lines);
  assert.deepEqual([...all.asked.lines, ...all.changes.lines].map(one => one.person), Array(4).fill({ id: f.memberId, display_name: "Mateo Lino" }));
  assert.deepEqual([all.agents.map(one => [one.id, one.program]), all.clients.map(one => one.name)], [[[f.mine.id, "Claude Code"]], [CAFE, BOOKS]]);
  assert.deepEqual([apart(OWN, body), apart(ALL, all), apart(OWN, { ...body, more: 1 }).length], [[], [], 1]);
  assert.doesNotMatch(JSON.stringify([body, all]), /transportista|Cartel|moldes/, "never a word of a task");
  // Lucía has no agent, and what the one of Mateo did is not hers.
  const hers = await f.ok(f.owner(OWN));
  assert.deepEqual([hers.asked, hers.changes], [{ total: 0, lines: [] }, { total: 0, lines: [], lost: [] }]);
});

test("a yes whose answer was lost says that it is not known, and one that Plane refused, that it was not done", async t => {
  const f = await office(t), [first] = await f.tasks(), now = Date.now(), lost = randomUUID();
  // One of the changes of one task at a time, of before.
  for (const [event, ago] of [["prepared", 5000], ["approved", 4000], ["unknown", 3000]]) await f.logged(lost, event, now - ago);
  const changed = await f.prepare(first);
  for (const { tasks } of Object.values(f.plane.projects)) for (const one of tasks) one.updated_at = "2026-12-29T10:00:00.000000Z";
  assert.equal((await f.decide(changed)).parts[0].reason, "changed");
  const { lines } = (await f.own()).changes;
  assert.deepEqual(lines.map(one => [one.state, one.clients[0].made, one.clients[0].unknown]), [["refused", 0, 0], ["unknown", 0, 1]]);
  assert.ok(lines.every(one => one.yes_at !== null), "the yes is there all the same");
});

test("nobody said yes in its day, it stopped being valid before, or the company had it turned off: each one is told as it was", async t => {
  const f = await office(t), now = Date.now(), ids = Object.fromEntries(["expired", "asleep", "withdrawn", "paused", "over", "stuck", "waiting", "strange"].map(name => [name, randomUUID()]));
  await f.logged(ids.expired, "prepared", now - 30 * HOUR); await f.logged(ids.expired, "expired", now - 6 * HOUR + 1000);
  // The portal was off when its day was over, and nobody has written it down.
  await f.logged(ids.asleep, "prepared", now - 25 * HOUR);
  await f.logged(ids.withdrawn, "prepared", now - 5 * HOUR); await f.logged(ids.withdrawn, "expired", now - 4 * HOUR);
  for (const [event, ago] of [["prepared", 3], ["approved", 2], ["paused", 2]]) await f.logged(ids.paused, event, now - ago * HOUR);
  for (const [event, ago] of [["prepared", 28], ["approved", 27], ["paused", 27], ["expired", 3.5]]) await f.logged(ids.over, event, now - ago * HOUR);
  await f.logged(ids.stuck, "prepared", now - 10 * HOUR); await f.logged(ids.stuck, "approved", now - 9 * HOUR);
  await f.logged(ids.waiting, "prepared", now - HOUR);
  await f.logged(ids.strange, "prepared", now - 8 * HOUR); await f.logged(ids.strange, "something new", now - 7 * HOUR);
  const found = Object.fromEntries((await f.own()).changes.lines.map(one => [Object.keys(ids).find(name => ids[name] === one.id), [one.state, one.yes_at !== null]]));
  assert.deepEqual(found, { waiting: ["waiting", false], asleep: ["expired", false], paused: ["waiting", true], over: ["expired", true], withdrawn: ["withdrawn", false], expired: ["expired", false], strange: ["unknown", false], stuck: ["unknown", true] });
  const [asleep] = (await f.own()).changes.lines.filter(one => one.id === ids.asleep);
  assert.equal(Date.parse(asleep.at), now - HOUR, "the moment when its day was over");
});

test("the yes of now is being done until a minute has gone by", () => {
  const rows = [{ proposal_id: "a", event: "prepared", at: 0 }, { proposal_id: "a", event: "approved", at: 1000 }];
  assert.deepEqual([30_000, 62_000].map(now => folded(rows, now)[0].state), ["doing", "unknown"]);
  // A yes that its person took back before anything began is no yes: it waits as before, and it can be said again.
  const undone = [...rows, { proposal_id: "a", event: "undone", at: 4000 }], [back] = folded(undone, 5000), [again] = folded([...undone, { proposal_id: "a", event: "approved", at: 6000 }], 7000);
  assert.deepEqual([back.state, back.yes, again.state, again.yes], ["waiting", null, "doing", 6000]);
});

test("the letters that an agent read and the reply that it prepared have no client, and are not among what is of one", () => {
  const sees = () => new Map([["cl_a", "Librería Faro"]]), row = { person: "p", agent: "a", at: 0 };
  assert.deepEqual(askedLines([{ ...row, day: "2026-12-30", operation: "mail.written-by@1", clients: "[]", times: 1 }], sees), []);
  const [reply] = folded([{ ...row, proposal_id: "r", event: "prepared", action: "mail.reply@1", parts: [{ client_id: null, things: 1, over: false, made: 0, unknown: 0, at: null }] }], 0);
  assert.deepEqual(changeLines([reply], sees), []);
});

test("a client taken away goes from what was asked and from the changes, for its person and for whoever administers, and nothing says that there was one", async t => {
  const f = await office(t), now = Date.now(), change = randomUUID(), other = randomUUID();
  await f.read(now - 3000, [f.books, f.cafe]); await f.read(now - 2000, [f.cafe]); await f.read(now - 1000, [f.cafe], { operation: NEXT });
  await f.logged(change, "prepared", now - 500, { client: f.cafe }); await f.logged(other, "prepared", now - 400);
  const seen = body => [askedOf(body), body.changes.lines.map(one => one.clients[0].name), body.asked.total, body.changes.total];
  const whole = [[["Citas", [CAFE], 1], ["Tareas", [CAFE], 1], ["Tareas", [CAFE, BOOKS], 1]], [BOOKS, CAFE], 3, 2], half = [[["Tareas", [BOOKS], 1]], [BOOKS], 1, 1];
  assert.deepEqual(seen(await f.own()), whole);
  for (const app of ["clientes", APP]) {
    await f.set([grant(f.memberId, [f.books], "leer", app)]);
    const body = await f.own(), [asked, changes] = seen(body);
    assert.deepEqual([asked.filter(([name]) => name === "Tareas"), changes], half.slice(0, 2), app);
    if (app === "clientes") { assert.deepEqual(seen(body), half); assert.ok(!JSON.stringify(body).includes(f.cafe) && !JSON.stringify(body).includes("Plazuela")); }
    assert.deepEqual(seen(await f.own("?client=" + f.cafe))[1], [], "nor asking for it");
    assert.deepEqual(seen(await f.all()), whole, "whoever administers goes by their own");
    await f.set([grant(f.memberId, "*", "leer", app)]);
  }
  assert.deepEqual(seen(await f.own()), whole, "and it comes back with the permission");
  await f.set([grant(f.adminId, [f.books], "leer", "clientes")]);
  const all = await f.all();
  assert.deepEqual([seen(all), all.clients.map(one => one.name)], [half, [BOOKS]]);
  assert.ok(!JSON.stringify(all).includes(f.cafe));
});

test("asking by agent and by client leaves only that, and what there is to choose stays whole", async t => {
  const f = await office(t), now = Date.now(), codex = randomUUID();
  await f.read(now - 5000, [f.books, f.cafe]); await f.read(now - 4000, [f.books]); await f.read(now - 3000, [f.cafe], { person: f.adminId, connection: codex, program: "Codex" });
  await f.logged(randomUUID(), "prepared", now - 2000, { person: f.adminId, connection: codex, program: "Codex", client: f.cafe });
  const books = await f.all("?client=" + f.books);
  assert.deepEqual([askedOf(books), books.changes.total, books.agents.length, books.clients.length], [[["Tareas", [BOOKS], 2]], 0, 2, 2], "the same client twice is one line");
  const hers = await f.all("?agent=" + codex);
  assert.deepEqual([askedOf(hers), hers.changes.total, hers.changes.lines[0].person.display_name], [[["Tareas", [CAFE], 1]], 1, "Lucía Roble"]);
  assert.deepEqual((await f.own("?agent=" + codex)).asked.lines, [], "asking for the agent of somebody else gives nothing");
});

test("a read of before has the name that the same agent has in another line, or none, and thirty days are counted with the day of the change", async t => {
  const f = await office(t), now = Date.now(), nameless = randomUUID();
  await f.read(now - 5000, [f.books], { program: null }); await f.read(now - 4000, [f.cafe]); await f.read(now - 3000, [f.cafe], { connection: nameless, program: null });
  await f.read(now - 40 * DAY, [f.books]);
  assert.deepEqual((await f.own()).asked.lines.map(one => one.agent.program), ["", "Claude Code", "Claude Code"]);
  const old = randomUUID();
  await f.logged(old, "prepared", now - 40 * DAY); await f.logged(old, "expired", now - 39 * DAY);
  assert.equal((await f.own()).changes.total, 0);
  // Of a day of before, with something of now: whole, with the hour of each thing.
  const long = randomUUID();
  await f.logged(long, "prepared", now - 31.9 * DAY); await f.logged(long, "expired", now - 28 * DAY);
  const [one] = (await f.own()).changes.lines;
  assert.deepEqual([one.state, Date.parse(one.prepared_at)], ["expired", Math.trunc(now - 31.9 * DAY)]);
});

test("the name of an agent is never taken from a line that is out of sight", async t => {
  const f = await office(t), now = Date.now(), asks = randomUUID(), proposes = randomUUID(), names = async () => Object.fromEntries((await f.all()).asked.lines.map(one => [one.agent.id, one.agent.program]));
  await f.read(now - 5000, [f.cafe], { connection: asks, program: "Of the café" }); await f.read(now - 4000, [f.books], { connection: asks, program: null });
  await f.logged(randomUUID(), "prepared", now - 3000, { client: f.cafe, connection: proposes, program: "Of the café" }); await f.read(now - 2000, [f.books], { connection: proposes, program: null });
  assert.deepEqual(await names(), { [asks]: "Of the café", [proposes]: "Of the café" });
  await f.set([grant(f.adminId, [f.books], "leer", "clientes")]);
  assert.deepEqual(await names(), { [asks]: "", [proposes]: "" });
  assert.ok(!JSON.stringify(await f.all()).includes("Of the café"));
  assert.deepEqual((await f.own()).asked.lines.map(one => one.agent.program), Array(3).fill("Of the café"), "its person has both clients");
});

test("a task handed over says to whom, and never an address", async t => {
  const f = await office(t), now = Date.now(), logged = () => f.logged(randomUUID(), "prepared", now, { action: HANDED, receiver: f.adminId });
  await logged();
  const [one] = (await f.own()).changes.lines;
  assert.equal(one.href, `https://plane.example.test/demo/projects/${bookshop}/issues/${uuid(7, 3)}`);
  assert.deepEqual([one.change, one.to], [HANDED, { id: f.adminId, display_name: "Lucía Roble" }]);
  await f.db.run("UPDATE identities SET name='lucia@example.test' WHERE user_id=$1", [f.adminId]);
  assert.equal((await f.own()).changes.lines[0].to.display_name, "");
});

test("a list says to whom it hands over when all of it is for the same person, while it waits and when it is over", { timeout: 60_000 }, async t => {
  const { company, member, owner, agent, connect, lists, decide, until } = await agency(t, start, { projects: work() });
  const line = async () => (await member.api(OWN)).body.changes.lines[0], receives = { id: owner.id, display_name: "Lucía Roble" };
  await connect(owner, { email: "lucia@example.test", key: "plane_api_lucia" });
  assert.equal((await company.prepare(agent, { tasks: [{ item: place(bookshop, 70), to: "Lucía Roble" }] }, HAND)).status, 200);
  assert.deepEqual([(await line()).change, (await line()).state, (await line()).to], [HAND, "waiting", receives]);
  assert.equal((await decide(member, (await lists())[0], "approve")).status, 200);
  const over = await until(({ state }) => state === "ended");
  assert.equal((await decide(member, over, "read")).status, 200);
  assert.deepEqual([(await line()).state, (await line()).to], ["done", receives], "also when the words are gone");
  const row = (parts) => changeLines([{ id: "x", action: HAND, state: "doing", at: 0, parts }], () => new Map([["cl_a", "Uno"], ["cl_b", "Dos"]]))[0].receiver_id, part = (client_id, receiver_id) => ({ client_id, receiver_id, things: 1, made: 1, unknown: 0, over: true, at: 1 });
  assert.deepEqual([row([part("cl_a", "p"), part("cl_b", "p")]), row([part("cl_a", "p"), part("cl_b", "q")]), row([part("cl_a", "p"), part("cl_z", "q")])], ["p", null, "p"], "and never that there is somebody else out of sight");
});

test("a list with one yes is one line, with how many things of each client are there, and of a client taken away nothing is said", { timeout: 90_000 }, async t => {
  const { company, member, a, b, c, agent, set, lists, decide, until } = await agency(t, start), names = ["Cubiertas Benimar", "Canalones Cierzo"];
  assert.equal((await company.prepare(agent, { item: PIECE, copies: names.map(client => ({ client })) })).status, 200);
  const only = async () => { const { status, body } = await member.api(OWN); assert.equal(status, 200); assert.equal(body.changes.total, 1); return body.changes.lines[0]; };
  const counts = one => one.clients.map(({ name, things, made, unknown }) => [name, things, made, unknown]);
  const waiting = await only();
  assert.deepEqual([waiting.change, waiting.purpose, waiting.href, waiting.state, waiting.yes_at], [COPY, "Preparar copias de una pieza para otros clientes", null, "waiting", null]);
  assert.deepEqual(counts(waiting), names.map(name => [name, 4, 0, 0]));
  // Without one of the clients it is not in Inicio, so nobody can say yes: its person is told that, and not of whom it was. With it back, it waits for them.
  await set([inTasks(member.id, [a, b])]);
  const closed = await only();
  assert.deepEqual([await lists(), closed.state, closed.closed, counts(closed), JSON.stringify(closed).includes("Cierzo")], [[], "waiting", true, [[names[0], 4, 0, 0]], false]);
  // Without any of them it is no line of any client, and only its person is told that there is one, for how many things.
  await set([inTasks(member.id, [a])]);
  const { changes } = (await member.api(OWN)).body, [lost] = changes.lost;
  assert.deepEqual([changes.total, changes.lost.length, lost.id, lost.state, lost.closed, lost.things, lost.change], [0, 1, waiting.id, "waiting", true, 8, COPY]);
  assert.doesNotMatch(JSON.stringify(lost), /Cierzo|Benimar|cl_|otoño/);
  assert.deepEqual(apart(OWN, (await member.api(OWN)).body), []);
  assert.deepEqual((await member.api(OWN + "?client=" + b)).body.changes.lost, [], "nor asking for it");
  await set([inTasks(member.id, "*")]);
  assert.deepEqual(await only(), waiting);
  assert.equal((await decide(member, (await lists())[0], "approve")).status, 200);
  await until(({ state }) => state === "ended");
  const done = await only();
  assert.deepEqual([done.id, done.state, counts(done), done.href], [waiting.id, "done", names.map(name => [name, 4, 4, 0]), null]);
  assert.ok(Date.parse(done.prepared_at) <= Date.parse(done.yes_at) && Date.parse(done.yes_at) <= Date.parse(done.at));
  // As if the second one had stopped half way, without an answer about one of its tasks.
  const became = (client, outcome, state = "stopped") => company.db.run("UPDATE oiksys_proposal_parts SET state=$3, outcome=$2 WHERE client_id=$1", [client, JSON.stringify(outcome), state]);
  await became(c, ["done", "differs", "unknown", "none"]);
  const partly = await only();
  assert.deepEqual([partly.state, counts(partly)], ["partly", [[names[0], 4, 4, 0], [names[1], 4, 2, 1]]]);
  // It leads to the tasks of the one client of which something is not known.
  const [{ project_id: project }] = await company.db.query("SELECT project_id FROM oiksys_client_plane_links WHERE client_id=$1 AND valid_to IS NULL", [c]);
  assert.match(partly.href, new RegExp(`^https://[^/]+/[^/]+/projects/${project}/issues$`));
  await set([inTasks(member.id, [a, b])]);
  const left = await only();
  assert.deepEqual([left.state, counts(left), left.href], ["done", [[names[0], 4, 4, 0]], null], "how it ended, and where to look, come from what is in sight");
  assert.ok(!JSON.stringify(left).includes("Cierzo") && !JSON.stringify(left).includes(c));
  assert.equal((await member.api(OWN + "?client=" + c)).body.changes.total, 0);
  await set([inTasks(member.id, "*")]);
  for (const [outcome, state] of [[["unknown", "none", "none", "none"], "unknown"], [Array(4).fill("none"), "refused"]]) {
    await became(b, outcome); await became(c, outcome);
    const { state: now, href } = await only();
    assert.deepEqual([now, href], [state, null], "with two clients to look in there is no one place");
  }
  assert.doesNotMatch(JSON.stringify(await only()), /otoño|Guion|Mateo/, "never a word of what was made");
});
