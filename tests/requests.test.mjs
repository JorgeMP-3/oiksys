// One request (docs/contracts/oiksys-requests-v1.md): the whole story over HTTP, on the real portal, in an invented company. One command
// plays it, against a real PostgreSQL with OIKSYS_TEST_PG_URL:
// `node --test --test-global-setup=test-support/tmp.mjs tests/requests.test.mjs`
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import test from "node:test";

process.env.OIKSYS_INSTALLATION_DIR = fileURLToPath(new URL("../deploy/workshop/", import.meta.url));
const { MATRIX } = await import("../src/installation-roles.mjs"), { DAY, company } = await import("../test-support/context-company.mjs");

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
  const see = (who, id) => f.as(who, "GET", at(id)), list = who => f.as(who, "GET", at()), areas = (who, client) => f.as(who, "GET", `/api/bff/v1/clients/${client}/request-areas`);
  const ask = (who, id, client, { area = "paid", question = QUESTION, about = null } = {}) => f.as(who, "PUT", at(id), { client_id: client, area, question, about });
  const draft = (who, id, seen = null, words = PAYS) => f.as(who, "PUT", at(id, "draft"), { draft_id: seen, ...words });
  const approve = (who, id, given) => f.as(who, "POST", at(id, "approve"), { text_id: null, choice: "new", ...given });
  /** What a page sends after showing it: the draft and what is known that this person has in front. */
  const seen = async (who, id) => { const { request } = (await see(who, id)).body; return { draft_id: request.draft?.id ?? null, known: request.review.known }; };
  const drop = (who, id) => f.as(who, "DELETE", at(id)), log = async () => (await f.db.query("SELECT request_id, action, person, at FROM oiksys_request_log ORDER BY id")).map(row => [row.action, row.person]);
  const bakery = await f.client("Panadería Calamiga");
  for (const [who, allowed] of [[ASKER, READS], [ANSWERER, ALL], [WRITER, EDITS], [READER, READS]]) await f.give(who, bakery, ...allowed);
  /** A question of Lucía with a draft of Marta. */
  const drafted = async (words = PAYS, more) => { const id = randomUUID(); assert.equal((await ask(ASKER, id, bakery, more)).status, 200); assert.equal((await draft(ANSWERER, id, null, words)).status, 200); return id; };
  return { ...f, at, see, list, areas, ask, draft, approve, seen, drop, log, bakery, drafted };
}
const person = id => ({ id, display_name: NAMES[id] });

test("the story: Lucía asks, Marta drafts and approves, whoever may read it reads it, and Hugo gets nothing", async t => {
  const f = await agency(t), id = randomUUID(), spare = randomUUID(), when = new Date(f.clock.now).toISOString();
  const cafe = await f.client("Café de la Plazuela");
  await f.give(STRANGER, cafe, ...ALL);
  // At every step, by every route, the answer to Hugo and to Inés is the one of a request that does not exist.
  async function outside() {
    for (const who of [STRANGER, READER]) {
      for (const one of [id, spare]) for (const got of [await f.see(who, one), await f.draft(who, one), await f.approve(who, one, { draft_id: randomUUID(), known: "x" }), await f.drop(who, one)])
        assert.deepEqual(told(got), NOBODY, NAMES[who]);
      assert.deepEqual((await f.list(who)).body, { schema_version: "oiksys.requests.v1", mine: [], more_mine: 0, to_answer: [], more_to_answer: 0 });
    }
    for (const one of [f.bakery, MISSING, "cl_no"]) for (const got of [await f.areas(STRANGER, one), await f.ask(STRANGER, spare, one), await f.page(STRANGER, one), await f.agent(STRANGER, one)]) assert.deepEqual(told(got), NOBODY);
    assert.deepEqual((await f.agent(STRANGER, null)).body.clients.map(one => one.id), [cafe]);
  }
  await outside();
  assert.deepEqual((await f.areas(ASKER, f.bakery)).body, { schema_version: "oiksys.requests.v1", areas: [{ id: "paid", name: "Paid Media" }] });

  const asked = await f.ask(ASKER, id, f.bakery), base = { id, kind: "question", state: "waiting", client: { id: f.bakery, name: "Panadería Calamiga" }, area: { id: "paid", name: "Paid Media" },
    question: QUESTION, about: null, asked_by: person(ASKER), asked_at: when, drafted_by: null, drafted_at: null, may: { draft: false, approve: false, delete: true } };
  assert.deepEqual([asked.status, asked.stored, asked.body], [200, "private, no-store", { schema_version: "oiksys.requests.v1", request: { ...base, draft: null, answer: null, can_be_answered: true } }]);
  assert.deepEqual((await f.list(ASKER)).body.mine, [base]);
  assert.deepEqual((await f.list(ANSWERER)).body.to_answer, [{ ...base, may: { draft: true, approve: true, delete: false } }]);
  await outside();

  f.clock.now += 60_000;
  const drafted = (await f.draft(ANSWERER, id)).body.request, later = new Date(f.clock.now).toISOString();
  assert.deepEqual([drafted.state, drafted.drafted_by, drafted.drafted_at, drafted.draft], ["drafted", person(ANSWERER), later, { id: drafted.draft.id, ...PAYS }]);
  // Luis has no permission. Lucía, Marta, Pedro and Inés read that client.
  assert.deepEqual([drafted.review.readers, drafted.review.texts], [4, []]);
  assert.deepEqual((await f.page(READER, f.bakery)).body.texts, [], "nothing is known before it is approved");
  await outside();

  const kept = await f.approve(ANSWERER, id, { draft_id: drafted.draft.id, known: drafted.review.known });
  assert.equal(kept.status, 200, JSON.stringify(kept.body));
  const page = (await f.page(READER, f.bakery)).body.texts, [{ may, ...text }] = page;
  assert.deepEqual([page.length, text.title, text.text, text.version, text.written_by, text.confirmed], [1, PAYS.title, PAYS.text, 1, person(ANSWERER), { by: person(ANSWERER), at: later }]);
  assert.deepEqual((await f.agent(READER, f.bakery)).body.texts, [text], "and so does her agent");
  const answered = (await f.see(ASKER, id)).body.request;
  assert.deepEqual(answered, { ...base, state: "answered", draft: null, can_be_answered: null, answer: { by: person(ANSWERER), at: later, choice: "new", version: 1, text, deleted: null } });
  assert.deepEqual([(await f.list(ASKER)).body.mine.map(one => one.state), (await f.list(ANSWERER)).body.to_answer], [["answered"], []]);
  assert.deepEqual(await f.log(), [["asked", ASKER], ["drafted", ANSWERER], ["approved", ANSWERER]]);
  await outside();
});

