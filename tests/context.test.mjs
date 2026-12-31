// What the company knows of a client (docs/contracts/oiksys-context-v1.md): the whole story over HTTP, by the portal and by the
// agent of a person, in an invented company. One command plays it, against a real PostgreSQL with OIKSYS_TEST_PG_URL:
// `node --test --test-global-setup=test-support/tmp.mjs tests/context.test.mjs`
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import test from "node:test";

process.env.OIKSYS_INSTALLATION_DIR = fileURLToPath(new URL("../deploy/workshop/", import.meta.url));
const { parseServices } = await import("../src/permissions.mjs"), { DAY, READ, company: invented } = await import("../test-support/context-company.mjs");

const [OWNER, READER, OTHER, GUEST] = [1, 2, 3, 4].map(n => `00000000-0000-4000-8000-00000000000${n}`);
const NAMES = { [OWNER]: "Luis Pardo", [READER]: "Marta Gil", [OTHER]: "Ana Olmo", [GUEST]: "Clara Prado" };
const MISSING = "cl_" + "0".repeat(26);
const PAYS = { title: "Cómo paga", text: "A 30 días, por transferencia." }, LATER = { ...PAYS, text: "A 45 días, por transferencia." };

/** Luis is the owner, Marta and Ana are of the team and Clara is a guest. */
const company = t => invented(t, { names: NAMES, guests: [GUEST] });
const ALL = ["clientes.leer", "context.leer", "context.editar", "context.confirmar"], READS = ALL.slice(0, 2);
const refused = ({ status, body }) => [status, body.error?.code ?? body.error];
const colleagues = (f, id, client) => f.as(id, "GET", `/api/bff/v1/clients/${client}/colleagues`);
const without = ({ may, ...text }) => text;

test("the story: Luis writes and confirms, Marta and her agent read the same, and both stop on the very next request", async t => {
  const f = await company(t), bakery = await f.client("Panadería Calamiga"), id = randomUUID(), when = new Date(f.clock.now).toISOString();
  await f.give(OWNER, bakery, ...ALL); await f.give(READER, bakery, ...READS);
  assert.deepEqual((await f.page(READER, bakery)).body, { schema_version: "oiksys.context.v1", client: { id: bakery, name: "Panadería Calamiga" }, may_write: false, may_confirm: false, texts: [], deleted: [] });
  const { may_write: writes, may_confirm: confirms, texts: none } = (await f.page(OWNER, bakery)).body;
  assert.deepEqual([writes, confirms, none], [true, true, []], "before there is anything");

  assert.equal((await f.write(OWNER, bakery, id, 0)).status, 200);
  const confirmed = await f.confirm(OWNER, bakery, id, 1), luis = { id: OWNER, display_name: "Luis Pardo" };
  assert.deepEqual(confirmed.body, { schema_version: "oiksys.context.v1", text: { id, version: 1, ...PAYS, written_by: luis, written_at: when, confirmed: { by: luis, at: when },
    holds_today: true, last_confirmed: null, may: { edit: true, confirm: true, delete: true } } });

  const seen = await f.page(READER, bakery), told = await f.agent(READER, bakery);
  assert.deepEqual([seen.status, told.status, seen.stored, told.stored], [200, 200, "private, no-store", "private, no-store"]);
  assert.deepEqual(seen.body.texts, [{ ...confirmed.body.text, may: { edit: false, confirm: false, delete: false } }]);
  assert.deepEqual(told.body, { schema_version: "oiksys.context.v1", client: seen.body.client, card: { line: null, contacts: [] }, texts: seen.body.texts.map(without), seen_by: { names: ["Luis Pardo"], administer: [], more: 0 } });
  assert.deepEqual((await f.agent(READER, null)).body, { schema_version: "oiksys.context.v1", clients: [{ id: bakery, name: "Panadería Calamiga", texts: 1 }] });

  // One change takes the client away. What she may do with the texts stays given, and opens nothing by itself.
  const { version } = (await f.as(OWNER, "GET", "/api/admin/permisos")).body, before = (await f.records()).length;
  assert.equal((await f.as(OWNER, "PUT", "/api/admin/permisos", { version, changes: [{ kind: "persona", user_id: READER, app: "clientes", action: "leer", clients: [] }] })).status, 200);
  const [page, agent] = [await f.page(READER, bakery), await f.agent(READER, bakery)];
  assert.deepEqual([page.status, page.body], [404, { error: { code: "not_found" } }]);
  assert.deepEqual([agent.status, agent.body], [page.status, page.body]);
  assert.equal((await f.records()).length, before, "a refusal leaves no record");
  assert.deepEqual((await f.agent(READER, null)).body.clients, []);
  assert.equal((await f.page(OWNER, bakery)).body.texts.length, 1);

  await f.give(READER, bakery, "clientes.leer");
  assert.deepEqual([refused(await f.page(READER, bakery)), refused(await f.agent(READER, bakery))], [[403, "forbidden"], [403, "forbidden"]]);
});

