// One request (docs/contracts/oiksys-requests-v1.md): the whole story over HTTP, on the real portal, in an invented company. One command
// plays it, against a real PostgreSQL with OIKSYS_TEST_PG_URL:
// `node --test --test-global-setup=test-support/tmp.mjs tests/requests.test.mjs`
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import test from "node:test";

process.env.OIKSYS_INSTALLATION_DIR = fileURLToPath(new URL("../deploy/workshop/", import.meta.url));
const { MATRIX } = await import("../src/installation-roles.mjs"), { RequestStore } = await import("../src/requests.mjs"), { DAY, company } = await import("../test-support/context-company.mjs");

const [OWNER, ASKER, ANSWERER, WRITER, CONFIRMER, READER, STRANGER, GUEST] = [1, 2, 3, 4, 5, 6, 7, 8].map(n => `00000000-0000-4000-8000-00000000000${n}`);
const NAMES = { [OWNER]: "Luis Pardo", [ASKER]: "Lucía Ramos", [ANSWERER]: "Marta Gil", [WRITER]: "Pedro Salas", [CONFIRMER]: "Nora Vidal", [READER]: "Inés Olmo", [STRANGER]: "Hugo Prado", [GUEST]: "Clara Soto" };
const AREAS = { paid: "Paid Media", studio: "Estudio", accounts: "Cuentas" };
const ROLES = { [ASKER]: "studio", [ANSWERER]: "paid", [WRITER]: "paid", [CONFIRMER]: "paid", [READER]: "accounts", [STRANGER]: "studio" };
const matrix = { ...MATRIX, roles: [...MATRIX.roles, ...Object.entries(AREAS).map(([id, label]) => ({ ...MATRIX.roles.find(role => role.id === "carpentry"), id, label }))] };
const READS = ["clientes.leer", "context.leer"], EDITS = [...READS, "context.editar"], CONFIRMS = [...READS, "context.confirmar"], ALL = [...EDITS, "context.confirmar"];
const PAYS = { title: "Cómo paga", text: "A 30 días. A 45 no: ya lo pidieron y se les dijo que no." }, OTHER = { ...PAYS, text: "Al contado." };
const QUESTION = "¿Les podemos ofrecer pagar a 45 días?", MISSING = "cl_" + "0".repeat(26), NOBODY = [404, { error: { code: "not_found" } }];
const told = ({ status, body }) => [status, body], refused = ({ status, body }) => [status, body.error?.code ?? body.error];

/** Luis is the owner. Lucía asks; Marta, Pedro and Nora are of Paid; Inés is of Cuentas and Hugo of Estudio, as Lucía. Clara is a guest. */
async function agency(t) {
  const f = await company(t, { names: NAMES, guests: [GUEST], roles: ROLES, matrix }), at = (id = "", step = "") => "/api/bff/v1/requests" + (id && "/" + id) + (step && "/" + step);
  const see = (who, id) => f.as(who, "GET", at(id)), list = (who, after = "") => f.as(who, "GET", at() + after), areas = (who, client) => f.as(who, "GET", `/api/bff/v1/clients/${client}/request-areas`);
  const ask = (who, id, client, { area = "paid", question = QUESTION, about = null } = {}) => f.as(who, "PUT", at(id), { client_id: client, area, question, about });
  const draft = (who, id, seen = null, words = PAYS) => f.as(who, "PUT", at(id, "draft"), { draft_id: seen, ...words });
  const discard = (who, id, draft_id) => f.as(who, "DELETE", at(id, "draft"), { draft_id });
  const approve = (who, id, given) => f.as(who, "POST", at(id, "approve"), { text_id: null, choice: "new", ...given });
  /** What a page sends after showing it: the draft and what is known that this person has in front. */
  const seen = async (who, id) => { const { request } = (await see(who, id)).body; return { draft_id: request.draft?.id ?? null, known: request.review.known }; };
  const drop = (who, id) => f.as(who, "DELETE", at(id)), log = async () => (await f.db.query("SELECT request_id, action, person, at FROM oiksys_request_log ORDER BY id")).map(row => [row.action, row.person]);
  const bakery = await f.client("Panadería Calamiga");
  for (const [who, allowed] of [[ASKER, READS], [ANSWERER, ALL], [WRITER, EDITS], [READER, READS]]) await f.give(who, bakery, ...allowed);
  /** A question of Lucía with a draft of Marta. */
  const drafted = async (words = PAYS, more) => { const id = randomUUID(); assert.equal((await ask(ASKER, id, bakery, more)).status, 200); assert.equal((await draft(ANSWERER, id, null, words)).status, 200); return id; };
  return { ...f, at, see, list, areas, ask, draft, discard, approve, seen, drop, log, bakery, drafted };
}
const choice = (one, two, three) => ({ new: one, replaces: two, still_right: three }), NOTHING = { draft: false, discard: false, approve: choice(false, false, false), delete: false, write: true, seen: false };
// Before anybody says something after the question: what the request has, and what its line in a list has.
const QUIET = { turn: "area", messages: [], seen_at: null, prepared_message: null }, LINE = { turn: "area", last: null, prepared_message: false };
const EMPTY = { schema_version: "oiksys.requests.v1", mine: [], more_mine: 0, next_mine: null, to_answer: [], more_to_answer: 0, next_to_answer: null, to_send: [], more_to_send: 0, to_reply: [], more_to_reply: 0 };
const person = id => ({ id, display_name: NAMES[id] });

test("the story: Lucía asks, Marta drafts and approves, whoever may read it reads it, and Hugo gets nothing", async t => {
  const f = await agency(t), id = randomUUID(), spare = randomUUID(), when = new Date(f.clock.now).toISOString();
  const cafe = await f.client("Café de la Plazuela");
  await f.give(STRANGER, cafe, ...ALL);
  // At every step, by every route, the answer to Hugo and to Inés is the one of a request that does not exist.
  async function outside() {
    for (const who of [STRANGER, READER]) {
      for (const one of [id, spare]) for (const got of [await f.see(who, one), await f.draft(who, one), await f.discard(who, one, randomUUID()), await f.approve(who, one, { draft_id: randomUUID(), known: "x" }), await f.drop(who, one)])
        assert.deepEqual(told(got), NOBODY, NAMES[who]);
      for (const only of ["", `?client=${f.bakery}`, `?client=${MISSING}`]) assert.deepEqual((await f.list(who, only)).body, EMPTY);
    }
    for (const one of [f.bakery, MISSING, "cl_no"]) for (const got of [await f.areas(STRANGER, one), await f.ask(STRANGER, spare, one), await f.page(STRANGER, one), await f.agent(STRANGER, one)]) assert.deepEqual(told(got), NOBODY);
    assert.deepEqual((await f.agent(STRANGER, null)).body.clients.map(one => one.id), [cafe]);
  }
  await outside();
  assert.deepEqual((await f.areas(ASKER, f.bakery)).body, { schema_version: "oiksys.requests.v1", areas: [{ id: "paid", name: "Paid Media", people: [person(ANSWERER), person(WRITER)] }] }, "with the people who would see it: whoever writes or confirms there");

  const asked = await f.ask(ASKER, id, f.bakery), base = { id, kind: "question", state: "waiting", client: { id: f.bakery, name: "Panadería Calamiga" }, area: { id: "paid", name: "Paid Media" },
    question: QUESTION, about: null, asked_by: person(ASKER), asked_at: when, drafted_by: null, drafted_at: null, asked_program: null, drafted_program: null }, hers = { ...NOTHING, delete: true };
  assert.deepEqual([asked.status, asked.stored, asked.body], [200, "private, no-store", { schema_version: "oiksys.requests.v1", request: { ...base, ...QUIET, draft: null, answer: null, can_be_answered: true, may: hers } }]);
  const row = { ...base, ...LINE, your_turn: false, answered: null };
  assert.deepEqual((await f.list(ASKER)).body.mine, [row]);
  assert.deepEqual((await f.list(ANSWERER)).body.to_answer, [{ ...row, your_turn: true }]);
  assert.deepEqual((await f.see(ANSWERER, id)).body.request.may, { ...NOTHING, draft: true }, "there is nothing to approve yet");
  await outside();

  f.clock.now += 60_000;
  const drafted = (await f.draft(ANSWERER, id)).body.request, later = new Date(f.clock.now).toISOString();
  assert.deepEqual([drafted.state, drafted.drafted_by, drafted.drafted_at, drafted.draft], ["drafted", person(ANSWERER), later, { id: drafted.draft.id, ...PAYS }]);
  // Luis has no permission. Lucía, Marta, Pedro and Inés read that client.
  assert.deepEqual([drafted.may, drafted.review.readers, drafted.review.texts], [{ ...NOTHING, draft: true, discard: true, approve: choice(true, false, false) }, 4, []]);
  assert.deepEqual((await f.page(READER, f.bakery)).body.texts, [], "nothing is known before it is approved");
  await outside();

  const kept = await f.approve(ANSWERER, id, { draft_id: drafted.draft.id, known: drafted.review.known });
  assert.equal(kept.status, 200, JSON.stringify(kept.body));
  const page = (await f.page(READER, f.bakery)).body.texts, [{ may, ...text }] = page;
  assert.deepEqual([page.length, text.title, text.text, text.version, text.written_by, text.confirmed], [1, PAYS.title, PAYS.text, 1, person(ANSWERER), { by: person(ANSWERER), at: later }]);
  assert.deepEqual((await f.agent(READER, f.bakery)).body.texts, [text], "and so does her agent");
  const answered = (await f.see(ASKER, id)).body.request;
  assert.deepEqual(answered, { ...base, ...QUIET, turn: null, state: "answered", draft: null, can_be_answered: null, may: { ...hers, write: false }, answer: { by: person(ANSWERER), at: later, choice: "new", version: 1, text, deleted: null } });
  assert.deepEqual([(await f.list(ASKER)).body.mine, (await f.list(ANSWERER)).body.to_answer], [[{ ...row, turn: null, state: "answered", answered: { by: person(ANSWERER), at: later, text_id: text.id, read: false } }], []]);
  assert.deepEqual(await f.log(), [["asked", ASKER], ["drafted", ANSWERER], ["approved", ANSWERER]]);
  await outside();
});

