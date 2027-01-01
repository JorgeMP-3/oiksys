// What the agents of the people have read of a client (docs/contracts/oiksys-agent-reads-v1.md): who sees which lines, over HTTP in an
// invented company. The pages are in tests/agent-reads-page.test.mjs. Also against a real PostgreSQL, with OIKSYS_TEST_PG_URL.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

process.env.OIKSYS_INSTALLATION_DIR = fileURLToPath(new URL("../deploy/workshop/", import.meta.url));
const { DAY, company } = await import("../test-support/context-company.mjs"), { READS_MOST } = await import("../src/agent-reads.mjs");

const [OWNER, BEA, PEDRO, GUEST] = [1, 2, 3, 4].map(n => `00000000-0000-4000-8000-00000000000${n}`), PLANE = "00000000-0000-4000-8000-0000000000aa";
const NAMES = { [OWNER]: "Luis Pardo", [BEA]: "Bea Olmo", [PEDRO]: "Pedro Sanz", [GUEST]: "Clara Prado" };
const READS = ["clientes.leer", "context.leer"], OWN = "/api/bff/v1/agent-reads", ALL = "/api/admin/agent-reads", SCHEMA = "oiksys.agent-reads.v1";

/** Two clients that the three read, and an agent of Bea and another of Pedro. */
async function office(t) {
  const f = await company(t, { names: NAMES, guests: [GUEST] }), bakery = await f.client("Panadería Calamiga"), hotel = await f.client("Hotel Cala Surna"), clients = [bakery, hotel];
  for (const who of [OWNER, BEA, PEDRO]) await f.give(who, clients, ...READS);
  const beas = { connection: randomUUID(), program: "Claude Code" }, pedros = { connection: randomUUID(), program: "Codex" };
  const ok = async sent => { const got = await sent; assert.equal(got.status, 200, JSON.stringify(got.body)); return got.body; };
  const reads = async (who, client, agent, times = 1) => { while (times--) await ok(f.agent(who, client, agent)); };
  /** A request about that client, and what an agent did with it. */
  const request = async (person, client, { connection, program }, ...actions) => {
    const id = randomUUID();
    await f.db.run("INSERT INTO oiksys_requests (id, kind, client_id, area, question, asked_by, asked_at) VALUES ($1, 'question', $2, 'paid', '¿Cómo pagan?', $3, 5)", [id, client, person]);
    for (const action of actions) await f.db.run("INSERT INTO oiksys_request_log (request_id, action, person, connection, program, at) VALUES ($1, $2, $3, $4, $5, $6)", [id, action, person, connection, program, f.clock.now]);
    return id;
  };
  const own = (who, search = "") => ok(f.as(who, "GET", OWN + search)), all = (search = "") => ok(f.as(OWNER, "GET", ALL + search));
  const short = ({ lines }) => lines.map(one => [one.day, one.agent.program, one.client.name, one.known, one.questions]);
  return { ...f, bakery, hotel, beas, pedros, ok, reads, request, own, all, short, at: () => new Date(f.clock.now).toISOString() };
}

test("one line for each day, agent and client, with how many times and the last hour, and never what was read", async t => {
  const f = await office(t);
  await f.reads(BEA, f.bakery, f.beas, 2);
  f.clock.now += 3_600_000;
  await f.reads(BEA, f.bakery, f.beas);
  const last = f.at();
  f.clock.now += DAY;
  await f.reads(BEA, f.hotel, f.beas); await f.reads(BEA, null, f.beas);
  const body = await f.own(BEA);
  assert.deepEqual(Object.keys(body), ["schema_version", "days", "total", "lines", "asked", "changes", "personal"]);
  assert.deepEqual([body.schema_version, body.days, body.total], [SCHEMA, 30, 2], "the list of the clients is of no client");
  assert.deepEqual(body.lines[1], { day: "2026-11-12", agent: { id: f.beas.connection, program: "Claude Code" }, client: { id: f.bakery, name: "Panadería Calamiga" }, known: 3, questions: 0, last_at: last });
  assert.deepEqual(f.short(body), [["2026-11-13", "Claude Code", "Hotel Cala Surna", 1, 0], ["2026-11-12", "Claude Code", "Panadería Calamiga", 3, 0]]);
});

test("the day is the one of the company, and the thirty days count today", async t => {
  const f = await office(t);
  f.clock.now = Date.parse("2026-11-12T22:59:00Z"); await f.reads(BEA, f.bakery, f.beas);
  f.clock.now = Date.parse("2026-11-12T23:01:00Z"); await f.reads(BEA, f.bakery, f.beas);
  // Twenty-nine days after the first one, a minute before midnight in Madrid.
  f.clock.now = Date.parse("2026-12-11T22:59:00Z");
  assert.deepEqual((await f.own(BEA)).lines.map(one => one.day), ["2026-11-13", "2026-11-12"]);
  f.clock.now = Date.parse("2026-12-11T23:01:00Z");
  assert.deepEqual((await f.own(BEA)).lines.map(one => one.day), ["2026-11-13"]);
});