test("who else sees a client: its colleagues of now by name, apart who administers, and only for whoever sees the same", async t => {
  const [SEES_ALL, LISTED, WITHOUT_TEXTS, LEFT, NAMELESS, ADDRESS] = [5, 6, 7, 8, 9, 10].map(n => `00000000-0000-4000-8000-0000000000${String(n).padStart(2, "0")}`), all = [["clientes", "leer"], ["context", "leer"]];
  const f = await invented(t, { guests: [GUEST], roles: { [SEES_ALL]: "admin", [LISTED]: "admin" }, names: { ...NAMES, [SEES_ALL]: "Marta Roble", [LISTED]: "Álex Admin", [WITHOUT_TEXTS]: "Hugo Sintextos", [LEFT]: "Iria Sefue", [NAMELESS]: "", [ADDRESS]: "olga@taller.test" } });
  const bakery = await f.client("Panadería Calamiga"), hidden = await f.client("Hostal Las Balconadas"), give = async (who, clients, some = all) => {
    const { version } = (await f.as(OWNER, "GET", "/api/admin/permisos")).body, saved = await f.as(OWNER, "PUT", "/api/admin/permisos", { version, changes: some.map(([app, action]) => ({ ...who, app, action, clients })) });
    assert.equal(saved.status, 200, JSON.stringify(saved.body)); }, person = user_id => ({ kind: "persona", user_id });
  await give({ kind: "rol", role: "admin" }, "*");
  // Whoever administers and was given this one by its name is with the ones who were given it.
  await give(person(LISTED), [bakery]);
  for (const id of [READER, OTHER, LEFT, NAMELESS, ADDRESS]) await give(person(id), [bakery]);
  await give(person(WITHOUT_TEXTS), [bakery], [["clientes", "leer"]]);
  const seen = async (id, client = bakery) => { const { status, body } = await f.agent(id, client); return status === 200 ? body.seen_by : [status, body]; };
  async function checkPage(ids) {
    const { status, body } = await colleagues(f, READER, bakery);
    assert.equal(status, 200);
    const names = { ...NAMES, [LISTED]: "Álex Admin", [SEES_ALL]: "Marta Roble", [LEFT]: "Iria Sefue" };
    assert.deepEqual({ ...body, people: body.people.sort((a, b) => a.id.localeCompare(b.id)) }, {
      schema_version: "oiksys.client-colleagues.v1", client_id: bakery, people: ids.sort().map(id => ({ id, name: names[id] })), unnamed: 2,
    }, "the same readers, with no role or identifier of someone without a usable name");
  }
  await checkPage([LISTED, OTHER, LEFT, OWNER, SEES_ALL]);
  assert.deepEqual(await seen(READER), { names: ["Álex Admin", "Ana Olmo", "Iria Sefue"], administer: ["Luis Pardo", "Marta Roble"], more: 2 }, "neither who asks, nor a guest, nor who does not read what is known of it");
  assert.doesNotMatch(JSON.stringify((await f.agent(READER, bakery)).body), /olga@|Hugo|Clara|00000000/, "no address, no identifier and nobody who does not see it");
  assert.deepEqual((await seen(OTHER)).names, ["Álex Admin", "Iria Sefue", "Marta Gil"]);
  // Whoever leaves, and whoever it is taken away from, are not there on the next question. For whoever does not see it, nothing of it: the same as of one that is not there.
  await f.db.run("UPDATE oiksys_users SET status='disabled' WHERE id=$1", [LEFT]);
  await give(person(OTHER), []);
  assert.deepEqual(await seen(READER), { names: ["Álex Admin"], administer: ["Luis Pardo", "Marta Roble"], more: 2 });
  await checkPage([LISTED, OWNER, SEES_ALL]);
  assert.deepEqual([refused(await colleagues(f, OTHER, bakery)), refused(await colleagues(f, GUEST, bakery)), refused(await colleagues(f, WITHOUT_TEXTS, bakery))], [[404, "not_found"], [403, "forbidden"], [403, "forbidden"]]);
  const not = [404, { error: { code: "not_found" } }];
  assert.deepEqual([await seen(OTHER), await seen(READER, hidden), await seen(READER, MISSING), await seen(WITHOUT_TEXTS)], [not, not, not, [403, { error: { code: "forbidden" } }]]);
  assert.deepEqual(await seen(SEES_ALL, hidden), { names: [], administer: ["Luis Pardo"], more: 0 });
  // Whoever gets it, and whoever begins to administer or stops, are as they are now on the very next question.
  await give(person(OTHER), [bakery]);
  await f.db.run("DELETE FROM role_assignments WHERE user_id=$1", [SEES_ALL]);
  assert.deepEqual(await seen(READER), { names: ["Álex Admin", "Ana Olmo"], administer: ["Luis Pardo"], more: 2 });
  await checkPage([LISTED, OTHER, OWNER]);
  // The list of clients and the portal's read of the texts stay as they were.
  assert.deepEqual([Object.keys((await f.agent(READER, null)).body), Object.keys((await f.page(READER, bakery)).body).includes("seen_by")], [["schema_version", "clients"], false]);
});

