// What an agent proposes to be known of a client (docs/contracts/oiksys-proposed-texts-v1.md): over HTTP, on the real portal and a real database, in
// an invented company. `node --test --test-global-setup=test-support/tmp.mjs tests/proposed-texts.test.mjs`
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { missingOf } from "../public/_frame/v1/known-topics.js";

process.env.OIKSYS_INSTALLATION_DIR = fileURLToPath(new URL("../deploy/workshop/", import.meta.url));
const { DAY, company } = await import("../test-support/context-company.mjs"), { ProposedTexts } = await import("../src/proposed-texts.mjs");

const [OWNER, MARTA, NORA, HUGO, GUEST] = [1, 2, 3, 4, 5].map(n => `00000000-0000-4000-8000-00000000000${n}`);
const NAMES = { [OWNER]: "Luis Pardo", [MARTA]: "Marta Gil", [NORA]: "Nora Vega", [HUGO]: "Hugo Prado", [GUEST]: "Clara Soto" };
const READS = ["clientes.leer", "context.leer"], EDITS = [...READS, "context.editar"], ALL = [...EDITS, "context.confirmar"], TOPICS = ["approves", "pays", "contact", "tone", "never"];
const PAYS = { title: "Cómo paga", text: "Paga por recibo domiciliado, el día 5 de cada mes.", said_by: "Inés Lumbre", said_on: "2026-11-03", over: null };
const POSTERS = { title: "Quién aprueba los carteles", text: "Los carteles los aprueba Inés Lumbre, la dueña.", said_by: "Nora Vega", said_on: "2026-11-04", over: null };
const PHOTOS = { title: "Fotos", text: "Las fotos se hacen en el obrador.", said_by: null, said_on: null, over: null };
const MISSING = "cl_" + "0".repeat(26), NOBODY = [404, { error: { code: "not_found" } }];
const told = ({ status, body }) => [status, body], refused = ({ status, body }) => [status, body.error?.code ?? body.error];
const yes = ({ title, text, said_by, said_on }, more = {}) => ({ title, text, said_by, said_on, over: null, ...more });

/** Marta and Nora have the bakery, Hugo has another client, and Clara is a guest. Each has an agent that may write. */
async function agency(t) {
  const f = await company(t, { names: NAMES, guests: [GUEST] }), at = (client, id = "", step = "") => `/api/bff/v1/clients/${client}/proposed-texts${id && "/" + id}${step}`;
  const may = (who, writes) => f.db.run("INSERT INTO permisos_persona VALUES ($1,'mcp','editar',$2,$3,0) ON CONFLICT (user_id, app, action) DO UPDATE SET clients=excluded.clients", [who, writes ? '"*"' : "[]", OWNER]);
  for (const who of Object.keys(NAMES)) await may(who, true);
  const bakery = await f.client("Obrador Lumbre"), cafe = await f.client("Café de la Plazuela");
  for (const [who, client, allowed] of [[MARTA, bakery, ALL], [NORA, bakery, EDITS], [HUGO, cafe, ALL]]) await f.give(who, client, ...allowed);
  const look = (who, client = bakery, more = {}) => f.agent(who, client, { path: "/internal/proposed-texts/v1/look", ...more });
  const propose = (who, facts, client = bakery, more = {}) => f.agent(who, client, { path: "/internal/proposed-texts/v1/propose", facts, ...more });
  const page = async (who, client = bakery) => f.as(who, "GET", at(client)), waiting = async (who, client) => (await page(who, client)).body.waiting;
  const keep = (who, id, words, client = bakery) => f.as(who, "POST", at(client, id, "/keep"), words), drop = (who, id, client = bakery) => f.as(who, "DELETE", at(client, id), {});
  const known = async (who, client = bakery) => (await f.page(who, client)).body.texts, all = who => f.as(who, "GET", "/api/bff/v1/proposed-texts");
  const rows = () => f.db.query("SELECT * FROM oiksys_proposed_texts ORDER BY at, place");
  return { ...f, at, may, bakery, cafe, look, propose, onPage: page, waiting, keep, drop, known, all, rows };
}