test("that an answer was opened: whoever asked says it, once, and nobody else can say it or is told", async t => {
  const f = await agency(t), id = await f.drafted(), opened = (who, one = id, body = {}) => f.as(who, "POST", f.at(one, "opened"), body), read = async () => (await f.list(ASKER)).body.mine.map(({ answered }) => answered?.read);
  assert.deepEqual([refused(await opened(ASKER)), await read()], [[409, "not_answered"], [undefined]], "there is nothing to have opened yet");
  assert.equal((await f.approve(ANSWERER, id, await f.seen(ANSWERER, id))).status, 200);
  // Reading it is not opening it in Inicio, and neither is what whoever answered says.
  assert.deepEqual([(await f.see(ASKER, id)).status, refused(await opened(ANSWERER)), told(await opened(STRANGER)), told(await opened(READER)), told(await opened(ASKER, randomUUID())), (await opened(ASKER, id, { last: null })).status, await read()], [200, [403, "forbidden"], NOBODY, NOBODY, NOBODY, 400, [false]]);
  const before = await f.log(), seen = (await f.see(ASKER, id)).body;
  assert.deepEqual([told(await opened(ASKER)), told(await opened(ASKER)), await read()], [[200, seen], [200, seen], [true]], "twice is once");
  // It is of whoever asked alone: nothing of it is in the question, in the log, nor for whoever answered.
  assert.deepEqual([await f.log(), (await f.see(ANSWERER, id)).body.request.answer, (await f.db.query("SELECT person, item, turn, opened FROM oiksys_work_notices WHERE turn='answer'"))], [before, seen.request.answer, [{ person: ASKER, item: "requests:" + id, turn: "answer", opened: true }]]);
  // After the week in which the answer is told, it is erased.
  const store = new RequestStore(f.db, null, null, [], () => f.clock.now), left = async days => { f.clock.now += days * DAY; await store.prune(); return (await f.db.query("SELECT item FROM oiksys_work_notices WHERE turn='answer'")).length; };
  assert.deepEqual([await left(6), await left(2)], [1, 0]);
});

test("who may: each permission alone, the area, and being who asked", async t => {
  const f = await agency(t), id = await f.drafted();
  const each = async who => [await f.see(who, id), await f.draft(who, id, randomUUID()), await f.discard(who, id, randomUUID()), await f.approve(who, id, { draft_id: randomUUID(), known: "x" }), await f.drop(who, id), await f.ask(who, randomUUID(), f.bakery), await f.areas(who, f.bakery)].map(one => one.status);
  // Nora is of the area. 409 is «this is not the draft there is»: she may, and nothing was written.
  for (const [allowed, expected] of [
    [[], [404, 404, 404, 404, 404, 404, 404]],
    [ALL.slice(1), [404, 404, 404, 404, 404, 404, 404]],
    [["clientes.leer"], [404, 404, 404, 404, 404, 403, 403]],
    [["clientes.leer", "context.editar", "context.confirmar"], [404, 404, 404, 404, 404, 403, 403]],
    [READS, [404, 404, 404, 404, 404, 200, 200]],
    [EDITS, [200, 409, 403, 403, 403, 200, 200]],
    [CONFIRMS, [200, 403, 409, 409, 403, 200, 200]],
    [ALL, [200, 409, 409, 409, 403, 200, 200]],
  ]) {
    await f.give(CONFIRMER, f.bakery, ...allowed);
    assert.deepEqual(await each(CONFIRMER), expected, allowed.join(" ") || "nothing");
  }
  // Inés with everything is still of another area. Luis, by being an owner, has nothing.
  await f.give(READER, f.bakery, ...ALL);
  assert.deepEqual([await each(READER), await each(OWNER)], [[404, 404, 404, 404, 404, 200, 200], [404, 404, 404, 404, 404, 404, 404]]);
  assert.deepEqual([refused(await f.see(GUEST, id)), refused(await f.list(GUEST)), (await fetch(f.base + f.at(id))).status], [[403, "forbidden"], [403, "forbidden"], 401]);

  // Whoever asked neither drafts nor approves, with every permission, in the area and as an owner. An owner of the area deletes it.
  const own = randomUUID();
  await f.give(OWNER, f.bakery, ...ALL);
  await f.db.run("INSERT INTO role_assignments VALUES ($1,'paid',$1,0)", [OWNER]);
  assert.equal((await f.ask(OWNER, own, f.bakery)).status, 200, "his own area, where Marta can answer");
  assert.equal((await f.draft(ANSWERER, own)).status, 200);
  assert.deepEqual([refused(await f.draft(OWNER, own)), refused(await f.discard(OWNER, own, randomUUID())), refused(await f.approve(OWNER, own, { draft_id: null, choice: "still_right", text_id: randomUUID(), known: "x" }))], Array(3).fill([403, "forbidden"]));
  const { may, draft, ...rest } = (await f.see(OWNER, own)).body.request;
  assert.deepEqual([may, draft.text, "review" in rest], [{ ...NOTHING, delete: true }, PAYS.text, false], "of the area and with permission to confirm, he sees the words and nothing else");
  assert.deepEqual([(await f.drop(ANSWERER, id)).status, (await f.drop(OWNER, id)).status, (await f.see(ASKER, id)).status], [403, 200, 404]);
});

test("who sees the draft: who wrote it and whoever may approve it", async t => {
  const f = await agency(t), id = await f.drafted();
  const words = async who => { const { draft, drafted_by, may } = (await f.see(who, id)).body.request; return [draft?.text ?? null, drafted_by.id, may.draft]; };
  assert.deepEqual([await words(ANSWERER), await words(WRITER), await words(ASKER)], [[PAYS.text, ANSWERER, true], [null, ANSWERER, false], [null, ANSWERER, false]]);
  for (const who of [WRITER, ASKER]) assert.doesNotMatch(JSON.stringify([(await f.see(who, id)).body, (await f.list(who)).body]), /30 días/);
  // Pedro cannot write over what he does not see, also with its identifier.
  const { draft_id } = await f.seen(ANSWERER, id);
  assert.deepEqual([refused(await f.draft(WRITER, id, null, OTHER)), refused(await f.draft(WRITER, id, draft_id, OTHER))], [[409, "draft_changed"], [403, "forbidden"]]);
  // His own is his, and Marta sees it and may correct it.
  const second = randomUUID();
  await f.ask(ASKER, second, f.bakery);
  const his = (await f.draft(WRITER, second)).body.request;
  assert.deepEqual([his.draft.text, his.may, "review" in his], [PAYS.text, { ...NOTHING, draft: true }, false]);
  assert.equal((await f.draft(ANSWERER, second, his.draft.id, OTHER)).body.request.draft.text, OTHER.text);
  assert.equal((await f.see(WRITER, second)).body.request.draft, null);
});