test("who may: each permission alone, an owner without them, a guest, and a client that is archived, hidden or does not exist", async t => {
  const f = await company(t), bakery = await f.client("Panadería Calamiga"), hidden = await f.client("Hostal Las Balconadas"), id = randomUUID(), own = randomUUID();
  const four = async person => [await f.page(person, bakery), await f.write(person, bakery, id, 1, LATER), await f.confirm(person, bakery, id, 1), await f.remove(person, bakery, id, 9)].map(one => one.status);
  assert.deepEqual(await four(OWNER), [404, 404, 404, 404], "an owner has nothing until it is given");
  await f.give(OWNER, bakery, "clientes.leer");
  assert.deepEqual(await four(OWNER), [403, 403, 403, 403]);
  await f.give(OWNER, bakery, ...ALL);
  await f.write(OWNER, bakery, id, 0);

  for (const [allowed, expected, may] of [
    [[], [404, 404, 404, 404]],
    [ALL.slice(1), [404, 404, 404, 404]],
    [["clientes.leer"], [403, 403, 403, 403]],
    [["clientes.leer", "context.editar"], [403, 403, 403, 403]],
    [["clientes.leer", "context.confirmar"], [403, 403, 403, 403]],
    [READS, [200, 403, 403, 403], { edit: false, confirm: false, delete: false }],
    [[...READS, "context.confirmar"], [200, 403, 200, 403], { edit: false, confirm: true, delete: false }],
    [[...READS, "context.editar"], [200, 200, 403, 403], { edit: true, confirm: false, delete: false }],
  ]) {
    await f.give(OTHER, bakery, ...allowed);
    assert.deepEqual(await four(OTHER), expected, allowed.join(" ") || "nothing");
    assert.equal((await f.agent(OTHER, bakery)).status, expected[0], "her agent, with " + (allowed.join(" ") || "nothing"));
    const { body } = await f.page(OTHER, bakery);
    if (may) assert.deepEqual([body.may_write, body.may_confirm, body.texts[0].may], [may.edit, may.confirm, may]);
  }
  // The text of another is not hers to delete, although she changed it. What she wrote first is, and an owner deletes any.
  f.clock.now += 1000;
  await f.write(OTHER, bakery, own, 0, { title: "Quién decide", text: "Los pedidos, Rosa." });
  assert.equal((await f.write(OWNER, bakery, own, 1, { title: "Quién decide", text: "Los pedidos, Rosa. El resto, su hermano." })).status, 200);
  assert.deepEqual((await f.page(OTHER, bakery)).body.texts.map(text => text.may.delete), [false, true]);
  assert.deepEqual([(await f.remove(OTHER, bakery, own, 2)).status, (await f.remove(OWNER, bakery, id, 2)).status], [200, 200]);

  assert.deepEqual(refused(await f.page(GUEST, bakery)), [403, "forbidden"]);
  assert.deepEqual(refused(await f.agent(GUEST, bakery)), [403, "connection_over"]);
  assert.equal((await fetch(f.base + f.at(bakery))).status, 401);

  // Hidden, archived and invented give the same words by each way, so nobody finds out which one it is.
  const archived = await f.client("Café de la Plazuela");
  await f.give(OWNER, archived, ...ALL); await f.give(OTHER, archived, ...ALL);
  assert.equal((await f.write(OTHER, archived, randomUUID(), 0)).status, 200);
  assert.equal((await f.as(OWNER, "PATCH", "/api/admin/client-registry/" + archived, { version: 1, state: "archived" })).status, 200);
  for (const one of [hidden, archived, MISSING, "cl_no"]) {
    for (const got of [await f.page(OTHER, one), await f.write(OTHER, one, randomUUID(), 0), await f.confirm(OTHER, one, own, 1), await f.remove(OTHER, one, own, 1), await f.agent(OTHER, one), await colleagues(f, OTHER, one)])
      assert.deepEqual([got.status, got.body], [404, { error: { code: "not_found" } }], one);
  }
});

