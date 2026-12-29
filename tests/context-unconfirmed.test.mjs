// «Sin confirmar» in «Te toca» (docs/contracts/oiksys-context-v1.md, «What nobody has confirmed»): who sees which texts, over HTTP in
// an invented company, and what Inicio does with them, without a browser. The page itself is in tests/context-unconfirmed-page.test.mjs.
// Also against a real PostgreSQL, with OIKSYS_TEST_PG_URL.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

process.env.OIKSYS_INSTALLATION_DIR = fileURLToPath(new URL("../deploy/workshop/", import.meta.url));
const { company } = await import("../test-support/context-company.mjs"), { UNCONFIRMED_MOST } = await import("../src/context.mjs");
const { GROUPS, byClient, listsOf } = await import("../public/_frame/v1/home-model.js"), { createHome } = await import("../public/_frame/v1/home-state.js");
const { createUnconfirmed, unconfirmedRows } = await import("../public/_frame/v1/context-unconfirmed.js");

const [OWNER, CONFIRMER, WRITER, OTHER, READER, GUEST] = [1, 2, 3, 4, 5, 6].map(n => `00000000-0000-4000-8000-00000000000${n}`);
const NAMES = { [OWNER]: "Luis Pardo", [CONFIRMER]: "Nuria Vidal", [WRITER]: "Julia Olmo", [OTHER]: "Pedro Sanz", [READER]: "Iris Mora", [GUEST]: "Clara Prado" }, TEAM = [OWNER, CONFIRMER, WRITER, OTHER, READER];
const READS = ["clientes.leer", "context.leer"], WRITES = [...READS, "context.editar"], CONFIRMS = [...READS, "context.confirmar"], ALL = [...WRITES, "context.confirmar"];
const LIST = "/api/bff/v1/context-unconfirmed", SCHEMA = "oiksys.context.v1", words = title => ({ title, text: "Lo que se sabe hoy." });

/** Two clients. Nuria confirms and writes in both, Julia only writes, Pedro confirms only in the store, Iris reads and Luis has nothing. */
async function office(t) {
  const f = await company(t, { names: NAMES, guests: [GUEST] }), place = await f.client("La oficina"), store = await f.client("Almacén"), clients = [place, store];
  await f.give(OWNER, clients); await f.give(CONFIRMER, clients, ...ALL); await f.give(WRITER, clients, ...WRITES); await f.give(OTHER, store, ...CONFIRMS); await f.give(READER, clients, ...READS);
  const ok = async sent => { const got = await sent; assert.equal(got.status, 200, JSON.stringify(got.body)); return got.body; };
  const later = () => { f.clock.now += 60_000; };
  const write = async (who, client, title, id = randomUUID(), version = 0) => { later(); await ok(f.write(who, client, id, version, words(title))); return id; };
  const confirm = async (who, client, id, version) => { later(); await ok(f.confirm(who, client, id, version)); };
  const list = async who => { const body = await ok(f.as(who, "GET", LIST)); assert.deepEqual([Object.keys(body), body.schema_version], [["schema_version", "total", "unconfirmed"], SCHEMA]); return body; };
  /** The titles that each one has, with the number, and that they are the ones with «Confirmar» in the page of each client: neither says more than the other. */
  async function whom() {
    const all = {};
    for (const who of TEAM) {
      const { total, unconfirmed } = await list(who), pages = await Promise.all(clients.map(client => f.page(who, client)));
      const buttons = pages.flatMap(({ status, body }) => (status === 200 ? body.texts.filter(text => text.may.confirm && !text.confirmed).map(text => `${text.id}:${text.version}`) : []));
      assert.deepEqual(unconfirmed.map(one => `${one.id}:${one.version}`).sort(), buttons.sort(), NAMES[who]);
      assert.equal(total, unconfirmed.length);
      if (total) all[NAMES[who]] = unconfirmed.map(one => one.title);
    }
    return all;
  }
  return { ...f, place, store, clients, write, confirm, list, whom, ok, when: () => new Date(f.clock.now).toISOString() };
}