test("the story: Marta's agent proposes three, nothing is kept until she says yes to each one, and then Nora and her agent have it", async t => {
  const f = await agency(t), when = new Date(f.clock.now).toISOString(), bakery = { id: f.bakery, name: "Obrador Lumbre" };
  // The same answers for whoever does not have the client, whatever has happened there.
  const outside = async (id = randomUUID()) => JSON.stringify([await f.look(HUGO), await f.propose(HUGO, [PAYS]), await f.onPage(HUGO), await f.keep(HUGO, id, yes(PAYS)), await f.drop(HUGO, id), await f.all(HUGO), await f.agent(HUGO, f.bakery)]);
  const before = await outside();
  assert.deepEqual([told(await f.look(HUGO)), told(await f.propose(HUGO, [PAYS])), told(await f.onPage(HUGO)), told(await f.look(HUGO, MISSING)), told(await f.propose(HUGO, [PAYS], MISSING))], [NOBODY, NOBODY, NOBODY, NOBODY, NOBODY]);

  assert.deepEqual((await f.look(MARTA)).body, { schema_version: "oiksys.proposed-texts.v1", client: bakery, card: { line: null, contacts: [] }, texts: [], waiting: [], missing: TOPICS });
  const proposed = await f.propose(MARTA, [PAYS, POSTERS, PHOTOS], f.bakery, { program: "Codex" });
  assert.deepEqual([proposed.status, proposed.stored, proposed.body.proposed.map(one => one.state), proposed.body.waiting, proposed.body.missing], [200, "private, no-store", ["proposed", "proposed", "proposed"], 3, ["contact", "tone", "never"]]);
  const [pays, posters, photos] = proposed.body.proposed.map(one => one.id);

  // Nothing is known yet, and only she sees that something waits.
  assert.deepEqual([await f.known(MARTA), await f.known(NORA), (await f.agent(NORA, f.bakery)).body.texts, (await f.agent(MARTA, f.bakery)).body.texts], [[], [], [], []]);
  assert.deepEqual([await f.waiting(NORA), (await f.look(NORA)).body.waiting, (await f.all(NORA)).body.clients, (await f.onPage(NORA)).body.missing], [[], [], [], TOPICS]);
  assert.deepEqual([told(await f.keep(NORA, pays, yes(PAYS))), told(await f.drop(NORA, pays))], [NOBODY, NOBODY]);
  assert.equal(await outside(pays), before);
  assert.deepEqual((await f.all(MARTA)).body, { schema_version: "oiksys.proposed-texts.v1", clients: [{ client: bakery, waiting: 3, program: "Codex", at: when }] });
  const { body } = await f.onPage(MARTA);
  assert.deepEqual([body.client, body.may_keep, body.confirms, body.readers, body.missing], [bakery, true, true, 2, ["contact", "tone", "never"]]);
  assert.deepEqual(body.waiting[0], { id: pays, title: PAYS.title, text: PAYS.text, said: { by: "Inés Lumbre", on: "2026-11-03" }, program: "Codex", at: when, over: null });
  assert.deepEqual([body.waiting.map(one => one.id), body.waiting[2].said], [[pays, posters, photos], null]);

  // One yes keeps one.
  f.clock.now += 60_000;
  const kept = await f.keep(MARTA, pays, yes(PAYS)), marta = { id: MARTA, display_name: "Marta Gil" }, now = new Date(f.clock.now).toISOString();
  assert.equal(kept.status, 200);
  assert.deepEqual({ ...kept.body.text, id: null }, { id: null, version: 1, title: PAYS.title, text: PAYS.text, said: { by: "Inés Lumbre", on: "2026-11-03" }, written_by: marta, written_at: now, confirmed: { by: marta, at: now }, holds_today: true,
    last_confirmed: null, may: { edit: true, confirm: true, delete: true } });
  assert.deepEqual([(await f.known(NORA)).map(one => one.text), (await f.agent(NORA, f.bakery)).body.texts[0].said, (await f.waiting(MARTA)).map(one => one.id)], [[PAYS.text], { by: "Inés Lumbre", on: "2026-11-03" }, [posters, photos]]);

  // She corrects another one, and what is kept is what she wrote. The third one is thrown away, and its words are nowhere.
  const corrected = { ...POSTERS, text: "Los carteles los aprueba Inés Lumbre. Las historias, su hija." };
  assert.deepEqual([(await f.keep(MARTA, posters, yes(corrected))).body.text.text, told(await f.drop(MARTA, photos))], [corrected.text, [200, { schema_version: "oiksys.proposed-texts.v1", thrown: true }]]);
  assert.deepEqual([(await f.known(NORA)).map(one => one.text), await f.waiting(MARTA), (await f.all(MARTA)).body.clients, (await f.look(MARTA)).body.missing], [[PAYS.text, corrected.text], [], [], ["contact", "tone", "never"]]);
  assert.deepEqual((await f.rows()).map(row => [row.outcome, row.title, row.body, row.said_by, row.said_on, row.program]), ["kept", "corrected", "thrown"].map(outcome => [outcome, null, null, null, null, "Codex"]));
  assert.equal(await outside(pays), before);
});