test("a question is said apart from what is known, also when the agent drafted its answer, and not what it wrote itself nor what a person did", async t => {
  const f = await office(t);
  await f.request(BEA, f.bakery, f.beas, "read", "drafted"); await f.request(BEA, f.hotel, f.beas, "prepared", "asked");
  await f.request(BEA, f.hotel, { connection: null, program: null }, "asked", "drafted");
  await f.db.run("INSERT INTO oiksys_request_log (request_id, action, person, connection, program, at) VALUES (NULL, 'listed', $1, $2, 'Claude Code', $3)", [BEA, f.beas.connection, f.clock.now]);
  assert.deepEqual(f.short(await f.own(BEA)), [["2026-11-12", "Claude Code", "Panadería Calamiga", 0, 2]]);
  await f.reads(BEA, f.bakery, f.beas);
  assert.deepEqual(f.short(await f.own(BEA)), [["2026-11-12", "Claude Code", "Panadería Calamiga", 1, 2]]);
});

test("each person has what their own agents read, and whoever administers has everybody's, by agent and by client", async t => {
  const f = await office(t);
  await f.reads(BEA, f.bakery, f.beas); f.clock.now += 1000;
  await f.reads(PEDRO, f.bakery, f.pedros); f.clock.now += 1000;
  await f.reads(PEDRO, f.hotel, f.pedros);
  assert.deepEqual(f.short(await f.own(BEA)), [["2026-11-12", "Claude Code", "Panadería Calamiga", 1, 0]]);
  assert.deepEqual((await f.own(BEA, "?agent=" + f.pedros.connection)).lines, [], "asking for the agent of somebody else gives nothing");
  assert.equal((await f.own(OWNER)).total, 0, "whoever administers has their own there too");
  const all = await f.all();
  assert.deepEqual(all.lines.map(one => [one.person, one.agent.program, one.client.name]), [[{ id: PEDRO, display_name: "Pedro Sanz" }, "Codex", "Hotel Cala Surna"],
    [{ id: PEDRO, display_name: "Pedro Sanz" }, "Codex", "Panadería Calamiga"], [{ id: BEA, display_name: "Bea Olmo" }, "Claude Code", "Panadería Calamiga"]]);
  assert.deepEqual([all.agents.map(one => [one.id, one.program, one.person.display_name]), all.clients.map(one => one.name)],
    [[[f.pedros.connection, "Codex", "Pedro Sanz"], [f.beas.connection, "Claude Code", "Bea Olmo"]], ["Hotel Cala Surna", "Panadería Calamiga"]]);
  const some = async search => { const body = await f.all(search); return [body.total, body.lines.map(one => one.agent.program + " " + one.client.name), body.agents.length, body.clients.length]; };
  assert.deepEqual(await some("?agent=" + f.beas.connection), [1, ["Claude Code Panadería Calamiga"], 2, 2], "what there is to choose stays whole");
  assert.deepEqual(await some("?client=" + f.bakery), [2, ["Codex Panadería Calamiga", "Claude Code Panadería Calamiga"], 2, 2]);
  assert.deepEqual(await some(`?client=${f.hotel}&agent=${f.beas.connection}`), [0, [], 2, 2]);
});

test("a client taken away goes from the list and from its count, for its person and for whoever administers, and comes back with it", async t => {
  const f = await office(t);
  await f.reads(BEA, f.bakery, f.beas); await f.reads(BEA, f.hotel, f.beas);
  for (const less of [["clientes.leer"], ["context.leer"], []]) {
    await f.give(BEA, f.bakery, ...less);
    const { total, lines } = await f.own(BEA);
    assert.deepEqual([total, lines], [0, []], less.join() || "nothing");
  }
  await f.give(BEA, f.hotel, ...READS);
  assert.deepEqual((await f.own(BEA)).lines.map(one => one.client.name), ["Hotel Cala Surna"]);
  assert.equal((await f.all()).total, 2, "whoever administers goes by their own");
  await f.give(OWNER, f.hotel, ...READS);
  const all = await f.all(), asked = await f.all("?client=" + f.bakery);
  assert.deepEqual([all.total, all.clients.map(one => one.name), asked.total, asked.lines], [1, ["Hotel Cala Surna"], 0, []]);
  assert.doesNotMatch(JSON.stringify([all, asked]), new RegExp(`Calamiga|${f.bakery}`), "nor that there is another one");
  await f.give(OWNER, f.hotel);
  assert.deepEqual(await f.all(), { schema_version: SCHEMA, days: 30, total: 0, lines: [], asked: { total: 0, lines: [] }, changes: { total: 0, lines: [] }, agents: [], clients: [] });
  await f.give(OWNER, [f.bakery, f.hotel], ...READS);
  assert.equal((await f.all()).total, 2);
  assert.equal((await f.as(OWNER, "PATCH", "/api/admin/client-registry/" + f.hotel, { version: 1, state: "archived" })).status, 200);
  assert.deepEqual((await f.all()).lines.map(one => one.client.name), ["Panadería Calamiga"], "nobody reads the texts of an archived one");
});

