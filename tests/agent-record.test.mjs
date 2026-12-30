// What each agent asked Citas and Tareas for, and what became of each change that it proposed (docs/contracts/oiksys-agent-reads-v1.md): in a
// company with the two applications and an invented Plane, over HTTP. The pages are in tests/agent-record-page.test.mjs.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import { agency, COPY, grant as inTasks, PIECE } from "../test-support/agency.mjs";
import { bookshop, companyWithTasks, firstTasks, memberThere, ownerThere, someTasks } from "../test-support/company-with-tasks.mjs";
import { connector } from "../test-support/connected-agents.mjs";
import { task } from "../test-support/invented-plane.mjs";

const start = await companyWithTasks({ after }, { beside: "appointments" }), APP = "plane-tasks", VISITS = "appointments";
const { folded } = await import("../src/agent-record.mjs");
const OWN = "/api/bff/v1/agent-reads", ALL = "/api/admin/agent-reads", FINISH = "plane-tasks.finish@1", HANDOVER = "plane-tasks.handover@1", MINE = "plane-tasks.mine@1", NEXT = "appointments.next@1";
const HOUR = 3_600_000, DAY = 24 * HOUR, BOOKS = "Librería Papel de Río", CAFE = "Café de la Plazuela";
const people = [{ id: ownerThere, name: "Lucía", email: "lucia@example.test", key: "plane_api_lucia" }, { id: memberThere, name: "Mateo", email: "mateo@example.test", key: "plane_api_marked" }];
const grant = (user_id, clients, action = "leer", app = APP) => ({ kind: "persona", user_id, app, action, clients });

/** Lucía administers, and Mateo has an agent that may read both applications and prepare the end of a task. Both see the two clients. */
async function office(t) {
  const wire = connector(), projects = someTasks();
  projects[bookshop].tasks.push(task(31, { name: "Reponer los moldes", assignees: [memberThere] }));
  const company = await start({ wire, projects, people }), { db, plane, readApp, propose } = company;
  t.after(company.close);
  const as = async who => {
    const enter = await fetch(`${company.address}/__entrar?quien=${who}`, { redirect: "manual" }), cookie = enter.headers.getSetCookie().map(one => one.split(";")[0]).join("; ");
    const session = await (await fetch(company.address + "/auth/session", { headers: { cookie } })).json();
    return async (url, method = "GET", body) => {
      const answer = await fetch(company.address + url, { method, headers: { cookie, "content-type": "application/json", "x-csrf-token": session.csrf_token }, ...(body ? { body: JSON.stringify(body) } : {}) });
      const text = await answer.text();
      return { status: answer.status, body: text ? JSON.parse(text) : null };
    };
  };
  const owner = await as("dueno"), member = await as("empleado"), users = (await owner("/api/admin/people")).body.users;
  const [lucia, mateo] = ["Lucía Roble", "Mateo Lino"].map(name => users.find(one => one.display_name === name).id);
  const ok = async sent => { const got = await sent; assert.equal(got.status, 200, JSON.stringify(got.body)); return got.body; };
  const set = async changes => { const { version } = await ok(owner("/api/admin/permisos")); await ok(owner("/api/admin/permisos", "PUT", { version, changes })); };
  const [books, cafe] = await firstTasks(owner, () => [grant(lucia, "*"), grant(mateo, "*")]);
  await set([grant(lucia, "*", "leer", VISITS), grant(mateo, "*", "leer", VISITS), grant(mateo, "*", "terminar"), grant(mateo, "*", "editar", "mcp")]);
  await owner(`/api/tareas/_key/people/${mateo}`, "PUT", { account: people[1].email });
  await ok(member("/api/tareas/_key/me", "PUT", { key: people[1].key }));
  const mine = await wire.connect(db, mateo, { program: "Claude Code" });
  mine.areas.mcp = "write";
  const { reads, proposals } = (await ok(member("/api/bff/v1/agents"))).agents.find(one => one.id === mine.id);
  const at = (kind, one) => `/api/bff/v1/agents/${mine.id}/${kind}/${one.stamp}`, finish = proposals.find(one => one.id === FINISH);
  for (const one of reads) await ok(member(at("reads", one), "PUT"));
  await ok(member(at("proposals", finish), "PUT"));
  /** A line of the log, as the portal writes it. */
  const logged = async (id, event, moment, own = {}) => {
    const row = { person: mateo, connection: mine.id, program: "Claude Code", action: FINISH, client: books, item: bookshop + "." + task(3).id, receiver: null, ...own };
    await db.run(`INSERT INTO oiksys_task_proposal_log (proposal_id, person_id, connection_id, program, action, client_id, item, revision, event, at, receiver_id) VALUES ($1,$2,$3,$4,$5,$6,$7,'r',$8,$9,$10)`,
      [id, row.person, row.connection, row.program, row.action, row.client, row.item, event, Math.trunc(moment), row.receiver]);
  };
  const read = (moment, clients, own = {}) => { const row = { person: mateo, connection: mine.id, program: "Claude Code", operation: MINE, ...own };
    return db.run("INSERT INTO oiksys_app_reads (person_id, connection_id, program, operation, clients, at) VALUES ($1,$2,$3,$4,$5,$6)", [row.person, row.connection, row.program, row.operation, JSON.stringify(clients), moment]); };
  const tasks = async () => (await ok(readApp(mine))).items, prepare = one => propose(mine, { item: one.id, revision: one.revision, task: one.title });
  const own = (search = "") => ok(member(OWN + search)), all = (search = "") => ok(owner(ALL + search));
  return { db, plane, wire, owner, member, lucia, mateo, books, cafe, mine, set, ok, at, finish, logged, read, tasks, prepare, own, all, readApp,
    decide: (id, decision = "approve") => member("/api/bff/v1/task-proposals", "POST", { id, decision }) };
}
const askedOf = body => body.asked.lines.map(one => [one.app.name, one.clients.map(client => client.name), one.times]);
const statesOf = body => body.changes.lines.map(one => one.state);