test("what each one gets when they stop being able to: the client, the role, the person, the archive", async t => {
  const f = await agency(t), id = await f.drafted(), [before] = (await f.list(ANSWERER)).body.to_answer;
  const gone = async who => { assert.deepEqual(told(await f.see(who, id)), NOBODY, NAMES[who]); const { mine, to_answer } = (await f.list(who)).body; assert.deepEqual([mine, to_answer], [[], []]); };
  await f.give(ASKER, f.bakery);
  await gone(ASKER);
  assert.deepEqual(told(await f.drop(ASKER, id)), NOBODY);
  assert.deepEqual((await f.list(ANSWERER)).body.to_answer, [before], "the area still has it");
  await f.give(ASKER, f.bakery, ...READS);
  assert.equal((await f.see(ASKER, id)).body.request.state, "drafted");

  // Marta loses the client, and then the role. Her draft waits for whoever may approve it.
  const old = await f.seen(ANSWERER, id);
  await f.give(CONFIRMER, f.bakery, ...CONFIRMS);
  await f.give(ANSWERER, f.bakery);
  await gone(ANSWERER);
  await f.give(ANSWERER, f.bakery, ...ALL);
  await f.db.run("UPDATE role_assignments SET role='accounts' WHERE user_id=$1", [ANSWERER]);
  await gone(ANSWERER);
  assert.deepEqual(told(await f.approve(ANSWERER, id, old)), NOBODY);
  await f.db.run("UPDATE oiksys_users SET status='disabled' WHERE id=$1", [ANSWERER]);
  assert.equal((await f.see(CONFIRMER, id)).body.request.draft.text, PAYS.text);

  // Archived, nobody has it. Restored, it is as it was. Nora, who may not write, approves what Marta wrote when Marta, who is of
  // another area now, may write about that client again.
  const state = (version, value) => f.as(OWNER, "PATCH", "/api/admin/client-registry/" + f.bakery, { version, state: value });
  assert.equal((await state(1, "archived")).status, 200);
  for (const who of [ASKER, CONFIRMER, WRITER]) await gone(who);
  assert.equal((await state(2, "active")).status, 200);
  assert.deepEqual((await f.see(CONFIRMER, id)).body.request.may, { ...NOTHING, discard: true });
  await f.db.run("UPDATE oiksys_users SET status='active' WHERE id=$1", [ANSWERER]);
  const { answer } = (await f.approve(CONFIRMER, id, await f.seen(CONFIRMER, id))).body.request;
  assert.deepEqual([answer.by.id, answer.text.written_by.id, answer.text.confirmed.by.id], [CONFIRMER, ANSWERER, CONFIRMER]);
});

test("the answer is the text as it is now: changed, and deleted", async t => {
  const f = await agency(t), id = await f.drafted();
  const { answer: { text } } = (await f.approve(ANSWERER, id, await f.seen(ANSWERER, id))).body.request;
  await f.write(WRITER, f.bakery, text.id, 1, OTHER);
  const now = (await f.see(ASKER, id)).body.request.answer;
  assert.deepEqual([now.version, now.text.version, now.text.text, now.text.confirmed, now.text.last_confirmed.text], [1, 2, OTHER.text, null, PAYS.text]);
  f.clock.now += 1000;
  assert.equal((await f.remove(ANSWERER, f.bakery, text.id, 2)).status, 200);
  const { state, answer } = (await f.see(ASKER, id)).body.request;
  assert.deepEqual([state, answer.text, answer.deleted], ["answered", null, { by: person(ANSWERER), at: new Date(f.clock.now).toISOString() }]);
  assert.doesNotMatch(JSON.stringify((await f.see(ASKER, id)).body), /contado|30 días/);
});

test("the source alone changes the draft and can be removed without changing the words", async t => {
  const f = await agency(t), source = { id: randomUUID(), version: 1 }, other = { id: randomUUID(), version: 1 };
  await f.write(WRITER, f.bakery, source.id, 0, OTHER);
  await f.write(WRITER, f.bakery, other.id, 0, OTHER);
  await f.write(WRITER, f.bakery, source.id, 1, { ...OTHER, text: "A diez días." });
  const id = await f.drafted(), original = await f.seen(ANSWERER, id);
  const cite = (draft, ref) => f.draft(ANSWERER, id, draft, { ...PAYS, source: ref });
  const first = (await cite(original.draft_id, source)).body.request.draft;
  assert.notEqual(first.id, original.draft_id);
  assert.deepEqual([first.source.text.id, first.source.changed], [source.id, true], "changed between reading the text and drafting");
  assert.deepEqual(refused(await f.approve(ANSWERER, id, original)), [409, "draft_changed"]);
  const next = (await cite(first.id, other)).body.request.draft;
  assert.deepEqual([next.source.text.id, next.source.changed], [other.id, false]);
  assert.deepEqual(refused(await cite(first.id, null)), [409, "draft_changed"]);
  const gone = (await cite(next.id, null)).body.request.draft;
  assert.notEqual(gone.id, next.id);
  assert.deepEqual(gone, { id: gone.id, ...PAYS });
  assert.deepEqual((await cite(next.id, null)).body.request.draft, gone, "a lost reply");
  assert.deepEqual(refused(await cite(gone.id, { id: randomUUID(), version: 1 })), [404, "source_not_found"]);
  assert.deepEqual(refused(await cite(gone.id, { ...source, text: "Injected" })), [400, "invalid_request"]);

  const linked = { ...PAYS, source }, more = await f.drafted(linked), last = await f.drafted(linked);
  await f.discard(ANSWERER, id, (await cite(gone.id, source)).body.request.draft.id);
  await f.drop(ASKER, more);
  await f.approve(ANSWERER, last, await f.seen(ANSWERER, last));
  assert.deepEqual(await f.db.query("SELECT id FROM oiksys_requests WHERE num_nonnulls(source_draft, source_id, source_version) > 0"), []);
});

test("a previous release can replace a draft without passing its source on to the next one", async t => {
  const f = await agency(t), source = { id: randomUUID(), version: 1 };
  await f.write(WRITER, f.bakery, source.id, 0, OTHER);
  const id = await f.drafted({ ...PAYS, source }), next = randomUUID();
  const [before] = await f.db.query("SELECT * FROM oiksys_requests WHERE id=$1", [id]);
  assert.equal(before.draft_text, PAYS.text);
  await f.db.run("UPDATE oiksys_requests SET draft_id=$2, draft_title=$3, draft_text=$4 WHERE id=$1", [id, next, OTHER.title, OTHER.text]);
  assert.deepEqual((await f.see(ANSWERER, id)).body.request.draft, { id: next, ...OTHER });
  assert.equal("source" in (await f.draft(ANSWERER, id, next, PAYS)).body.request.draft, false);
});

test("approving what was seen: another draft or any change in what is known stops it, and nothing is written", async t => {
  const f = await agency(t), id = await f.drafted(), text = randomUUID(), first = await f.seen(ANSWERER, id);
  const nothing = async (given, code) => {
    const before = [await f.db.query("SELECT * FROM oiksys_requests ORDER BY id"), await f.log(), (await f.page(READER, f.bakery)).body];
    assert.deepEqual(refused(await f.approve(ANSWERER, id, given)), [409, code]);
    assert.deepEqual([await f.db.query("SELECT * FROM oiksys_requests ORDER BY id"), await f.log(), (await f.page(READER, f.bakery)).body], before);
  };
  await f.draft(ANSWERER, id, first.draft_id, OTHER);
  await nothing(first, "draft_changed");
  // Back to the first words: they are another draft, and what was approved then does not count for it.
  await f.draft(ANSWERER, id, (await f.seen(ANSWERER, id)).draft_id, PAYS);
  await nothing(first, "draft_changed");

  // A text that appears, one that changes and one that goes away, of anybody and about anything of that client.
  for (const change of [() => f.write(WRITER, f.bakery, text, 0, { title: "Quién decide", text: "Rosa." }), () => f.write(WRITER, f.bakery, text, 1, { title: "Quién decide", text: "Su hermano." }), () => f.remove(WRITER, f.bakery, text, 2)]) {
    const old = await f.seen(ANSWERER, id);
    assert.equal((await change()).status, 200);
    await nothing(old, "context_changed");
  }
  // The same version with other words, which only a restored backup can bring.
  const same = randomUUID();
  await f.write(WRITER, f.bakery, same, 0, OTHER);
  const old = await f.seen(ANSWERER, id);
  for (const step of ["ALTER TABLE oiksys_context_versions DISABLE TRIGGER USER", `UPDATE oiksys_context_versions SET body='En mano.' WHERE context_id='${same}'`, "ALTER TABLE oiksys_context_versions ENABLE TRIGGER USER"]) await f.db.run(step);
  await nothing(old, "context_changed");
  // Something of another client does not count, nor does confirming again what is there, nor another day.
  const cafe = await f.client("Café de la Plazuela"), kept = randomUUID();
  await f.give(WRITER, [f.bakery, cafe], ...ALL);
  await f.write(WRITER, f.bakery, kept, 0, OTHER);
  const last = await f.seen(ANSWERER, id);
  await f.write(WRITER, cafe, randomUUID(), 0, OTHER); await f.confirm(WRITER, f.bakery, kept, 1);
  await f.db.run("UPDATE identities SET name='Pedro S.' WHERE user_id=$1", [WRITER]); f.clock.now += DAY;
  assert.equal((await f.approve(ANSWERER, id, last)).status, 200);
});