test("whoever may confirm has it, of the clients where they may: not whoever only writes or reads, nor of another client", async t => {
  const f = await office(t);
  const pays = await f.write(WRITER, f.place, "Cómo paga"), at = f.when();
  await f.write(WRITER, f.store, "Quién abre");
  assert.deepEqual(await f.whom(), { "Nuria Vidal": ["Cómo paga", "Quién abre"], "Pedro Sanz": ["Quién abre"] });
  assert.deepEqual((await f.list(CONFIRMER)).unconfirmed[0], { id: pays, version: 1, title: "Cómo paga", client: { id: f.place, name: "La oficina" }, by: { id: WRITER, display_name: "Julia Olmo" }, at });
  for (const who of [WRITER, READER, OWNER]) assert.deepEqual(await f.list(who), { schema_version: SCHEMA, total: 0, unconfirmed: [] }, NAMES[who]);
  // Each permission that is taken away takes it, and its count.
  for (const less of [["context.leer", "context.confirmar"], ["clientes.leer", "context.confirmar"], WRITES, []]) {
    await f.give(CONFIRMER, f.place, ...less);
    assert.deepEqual(await f.list(CONFIRMER), { schema_version: SCHEMA, total: 0, unconfirmed: [] }, less.join(" ") || "nothing");
  }
  await f.give(CONFIRMER, f.store, ...CONFIRMS);
  assert.deepEqual(await f.whom(), { "Nuria Vidal": ["Quién abre"], "Pedro Sanz": ["Quién abre"] });
  assert.equal((await f.as(OWNER, "PATCH", "/api/admin/client-registry/" + f.store, { version: 1, state: "archived" })).status, 200);
  assert.deepEqual(await f.whom(), {}, "of an archived one, nobody");
});

test("it counts while its last version is not confirmed, whoever wrote it, and once confirmed it goes from everybody's list", async t => {
  const f = await office(t), id = await f.write(WRITER, f.store, "Quién abre"), mine = await f.write(CONFIRMER, f.store, "Quién cierra");
  assert.deepEqual(await f.whom(), { "Nuria Vidal": ["Quién abre", "Quién cierra"], "Pedro Sanz": ["Quién abre", "Quién cierra"] }, "also what she wrote");
  await f.confirm(OTHER, f.store, id, 1);
  assert.deepEqual(await f.whom(), { "Nuria Vidal": ["Quién cierra"], "Pedro Sanz": ["Quién cierra"] });
  await f.confirm(CONFIRMER, f.store, mine, 1);
  assert.deepEqual(await f.whom(), {});
  // Changed after it was confirmed, it is not confirmed as it is now.
  await f.write(WRITER, f.store, "Quién abre y a qué hora", id, 1);
  const [again] = (await f.list(OTHER)).unconfirmed;
  assert.deepEqual([again.version, again.title, again.by.display_name, again.at], [2, "Quién abre y a qué hora", "Julia Olmo", f.when()]);
  await f.confirm(CONFIRMER, f.store, id, 2); await f.confirm(OTHER, f.store, id, 2);
  assert.deepEqual(await f.whom(), {});
  const wrong = await f.write(WRITER, f.place, "Un error");
  await f.ok(f.remove(WRITER, f.place, wrong, 1));
  assert.deepEqual(await f.whom(), {}, "what was deleted is not here");
});

test("the oldest first and fifty at most, with how many there are of theirs alone", async t => {
  const f = await office(t), many = UNCONFIRMED_MOST + 3;
  for (let n = 1; n <= many; n++) await f.write(WRITER, f.place, "Nota " + n);
  await f.write(WRITER, f.store, "Del almacén");
  const { total, unconfirmed } = await f.list(CONFIRMER);
  assert.deepEqual([total, unconfirmed.length, unconfirmed[0].title, unconfirmed.at(-1).title], [many + 1, UNCONFIRMED_MOST, "Nota 1", "Nota " + UNCONFIRMED_MOST]);
  assert.deepEqual([(await f.list(OTHER)).total, (await f.list(WRITER)).total], [1, 0], "the number says nothing of the clients they do not see");
  await f.confirm(CONFIRMER, f.place, unconfirmed[0].id, 1);
  const next = await f.list(CONFIRMER);
  assert.deepEqual([next.total, next.unconfirmed[0].title, next.unconfirmed.at(-1).title], [many, "Nota 2", "Nota " + (UNCONFIRMED_MOST + 1)]);
});