test("an agent asks for the tasks, finishes one and has another refused: its person and whoever administers find each thing as it was", async t => {
  const f = await office(t), began = Date.now();
  const [first, second] = await f.tasks();
  await f.ok(f.readApp(f.mine, { operation: NEXT, client: BOOKS }));
  const done = await f.ok(f.prepare(first));
  assert.deepEqual([statesOf(await f.own()), (await f.own()).changes.lines[0].yes_at], [["waiting"], null], "nobody has said yes yet");
  assert.deepEqual((await f.ok(f.decide(done.id))), { result: "done" });
  const other = await f.ok(f.prepare(second));
  await f.ok(f.decide(other.id, "discard"));
  const body = await f.own(), clientsOf = one => one.clients.map(({ name }) => name);
  assert.deepEqual(askedOf(body), [["Citas", [BOOKS], 1], ["Tareas", [CAFE, BOOKS], 1]], "what the portal reads to prepare a change is not something that the agent read");
  assert.deepEqual([body.asked.total, body.changes.total, body.lines], [2, 2, []]);
  const [refused, finished] = body.changes.lines;
  assert.deepEqual([refused.state, refused.yes_at, clientsOf(refused)], ["discarded", null, [second.client.name]]);
  assert.deepEqual(Object.keys(finished), ["id", "day", "agent", "app", "clients", "change", "purpose", "href", "prepared_at", "yes_at", "state", "at"]);
  assert.deepEqual([finished.id, finished.agent, finished.app, finished.change, finished.state], [done.id, { id: f.mine.id, program: "Claude Code" }, { id: APP, name: "Tareas" }, FINISH, "done"]);
  assert.equal(finished.href, `https://plane.example.test/demo/projects/${first.id.replace(".", "/issues/")}`);
  const moments = [finished.prepared_at, finished.yes_at, finished.at].map(Date.parse);
  assert.ok(moments.every((at, i) => at >= (moments[i - 1] ?? began)), "each thing has its own time");
  const all = await f.all();
  assert.deepEqual(all.changes.lines.map(({ person, ...one }) => one), body.changes.lines);
  assert.deepEqual([...all.asked.lines, ...all.changes.lines].map(one => one.person), Array(4).fill({ id: f.mateo, display_name: "Mateo Lino" }));
  assert.deepEqual([all.agents.map(one => [one.id, one.program]), all.clients.map(one => one.name)], [[[f.mine.id, "Claude Code"]], [CAFE, BOOKS]]);
  assert.doesNotMatch(JSON.stringify([body, all]), /transportista|Cartel|moldes/, "never a word of a task");
  // Lucía has no agent, and what the one of Mateo did is not hers.
  const hers = await f.ok(f.owner(OWN));
  assert.deepEqual([hers.asked, hers.changes], [{ total: 0, lines: [] }, { total: 0, lines: [] }]);
});