test("who may: each permission alone, for the agent and for its person, and whoever may not confirm leaves it without confirming", async t => {
  const f = await agency(t);
  for (const [allowed, agent, page] of [[[], [404, "not_found"], 404], [ALL.slice(1), [404, "not_found"], 404], [["clientes.leer"], [403, "forbidden"], 403], [["clientes.leer", "context.editar"], [403, "forbidden"], 403],
    [READS, [403, "not_theirs_to_write"], 200], [[...READS, "context.confirmar"], [403, "not_theirs_to_write"], 200], [EDITS, [200, undefined], 200]]) {
    await f.give(NORA, f.bakery, ...allowed);
    const label = allowed.join(" ") || "nothing";
    assert.deepEqual([refused(await f.look(NORA)), refused(await f.propose(NORA, [PAYS])), (await f.onPage(NORA)).status], [agent, agent, page], label);
  }
  const [{ id }] = await f.waiting(NORA);
  await f.may(NORA, false);
  assert.deepEqual([refused(await f.look(NORA)), refused(await f.propose(NORA, [PAYS]))], [[403, "agent_only_reads"], [403, "agent_only_reads"]]);
  // What waits is hers, and does not need the agent any more.
  await f.give(NORA, f.bakery, ...READS);
  assert.deepEqual([(await f.onPage(NORA)).body.may_keep, refused(await f.keep(NORA, id, yes(PAYS))), (await f.waiting(NORA)).length], [false, [403, "forbidden"], 1]);
  await f.give(NORA, f.bakery, ...EDITS);
  const { confirmed, may } = (await f.keep(NORA, id, yes(PAYS))).body.text;
  assert.deepEqual([confirmed, may.confirm], [null, false]);
  assert.deepEqual((await f.as(MARTA, "GET", "/api/bff/v1/context-unconfirmed")).body.unconfirmed.map(one => [one.title, one.by.id]), [[PAYS.title, NORA]]);

  assert.deepEqual([refused(await f.onPage(GUEST)), refused(await f.all(GUEST)), refused(await f.propose(GUEST, [PAYS]))], [[403, "forbidden"], [403, "forbidden"], [403, "connection_over"]]);
  assert.equal((await fetch(f.base + f.at(f.bakery))).status, 401);
  // An owner has nothing here by being one.
  assert.deepEqual([told(await f.onPage(OWNER)), told(await f.keep(OWNER, id, yes(PAYS))), told(await f.drop(OWNER, id))], [NOBODY, NOBODY, NOBODY]);
});