test("the agent of somebody who left, of an earlier generation or without the door reads nothing", async t => {
  const f = await company(t), bakery = await f.client("Panadería Calamiga");
  await f.give(READER, bakery, ...READS);
  assert.deepEqual((await colleagues(f, READER, bakery)).body, { schema_version: "oiksys.client-colleagues.v1", client_id: bakery, people: [], unnamed: 0 });
  assert.equal((await f.agent(READER, bakery)).status, 200);
  assert.deepEqual(refused(await f.agent(READER, bakery, { agents_generation: randomUUID() })), [403, "connection_over"]);
  const { version } = (await f.as(OWNER, "GET", "/api/admin/permisos")).body;
  assert.equal((await f.as(OWNER, "PUT", "/api/admin/permisos", { version, changes: [{ kind: "persona", user_id: READER, app: "mcp", action: "leer", clients: [] }] })).status, 200);
  assert.deepEqual([refused(await f.agent(READER, bakery)), refused(await f.agent(READER, null))], [[403, "forbidden"], [403, "forbidden"]]);
  assert.equal((await f.page(READER, bakery)).status, 200, "the portal does not ask for the door of the agents");
  await f.db.run("UPDATE oiksys_users SET status='disabled' WHERE id=$1", [READER]);
  assert.deepEqual(refused(await f.agent(READER, bakery)), [403, "connection_over"]);
  assert.equal((await f.records()).length, 1);
});

test("the version: editing takes the confirmation off, an earlier one is not confirmed, and a repeated save writes nothing", async t => {
  const f = await company(t), bakery = await f.client("Panadería Calamiga"), hostel = await f.client("Hostal Las Balconadas"), id = randomUUID();
  await f.give(OWNER, bakery, ...ALL);
  const first = await f.write(OWNER, bakery, id, 0);
  assert.deepEqual((await f.write(OWNER, bakery, id, 0, { title: " Cómo paga ", text: PAYS.text + "\r\n" })).body, first.body, "the save whose answer was lost");
  await f.confirm(OWNER, bakery, id, 1);
  f.clock.now += DAY;
  const next = (await f.page(OWNER, bakery)).body.texts[0];
  assert.deepEqual([next.holds_today, next.confirmed.at], [null, "2026-11-12T10:00:00.000Z"], "yesterday it held; today nobody knows");
  assert.deepEqual((await f.write(OWNER, bakery, id, 1)).body.text, next, "a save without a change leaves the confirmation");

  const edited = (await f.write(OWNER, bakery, id, 1, LATER)).body.text;
  assert.deepEqual([edited.version, edited.confirmed, edited.holds_today], [2, null, null]);
  const { id: _, may, last_confirmed, holds_today, ...one } = next;
  assert.deepEqual(edited.last_confirmed, one);
  for (const late of [await f.confirm(OWNER, bakery, id, 1), await f.write(OWNER, bakery, id, 1), await f.remove(OWNER, bakery, id, 1)])
    assert.deepEqual([late.status, late.body], [409, { error: { code: "version_conflict" }, version: 2 }]);
  assert.deepEqual((await f.page(OWNER, bakery)).body.texts, [edited], "nothing of the three was written");
  const again = (await f.confirm(OWNER, bakery, id, 2)).body.text;
  assert.deepEqual([again.confirmed.by.id, again.holds_today, again.last_confirmed], [OWNER, true, null]);

  // Deleted with all it said. Its address does not serve again, and neither does it serve for another client.
  const gone = await f.remove(OWNER, bakery, id, 2), deletion = { by: { id: OWNER, display_name: "Luis Pardo" }, at: "2026-11-13T10:00:00.000Z" };
  assert.deepEqual(gone.body, { schema_version: "oiksys.context.v1", deleted: deletion });
  for (const late of [await f.remove(OWNER, bakery, id, 2), await f.confirm(OWNER, bakery, id, 2), await f.write(OWNER, bakery, id, 0), await f.write(OWNER, bakery, id, 2)])
    assert.deepEqual(refused(late), [404, "not_found"]);
  const { texts, deleted } = (await f.page(OWNER, bakery)).body;
  assert.deepEqual([texts, deleted], [[], [deletion]]);
  for (const table of ["oiksys_context", "oiksys_context_versions", "oiksys_context_confirmations"])
    assert.equal((await f.db.query(`SELECT count(*)::int AS n FROM ${table}`))[0].n, 0, table);
  const other = randomUUID();
  await f.write(OWNER, bakery, other, 0); await f.give(OWNER, hostel, ...ALL);
  assert.deepEqual([refused(await f.write(OWNER, hostel, other, 0)), refused(await f.confirm(OWNER, hostel, other, 1))], [[404, "not_found"], [404, "not_found"]]);
  await assert.rejects(f.db.run("UPDATE oiksys_context_versions SET body='x'"), /append_only/);
});