test("a yes whose answer was lost says that it is not known, and one that Plane refused, that it was not done", async t => {
  const f = await office(t), [first] = await f.tasks(), now = Date.now(), lost = randomUUID();
  // How the portal comes to write `unknown` is in tests/tasks-company.test.mjs.
  for (const [event, ago] of [["prepared", 5000], ["approved", 4000], ["unknown", 3000]]) await f.logged(lost, event, now - ago);
  const changed = await f.ok(f.prepare(first));
  for (const { tasks } of Object.values(f.plane.projects)) for (const one of tasks) one.updated_at = "2026-12-29T10:00:00.000000Z";
  assert.equal((await f.ok(f.decide(changed.id))).result, "refused");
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
});

test("a client taken away goes from what was asked and from the changes, for its person and for whoever administers, and nothing says that there was one", async t => {
  const f = await office(t), now = Date.now(), change = randomUUID(), other = randomUUID();
  await f.read(now - 3000, [f.books, f.cafe]); await f.read(now - 2000, [f.cafe]); await f.read(now - 1000, [f.cafe], { operation: NEXT });
  await f.logged(change, "prepared", now - 500, { client: f.cafe }); await f.logged(other, "prepared", now - 400);
  const seen = body => [askedOf(body), body.changes.lines.map(one => one.clients[0].name), body.asked.total, body.changes.total];
  const whole = [[["Citas", [CAFE], 1], ["Tareas", [CAFE], 1], ["Tareas", [CAFE, BOOKS], 1]], [BOOKS, CAFE], 3, 2], half = [[["Tareas", [BOOKS], 1]], [BOOKS], 1, 1];
  assert.deepEqual(seen(await f.own()), whole);
  for (const app of ["clientes", APP]) {
    await f.set([grant(f.mateo, [f.books], "leer", app)]);
    const body = await f.own(), [asked, changes] = seen(body);
    assert.deepEqual([asked.filter(([name]) => name === "Tareas"), changes], half.slice(0, 2), app);
    if (app === "clientes") { assert.deepEqual(seen(body), half); assert.ok(!JSON.stringify(body).includes(f.cafe) && !JSON.stringify(body).includes("Plazuela")); }
    assert.deepEqual(seen(await f.own("?client=" + f.cafe))[1], [], "nor asking for it");
    assert.deepEqual(seen(await f.all()), whole, "whoever administers goes by their own");
    await f.set([grant(f.mateo, "*", "leer", app)]);
  }
  assert.deepEqual(seen(await f.own()), whole, "and it comes back with the permission");
  await f.set([grant(f.lucia, [f.books], "leer", "clientes")]);
  const all = await f.all();
  assert.deepEqual([seen(all), all.clients.map(one => one.name)], [half, [BOOKS]]);
  assert.ok(!JSON.stringify(all).includes(f.cafe));
});