test("who may write when it is approved: only confirming changes no text, and what is refused leaves everything as it was", async t => {
  const f = await agency(t), id = randomUUID(), text = randomUUID();
  await f.give(OWNER, f.bakery, ...ALL); await f.give(ANSWERER, f.bakery); await f.give(CONFIRMER, f.bakery, ...CONFIRMS);
  await f.write(OWNER, f.bakery, text, 0); await f.confirm(OWNER, f.bakery, text, 1);
  f.clock.now += 1000;
  await f.ask(ASKER, id, f.bakery); await f.draft(WRITER, id, null, { title: "Horario", text: "De ocho a tres." });
  const known = async () => [(await f.page(READER, f.bakery)).body, await f.db.query("SELECT * FROM oiksys_requests"), await f.log()], before = await known();
  const can = async () => (await f.see(CONFIRMER, id)).body.request.may.approve, send = async more => f.approve(CONFIRMER, id, { ...await f.seen(CONFIRMER, id), ...more });

  // Pedro may write and Nora only confirms: she approves his words as a new text, and does not choose which one they replace.
  assert.deepEqual(await can(), choice(true, false, true));
  assert.deepEqual(refused(await send({ choice: "replaces", text_id: text })), [403, "forbidden"]);
  // Without Pedro nobody may write. She has the same as in the context: what is there, and nothing more.
  await f.give(WRITER, f.bakery);
  assert.deepEqual(await can(), choice(false, false, true));
  assert.deepEqual([refused(await f.write(CONFIRMER, f.bakery, text, 1, OTHER)), refused(await send({ choice: "replaces", text_id: text })), refused(await send())], Array(3).fill([403, "forbidden"]));
  for (const some of [["clientes.leer", "context.editar"], ALL.slice(1), READS]) { await f.give(WRITER, f.bakery, ...some); assert.deepEqual(refused(await send()), [403, "forbidden"], some.join(" ")); }
  // A draft that is not the one she saw is said before anything about who wrote it.
  assert.deepEqual(refused(await send({ draft_id: randomUUID() })), [409, "draft_changed"]);
  assert.deepEqual(await known(), before);

  await f.give(WRITER, f.bakery, ...EDITS);
  assert.equal((await send()).status, 200);
  assert.deepEqual((await f.page(READER, f.bakery)).body.texts.map(one => [one.title, one.version, one.written_by.id, one.confirmed.by.id]), [["Cómo paga", 1, OWNER, OWNER], ["Horario", 1, WRITER, CONFIRMER]]);
  // And with permission to write she chooses: also when whoever drafted has none now.
  const second = randomUUID();
  await f.ask(ASKER, second, f.bakery); await f.draft(WRITER, second, null, OTHER);
  await f.give(WRITER, f.bakery); await f.give(CONFIRMER, f.bakery, ...ALL);
  const { may, review } = (await f.see(CONFIRMER, second)).body.request;
  assert.deepEqual([may.approve, review.texts.length], [choice(true, true, true), 2]);
  assert.equal((await f.approve(CONFIRMER, second, { ...await f.seen(CONFIRMER, second), choice: "replaces", text_id: text })).body.request.answer.text.text, OTHER.text);
});

test("a way out: a draft never gets stuck, and whoever asked knows whether somebody can answer", async t => {
  const f = await agency(t), id = await f.drafted(OTHER), can = async () => (await f.see(ASKER, id)).body.request.can_be_answered;
  const [{ draft_id }] = await f.db.query("SELECT draft_id FROM oiksys_requests");
  await f.give(CONFIRMER, f.bakery, ...CONFIRMS);
  const off = who => f.db.run("UPDATE oiksys_users SET status='disabled' WHERE id=$1", [who]), on = who => f.db.run("UPDATE oiksys_users SET status='active' WHERE id=$1", [who]);
  // Marta drafted something wrong and changed role. Pedro writes and does not see it, and Nora sees it and does not write.
  await f.db.run("UPDATE role_assignments SET role='accounts' WHERE user_id=$1", [ANSWERER]);
  await f.give(ANSWERER, f.bakery);
  assert.deepEqual([(await f.see(WRITER, id)).body.request.may, (await f.see(CONFIRMER, id)).body.request.may, await can()], [NOTHING, { ...NOTHING, discard: true }, true]);
  // Only one of them is left: nobody can write an answer now, or nobody can approve it.
  await off(WRITER); assert.equal(await can(), false, "only Nora, who confirms"); await on(WRITER);
  await off(CONFIRMER); assert.equal(await can(), false, "only Pedro, who writes"); await on(CONFIRMER);
  // Marta may still write about that client: what she drafted can be approved, and nobody else has to write.
  await f.give(ANSWERER, f.bakery, ...EDITS); await off(WRITER);
  assert.deepEqual([await can(), (await f.see(CONFIRMER, id)).body.request.may.approve.new, (await f.areas(ASKER, f.bakery)).body.areas], [true, true, []]);
  await on(WRITER); await f.give(ANSWERER, f.bakery);

  assert.deepEqual([told(await f.discard(ANSWERER, id, draft_id)), refused(await f.discard(ASKER, id, draft_id)), refused(await f.discard(WRITER, id, draft_id))], [NOBODY, [403, "forbidden"], [403, "forbidden"]]);
  assert.deepEqual(refused(await f.discard(CONFIRMER, id, randomUUID())), [409, "draft_changed"]);
  const { state, drafted_by, draft } = (await f.discard(CONFIRMER, id, draft_id)).body.request;
  assert.deepEqual([state, drafted_by, draft, await can()], ["waiting", null, null, true]);
  assert.doesNotMatch(JSON.stringify(await f.db.query("SELECT * FROM oiksys_requests")), /contado/);
  assert.equal((await f.discard(CONFIRMER, id, draft_id)).status, 200, "sent twice");
  await f.draft(WRITER, id);
  assert.deepEqual(refused(await f.discard(CONFIRMER, id, draft_id)), [409, "draft_changed"], "the one of Pedro is another");
  const { answer } = (await f.approve(CONFIRMER, id, await f.seen(CONFIRMER, id))).body.request;
  assert.deepEqual([answer.text.text, answer.text.written_by.id], [PAYS.text, WRITER]);
  assert.deepEqual(refused(await f.discard(CONFIRMER, id, draft_id)), [409, "already_answered"]);
  assert.deepEqual(await f.log(), [["asked", ASKER], ["drafted", ANSWERER], ["discarded", CONFIRMER], ["drafted", WRITER], ["approved", CONFIRMER]]);
  // If the role is taken out of the installation, there is no area. Whoever asked still has the question.
  const other = randomUUID();
  await f.ask(ASKER, other, f.bakery); await f.db.run("UPDATE oiksys_requests SET area='nobody' WHERE id=$1", [other]);
  const lost = (await f.see(ASKER, other)).body.request;
  assert.deepEqual([lost.area, lost.can_be_answered, told(await f.see(CONFIRMER, other))], [{ id: "nobody", name: "" }, false, NOBODY]);
  // Also while somebody still has that role written down.
  await f.db.run("UPDATE role_assignments SET role='nobody' WHERE user_id = ANY($1)", [[WRITER, CONFIRMER]]);
  assert.deepEqual([(await f.see(ASKER, other)).body.request.can_be_answered, told(await f.see(CONFIRMER, other))], [false, NOBODY]);
});