test("the record: without it there is no answer, and two agents of Marta are told apart", async t => {
  const f = await company(t), bakery = await f.client("Panadería Calamiga"), id = randomUUID(), claude = randomUUID(), codex = randomUUID();
  await f.give(OWNER, bakery, ...ALL); await f.give(READER, bakery, ...READS);
  await f.write(OWNER, bakery, id, 0); await f.confirm(OWNER, bakery, id, 1);
  await f.agent(READER, bakery, { connection: claude });
  await f.write(OWNER, bakery, id, 1, LATER);
  f.clock.now += 60_000;
  await f.agent(READER, bakery, { connection: codex, program: "Codex" });
  const rows = await f.records();
  assert.deepEqual(rows, [
    { person_id: READER, connection_id: claude, program: "Claude Code", client_id: bakery, versions: JSON.stringify([[id, 1]]), at: f.clock.now - 60_000 },
    { person_id: READER, connection_id: codex, program: "Codex", client_id: bakery, versions: JSON.stringify([[id, 2], [id, 1]]), at: f.clock.now }]);
  assert.doesNotMatch(JSON.stringify(rows), /paga|transferencia/);

  await f.db.run("ALTER TABLE oiksys_context_reads ADD CONSTRAINT full_disk CHECK (false) NOT VALID");
  for (const client of [bakery, null]) {
    const got = await f.agent(READER, client);
    assert.deepEqual([got.status, got.body], [503, { error: { code: "unavailable" } }]);
  }
  await f.db.run("ALTER TABLE oiksys_context_reads DROP CONSTRAINT full_disk");
  assert.equal((await f.agent(READER, bakery)).status, 200);
  for (const change of ["UPDATE oiksys_context_reads SET program='x'", "DELETE FROM oiksys_context_reads"]) await assert.rejects(f.db.run(change), /append_only/);
});