test("who may: each permission alone, the area, and being who asked", async t => {
  const f = await agency(t), id = randomUUID();
  await f.give(OWNER, f.bakery, ...ALL);
  await f.ask(ASKER, id, f.bakery);
  const five = async who => [await f.see(who, id), await f.draft(who, id, randomUUID()), await f.approve(who, id, { draft_id: randomUUID(), known: "x" }), await f.drop(who, id), await f.ask(who, randomUUID(), f.bakery)].map(one => one.status);
  // Nora is of the area. 409 is «this is not the draft there is»: she may, and nothing was written.
  for (const [allowed, expected] of [
    [[], [404, 404, 404, 404, 404]],
    [ALL.slice(1), [404, 404, 404, 404, 404]],
    [["clientes.leer"], [404, 404, 404, 404, 403]],
    [["clientes.leer", "context.editar", "context.confirmar"], [404, 404, 404, 404, 403]],
    [READS, [404, 404, 404, 404, 200]],
    [EDITS, [200, 409, 403, 403, 200]],
    [CONFIRMS, [200, 403, 409, 403, 200]],
    [ALL, [200, 409, 409, 403, 200]],
  ]) {
    await f.give(CONFIRMER, f.bakery, ...allowed);
    assert.deepEqual(await five(CONFIRMER), expected, allowed.join(" ") || "nothing");
  }
  // Inés with everything is still of another area. Luis is an owner, of none that was asked.
  await f.give(READER, f.bakery, ...ALL);
  for (const who of [READER, OWNER]) assert.deepEqual(await five(who), [404, 404, 404, 404, 200], NAMES[who]);
  assert.deepEqual([refused(await f.see(GUEST, id)), refused(await f.list(GUEST)), (await fetch(f.base + f.at(id))).status], [[403, "forbidden"], [403, "forbidden"], 401]);

  // Whoever asked neither drafts nor approves, with every permission, in the area and as an owner. An owner of the area deletes it.
  const own = randomUUID();
  await f.db.run("INSERT INTO role_assignments VALUES ($1,'paid',$1,0)", [OWNER]);
  assert.equal((await f.ask(OWNER, own, f.bakery)).status, 200, "his own area, where Marta can answer");
  assert.deepEqual([refused(await f.draft(OWNER, own)), refused(await f.approve(OWNER, own, { draft_id: null, choice: "still_right", text_id: randomUUID(), known: "x" }))], [[403, "forbidden"], [403, "forbidden"]]);
  assert.deepEqual((await f.see(OWNER, own)).body.request.may, { draft: false, approve: false, delete: true });
  assert.equal("review" in (await f.see(OWNER, own)).body.request, false);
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
  assert.deepEqual([his.draft.text, his.may, "review" in his], [PAYS.text, { draft: true, approve: false, delete: false }, false]);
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

  // Archived, nobody has it. Restored, it is as it was, and Nora, who may not write, approves what Marta wrote.
  const state = (version, value) => f.as(OWNER, "PATCH", "/api/admin/client-registry/" + f.bakery, { version, state: value });
  assert.equal((await state(1, "archived")).status, 200);
  for (const who of [ASKER, CONFIRMER, WRITER]) await gone(who);
  assert.equal((await state(2, "active")).status, 200);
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
  // Something of another client does not count, nor does confirming again what is there.
  const cafe = await f.client("Café de la Plazuela"), kept = randomUUID();
  await f.give(WRITER, [f.bakery, cafe], ...ALL);
  await f.write(WRITER, f.bakery, kept, 0, OTHER);
  const last = await f.seen(ANSWERER, id);
  await f.write(WRITER, cafe, randomUUID(), 0, OTHER); await f.confirm(WRITER, f.bakery, kept, 1);
  assert.equal((await f.approve(ANSWERER, id, last)).status, 200);
});