test("asking by agent and by client leaves only that, and what there is to choose stays whole", async t => {
  const f = await office(t), now = Date.now(), codex = randomUUID();
  await f.read(now - 5000, [f.books, f.cafe]); await f.read(now - 4000, [f.books]); await f.read(now - 3000, [f.cafe], { person: f.lucia, connection: codex, program: "Codex" });
  await f.logged(randomUUID(), "prepared", now - 2000, { person: f.lucia, connection: codex, program: "Codex", client: f.cafe });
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

test("a task handed over says to whom, and never an address", async t => {
  const f = await office(t), now = Date.now(), logged = () => f.logged(randomUUID(), "prepared", now, { action: HANDOVER, receiver: f.lucia });
  await logged();
  const [one] = (await f.own()).changes.lines;
  assert.deepEqual([one.change, one.to], [HANDOVER, { id: f.lucia, display_name: "Lucía Roble" }]);
  await f.db.run("UPDATE identities SET name='lucia@example.test' WHERE user_id=$1", [f.lucia]);
  assert.equal((await f.own()).changes.lines[0].to.display_name, "");
});

test("a list with one yes is one line, with how many things of each client are there, and of a client taken away nothing is said", { timeout: 90_000 }, async t => {
  const { company, member, a, b, c, agent, set, lists, decide, until } = await agency(t, start), names = ["Cubiertas Benimar", "Canalones Cierzo"];
  assert.equal((await company.prepare(agent, { item: PIECE, copies: names.map(client => ({ client })) })).status, 200);
  const only = async () => { const { status, body } = await member.api(OWN); assert.equal(status, 200); assert.equal(body.changes.total, 1); return body.changes.lines[0]; };
  const counts = one => one.clients.map(({ name, things, made, unknown }) => [name, things, made, unknown]);
  const waiting = await only();
  assert.deepEqual([waiting.change, waiting.purpose, waiting.href, waiting.state, waiting.yes_at], [COPY, "Preparar copias de una pieza para otros clientes", null, "waiting", null]);
  assert.deepEqual(counts(waiting), names.map(name => [name, 4, 0, 0]));
  assert.equal((await decide(member, (await lists())[0], "approve")).status, 200);
  await until(({ state }) => state === "ended");
  const done = await only();
  assert.deepEqual([done.id, done.state, counts(done)], [waiting.id, "done", names.map(name => [name, 4, 4, 0])]);
  assert.ok(Date.parse(done.prepared_at) <= Date.parse(done.yes_at) && Date.parse(done.yes_at) <= Date.parse(done.at));
  // As if the second one had stopped half way, without an answer about one of its tasks.
  const became = (client, outcome, state = "stopped") => company.db.run("UPDATE oiksys_proposal_parts SET state=$3, outcome=$2 WHERE client_id=$1", [client, JSON.stringify(outcome), state]);
  await became(c, ["done", "differs", "unknown", "none"]);
  const partly = await only();
  assert.deepEqual([partly.state, counts(partly)], ["partly", [[names[0], 4, 4, 0], [names[1], 4, 2, 1]]]);
  await set([inTasks(member.id, [a, b])]);
  const left = await only();
  assert.deepEqual([left.state, counts(left)], ["done", [[names[0], 4, 4, 0]]], "how it ended comes from what is in sight");
  assert.ok(!JSON.stringify(left).includes("Cierzo") && !JSON.stringify(left).includes(c));
  assert.equal((await member.api(OWN + "?client=" + c)).body.changes.total, 0);
  await set([inTasks(member.id, "*")]);
  for (const [outcome, state] of [[["unknown", "none", "none", "none"], "unknown"], [Array(4).fill("none"), "refused"]]) {
    await became(b, outcome); await became(c, outcome);
    assert.equal((await only()).state, state);
  }
  assert.doesNotMatch(JSON.stringify(await only()), /otoño|Guion|Mateo/, "never a word of what was made");
});