test("the route is of the team, only reads and admits no parameters, and an agent does not have it", async t => {
  const f = await office(t), refused = async (who, method, path, body) => { const got = await f.as(who, method, path, body); return [got.status, got.body.error?.code ?? got.body.error]; };
  assert.deepEqual([await refused(GUEST, "GET", LIST), await refused(CONFIRMER, "GET", LIST + "?x=1"), await refused(CONFIRMER, "POST", LIST, {})], [[403, "forbidden"], [400, "invalid_request"], [405, "method_not_allowed"]]);
  assert.equal((await fetch(f.base + LIST)).status, 401);
  assert.equal((await f.as(CONFIRMER, "GET", LIST)).stored, "private, no-store");
  assert.equal((await f.agent(CONFIRMER, null, { path: LIST, method: "GET" })).status, 401);
});

// ── Inicio, without a browser ──
const PLACE = { id: "cl_office", name: "La oficina" }, NOON = "2026-12-29T11:00:00.000Z", CLIENTS = "/next/clientes/", tick = () => new Promise(done => setTimeout(done));
const line = (id, more) => ({ id, version: 1, title: "Texto " + id, client: PLACE, by: { id: "julia", display_name: "Julia Olmo" }, at: NOON, ...more });
const answer = (lines, total = lines.length) => ({ schema_version: SCHEMA, total, unconfirmed: lines });

test("each one is a row of «Te toca» with its client and who wrote it, after what has a day and before the tasks that have none", () => {
  const rows = unconfirmedRows(answer([line("a"), line("b", { by: { id: "nuria", display_name: "Nuria Vidal" } }), line("c", { by: { id: "x", display_name: "" } })]), { me: "nuria", page: CLIENTS });
  assert.deepEqual(rows.map(one => [one.key, one.label, one.context]), [["unconfirmed:a", "Sin confirmar", "La oficina · Lo escribió Julia Olmo"], ["unconfirmed:b", "Sin confirmar", "La oficina · Lo escribiste tú"], ["unconfirmed:c", "Sin confirmar", "La oficina · Lo escribió alguien del equipo"]]);
  const task = (id, due, more) => ({ key: "tasks:" + id, source: "tasks", id, kind: "work", title: id, client: null, due, ...more });
  const lists = listsOf([...rows, task("someday", null), task("far", "2027-06-01"), task("late", "2026-12-01"), { ...task("asked", null), key: "requests:asked", source: "requests", kind: "decision", waits: true }], { now: new Date(NOON) });
  assert.deepEqual(lists.mine.map(group => [group.id, group.rows.length]), [["first", 1], ["today", 1], ["later", 1], ["unconfirmed", 3], ["undated", 1]]);
  assert.ok(lists.mine.every(({ id }) => GROUPS.includes(id)));
  // Beside the client, in Clientes: the same ones, that open where the text is.
  const beside = byClient(lists, [PLACE]).get(PLACE.id);
  assert.deepEqual([beside.length, beside[0].title, beside[0].label, beside[0].href], [3, "Texto a", "Sin confirmar", CLIENTS + "?cliente=cl_office&texto=a&version=1"]);
  for (const other of [null, {}, { ...answer([]), schema_version: "other" }, { schema_version: SCHEMA, unconfirmed: [] }, { schema_version: SCHEMA, total: 0 }]) assert.throws(() => unconfirmedRows(other, { me: "", page: CLIENTS }), { status: 502 });
});