test("the client taken away and given back, archived, the agent cut off, and somebody who leaves", async t => {
  const f = await agency(t), [{ id }] = (await f.propose(MARTA, [PAYS])).body.proposed;
  await f.give(MARTA, f.bakery);
  assert.deepEqual([told(await f.onPage(MARTA)), told(await f.keep(MARTA, id, yes(PAYS))), told(await f.drop(MARTA, id)), (await f.all(MARTA)).body.clients, told(await f.look(MARTA))], [NOBODY, NOBODY, NOBODY, [], NOBODY]);
  await f.give(MARTA, f.bakery, ...ALL);
  // The agent is gone and what it had proposed is still hers to decide.
  await f.db.run("UPDATE oiksys_users SET agents_generation=$2 WHERE id=$1", [MARTA, randomUUID()]);
  assert.deepEqual((await f.waiting(MARTA)).map(one => one.id), [id]);
  const other = await f.db.query("SELECT version FROM oiksys_clients WHERE id=$1", [f.bakery]).catch(() => [{ version: 1 }]);
  assert.equal((await f.as(OWNER, "PATCH", "/api/admin/client-registry/" + f.bakery, { version: other[0].version, state: "archived" })).status, 200);
  assert.deepEqual([told(await f.onPage(MARTA)), told(await f.keep(MARTA, id, yes(PAYS))), (await f.all(MARTA)).body.clients], [NOBODY, NOBODY, []]);
  await f.db.run("UPDATE oiksys_users SET status='disabled' WHERE id=$1", [MARTA]);
  assert.deepEqual(refused(await f.propose(MARTA, [PHOTOS])), [403, "connection_over"]);
  assert.equal((await f.rows()).length, 1);
});

test("a yes is only for what was seen: the text that it replaces changed, or went, and nothing is written", async t => {
  const f = await agency(t), old = randomUUID(), other = randomUUID();
  await f.write(MARTA, f.bakery, old, 0, { title: "Cómo paga", text: "Por transferencia." });
  await f.write(MARTA, f.bakery, other, 0, { title: "Horario", text: "Abre a las 7." });
  assert.deepEqual(refused(await f.propose(MARTA, [{ ...PAYS, over: randomUUID() }])), [404, "text_not_found"]);
  assert.deepEqual((await f.propose(MARTA, [PHOTOS, { ...PAYS, over: randomUUID() }])).body.place, 1);
  assert.equal((await f.rows()).length, 0, "all or none");
  const [first, second] = (await f.propose(MARTA, [{ ...PAYS, over: old }, { ...PHOTOS, over: other }])).body.proposed.map(one => one.id);
  const { over } = (await f.waiting(MARTA))[0];
  assert.deepEqual(over, { id: old, version: 1, title: "Cómo paga", text: "Por transferencia." });
  await f.write(NORA, f.bakery, old, 1, { title: "Cómo paga", text: "Al contado." });
  for (const seen of [1, null, 7]) assert.deepEqual(refused(await f.keep(MARTA, first, yes(PAYS, { over: seen }))), [409, "context_changed"]);
  assert.deepEqual([(await f.known(MARTA)).map(one => one.version), (await f.waiting(MARTA))[0].over.text], [[2, 1], "Al contado."]);
  const kept = await f.keep(MARTA, first, yes(PAYS, { over: 2 }));
  assert.deepEqual([kept.body.text.id, kept.body.text.version, (await f.known(NORA)).length], [old, 3, 2]);
  // Deleted since: it is a new one, once she has seen that it takes the place of nothing.
  await f.remove(MARTA, f.bakery, other, 1);
  assert.deepEqual([refused(await f.keep(MARTA, second, yes(PHOTOS, { over: 1 }))), (await f.waiting(MARTA))[0].over], [[409, "context_changed"], null]);
  const anew = await f.keep(MARTA, second, yes(PHOTOS));
  assert.deepEqual([anew.status, anew.body.text.version, anew.body.text.id === other], [200, 1, false]);
  // A correction by hand is of whoever makes it: nobody else said those words.
  assert.equal("said" in (await f.write(NORA, f.bakery, old, 3, { title: "Cómo paga", text: "El día 6 de cada mes." })).body.text, false);
  assert.deepEqual((await f.known(MARTA))[0].last_confirmed.said, { by: "Inés Lumbre", on: "2026-11-03" });
});