test("the three ways to approve: what each one keeps, with its author and who confirmed it", async t => {
  const f = await agency(t), id = await f.drafted(), second = randomUUID(), third = await f.drafted(OTHER), asked = [id, second, third];
  await f.ask(ASKER, second, f.bakery, { question: "¿Cómo pagan?" });
  const wrote = new Date(f.clock.now).toISOString();
  f.clock.now += 3_600_000;
  await f.write(WRITER, f.bakery, randomUUID(), 0, { title: "Quién decide", text: "Rosa." });
  const { answer: { text } } = (await f.approve(ANSWERER, id, await f.seen(ANSWERER, id))).body.request;
  assert.deepEqual([text.written_at, text.confirmed.at], [wrote, new Date(f.clock.now).toISOString()]);
  // Its place among the texts is the one of when it was written, so neither the date nor the order says that it was approved later.
  assert.deepEqual((await f.page(READER, f.bakery)).body.texts.map(one => one.title), [PAYS.title, "Quién decide"]);
  f.clock.now += DAY;

  // Two people asked the same. The second question finds the first answer, and nothing is written: it is confirmed today.
  const same = await f.seen(ANSWERER, second), { review } = (await f.see(ANSWERER, second)).body.request;
  assert.deepEqual([same.draft_id, review.texts.map(one => [one.id === text.id, one.holds_today])], [null, [[true, null], [false, null]]]);
  const right = (await f.approve(ANSWERER, second, { ...same, choice: "still_right", text_id: text.id })).body.request.answer;
  assert.deepEqual([right.choice, right.version, right.text.id, right.text.version, right.text.holds_today, right.text.confirmed.by.id], ["still_right", 1, text.id, 1, true, ANSWERER]);

  // The draft of Pedro takes its place: his words, confirmed by Marta. The one of before stays as an earlier version.
  await f.draft(WRITER, third, (await f.seen(ANSWERER, third)).draft_id, OTHER);
  await f.draft(ANSWERER, third, (await f.seen(ANSWERER, third)).draft_id, OTHER);
  const fourth = randomUUID();
  await f.ask(ASKER, fourth, f.bakery, { question: "¿Y ahora?", about: text.id }); await f.draft(WRITER, fourth, null, OTHER);
  const replaced = (await f.approve(ANSWERER, fourth, { ...await f.seen(ANSWERER, fourth), choice: "replaces", text_id: text.id })).body.request;
  assert.equal(replaced.answer.text.written_at, replaced.asked_at, "when Pedro wrote it");
  assert.deepEqual([replaced.about, replaced.answer.version, replaced.answer.text.id, replaced.answer.text.text, replaced.answer.text.written_by.id, replaced.answer.text.confirmed.by.id], [text.id, 2, text.id, OTHER.text, WRITER, ANSWERER]);
  // Another matter is another text, also with the same words.
  assert.equal((await f.approve(ANSWERER, third, await f.seen(ANSWERER, third))).status, 200);
  assert.deepEqual((await f.page(READER, f.bakery)).body.texts.filter(one => one.title === PAYS.title).map(one => [one.version, one.text]).sort(), [[1, OTHER.text], [2, OTHER.text]]);
  // To replace a text with the words that it has already is «it is still right»: the text keeps who wrote it.
  const fifth = await f.drafted(OTHER), alike = { ...await f.seen(ANSWERER, fifth), choice: "replaces", text_id: text.id };
  for (const choice of ["replaces", "replaces", "still_right"]) {
    const { answer } = (await f.approve(ANSWERER, fifth, { ...alike, choice })).body.request;
    assert.deepEqual([answer.choice, answer.version, answer.text.written_by.id], ["still_right", 2, WRITER]);
  }
  assert.deepEqual((await f.log()).filter(([action]) => action === "approved").length, 5);

  assert.deepEqual((await f.see(ASKER, id)).body.request.answer.text.version, 2, "the first question reads what holds now");

  // «It is still right» with a draft on the table throws the draft away, and one of another client is of nobody.
  const last = await f.drafted({ title: "Cómo paga", text: "Nunca se guarda." }), cafe = await f.client("Café de la Plazuela"), foreign = randomUUID();
  await f.give(OWNER, cafe, ...ALL); await f.write(OWNER, cafe, foreign, 0);
  for (const choice of ["replaces", "still_right"]) assert.deepEqual(told(await f.approve(ANSWERER, last, { ...await f.seen(ANSWERER, last), choice, text_id: foreign })), NOBODY);
  assert.deepEqual(told(await f.ask(ASKER, randomUUID(), f.bakery, { about: foreign })), NOBODY);
  assert.equal((await f.approve(ANSWERER, last, { ...await f.seen(ANSWERER, last), choice: "still_right", text_id: text.id })).status, 200);
  assert.doesNotMatch(JSON.stringify([await f.db.query("SELECT * FROM oiksys_requests"), await f.db.query("SELECT * FROM oiksys_context_versions")]), /Nunca se guarda/);
  assert.equal(asked.length, 3);
});

test("sent twice: the same question, draft and approval write once, and the permission is asked again", async t => {
  const f = await agency(t), id = randomUUID();
  const twice = async send => { const first = await send(); f.clock.now += 60_000; const again = await send(); assert.deepEqual([first.status, again.status], [200, 200]); assert.deepEqual(again.body, first.body); return again.body.request; };
  await twice(() => f.ask(ASKER, id, f.bakery));
  assert.deepEqual(refused(await f.ask(ASKER, id, f.bakery, { question: "¿Otra cosa?" })), [409, "different_request"]);
  assert.deepEqual(told(await f.ask(READER, id, f.bakery)), NOBODY, "an identifier of somebody else");
  const { draft } = await twice(() => f.draft(ANSWERER, id, null, { title: " Cómo paga ", text: PAYS.text + "\r\n" })), given = await f.seen(ANSWERER, id);
  const { answer } = await twice(() => f.approve(ANSWERER, id, given));
  assert.deepEqual([given.draft_id, (await f.log()).map(([action]) => action)], [draft.id, ["asked", "drafted", "approved"]]);
  assert.equal((await f.ask(ASKER, id, f.bakery)).body.request.state, "answered");
  await f.db.run("UPDATE oiksys_users SET status='disabled' WHERE id=$1", [ANSWERER]);
  assert.equal((await f.ask(ASKER, id, f.bakery)).status, 200, "also when nobody could answer it now");
  await f.db.run("UPDATE oiksys_users SET status='active' WHERE id=$1", [ANSWERER]);
  assert.equal((await f.page(READER, f.bakery)).body.texts.length, 1);
  assert.deepEqual((await f.db.query("SELECT count(*)::int AS n FROM oiksys_context_confirmations"))[0].n, 1);

  // With another choice, or by somebody else, it is not the same approval.
  await f.give(CONFIRMER, f.bakery, ...CONFIRMS);
  for (const got of [await f.approve(CONFIRMER, id, given), await f.approve(ANSWERER, id, { ...given, choice: "replaces", text_id: answer.text.id }), await f.draft(ANSWERER, id)]) assert.deepEqual(refused(got), [409, "already_answered"]);
  // The text was deleted since, and the one it was about too: the same is still the same, and it does not come back.
  const about = randomUUID(), other = randomUUID(), asks = () => f.ask(ASKER, other, f.bakery, { about });
  await f.write(WRITER, f.bakery, about, 0); await asks(); await f.draft(ANSWERER, other, null, OTHER);
  const replaces = { ...await f.seen(ANSWERER, other), choice: "replaces", text_id: about };
  assert.equal((await f.approve(ANSWERER, other, replaces)).body.request.answer.version, 2);
  assert.equal((await f.remove(WRITER, f.bakery, about, 2)).status, 200);
  for (const got of [await f.approve(ANSWERER, other, replaces), await asks()]) assert.deepEqual([got.status, got.body.request.answer.text, got.body.request.about], [200, null, null]);
  await f.give(ANSWERER, f.bakery, ...CONFIRMS);
  assert.deepEqual([refused(await f.approve(ANSWERER, other, replaces)), (await f.approve(ANSWERER, id, given)).status], [[403, "forbidden"], 200]);
  await f.give(ANSWERER, f.bakery, ...EDITS);
  assert.deepEqual(refused(await f.approve(ANSWERER, id, given)), [403, "forbidden"]);
  await f.give(ANSWERER, f.bakery);
  assert.deepEqual(told(await f.approve(ANSWERER, id, given)), NOBODY);
});