test("how many are left is said, and those that do not come count in «Te toca»", async () => {
  const home = createHome({ sources: { unconfirmed: async () => unconfirmedRows(answer([line("a"), line("b")], 9), { me: "", page: CLIENTS }) }, send: async () => assert.fail(), address: { search: () => "", push() {}, replace() {} } });
  await home.start();
  assert.deepEqual([home.beyond(), home.left(), home.lacks().more], [{ mine: 7, arrived: 0 }, null, [{ id: "unconfirmed" }]]);
});

/** The panel of one text, with what the server answers to each thing. */
function opened({ texts, sent = async () => ({ status: 200, body: {} }) }) {
  const did = [], writes = [], page = { now: texts };
  const pending = createUnconfirmed({ me: "nuria", finished: id => did.push("finished " + id), left: () => did.push("left"), send: async (...what) => { writes.push(what); return sent(page); },
    read: async url => { assert.equal(url, "/api/bff/v1/clients/cl_office/context"); return { schema_version: SCHEMA, client: PLACE, texts: page.now }; } });
  const row = version => ({ id: "a", client: PLACE, version });
  return { pending, page, did, writes, open: async (version = 1) => { pending.open(row(version)); await tick(); } };
}
const text = (version, more) => ({ id: "a", version, title: "Cómo paga", text: "Versión " + version, confirmed: null, may: { edit: true, confirm: true }, ...more }), by = id => ({ by: { id, display_name: id }, at: NOON });

test("«Confirmar» sends the version in front, once, and the row leaves when the server says yes", async () => {
  const f = opened({ texts: [text(1)] });
  await f.open();
  assert.deepEqual([f.pending.state().kind, f.did], ["ready", []]);
  await Promise.all([f.pending.confirm(), f.pending.confirm()]);
  assert.deepEqual([f.writes, f.did], [[["/api/bff/v1/clients/cl_office/context/a/confirm", { version: 1 }]], ["finished a"]]);
});

test("nothing is confirmed unread: if it has changed, the new words are in front and it is said", async () => {
  const f = opened({ texts: [text(1)], sent: async page => { page.now = [text(2)]; return { status: 409, body: { error: { code: "version_conflict" }, version: 2 } }; } });
  await f.open(); await f.pending.confirm();
  const { text: now, problem, busy } = f.pending.state();
  assert.deepEqual([now.version, problem, busy, f.did], [2, "changed", false, []]);
  // The same when the list brings it while they were reading.
  const g = opened({ texts: [text(1)] });
  await g.open(); g.page.now = [text(2)]; await g.open(2);
  assert.deepEqual([g.pending.state().text.version, g.pending.state().problem, g.did], [2, "changed", []]);
});

test("without an answer it is looked at: confirmed is done, and if it is not known they may press again", async () => {
  const lost = opened({ texts: [text(1)], sent: async page => { page.now = [text(1, { confirmed: by("nuria") })]; throw new Error("no answer"); } });
  await lost.open(); await lost.pending.confirm();
  assert.deepEqual(lost.did, ["finished a"]);
  const never = opened({ texts: [text(1)], sent: async () => { throw new Error("no answer"); } });
  await never.open(); await never.pending.confirm();
  assert.deepEqual([never.pending.state().problem, never.pending.state().busy, never.did], ["unknown", false, []]);
});

test("what somebody else has confirmed, or may not be confirmed or read any more, makes the list be read again", async () => {
  for (const [name, now, status] of [["another", [text(1, { confirmed: by("pedro") })], 500], ["no permission", [text(1, { may: { edit: true, confirm: false } })], 403], ["deleted", [], 404]]) {
    const f = opened({ texts: [text(1)], sent: async page => { page.now = now; return { status, body: { error: { code: "x" } } }; } });
    await f.open(); await f.pending.confirm();
    assert.ok(f.did.length && f.did.every(one => one === "left"), name + ": " + f.did);
    // And when it was so before it was opened.
    const g = opened({ texts: now });
    await g.open();
    assert.deepEqual(g.did, ["left"], name);
  }
});