test("cut half way and asked for again: nothing twice and nothing by half", async t => {
  const f = await agency(t), sent = [PAYS, POSTERS], first = await f.propose(MARTA, sent);
  const again = await f.propose(MARTA, [PAYS, POSTERS, PAYS]);
  assert.deepEqual([again.body.proposed.map(one => one.state), again.body.proposed[0].id, again.body.waiting], [["waiting", "waiting", "waiting"], first.body.proposed[0].id, 2]);
  const [pays, posters] = first.body.proposed.map(one => one.id);

  // The process ends between keeping the text and marking the proposal.
  const decide = ProposedTexts.prototype.decide;
  ProposedTexts.prototype.decide = async () => { throw new Error("cut"); };
  try { assert.equal((await f.keep(MARTA, pays, yes(PAYS))).status, 503); } finally { ProposedTexts.prototype.decide = decide; }
  assert.deepEqual([await f.known(MARTA), (await f.waiting(MARTA)).length], [[], 2]);

  const kept = await f.keep(MARTA, pays, yes(PAYS)), repeated = await f.keep(MARTA, pays, yes(PAYS));
  assert.deepEqual([repeated.status, repeated.body, (await f.known(MARTA)).length], [200, kept.body, 1]);
  assert.deepEqual([refused(await f.keep(MARTA, pays, yes({ ...PAYS, text: "Otra cosa." }))), refused(await f.drop(MARTA, pays))], [[409, "already_kept"], [409, "already_kept"]]);
  await f.remove(MARTA, f.bakery, kept.body.text.id, 1);
  assert.deepEqual([(await f.keep(MARTA, pays, yes(PAYS))).body.text, await f.known(MARTA)], [null, []], "a late retry does not bring it back");
  assert.deepEqual([(await f.drop(MARTA, posters)).status, (await f.drop(MARTA, posters)).status, refused(await f.keep(MARTA, posters, yes(POSTERS)))], [200, 200, [409, "already_thrown"]]);

  // Two presses at once are one.
  const [{ id }] = (await f.propose(MARTA, [PHOTOS])).body.proposed, both = await Promise.all([1, 2, 3].map(() => f.keep(MARTA, id, yes(PHOTOS))));
  assert.deepEqual([both.map(one => one.status), new Set(both.map(one => one.body.text.id)).size, (await f.known(MARTA)).length], [[200, 200, 200], 1, 1]);
  // What is written already is not proposed again.
  assert.deepEqual((await f.propose(MARTA, [{ ...PHOTOS, title: "Las fotos" }])).body.proposed, [{ id: null, state: "known" }]);
});