test("an area that can answer: somebody else confirms and somebody else writes, and it follows both ways", async t => {
  const f = await agency(t), id = randomUUID(), offered = async (who = ASKER) => (await f.areas(who, f.bakery)).body.areas.map(one => one.id);
  await f.ask(ASKER, id, f.bakery);
  const can = async () => [await offered(), (await f.see(ASKER, id)).body.request.can_be_answered, refused(await f.ask(ASKER, randomUUID(), f.bakery))[1] ?? "asked"];
  const no = [[], false, "cannot_be_answered"], yes = [["paid"], true, "asked"];
  assert.deepEqual(await can(), yes);
  await f.give(ANSWERER, f.bakery, ...EDITS); assert.deepEqual(await can(), no, "two write and nobody confirms");
  await f.give(ANSWERER, f.bakery, ...CONFIRMS); assert.deepEqual(await can(), yes, "Pedro writes and Marta confirms");
  await f.give(WRITER, f.bakery, ...READS); assert.deepEqual(await can(), no, "nobody writes");
  await f.give(ANSWERER, f.bakery, ...ALL); assert.deepEqual(await can(), yes);
  await f.db.run("UPDATE oiksys_users SET status='disabled' WHERE id=$1", [ANSWERER]); assert.deepEqual(await can(), no, "nobody is left");
  await f.db.run("UPDATE oiksys_users SET status='active' WHERE id=$1", [ANSWERER]);
  // The only one of an area cannot ask it, and a role that is not one, or that nobody has, neither.
  assert.deepEqual([await offered(ANSWERER), await offered(READER)], [[], ["paid"]]);
  for (const area of ["client", "accounts", "nobody", ""]) assert.deepEqual(refused(await f.ask(ASKER, randomUUID(), f.bakery, { area })), [409, "cannot_be_answered"], area);
});

test("what stays: an owner erases a request that they do not see, and gets nothing else of it", async t => {
  const f = await agency(t), id = await f.drafted(), spare = randomUUID();
  // Lucía left. Luis reads that client, and is neither of the area nor who asked.
  await f.db.run("UPDATE oiksys_users SET status='disabled' WHERE id=$1", [ASKER]);
  for (const allowed of [[], ["clientes.leer"], ["context.leer"]]) { await f.give(OWNER, f.bakery, ...allowed); assert.deepEqual(told(await f.drop(OWNER, id)), NOBODY, "without reading what is known of that client"); }
  await f.give(OWNER, f.bakery, ...ALL);
  for (const got of [await f.see(OWNER, id), await f.draft(OWNER, id), await f.discard(OWNER, id, spare), await f.approve(OWNER, id, { draft_id: spare, known: "x" }), await f.ask(OWNER, id, f.bakery), await f.drop(OWNER, spare)]) assert.deepEqual(told(got), NOBODY);
  assert.deepEqual((await f.list(OWNER)).body, EMPTY);
  assert.deepEqual((await f.drop(OWNER, id)).body, { schema_version: "oiksys.requests.v1", deleted: true });
  assert.deepEqual([told(await f.see(ANSWERER, id)), told(await f.drop(OWNER, id)), (await f.log()).at(-1)], [NOBODY, NOBODY, ["deleted", OWNER]]);
  assert.doesNotMatch(JSON.stringify(await f.db.query("SELECT * FROM oiksys_requests")), /ofrecer|30 días/);
});

test("what stays: deleting erases the words, the text that answered stays, and the record has no words", async t => {
  const f = await agency(t), open = await f.drafted(), done = await f.drafted();
  await f.approve(ANSWERER, done, await f.seen(ANSWERER, done));
  for (const id of [open, done]) {
    assert.deepEqual((await f.drop(ASKER, id)).body, { schema_version: "oiksys.requests.v1", deleted: true });
    for (const who of [ASKER, ANSWERER]) assert.deepEqual([told(await f.see(who, id)), told(await f.drop(who, id)), told(await f.draft(who, id))], [NOBODY, NOBODY, NOBODY]);
    assert.deepEqual(told(await f.ask(ASKER, id, f.bakery)), NOBODY, "its identifier does not serve again");
  }
  assert.deepEqual([(await f.list(ASKER)).body.mine, (await f.list(ANSWERER)).body.to_answer], [[], []]);
  const rows = await f.db.query("SELECT * FROM oiksys_requests"), record = await f.db.query("SELECT * FROM oiksys_request_log ORDER BY id");
  assert.doesNotMatch(JSON.stringify([rows, record]), /ofrecer|30 días|Cómo paga/);
  assert.deepEqual(record.map(row => row.action), ["asked", "drafted", "asked", "drafted", "approved", "deleted", "deleted"]);
  assert.equal((await f.page(READER, f.bakery)).body.texts[0].text, PAYS.text);
  for (const change of ["UPDATE oiksys_request_log SET person='x'", "DELETE FROM oiksys_request_log"]) await assert.rejects(f.db.run(change), /append_only/);
});

test("a badly made request changes nothing", async t => {
  const f = await agency(t), id = randomUUID(), good = { client_id: f.bakery, area: "paid", question: QUESTION, about: null }, put = (body, path = f.at(id), method = "PUT", headers) => f.as(ASKER, method, path, body, headers);
  for (const bad of [null, [], {}, { ...good, more: 1 }, { ...good, about: "x" }, { ...good, about: undefined }, { ...good, client_id: 3 }, { ...good, area: null }, { ...good, area: "x".repeat(129) }, { ...good, question: " " },
    { ...good, question: "\u200b" }, { ...good, question: "x".repeat(1001) }, { ...good, question: "a\u0000b" }, "{"]) assert.deepEqual(refused(await put(bad)), [400, "invalid_request"], JSON.stringify(bad));
  assert.deepEqual([(await put(good, f.at("one"))).status, (await put(good, f.at(id) + "?x=1")).status, (await put({ ...good, question: "x".repeat(17_000) })).status], [400, 400, 413]);
  assert.deepEqual([(await put(good, f.at(id), "PUT", { origin: "https://other.example" })).status, (await put(good, f.at(id), "PUT", { "x-csrf-token": "x" })).status, (await put(good, f.at(id), "PUT", { "content-type": "text/plain" })).status], [403, 403, 415]);
  for (const [path, method] of [[f.at(), "POST"], [f.at(id), "POST"], [f.at(id, "draft"), "POST"], [f.at(id, "approve"), "PUT"], [`/api/bff/v1/clients/${f.bakery}/request-areas`, "PUT"]]) assert.equal((await put({}, path, method)).status, 405, method + " " + path);
  assert.deepEqual(await f.db.query("SELECT * FROM oiksys_requests"), []);
  await f.ask(ASKER, id, f.bakery); await f.draft(ANSWERER, id);
  const { draft_id, known } = await f.seen(ANSWERER, id), text = randomUUID(), whole = { draft_id, known, choice: "new", text_id: null };
  for (const bad of [{}, { ...whole, extra: 1 }, { ...whole, choice: "both" }, { ...whole, text_id: text }, { ...whole, draft_id: null }, { ...whole, choice: "replaces" }, { ...whole, choice: "still_right" }, { ...whole, choice: "replaces", draft_id: null, text_id: text },
    { ...whole, known: null }, { ...whole, known: "x".repeat(65) }]) assert.deepEqual(refused(await f.as(ANSWERER, "POST", f.at(id, "approve"), bad)), [400, "invalid_request"], JSON.stringify(bad));
  for (const bad of [{ ...PAYS }, { draft_id, ...PAYS, title: "a\nb" }, { draft_id, ...PAYS, title: "x".repeat(81) }, { draft_id, ...PAYS, text: "x".repeat(2001) }, { draft_id: 3, ...PAYS }]) assert.deepEqual(refused(await f.as(ANSWERER, "PUT", f.at(id, "draft"), bad)), [400, "invalid_request"]);
  for (const bad of [{}, { draft_id: null }, { draft_id: "x" }, { draft_id, more: 1 }]) assert.deepEqual(refused(await f.as(ANSWERER, "DELETE", f.at(id, "draft"), bad)), [400, "invalid_request"]);
  assert.equal((await f.see(ANSWERER, id)).body.request.state, "drafted");
  for (const bad of ["?x=1", "?mine=1", "?mine_after=", "?mine_after=x", `?mine_after=1_${id}&x=1`, `?mine_after=1_${id}&mine_after=1_${id}`, `?to_answer_after=${id}`, `?to_answer_after=-1_${id}`, "?to_answer_after=1_x", `?mine_after=${"9".repeat(16)}_${id}`, "?client=", "?client=cl_no", `?client=${f.bakery}&client=${f.bakery}`])
    assert.deepEqual(refused(await f.list(ASKER, bad)), [400, "invalid_request"], bad);
});

