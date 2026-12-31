// Whoever wrote a text of «Lo que sabemos» is told when somebody else changes it (docs/contracts/oiksys-context-v1.md, «Telling
// whoever wrote it»): what the server says, over HTTP in an invented company, and what Inicio does with it, without a browser.
// The page itself is in tests/context-changes-page.test.mjs. Also against a real PostgreSQL, with OIKSYS_TEST_PG_URL.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

process.env.OIKSYS_INSTALLATION_DIR = fileURLToPath(new URL("../deploy/workshop/", import.meta.url));
const { MATRIX } = await import("../src/installation-roles.mjs"), { DAY, company } = await import("../test-support/context-company.mjs");
const { ContextStore } = await import("../src/context.mjs"), { listsOf } = await import("../public/_frame/v1/home-model.js"), { changeRows, changesSeen, createChanged } = await import("../public/_frame/v1/context-changes.js");

const [OWNER, AUTHOR, EDITOR, OTHER, GUEST] = [1, 2, 3, 4, 5].map(n => `00000000-0000-4000-8000-00000000000${n}`);
const NAMES = { [OWNER]: "Luis Pardo", [AUTHOR]: "Julia Olmo", [EDITOR]: "Nuria Vidal", [OTHER]: "Pedro Sanz", [GUEST]: "Clara Prado" };
const READS = ["clientes.leer", "context.leer"], ALL = [...READS, "context.editar", "context.confirmar"], CHANGES = "/api/bff/v1/context-changes", SCHEMA = "oiksys.context.v1";
const said = (text, title = "Cómo se piden las vacaciones") => ({ title, text }), OLD = said("Por correo, a Luis."), NEW = said("En la hoja de la entrada."), LAST = said("En la hoja de la entrada, con un mes.", "Pedir las vacaciones");
const matrix = { ...MATRIX, roles: [...MATRIX.roles, { ...MATRIX.roles.find(role => role.id === "carpentry"), id: "office", label: "Oficina" }] };

/** Luis is the owner. Julia, Nuria and Pedro write and confirm of the office, and Clara is a guest. Every write is a minute later than the one before. */
async function office(t) {
  const f = await company(t, { names: NAMES, guests: [GUEST], roles: { [EDITOR]: "office", [OTHER]: "office" }, matrix }), place = await f.client("La oficina");
  for (const who of [AUTHOR, EDITOR, OTHER]) await f.give(who, place, ...ALL);
  const ok = async sent => { const got = await sent; assert.equal(got.status, 200, JSON.stringify(got.body)); return got.body; };
  const write = (who, id, version, words) => { f.clock.now += 60_000; return ok(f.write(who, place, id, version, words)); }, confirm = (who, id, version) => { f.clock.now += 60_000; return ok(f.confirm(who, place, id, version)); };
  const told = async who => { const body = await ok(f.as(who, "GET", CHANGES)); assert.equal(body.schema_version, SCHEMA); return body.changes; };
  /** Who is told, and the version each one is told of. */
  const whom = async () => { const all = {}; for (const who of [OWNER, AUTHOR, EDITOR, OTHER]) for (const { version, by } of await told(who)) all[NAMES[who]] = [...all[NAMES[who]] ?? [], [version, by.display_name]]; return all; };
  return { ...f, place, write, confirm, told, whom, ok, when: () => new Date(f.clock.now).toISOString() };
}

test("one line for each text, however many times it was changed, with the last change", async t => {
  const f = await office(t), id = randomUUID(), other = randomUUID();
  await f.write(AUTHOR, id, 0, OLD); await f.write(AUTHOR, other, 0, said("A las nueve.", "Cuándo se abre"));
  assert.deepEqual(await f.told(AUTHOR), []);
  await f.write(EDITOR, id, 1, NEW);
  const change = { id, version: 2, title: NEW.title, was: null, client: { id: f.place, name: "La oficina" }, by: { id: EDITOR, display_name: "Nuria Vidal" }, at: f.when() };
  assert.deepEqual(await f.told(AUTHOR), [change]);
  await f.write(EDITOR, id, 2, LAST);
  const last = { ...change, version: 3, title: LAST.title, was: OLD.title, at: f.when() };
  assert.deepEqual(await f.told(AUTHOR), [last]);
  await f.write(OTHER, other, 1, said("A las diez.", "Cuándo se abre"));
  assert.deepEqual((await f.told(AUTHOR)).map(one => [one.id, one.by.display_name]), [[other, "Pedro Sanz"], [id, "Nuria Vidal"]], "the newest first");
  // It goes away with the text, and by itself when a month has gone by, which is longer than a session.
  await f.ok(f.remove(AUTHOR, f.place, other, 2));
  assert.deepEqual(await f.told(AUTHOR), [last]);
  const after = async days => (await new ContextStore(f.db, f.server.permisosStore, () => Date.parse(last.at) + days * DAY).changes(AUTHOR)).changes.length;
  assert.deepEqual([await after(29), await after(30)], [1, 0]);
});