test("an agent whose person has left goes on in the record, a name with an address does not go out, and one of Plane is found", async t => {
  const f = await office(t);
  await f.reads(BEA, f.bakery, f.beas); await f.reads(PEDRO, f.bakery, f.pedros);
  await f.db.run("UPDATE oiksys_users SET status='disabled' WHERE id=$1", [BEA]);
  await f.db.run("UPDATE identities SET name='pedro@example.com' WHERE user_id=$1", [PEDRO]);
  const people = async () => Object.fromEntries((await f.all()).lines.map(one => [one.agent.program, one.person.display_name]));
  assert.deepEqual(await people(), { "Claude Code": "Bea Olmo", Codex: "" });
  // Other characters that are read as the same sign.
  for (const sign of ["\uff20", "\ufe6b"]) {
    await f.db.run("UPDATE identities SET name=$2 WHERE user_id=$1", [PEDRO, `pedro${sign}example.com`]);
    assert.deepEqual(await people(), { "Claude Code": "Bea Olmo", Codex: "" }, sign);
  }
  await f.db.run("UPDATE oiksys_users SET plane_user_id=$2 WHERE id=$1", [PEDRO, PLANE]); await f.db.run("INSERT INTO identities VALUES ($1, 'Pedro de Plane', false)", [PLANE]);
  assert.deepEqual(await people(), { "Claude Code": "Bea Olmo", Codex: "Pedro de Plane" });
});

test("only somebody of the team with a session, only reading, and only whoever administers has everybody's", async t => {
  const f = await office(t), code = async (...what) => { const { status, body } = await f.as(...what); return [status, body.error?.code ?? body.error]; };
  assert.deepEqual([await code(GUEST, "GET", OWN), await code(GUEST, "GET", ALL), await code(BEA, "GET", ALL)], [[403, "forbidden"], [403, "forbidden"], [403, "forbidden"]]);
  for (const path of [OWN, ALL]) for (const method of ["POST", "DELETE"]) assert.deepEqual(await code(OWNER, method, path, {}), [405, "method_not_allowed"]);
  for (const search of ["?agent=1", "?client=x", "?other=1", `?client=${f.bakery}&client=${f.hotel}`]) for (const path of [OWN, ALL]) assert.deepEqual(await code(OWNER, "GET", path + search), [400, "invalid_request"], search);
  for (const path of [OWN, ALL]) assert.equal((await fetch(f.base + path)).status, 401);
  // The connector, with the credential that lets it read for an agent.
  for (const path of [OWN, ALL]) assert.equal((await f.agent(BEA, null, { method: "GET", path })).status, 401, "no service");
  assert.equal((await f.as(BEA, "GET", OWN)).stored, "private, no-store");
  const card = "/api/bff/v1/proposal-card?id=" + randomUUID();
  assert.deepEqual(await code(GUEST, "GET", card), [403, "forbidden"]);
  assert.equal((await fetch(f.base + card)).status, 401);
  assert.equal((await f.agent(BEA, null, { method: "GET", path: card })).status, 401);
  assert.equal((await f.as(BEA, "GET", card)).stored, "private, no-store");
});

test("whoever stops administering while the answer is prepared does not get it", async t => {
  const f = await office(t), everybodys = () => f.as(PEDRO, "GET", ALL), role = to => f.db.run("INSERT INTO role_assignments VALUES ($1, $2, $3, 0) ON CONFLICT (user_id) DO UPDATE SET role = excluded.role", [PEDRO, to, OWNER]);
  await f.reads(BEA, f.bakery, f.beas); await role("admin");
  assert.equal((await everybodys()).body.total, 1);
  // Between knowing who they are and the transaction that reads the lines.
  const tx = f.db.tx; let between = false;
  f.db.tx = async function (...what) { if (!between && new Error().stack.includes("everybody")) { between = true; await role("studio"); } return tx.apply(this, what); };
  t.after(() => { f.db.tx = tx; });
  const { status, body } = await everybodys();
  assert.deepEqual([between, status, body], [true, 403, { error: { code: "forbidden" } }]);
});

test("no more than a hundred lines go out, saying how many there are, and choosing an agent and a client gives the rest", async t => {
  const f = await office(t), some = Array.from({ length: 5 }, () => randomUUID());
  for (let day = 0; day < 25; day++) for (const connection of some) await f.db.run("INSERT INTO oiksys_context_reads (person_id, connection_id, program, client_id, versions, at) VALUES ($1, $2, 'Claude Code', $3, '[]', $4)", [BEA, connection, f.bakery, f.clock.now - day * DAY]);
  const all = await f.all();
  assert.deepEqual([all.total, all.lines.length, READS_MOST, all.agents.length], [125, 100, 100, 5]);
  const one = await f.all(`?agent=${some[0]}&client=${f.bakery}`);
  assert.deepEqual([one.total, one.lines.length], [25, 25]);
});