test("how many fit, what is refused, and what nobody decides about in time", async t => {
  const f = await agency(t), many = (n, from = 0) => Array.from({ length: n }, (_, i) => ({ ...PHOTOS, title: `Nota ${from + i}`, text: `Una cosa distinta, la ${from + i}.` }));
  for (const wrong of [[], many(11), "no", [null], [{ ...PAYS, more: 1 }], [{ ...PAYS, title: "" }], [{ ...PAYS, title: "dos\nlíneas" }], [{ ...PAYS, title: "a".repeat(81) }], [{ ...PAYS, text: "a".repeat(2001) }],
    [{ ...PAYS, text: "Paga\u202E bien" }], [{ ...PAYS, said_by: "" }], [{ ...PAYS, said_on: "2026-02-30" }], [{ ...PAYS, said_on: "ayer" }], [{ ...PAYS, said_on: "2026-11-13" }], [{ ...PAYS, over: "no" }]])
    assert.deepEqual(refused(await f.propose(MARTA, wrong)), [400, "invalid_request"], JSON.stringify(wrong).slice(0, 90));
  assert.equal((await f.propose(MARTA, [PAYS, { ...PAYS, said_on: "2027-01-01" }])).body.place, 1);
  assert.equal((await f.rows()).length, 0);
  assert.deepEqual([(await f.propose(MARTA, many(10))).status, (await f.propose(MARTA, many(10, 10))).body.waiting], [200, 20]);
  const full = await f.propose(MARTA, many(1, 20));
  assert.deepEqual([refused(full), full.body.waiting, full.body.limit, (await f.rows()).length], [[409, "too_many_waiting"], 20, 20, 20]);
  assert.equal((await f.propose(MARTA, many(10))).status, 200, "the same ones again still answer");
  const [{ id, title, text }] = await f.waiting(MARTA);
  await f.drop(MARTA, id);
  assert.deepEqual([(await f.propose(MARTA, many(1, 20))).status, (await f.propose(NORA, many(1))).status], [200, 200]);
  // Thirty days later nobody gets it, and its words go with the next write of anybody.
  await f.db.run("UPDATE oiksys_proposed_texts SET at = at - $1", [30 * DAY]);
  const [, { id: second }] = await f.rows();
  assert.deepEqual([await f.waiting(MARTA), (await f.all(MARTA)).body.clients, told(await f.keep(MARTA, second, yes({ title, text, said_by: null, said_on: null })))], [[], [], NOBODY]);
  assert.equal((await f.propose(NORA, [PAYS])).status, 200);
  assert.deepEqual((await f.rows()).filter(row => row.title !== null).map(row => row.person), [NORA]);
  for (const [method, path, body] of [["PUT", f.at(f.bakery), {}], ["GET", f.at(f.bakery, id), null], ["DELETE", f.at(f.bakery, id, "/keep"), {}]]) assert.equal((await f.as(MARTA, method, path, body)).status, 405);
  assert.deepEqual([refused(await f.as(MARTA, "GET", f.at(f.bakery) + "?all=1")), refused(await f.keep(MARTA, "no", yes(PAYS))), refused(await f.as(MARTA, "POST", f.at(f.bakery, id, "/keep"), { ids: [id] }))], [[400, "invalid_request"], [400, "invalid_request"], [400, "invalid_request"]]);
});

test("the door: its own scope, only the listener, and what the agent gets of the client is recorded", async t => {
  const f = await agency(t);
  await f.write(MARTA, f.bakery, randomUUID(), 0, { title: "Cómo paga", text: "Al contado." });
  assert.deepEqual([refused(await f.look(MARTA, f.bakery, { token: "a".repeat(64) })), refused(await f.look(MARTA, f.bakery, { headers: { "x-peer": "tool" } })), refused(await f.look(MARTA, f.bakery, { method: "GET" }))], [[401, "invalid_service"], [404, "not_found"], [405, "method_not_allowed"]]);
  assert.equal((await f.records()).length, 0);
  const { body } = await f.look(MARTA);
  assert.deepEqual([body.texts.map(one => one.text), body.missing, (await f.records()).map(row => [row.person_id, row.client_id, JSON.parse(row.versions).length])], [["Al contado."], ["approves", "contact", "tone", "never"], [[MARTA, f.bakery, 1]]]);
  assert.deepEqual(refused(await f.agent(MARTA, null, { path: "/internal/proposed-texts/v1/look" })), [400, "invalid_request"]);
  assert.equal((await f.agent(MARTA, f.bakery, { path: "/internal/proposed-texts/v1/keep" })).status, 404, "no way for an agent to say yes");
});

test("what is missing is read in the words, by hand or by an agent, and not in a word that only looks like one", () => {
  const of = (...texts) => missingOf(texts.map(([title, text]) => ({ title, text })));
  assert.deepEqual(of(), TOPICS);
  assert.deepEqual(of(["Administración", "Pagan a 60 días, y la factura lleva su número de pedido."]), ["approves", "contact", "tone", "never"]);
  assert.deepEqual(of(["Página", "La página web es de 2019."], ["Dudas", "No sé qué quiere de tu parte."]), TOPICS);
  assert.deepEqual(of(["Carteles", "Inés da el visto bueno."], ["Trato", "Siempre de usted."], ["Avisos", "Llamar a Pau por la mañana."], ["Fotos", "Nunca de archivo."]), ["pays"]);
  assert.deepEqual(missingOf([], true), ["approves", "pays", "tone", "never"]);
});