test("only the connector asks for an agent, and a badly made request changes nothing", async t => {
  const f = await company(t), bakery = await f.client("Panadería Calamiga"), id = randomUUID();
  await f.give(OWNER, bakery, ...ALL);
  const other = value => f.agent(OWNER, bakery, value);
  assert.deepEqual(refused(await other({ headers: { "x-peer": "" } })), [404, "not_found"]);
  assert.deepEqual(refused(await other({ token: "x".repeat(64) })), [401, "invalid_service"]);
  assert.deepEqual(refused(await other({ method: "GET" })), [405, "method_not_allowed"]);
  assert.deepEqual(refused(await other({ program: "x".repeat(5000) })), [413, "body_too_large"]);
  for (const bad of [{ path: READ + "?x=1" }, { extra: 1 }, { person_id: "luis" }, { connection: "one" }, { program: "" }, { program: null }, { client_id: 3 }, { client_id: undefined }])
    assert.deepEqual(refused(await other(bad)), [400, "invalid_request"], JSON.stringify(bad));
  for (const name of ["crm", "agente"]) assert.throws(() => parseServices(JSON.stringify({ [name]: { token_sha256: "a".repeat(64), apps: ["*"], scopes: ["context:read"] } })));

  const put = (body, headers) => f.as(OWNER, "PUT", f.at(bakery, id), body, headers);
  for (const bad of [null, [], {}, { version: 0 }, { version: 0, ...PAYS, more: 1 }, { version: "0", ...PAYS }, { version: -1, ...PAYS }, { version: 0, ...PAYS, title: " " }, { version: 0, ...PAYS, title: "a\nb" },
    { version: 0, ...PAYS, title: "x".repeat(81) }, { version: 0, ...PAYS, text: "x".repeat(2001) }, { version: 0, ...PAYS, text: "a\u0000b" },
    // Nobody can see these: a zero-width space, a filler letter and an empty Braille cell.
    { version: 0, ...PAYS, title: "\u200b" }, { version: 0, ...PAYS, text: " \u200b\u3164\n\u2800" },
    ...["\u202e", "\u2066", "\u{e0041}"].flatMap(one => [{ version: 0, ...PAYS, title: "Cómo" + one }, { version: 0, ...PAYS, text: "A 30" + one }]), "{"])
    assert.deepEqual(refused(await put(bad)), [400, "invalid_request"], JSON.stringify(bad));
  assert.deepEqual(refused(await put({ version: 0, title: "x", text: "x".repeat(17_000) })), [413, "body_too_large"]);
  assert.equal((await put({ version: 0, ...PAYS }, { "content-type": "text/plain" })).status, 415);
  assert.equal((await put({ version: 0, ...PAYS }, { origin: "https://other.example" })).status, 403);
  assert.equal((await put({ version: 0, ...PAYS }, { "x-csrf-token": "x" })).status, 403);
  assert.equal((await f.as(OWNER, "PUT", f.at(bakery, "one"), { version: 0, ...PAYS })).status, 400);
  assert.equal((await f.as(OWNER, "GET", f.at(bakery) + "?x=1")).status, 400);
  assert.deepEqual([(await f.as(OWNER, "POST", f.at(bakery), {})).status, (await f.as(OWNER, "GET", f.at(bakery, id))).status, (await f.as(OWNER, "PUT", f.at(bakery, id, "/confirm"), {})).status], [405, 405, 405]);
  assert.deepEqual((await f.page(OWNER, bakery)).body.texts, []);
  assert.equal((await put({ version: 0, title: "x".repeat(80), text: "Dos líneas:\n\t" + "ñ".repeat(1987) })).status, 200);
});

const real = { skip: !process.env.OIKSYS_TEST_PG_URL && "needs OIKSYS_TEST_PG_URL (several connections)" };
test("with several connections: a write that waits for a change of permissions obeys it, and of two saves one is refused", real, async t => {
  const f = await company(t), bakery = await f.client("Panadería Calamiga"), id = randomUUID();
  await f.give(OWNER, bakery, ...ALL); await f.give(OTHER, bakery, ...ALL);
  await f.write(OWNER, bakery, id, 0);
  let waiting;
  await f.db.tx(async tx => {
    await f.server.permisosStore.lock(tx);
    await tx.run("UPDATE permisos_persona SET clients='[]' WHERE user_id=$1 AND app='clientes'", [OTHER]);
    waiting = [f.write(OTHER, bakery, id, 1, LATER), f.confirm(OTHER, bakery, id, 1), f.remove(OTHER, bakery, id, 1)];
    assert.equal(await Promise.race([...waiting.map(one => one.then(() => "answered")), new Promise(resolve => setTimeout(resolve, 500, "waits"))]), "waits");
  });
  assert.deepEqual((await Promise.all(waiting)).map(one => one.status), [404, 404, 404]);
  const both = await Promise.all([f.write(OWNER, bakery, id, 1, LATER), f.write(OWNER, bakery, id, 1, { ...PAYS, text: "Al contado." })]);
  assert.deepEqual(both.map(one => one.status).sort(), [200, 409]);
  const twice = randomUUID(), saved = await Promise.all([f.write(OWNER, bakery, twice, 0), f.write(OWNER, bakery, twice, 0)]);
  assert.deepEqual(saved.map(one => [one.status, one.body.text.version]), [[200, 1], [200, 1]]);
  assert.equal((await f.page(OWNER, bakery)).body.texts.length, 2);
});