test("it is told to whoever wrote what was replaced, never to whoever makes the change, and confirming is not a change", async t => {
  const f = await office(t), id = randomUUID();
  await f.write(AUTHOR, id, 0, OLD);
  await f.confirm(EDITOR, id, 1);
  assert.deepEqual(await f.whom(), {}, "confirming what Julia wrote tells her nothing");
  await f.write(EDITOR, id, 1, NEW);
  const once = await f.told(AUTHOR);
  assert.deepEqual(await f.whom(), { "Julia Olmo": [[2, "Nuria Vidal"]] });
  await f.confirm(EDITOR, id, 2); await f.confirm(OTHER, id, 2);
  assert.deepEqual(await f.told(AUTHOR), once, "nor does it move the line there was, not even its hour");
  // Of two who wrote it, each one is told of what the others did, and not of their own.
  await f.write(OTHER, id, 2, LAST);
  assert.deepEqual(await f.whom(), { "Julia Olmo": [[3, "Pedro Sanz"]], "Nuria Vidal": [[3, "Pedro Sanz"]] });
  await f.confirm(EDITOR, id, 3);
  assert.deepEqual(await f.whom(), { "Julia Olmo": [[3, "Pedro Sanz"]] }, "whoever has confirmed what it says now knows it");
  await f.write(AUTHOR, id, 3, OLD);
  assert.deepEqual(await f.whom(), { "Nuria Vidal": [[4, "Julia Olmo"]], "Pedro Sanz": [[4, "Julia Olmo"]] });
});

test("an approved answer that replaces a text is told to whoever wrote it, with the hour of the approval, and not to whoever approves it", async t => {
  const f = await office(t), id = randomUUID(), mine = randomUUID(), at = (one, step = "") => `/api/bff/v1/requests/${one}${step}`;
  await f.write(AUTHOR, id, 0, OLD); await f.write(EDITOR, mine, 0, said("A las nueve.", "Cuándo se abre"));
  // Julia asks the office. Pedro drafts, days pass, and Nuria approves it in the place of a text.
  async function replaces(text, words) {
    const asked = randomUUID();
    await f.ok(f.as(AUTHOR, "PUT", at(asked), { client_id: f.place, area: "office", question: "¿Sigue igual?", about: null }));
    const draft = await f.ok(f.as(OTHER, "PUT", at(asked, "/draft"), { draft_id: null, ...words }));
    assert.deepEqual(await f.whom(), before, "a draft changes nothing yet");
    f.clock.now += 3 * DAY;
    const { request } = await f.ok(f.as(EDITOR, "GET", at(asked)));
    await f.ok(f.as(EDITOR, "POST", at(asked, "/approve"), { draft_id: draft.request.draft.id, known: request.review.known, choice: "replaces", text_id: text }));
  }
  let before = {};
  await replaces(id, NEW);
  assert.deepEqual((await f.told(AUTHOR)).map(one => [one.version, one.by.display_name, one.at]), [[2, "Pedro Sanz", f.when()]]);
  before = await f.whom();
  await replaces(mine, said("A las diez.", "Cuándo se abre"));
  assert.deepEqual(await f.whom(), before, "Nuria approved the change of her own words: she knows");
});

test("only while they may read that text: without the client, without the permission or with the client archived, not even the title", async t => {
  const f = await office(t), id = randomUUID(), other = await f.client("Almacén"), there = randomUUID();
  await f.give(AUTHOR, [f.place, other], ...ALL); await f.give(EDITOR, [f.place, other], ...ALL);
  await f.write(AUTHOR, id, 0, OLD); await f.write(EDITOR, id, 1, NEW);
  await f.ok(f.as(AUTHOR, "PUT", f.at(other, there), { version: 0, ...OLD })); await f.ok(f.as(EDITOR, "PUT", f.at(other, there), { version: 1, ...NEW }));
  const of = async () => (await f.told(AUTHOR)).map(one => one.client.name).sort();
  assert.deepEqual(await of(), ["Almacén", "La oficina"]);
  for (const allowed of [["clientes.leer"], ["context.leer"], ["clientes.leer", "context.editar", "context.confirmar"], []]) {
    await f.give(AUTHOR, [f.place, other], ...allowed);
    assert.deepEqual((await f.as(AUTHOR, "GET", CHANGES)).body, { schema_version: SCHEMA, changes: [] }, allowed.join(" ") || "nothing");
  }
  await f.give(AUTHOR, other, ...READS);
  assert.deepEqual(await of(), ["Almacén"], "of the one she still has, and with reading it alone");
  assert.equal((await f.as(OWNER, "PATCH", "/api/admin/client-registry/" + other, { version: 1, state: "archived" })).status, 200);
  assert.deepEqual(await of(), []);

  const refused = async (who, method, path, body) => { const got = await f.as(who, method, path, body); return [got.status, got.body.error?.code ?? got.body.error]; };
  assert.deepEqual([await refused(GUEST, "GET", CHANGES), await refused(AUTHOR, "GET", CHANGES + "?x=1"), await refused(AUTHOR, "POST", CHANGES, {})], [[403, "forbidden"], [400, "invalid_request"], [405, "method_not_allowed"]]);
  assert.equal((await fetch(f.base + CHANGES)).status, 401);
  assert.equal((await f.as(AUTHOR, "GET", CHANGES)).stored, "private, no-store");
});