test("the lists: they go on from the last one, and have and count only what this person may see", async t => {
  const f = await agency(t), cafe = await f.client("Café de la Plazuela");
  // Several asked at the same moment. Others that nobody here should notice: of another client, of another area, answered, deleted.
  const many = (client, area, by, count, more = "") => f.db.run(`INSERT INTO oiksys_requests (id, kind, client_id, area, question, asked_by, asked_at) SELECT gen_random_uuid(), 'question', $1, $2, 'n' || n, $3, n / 40 FROM generate_series(1, $4::int) n ${more}`, [client, area, by, count]);
  await many(f.bakery, "paid", ASKER, 230); await many(cafe, "paid", ASKER, 30); await many(f.bakery, "studio", ANSWERER, 5); await many(f.bakery, "paid", ANSWERER, 3);
  const rows = (where, order) => f.db.query(`SELECT id FROM oiksys_requests WHERE client_id=$1 AND ${where} ORDER BY asked_at ${order}, id ${order}`, [f.bakery]).then(all => all.map(row => row.id));
  for (const [who, name, where, order, lengths] of [[ASKER, "mine", `asked_by='${ASKER}'`, "DESC", [100, 100, 30]], [ANSWERER, "to_answer", `area='paid' AND asked_by<>'${ANSWERER}'`, "ASC", [100, 100, 30]]]) {
    const wanted = await rows(where, order), pages = [];
    let after = "";
    do {
      const { body } = await f.list(who, after);
      pages.push(body[name].map(one => one.id)); assert.equal(body["more_" + name], wanted.length - pages.flat().length);
      after = body["next_" + name] && `?${name}_after=${encodeURIComponent(body["next_" + name])}`;
    } while (after);
    assert.deepEqual([pages.map(one => one.length), pages.flat()], [lengths, wanted], name);
  }
  // Each list goes on by itself. The last one given was answered or deleted meanwhile, and nothing is skipped or repeated.
  const first = (await f.list(ANSWERER)).body, wanted = await rows(`area='paid' AND asked_by<>'${ANSWERER}'`, "ASC");
  assert.deepEqual([first.mine.length, first.more_mine, first.next_mine], [8, 0, null]);
  await f.drop(ASKER, wanted[99]);
  const second = (await f.list(ANSWERER, "?to_answer_after=" + first.next_to_answer)).body;
  assert.deepEqual([second.mine.length, second.to_answer.map(one => one.id)], [8, wanted.slice(100, 200)]);
  // Without the client nothing is left to see or to count, also going on from one that was theirs.
  await f.give(ANSWERER, f.bakery);
  for (const after of ["", "?to_answer_after=" + first.next_to_answer]) assert.deepEqual((await f.list(ANSWERER, after)).body, EMPTY);
  await f.give(STRANGER, cafe, ...ALL); await f.db.run("UPDATE role_assignments SET role='paid' WHERE user_id=$1", [STRANGER]);
  const his = (await f.list(STRANGER)).body;
  assert.deepEqual([his.to_answer.length, his.more_to_answer, new Set(his.to_answer.map(one => one.client.id))], [30, 0, new Set([cafe])]);
});

test("the lists say whose turn it is, and of one client, who can answer: only to whoever could know it already", async t => {
  const f = await agency(t), cafe = await f.client("Café de la Plazuela"), id = randomUUID(), other = randomUUID(), later = randomUUID();
  await f.give(ASKER, [f.bakery, cafe], ...READS); await f.give(ANSWERER, [f.bakery, cafe], ...ALL); await f.give(CONFIRMER, f.bakery, ...CONFIRMS);
  await f.ask(ASKER, id, f.bakery); await f.ask(ASKER, other, cafe);
  const turn = async who => Object.fromEntries((await f.list(who)).body.to_answer.map(one => [one.id, one.your_turn]));
  const one = async (who, client = f.bakery) => (await f.list(who, `?client=${client}`)).body, can = async () => (await one(ASKER)).mine.map(({ can_answer: people }) => people.map(({ id }) => id));
  // Of one client, and of none that is not theirs. Without `client` nobody is named.
  assert.deepEqual([(await one(ASKER)).mine.map(row => row.id), (await one(ASKER, cafe)).mine.map(row => row.id), (await one(ANSWERER, cafe)).to_answer.map(row => row.id)], [[id], [other], [other]]);
  assert.deepEqual([(await f.list(ASKER)).body.mine.some(row => "can_answer" in row), (await one(ANSWERER)).to_answer.some(row => "can_answer" in row)], [false, false]);
  // The same people as when it was asked, and none when that area cannot answer.
  const [{ people }] = (await f.areas(ASKER, f.bakery)).body.areas;
  assert.deepEqual([(await one(ASKER)).mine[0].can_answer, people.map(who => who.id)], [people, [ANSWERER, CONFIRMER, WRITER]]);
  // Nobody is named for asking, for only reading, or for writing there from another area.
  const named = async who => (await f.areas(who, f.bakery)).body.areas.map(area => [area.id, area.people.map(who => who.id)]), hers = randomUUID();
  await f.give(READER, f.bakery, ...EDITS);
  assert.deepEqual([await named(ASKER), await named(ANSWERER)], [[["paid", [ANSWERER, CONFIRMER, WRITER]]], [["paid", [CONFIRMER, WRITER]]]]);
  await f.give(WRITER, f.bakery, ...READS);
  assert.deepEqual([await named(ASKER), await can()], [[["paid", [ANSWERER, CONFIRMER]]], [[ANSWERER, CONFIRMER]]]);
  await f.give(WRITER, f.bakery, ...EDITS);
  // What one asks is never one's own turn, also of one's own area.
  await f.ask(ANSWERER, hers, f.bakery);
  assert.deepEqual([(await one(ANSWERER)).mine.map(({ your_turn, can_answer: all }) => [your_turn, all.map(who => who.id)]), (await turn(WRITER))[hers]], [[[false, [CONFIRMER, WRITER]]], true]);
  await f.drop(ANSWERER, hers);
  // Marta and Pedro may write it. Nora only confirms, and there is nothing to confirm yet.
  assert.deepEqual([await turn(ANSWERER), await turn(WRITER), await turn(CONFIRMER)], [{ [id]: true, [other]: true }, { [id]: true }, { [id]: false }]);
  const draft = (await f.draft(WRITER, id)).body.request;
  assert.deepEqual([(await turn(ANSWERER))[id], await turn(WRITER), await turn(CONFIRMER)], [true, { [id]: false }, { [id]: true }], "with a draft it is of whoever may approve it");
  // Pedro does not write there any more: nobody can approve what he wrote, and it is still the turn of Nora, who can throw it away.
  await f.give(WRITER, f.bakery, ...READS);
  assert.deepEqual([(await turn(CONFIRMER))[id], (await f.see(CONFIRMER, id)).body.request.may], [true, { ...NOTHING, discard: true }]);
  await f.give(WRITER, f.bakery, ...EDITS);
  await f.approve(ANSWERER, id, await f.seen(ANSWERER, id));
  const [{ answered }] = (await one(ASKER)).mine;
  assert.deepEqual([draft.state, answered.by, (await can())], ["drafted", person(ANSWERER), [[]]]);
  await f.ask(ASKER, later, f.bakery);
  assert.equal((await turn(CONFIRMER))[later], true, "a text that is there may already answer it");
  // Nobody of the area can: nobody is named, also when Pedro still writes there.
  await f.give(ANSWERER, f.bakery, ...READS); await f.give(CONFIRMER, f.bakery);
  assert.deepEqual([await can(), (await f.areas(ASKER, f.bakery)).body.areas], [[[], []], []]);
  await f.give(ANSWERER, f.bakery, ...ALL);
  // An agent wrote it for them: whoever sees the request reads which one.
  await f.draft(ANSWERER, later); await f.db.run("UPDATE oiksys_requests SET asked_program='Claude Code', drafted_program='Codex' WHERE id=$1", [later]);
  const programs = ({ asked_program: asked, drafted_program: drafted }) => [asked, drafted];
  assert.deepEqual([programs((await f.see(WRITER, later)).body.request), programs((await one(ASKER)).mine.find(row => row.id === later))], [["Claude Code", "Codex"], ["Claude Code", "Codex"]]);
  // The text is deleted: that it was answered is still said, and no identifier of what is gone.
  const [text] = (await f.page(ANSWERER, f.bakery)).body.texts;
  assert.equal((await f.as(WRITER, "DELETE", `/api/bff/v1/clients/${f.bakery}/context/${text.id}`, { version: text.version })).status, 200);
  assert.deepEqual([answered.text_id, (await one(ASKER)).mine.find(row => row.id === id).answered], [text.id, { ...answered, text_id: null }]);
  // Without the client, or without reading what is known of it, there is nothing of this for them.
  await f.give(ASKER, f.bakery, "clientes.leer");
  assert.deepEqual([(await one(ASKER)).mine, refused(await f.areas(ASKER, f.bakery))], [[], [403, "forbidden"]]);
});