test("the three ways to approve: what each one keeps, with its author and who confirmed it", async t => {
  const f = await agency(t), id = await f.drafted(), second = randomUUID(), third = await f.drafted(OTHER), asked = [id, second, third];
  await f.ask(ASKER, second, f.bakery, { question: "¿Cómo pagan?" });
  const { answer: { text } } = (await f.approve(ANSWERER, id, await f.seen(ANSWERER, id))).body.request;
  f.clock.now += DAY;

  // Two people asked the same. The second question finds the first answer, and nothing is written: it is confirmed today.
  const same = await f.seen(ANSWERER, second), { review } = (await f.see(ANSWERER, second)).body.request;
  assert.deepEqual([same.draft_id, review.texts.map(one => [one.id, one.holds_today])], [null, [[text.id, null]]]);
  const right = (await f.approve(ANSWERER, second, { ...same, choice: "still_right", text_id: text.id })).body.request.answer;
  assert.deepEqual([right.choice, right.version, right.text.id, right.text.version, right.text.holds_today, right.text.confirmed.by.id], ["still_right", 1, text.id, 1, true, ANSWERER]);

  // The draft of Pedro takes its place: his words, confirmed by Marta. The one of before stays as an earlier version.
  await f.draft(WRITER, third, (await f.seen(ANSWERER, third)).draft_id, OTHER);
  await f.draft(ANSWERER, third, (await f.seen(ANSWERER, third)).draft_id, OTHER);
  const fourth = randomUUID();
  await f.ask(ASKER, fourth, f.bakery, { question: "¿Y ahora?", about: text.id }); await f.draft(WRITER, fourth, null, OTHER);
  const replaced = (await f.approve(ANSWERER, fourth, { ...await f.seen(ANSWERER, fourth), choice: "replaces", text_id: text.id })).body.request;
  assert.deepEqual([replaced.about, replaced.answer.version, replaced.answer.text.id, replaced.answer.text.text, replaced.answer.text.written_by.id, replaced.answer.text.confirmed.by.id], [text.id, 2, text.id, OTHER.text, WRITER, ANSWERER]);
  // Another matter is another text, also with the same words.
  assert.equal((await f.approve(ANSWERER, third, await f.seen(ANSWERER, third))).status, 200);
  assert.deepEqual((await f.page(READER, f.bakery)).body.texts.map(one => [one.version, one.text]), [[2, OTHER.text], [1, OTHER.text]]);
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
  assert.equal((await f.page(READER, f.bakery)).body.texts.length, 1);
  assert.deepEqual((await f.db.query("SELECT count(*)::int AS n FROM oiksys_context_confirmations"))[0].n, 1);

  // With another choice, or by somebody else, it is not the same approval.
  await f.give(CONFIRMER, f.bakery, ...CONFIRMS);
  for (const got of [await f.approve(CONFIRMER, id, given), await f.approve(ANSWERER, id, { ...given, choice: "replaces", text_id: answer.text.id }), await f.draft(ANSWERER, id)]) assert.deepEqual(refused(got), [409, "already_answered"]);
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

test("a badly made request changes nothing, and the lists say what they leave out", async t => {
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
  assert.equal((await f.see(ANSWERER, id)).body.request.state, "drafted");

  await f.db.run(`INSERT INTO oiksys_requests (id, kind, client_id, area, question, asked_by, asked_at) SELECT gen_random_uuid(), 'question', $1, 'paid', 'n' || n, $2, n FROM generate_series(1, 101) n`, [f.bakery, ASKER]);
  const mine = (await f.list(ASKER)).body, theirs = (await f.list(ANSWERER)).body;
  assert.deepEqual([mine.mine.length, mine.more_mine, mine.mine[0].id, mine.mine[1].question], [100, 2, id, "n101"]);
  assert.deepEqual([theirs.to_answer.length, theirs.more_to_answer, theirs.to_answer[0].question], [100, 2, "n1"]);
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