test("the agent of a person is told nothing: what it reads is the same, and the route is not for it", async t => {
  const f = await office(t), id = randomUUID();
  await f.write(AUTHOR, id, 0, OLD); await f.write(EDITOR, id, 1, NEW);
  const { body } = await f.agent(AUTHOR, f.place);
  assert.deepEqual([Object.keys(body), Object.keys(body.texts[0])], [["schema_version", "client", "card", "texts", "seen_by"], ["id", "version", "title", "text", "written_by", "written_at", "confirmed", "holds_today", "last_confirmed"]]);
  assert.deepEqual((await f.agent(AUTHOR, null)).body, { schema_version: SCHEMA, clients: [{ id: f.place, name: "La oficina", texts: 1 }] });
  for (const method of ["GET", "POST"]) assert.equal((await f.agent(AUTHOR, null, { path: CHANGES, method })).status, 401);
});

// ── Inicio, without a browser ──
const OFFICE = { id: "cl_office", name: "La oficina" }, BY = { id: "nuria", display_name: "Nuria Vidal" }, NOON = "2026-12-29T11:00:00.000Z";
const change = (version, more) => ({ id: "one", version, title: OLD.title, was: null, client: OFFICE, by: BY, at: NOON, ...more });
const stored = () => { const kept = new Map(); return { getItem: key => kept.get(key) ?? null, setItem: (key, value) => kept.set(key, value) }; }, tick = () => new Promise(done => setTimeout(done));

test("the line says who changed which text, of which client and when; once seen it is not new, and a later change is", () => {
  const seen = changesSeen("julia", stored()), rows = (...changes) => changeRows({ schema_version: SCHEMA, changes }, { seen: seen.has });
  const [line] = rows(change(2));
  assert.deepEqual([line.key, line.kind, line.title, line.context, line.at, line.client, line.actions], ["context:one", "notice", OLD.title, "La oficina · Lo cambió Nuria Vidal", NOON, OFFICE, ["see"]]);
  const [renamed] = rows(change(2, { title: LAST.title, was: OLD.title, by: { id: "x", display_name: "" } }));
  assert.deepEqual([renamed.title, renamed.context], [OLD.title, "La oficina · Lo cambió alguien del equipo"], "by the title they know");
  const lists = (...changes) => { const { mine, arrived, seen: read } = listsOf(rows(...changes)); return [mine.length, arrived.length, read.length]; };
  assert.deepEqual(lists(change(2)), [0, 1, 0]);
  seen.add(change(2));
  assert.deepEqual([lists(change(2)), lists(change(3))], [[0, 0, 1], [0, 1, 0]]);
  for (const other of [null, {}, { schema_version: "other", changes: [] }, { schema_version: SCHEMA }]) assert.throws(() => changeRows(other, { seen: seen.has }), { status: 502 });
});

test("opening it shows what the text says now, and only that counts as seen", async () => {
  const words = version => ({ id: "one", version, ...NEW }), page = texts => ({ schema_version: SCHEMA, client: OFFICE, texts }), seen = [];
  let answer = async () => page([words(2)]), left = 0, asked = 0;
  const changed = createChanged({ read: url => { asked++; assert.equal(url, "/api/bff/v1/clients/cl_office/context"); return answer(); }, seen: one => seen.push(one.version), left: () => { left++; } });
  const row = version => ({ id: "one", client: OFFICE, version }), state = () => [changed.state().kind, changed.state().text?.version ?? null];
  assert.equal(changed.open(row(2)).kind, "loading");
  assert.deepEqual(seen, [], "not before it can be read");
  changed.open(row(2)); await tick();
  assert.deepEqual([state(), seen, asked], [["ready", 2], [2], 1], "it is not asked for at each drawing");
  // It changes again while it is open: the list brings it, and it is read again.
  answer = async () => page([words(3)]);
  changed.open(row(3)); await tick(); changed.open(row(3)); await tick();
  assert.deepEqual([state(), seen, asked], [["ready", 3], [2, 3], 2]);
  // Without an answer, what was read stays, unless they come back after a while.
  answer = async () => { throw new Error("lost"); };
  await changed.look(); assert.deepEqual(state(), ["ready", 3]);
  await changed.look(true); assert.deepEqual([state(), left, seen.length], [["down", null], 0, 2]);
  // Deleted, or not theirs any more: nothing of it stays, and the list is asked again.
  for (const [n, gone] of [async () => page([]), async () => { throw Object.assign(new Error("no"), { status: 404 }); }, async () => { throw Object.assign(new Error("no"), { status: 403 }); }].entries()) {
    answer = async () => page([words(3)]); await changed.look();
    answer = gone; await changed.look();
    assert.deepEqual([state(), left], [["gone", null], n + 1]);
  }
  // An answer that comes after they closed it is of nobody.
  answer = async () => { await tick(); return page([words(4)]); };
  const late = changed.look(); changed.leave(); await late;
  assert.deepEqual([changed.state(), seen.includes(4)], [null, false]);
});