test("back and forward: a release without requests changes, deletes and archives what they are about, and they are there as they were", async t => {
  // What that release does over these tables is this: its routes for the clients and their texts, which are the same.
  const f = await agency(t), id = await f.drafted(), done = await f.drafted(OTHER), last = await f.seen(ANSWERER, id);
  const { answer } = (await f.approve(ANSWERER, done, await f.seen(ANSWERER, done))).body.request, about = randomUUID();
  await f.ask(ASKER, about, f.bakery, { about: answer.text.id });
  assert.equal((await f.remove(ANSWERER, f.bakery, answer.text.id, 1)).status, 200);
  assert.equal((await f.write(WRITER, f.bakery, randomUUID(), 0)).status, 200);
  assert.deepEqual([(await f.see(ASKER, id)).body.request.state, (await f.see(ASKER, done)).body.request.answer.text, (await f.see(ASKER, about)).body.request.about], ["drafted", null, null]);
  assert.deepEqual(refused(await f.approve(ANSWERER, id, last)), [409, "context_changed"]);
  // One of a kind that this release does not know, which a later one left here, is as if it did not exist.
  const later = randomUUID(), rows = () => f.db.query("SELECT * FROM oiksys_requests WHERE id=$1", [later]);
  await f.db.run("INSERT INTO oiksys_requests (id, kind, client_id, area, question, asked_by, asked_at) VALUES ($1, 'assignment', $2, 'paid', $3, $4, 1)", [later, f.bakery, QUESTION, ASKER]);
  const before = await rows();
  await f.give(OWNER, f.bakery, ...ALL);
  for (const who of [ASKER, ANSWERER, OWNER]) {
    for (const got of [await f.see(who, later), await f.ask(who, later, f.bakery), await f.ask(who, later, f.bakery, { question: "¿Otra cosa?" }), await f.draft(who, later), await f.discard(who, later, randomUUID()), await f.approve(who, later, last), await f.drop(who, later)]) assert.deepEqual(told(got), NOBODY);
    const { mine, to_answer } = (await f.list(who)).body;
    assert.equal([...mine, ...to_answer].some(one => one.id === later), false);
  }
  assert.deepEqual(await rows(), before);
});

const real = { skip: !process.env.OIKSYS_TEST_PG_URL && "needs OIKSYS_TEST_PG_URL (several connections)" };
test("with several connections: two approvals leave one text, one that waits obeys the change, and one that is cut leaves nothing", real, async t => {
  const f = await agency(t), id = await f.drafted(), other = await f.drafted();
  await f.give(CONFIRMER, f.bakery, ...CONFIRMS);
  const [hers, his] = [await f.seen(ANSWERER, id), await f.seen(CONFIRMER, id)];
  assert.deepEqual(hers, his);
  const both = await Promise.all([f.approve(ANSWERER, id, hers), f.approve(CONFIRMER, id, his)]);
  assert.deepEqual(both.map(one => one.status).sort(), [200, 409]);
  assert.equal(both.find(one => one.status === 409).body.error.code, "already_answered");
  // The same person in two windows, and the other question, which was seen before that answer.
  assert.deepEqual((await Promise.all([1, 2].map(() => f.approve(both[0].status === 200 ? ANSWERER : CONFIRMER, id, hers)))).map(one => one.status), [200, 200]);
  assert.equal((await f.page(READER, f.bakery)).body.texts.length, 1);

  const seen = await f.seen(ANSWERER, other);
  let waiting;
  await f.db.tx(async tx => {
    await f.server.permisosStore.lock(tx);
    await tx.run("UPDATE permisos_persona SET clients='[]' WHERE user_id=$1 AND app='clientes'", [ANSWERER]);
    waiting = [f.approve(ANSWERER, other, seen), f.draft(ANSWERER, other, seen.draft_id, OTHER)];
    assert.equal(await Promise.race([...waiting.map(one => one.then(() => "answered")), new Promise(resolve => setTimeout(resolve, 500, "waits"))]), "waits");
  });
  assert.deepEqual((await Promise.all(waiting)).map(told), [NOBODY, NOBODY]);

  // Cut between the text and the request: neither stays, and the same approval works afterwards.
  await f.give(ANSWERER, f.bakery, ...ALL);
  await f.db.run("ALTER TABLE oiksys_request_log ADD CONSTRAINT full_disk CHECK (action <> 'approved') NOT VALID");
  assert.equal((await f.approve(ANSWERER, other, seen)).status, 503);
  assert.deepEqual([(await f.page(READER, f.bakery)).body.texts.length, (await f.see(ANSWERER, other)).body.request.state], [1, "drafted"]);
  await f.db.run("ALTER TABLE oiksys_request_log DROP CONSTRAINT full_disk");
  assert.equal((await f.approve(ANSWERER, other, seen)).status, 200);
});

test("many at once: the questions of one person do not make the rest wait, and one that waits its turn obeys what is taken away", real, async t => {
  const f = await agency(t);
  // Sixty people in the area, so that knowing who may answer costs something.
  for (let i = 0; i < 60; i++) {
    const id = `00000000-0000-4000-9000-${String(i).padStart(12, "0")}`;
    await f.db.run("INSERT INTO oiksys_users VALUES ($1,NULL,'active',0)", [id]); await f.db.run("INSERT INTO local_membership VALUES ($1,'team')", [id]);
    await f.db.run("INSERT INTO identities VALUES ($1,$2,true)", [id, "Persona " + i]); await f.db.run("INSERT INTO role_assignments VALUES ($1,'paid',$2,0)", [id, OWNER]);
    await f.db.run("INSERT INTO permisos_persona SELECT $1, app, action, clients, updated_by, 0 FROM permisos_persona WHERE user_id=$2", [id, ANSWERER]);
  }
  const took = async work => { const start = performance.now(); assert.equal((await work()).status, 200); return performance.now() - start; };
  const asks = Array.from({ length: 40 }, () => f.ask(ASKER, randomUUID(), f.bakery));
  let left = asks.length;
  for (const one of asks) one.then(() => left--);
  await asks[0];
  const waited = await Promise.all([took(() => f.write(WRITER, f.bakery, randomUUID(), 0)), took(() => f.page(READER, f.bakery)), took(() => f.areas(READER, f.bakery))]);
  // Not a time, which depends on the machine: they get their answer while most of the questions still wait.
  assert.ok(left > 10, `${left} questions left when the rest had their answer, after ${waited.map(Math.round)} ms`);
  // With `?client=`, the list reads the whole company too, for whoever waits there.
  const lists = Array.from({ length: 10 }, () => f.list(ASKER, `?client=${f.bakery}`));
  let listing = lists.length;
  for (const one of lists) one.then(() => listing--);
  await Promise.all([took(() => f.page(READER, f.bakery)), took(() => f.list(READER))]);
  assert.ok(listing > 5, `${listing} lists left`);
  await f.give(ASKER, f.bakery);
  const answers = (await Promise.all(asks)).map(one => one.status), kept = await f.db.query("SELECT id FROM oiksys_requests");
  assert.deepEqual(new Set((await Promise.all(lists)).map(one => one.status)), new Set([200]));
  assert.deepEqual([new Set(answers), answers.filter(status => status === 200).length], [new Set([200, 404]), kept.length]);

  // Who is in the area is read before the lock. What changes between the two counts.
  await f.give(ASKER, f.bakery, ...READS);
  await f.drop(ASKER, kept[0].id);
  let waiting;
  await f.db.tx(async tx => {
    await f.server.permisosStore.lock(tx);
    waiting = f.ask(ASKER, randomUUID(), f.bakery);
    await new Promise(resolve => setTimeout(resolve, 1500));
    await tx.run("UPDATE oiksys_users SET status='disabled' WHERE id <> ALL($1)", [[OWNER, ASKER, READER]]);
  });
  assert.deepEqual(refused(await waiting), [409, "cannot_be_answered"]);
});
