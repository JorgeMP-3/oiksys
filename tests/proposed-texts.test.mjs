// What an agent proposes to be known of a client (docs/contracts/oiksys-proposed-texts-v1.md): over HTTP, on the real portal and a real database, in
// an invented company. `node --test --test-global-setup=test-support/tmp.mjs tests/proposed-texts.test.mjs`
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { missingOf } from "../public/_frame/v1/known-topics.js";

process.env.OIKSYS_INSTALLATION_DIR = fileURLToPath(new URL("../deploy/workshop/", import.meta.url));
const { DAY, company } = await import("../test-support/context-company.mjs"), { ProposedTexts } = await import("../src/proposed-texts.mjs");

const [OWNER, KEEPER, WRITER, STRANGER, GUEST] = [1, 2, 3, 4, 5].map(n => `00000000-0000-4000-8000-00000000000${n}`);
const NAMES = { [OWNER]: "Luis Pardo", [KEEPER]: "Marta Gil", [WRITER]: "Nora Vega", [STRANGER]: "Hugo Prado", [GUEST]: "Clara Soto" };
const READS = ["clientes.leer", "context.leer"], EDITS = [...READS, "context.editar"], ALL = [...EDITS, "context.confirmar"], TOPICS = ["approves", "pays", "contact", "tone", "never"];
const PAYS = { title: "Cómo paga", text: "Paga por recibo domiciliado, el día 5 de cada mes.", said_by: "Inés Lumbre", said_on: "2026-11-03", over: null };
const POSTERS = { title: "Quién aprueba los carteles", text: "Los carteles los aprueba Inés Lumbre, la dueña.", said_by: "Nora Vega", said_on: "2026-11-04", over: null };
const PHOTOS = { title: "Fotos", text: "Las fotos se hacen en el obrador.", said_by: null, said_on: null, over: null };
const MISSING = "cl_" + "0".repeat(26), NOBODY = [404, { error: { code: "not_found" } }];
const told = ({ status, body }) => [status, body], refused = ({ status, body }) => [status, body.error?.code ?? body.error];
const yes = ({ title, text, said_by, said_on }, more = {}) => ({ title, text, said_by, said_on, over: null, ...more });

/** Marta and Nora have the bakery, Hugo has another client, and Clara is a guest. Each has an agent that may write. */
async function agency(t, more = {}) {
  const f = await company(t, { names: NAMES, guests: [GUEST], ...more }), at = (client, id = "", step = "") => `/api/bff/v1/clients/${client}/proposed-texts${id && "/" + id}${step}`;
  const may = (who, writes) => f.db.run("INSERT INTO permisos_persona VALUES ($1,'mcp','editar',$2,$3,0) ON CONFLICT (user_id, app, action) DO UPDATE SET clients=excluded.clients", [who, writes ? '"*"' : "[]", OWNER]);
  for (const who of Object.keys(NAMES)) await may(who, true);
  const bakery = await f.client("Obrador Lumbre"), cafe = await f.client("Café de la Plazuela");
  for (const [who, client, allowed] of [[KEEPER, bakery, ALL], [WRITER, bakery, EDITS], [STRANGER, cafe, ALL]]) await f.give(who, client, ...allowed);
  const look = (who, client = bakery, more = {}) => f.agent(who, client, { path: "/internal/proposed-texts/v1/look", ...more });
  const propose = (who, facts, client = bakery, more = {}) => f.agent(who, client, { path: "/internal/proposed-texts/v1/propose", facts, ...more });
  const page = async (who, client = bakery) => f.as(who, "GET", at(client)), waiting = async (who, client) => (await page(who, client)).body.waiting;
  const keep = (who, id, words, client = bakery) => f.as(who, "POST", at(client, id, "/keep"), words), drop = (who, id, client = bakery, body = {}) => f.as(who, "DELETE", at(client, id), body);
  const known = async (who, client = bakery) => (await f.page(who, client)).body.texts, all = who => f.as(who, "GET", "/api/bff/v1/proposed-texts");
  const rows = () => f.db.query("SELECT * FROM oiksys_proposed_texts ORDER BY at, place");
  return { ...f, at, may, bakery, cafe, look, propose, onPage: page, waiting, keep, drop, known, all, rows };
}

test("the story: Marta's agent proposes three, nothing is kept until she says yes to each one, and then Nora and her agent have it", async t => {
  const f = await agency(t), when = new Date(f.clock.now).toISOString(), bakery = { id: f.bakery, name: "Obrador Lumbre" };
  // The same answers for whoever does not have the client, whatever has happened there.
  const outside = async (id = randomUUID()) => JSON.stringify([await f.look(STRANGER), await f.propose(STRANGER, [PAYS]), await f.onPage(STRANGER), await f.keep(STRANGER, id, yes(PAYS)), await f.drop(STRANGER, id), await f.all(STRANGER), await f.agent(STRANGER, f.bakery)]);
  const before = await outside();
  assert.deepEqual([told(await f.look(STRANGER)), told(await f.propose(STRANGER, [PAYS])), told(await f.onPage(STRANGER)), told(await f.look(STRANGER, MISSING)), told(await f.propose(STRANGER, [PAYS], MISSING))], [NOBODY, NOBODY, NOBODY, NOBODY, NOBODY]);

  assert.deepEqual((await f.look(KEEPER)).body, { schema_version: "oiksys.proposed-texts.v1", client: bakery, card: { line: null, contacts: [] }, texts: [], waiting: [], missing: TOPICS });
  const proposed = await f.propose(KEEPER, [PAYS, POSTERS, PHOTOS], f.bakery, { program: "Codex" });
  assert.deepEqual([proposed.status, proposed.stored, proposed.body.proposed.map(one => one.state), proposed.body.waiting, proposed.body.missing], [200, "private, no-store", ["proposed", "proposed", "proposed"], 3, ["contact", "tone", "never"]]);
  const [pays, posters, photos] = proposed.body.proposed.map(one => one.id);

  // Nothing is known yet, and only she sees that something waits.
  assert.deepEqual([await f.known(KEEPER), await f.known(WRITER), (await f.agent(WRITER, f.bakery)).body.texts, (await f.agent(KEEPER, f.bakery)).body.texts], [[], [], [], []]);
  assert.deepEqual([await f.waiting(WRITER), (await f.look(WRITER)).body.waiting, (await f.all(WRITER)).body.clients, (await f.onPage(WRITER)).body.missing], [[], [], [], TOPICS]);
  assert.deepEqual([told(await f.keep(WRITER, pays, yes(PAYS))), told(await f.drop(WRITER, pays))], [NOBODY, NOBODY]);
  assert.equal(await outside(pays), before);
  assert.deepEqual((await f.all(KEEPER)).body, { schema_version: "oiksys.proposed-texts.v1", clients: [{ client: bakery, waiting: 3, program: "Codex", at: when }] });
  const { body } = await f.onPage(KEEPER);
  assert.deepEqual([body.client, body.may_keep, body.confirms, body.readers, body.missing], [bakery, true, true, 2, ["contact", "tone", "never"]]);
  assert.deepEqual(body.waiting[0], { id: pays, title: PAYS.title, text: PAYS.text, said: { by: "Inés Lumbre", on: "2026-11-03" }, program: "Codex", at: when, over: null });
  assert.deepEqual([body.waiting.map(one => one.id), body.waiting[2].said], [[pays, posters, photos], null]);

  // One yes keeps one.
  f.clock.now += 60_000;
  const kept = await f.keep(KEEPER, pays, yes(PAYS)), keeper = { id: KEEPER, display_name: "Marta Gil" }, now = new Date(f.clock.now).toISOString();
  assert.equal(kept.status, 200);
  assert.deepEqual({ ...kept.body.text, id: null }, { id: null, version: 1, title: PAYS.title, text: PAYS.text, said: { by: "Inés Lumbre", on: "2026-11-03" }, written_by: keeper, written_at: now, confirmed: { by: keeper, at: now }, holds_today: true,
    last_confirmed: null, may: { edit: true, confirm: true, delete: true } });
  assert.deepEqual([(await f.known(WRITER)).map(one => one.text), (await f.agent(WRITER, f.bakery)).body.texts[0].said, (await f.waiting(KEEPER)).map(one => one.id)], [[PAYS.text], { by: "Inés Lumbre", on: "2026-11-03" }, [posters, photos]]);

  f.clock.now += 1000;
  // She corrects another one, and what is kept is what she wrote. The third one is thrown away, and its words are nowhere.
  const corrected = { ...POSTERS, text: "Los carteles los aprueba Inés Lumbre. Las historias, su hija." };
  assert.deepEqual([(await f.keep(KEEPER, posters, yes(corrected))).body.text.text, told(await f.drop(KEEPER, photos))], [corrected.text, [200, { schema_version: "oiksys.proposed-texts.v1", thrown: true }]]);
  assert.deepEqual([(await f.known(WRITER)).map(one => one.text), await f.waiting(KEEPER), (await f.all(KEEPER)).body.clients, (await f.look(KEEPER)).body.missing], [[PAYS.text, corrected.text], [], [], ["contact", "tone", "never"]]);
  assert.deepEqual((await f.rows()).map(row => [row.outcome, row.title, row.body, row.said_by, row.said_on, row.program]), ["kept", "corrected", "thrown"].map(outcome => [outcome, null, null, null, null, "Codex"]));
  assert.equal(await outside(pays), before);
});

test("who may: each permission alone, for the agent and for its person, and whoever may not confirm leaves it without confirming", async t => {
  const f = await agency(t);
  for (const [allowed, agent, page] of [[[], [404, "not_found"], 404], [ALL.slice(1), [404, "not_found"], 404], [["clientes.leer"], [403, "forbidden"], 403], [["clientes.leer", "context.editar"], [403, "forbidden"], 403],
    [READS, [403, "not_theirs_to_write"], 200], [[...READS, "context.confirmar"], [403, "not_theirs_to_write"], 200], [EDITS, [200, undefined], 200]]) {
    await f.give(WRITER, f.bakery, ...allowed);
    const label = allowed.join(" ") || "nothing";
    assert.deepEqual([refused(await f.look(WRITER)), refused(await f.propose(WRITER, [PAYS])), (await f.onPage(WRITER)).status], [agent, agent, page], label);
  }
  const [{ id }] = await f.waiting(WRITER);
  await f.may(WRITER, false);
  assert.deepEqual([refused(await f.look(WRITER)), refused(await f.propose(WRITER, [PAYS]))], [[403, "agent_only_reads"], [403, "agent_only_reads"]]);
  // What waits is hers, and does not need the agent any more.
  await f.give(WRITER, f.bakery, ...READS);
  assert.deepEqual([(await f.onPage(WRITER)).body.may_keep, refused(await f.keep(WRITER, id, yes(PAYS))), (await f.waiting(WRITER)).length], [false, [403, "forbidden"], 1]);
  // Whoever may no longer read what is known of the client still sees that client, and can throw away what is theirs.
  await f.give(WRITER, f.bakery, ...EDITS);
  await f.may(WRITER, true);
  const [, { id: extra }] = (await f.propose(WRITER, [PAYS, PHOTOS])).body.proposed;
  await f.may(WRITER, false);
  await f.give(WRITER, f.bakery, "context.leer");
  assert.deepEqual(told(await f.drop(WRITER, extra)), NOBODY);
  await f.give(WRITER, f.bakery, "clientes.leer");
  assert.deepEqual([refused(await f.keep(WRITER, extra, yes(PHOTOS))), told(await f.drop(KEEPER, extra)), (await f.drop(WRITER, extra)).status], [[403, "forbidden"], NOBODY, 200]);
  await f.give(WRITER, f.bakery, ...EDITS);
  const { confirmed, may } = (await f.keep(WRITER, id, yes(PAYS))).body.text;
  assert.deepEqual([confirmed, may.confirm], [null, false]);
  assert.deepEqual((await f.as(KEEPER, "GET", "/api/bff/v1/context-unconfirmed")).body.unconfirmed.map(one => [one.title, one.by.id]), [[PAYS.title, WRITER]]);

  assert.deepEqual([refused(await f.onPage(GUEST)), refused(await f.all(GUEST)), refused(await f.propose(GUEST, [PAYS]))], [[403, "forbidden"], [403, "forbidden"], [403, "connection_over"]]);
  assert.equal((await fetch(f.base + f.at(f.bakery))).status, 401);
  // An owner has nothing here by being one.
  assert.deepEqual([told(await f.onPage(OWNER)), told(await f.keep(OWNER, id, yes(PAYS))), told(await f.drop(OWNER, id))], [NOBODY, NOBODY, NOBODY]);
});

test("the client taken away and given back, archived, the agent cut off, and somebody who leaves", async t => {
  const f = await agency(t), [{ id }] = (await f.propose(KEEPER, [PAYS])).body.proposed;
  await f.give(KEEPER, f.bakery);
  assert.deepEqual([told(await f.onPage(KEEPER)), told(await f.keep(KEEPER, id, yes(PAYS))), told(await f.drop(KEEPER, id)), (await f.all(KEEPER)).body.clients, told(await f.look(KEEPER))], [NOBODY, NOBODY, NOBODY, [], NOBODY]);
  await f.give(KEEPER, f.bakery, ...ALL);
  // The agent is gone and what it had proposed is still hers to decide.
  await f.db.run("UPDATE oiksys_users SET agents_generation=$2 WHERE id=$1", [KEEPER, randomUUID()]);
  assert.deepEqual((await f.waiting(KEEPER)).map(one => one.id), [id]);
  const other = await f.db.query("SELECT version FROM oiksys_clients WHERE id=$1", [f.bakery]).catch(() => [{ version: 1 }]);
  assert.equal((await f.as(OWNER, "PATCH", "/api/admin/client-registry/" + f.bakery, { version: other[0].version, state: "archived" })).status, 200);
  assert.deepEqual([told(await f.onPage(KEEPER)), told(await f.keep(KEEPER, id, yes(PAYS))), (await f.all(KEEPER)).body.clients], [NOBODY, NOBODY, []]);
  await f.db.run("UPDATE oiksys_users SET status='disabled' WHERE id=$1", [KEEPER]);
  assert.deepEqual(refused(await f.propose(KEEPER, [PHOTOS])), [403, "connection_over"]);
  assert.equal((await f.rows()).length, 1);
});

test("a yes is only for what was seen: the text that it replaces changed, or went, and nothing is written", async t => {
  const f = await agency(t), old = randomUUID(), other = randomUUID();
  await f.write(KEEPER, f.bakery, old, 0, { title: "Cómo paga", text: "Por transferencia." });
  f.clock.now += 1000;
  await f.write(KEEPER, f.bakery, other, 0, { title: "Horario", text: "Abre a las 7." });
  assert.deepEqual(refused(await f.propose(KEEPER, [{ ...PAYS, over: randomUUID() }])), [404, "text_not_found"]);
  assert.deepEqual((await f.propose(KEEPER, [PHOTOS, { ...PAYS, over: randomUUID() }])).body.place, 1);
  assert.equal((await f.rows()).length, 0, "all or none");
  const [first, second] = (await f.propose(KEEPER, [{ ...PAYS, over: old }, { ...PHOTOS, over: other }])).body.proposed.map(one => one.id);
  const { over } = (await f.waiting(KEEPER))[0];
  assert.deepEqual(over, { id: old, version: 1, title: "Cómo paga", text: "Por transferencia." });
  await f.write(WRITER, f.bakery, old, 1, { title: "Cómo paga", text: "Al contado." });
  for (const seen of [1, null, 7]) assert.deepEqual(refused(await f.keep(KEEPER, first, yes(PAYS, { over: seen }))), [409, "context_changed"]);
  assert.deepEqual([(await f.known(KEEPER)).map(one => one.version), (await f.waiting(KEEPER))[0].over.text], [[2, 1], "Al contado."]);
  const kept = await f.keep(KEEPER, first, yes(PAYS, { over: 2 }));
  assert.deepEqual([kept.body.text.id, kept.body.text.version, (await f.known(WRITER)).length], [old, 3, 2]);
  // Deleted since: it is a new one, once she has seen that it takes the place of nothing.
  await f.remove(KEEPER, f.bakery, other, 1);
  assert.deepEqual([refused(await f.keep(KEEPER, second, yes(PHOTOS, { over: 1 }))), (await f.waiting(KEEPER))[0].over], [[409, "context_changed"], null]);
  const anew = await f.keep(KEEPER, second, yes(PHOTOS));
  assert.deepEqual([anew.status, anew.body.text.version, anew.body.text.id === other], [200, 1, false]);
  // A correction by hand is of whoever makes it: nobody else said those words.
  assert.equal("said" in (await f.write(WRITER, f.bakery, old, 3, { title: "Cómo paga", text: "El día 6 de cada mes." })).body.text, false);
  assert.deepEqual((await f.known(KEEPER))[0].last_confirmed.said, { by: "Inés Lumbre", on: "2026-11-03" });
});

test("throwing one away is leaving what there is: not over a text that changed, or went, since they saw it", async t => {
  const f = await agency(t), text = randomUUID(), over = version => ({ over: version });
  await f.write(KEEPER, f.bakery, text, 0, { title: "Cómo paga", text: "Al contado." });
  const propose = async words => (await f.propose(KEEPER, [{ ...PAYS, text: words, over: text }])).body.proposed[0].id, id = await propose("Por recibo.");
  assert.equal((await f.waiting(KEEPER))[0].over.version, 1);
  await f.write(KEEPER, f.bakery, text, 1, { title: "Cómo paga", text: "Al contado, y con factura." });
  assert.deepEqual([refused(await f.drop(KEEPER, id, f.bakery, over(1))), refused(await f.drop(KEEPER, id, f.bakery, over(null)))], [[409, "context_changed"], [409, "context_changed"]]);
  assert.deepEqual((await f.waiting(KEEPER)).map(one => [one.id, one.over.version]), [[id, 2]], "it waits, beside what there is now");
  // Of what they saw, and again: its answer was lost, and the text has changed after it.
  assert.equal((await f.drop(KEEPER, id, f.bakery, over(2))).status, 200);
  await f.write(KEEPER, f.bakery, text, 2, { title: "Cómo paga", text: "Al contado." });
  assert.equal((await f.drop(KEEPER, id, f.bakery, over(2))).status, 200);
  // A page from before does not say what it saw. Whoever may not read what is known any more is not told that it changed.
  const [old, blind] = [await propose("Por recibo, el día 5."), await propose("Por recibo, el día 10.")];
  assert.equal((await f.drop(KEEPER, old)).status, 200);
  await f.give(KEEPER, f.bakery, "clientes.leer");
  assert.equal((await f.drop(KEEPER, blind, f.bakery, over(1))).status, 200);
  for (const wrong of [{ over: 0 }, { over: "2" }, { over: 2, more: 1 }, { more: 1 }]) assert.deepEqual(refused(await f.drop(KEEPER, blind, f.bakery, wrong)), [400, "invalid_request"]);
});

test("cut half way and asked for again: nothing twice and nothing by half", async t => {
  const f = await agency(t), sent = [PAYS, POSTERS], first = await f.propose(KEEPER, sent);
  const again = await f.propose(KEEPER, [PAYS, POSTERS, PAYS]);
  assert.deepEqual([again.body.proposed.map(one => one.state), again.body.proposed[0].id, again.body.waiting], [["waiting", "waiting", "waiting"], first.body.proposed[0].id, 2]);
  const [pays, posters] = first.body.proposed.map(one => one.id);

  // The process ends between keeping the text and marking the proposal.
  const decide = ProposedTexts.prototype.decide;
  ProposedTexts.prototype.decide = async () => { throw new Error("cut"); };
  try { assert.equal((await f.keep(KEEPER, pays, yes(PAYS))).status, 503); } finally { ProposedTexts.prototype.decide = decide; }
  assert.deepEqual([await f.known(KEEPER), (await f.waiting(KEEPER)).length], [[], 2]);

  const kept = await f.keep(KEEPER, pays, yes(PAYS)), repeated = await f.keep(KEEPER, pays, yes(PAYS));
  assert.deepEqual([repeated.status, repeated.body, (await f.known(KEEPER)).length], [200, kept.body, 1]);
  assert.deepEqual([refused(await f.keep(KEEPER, pays, yes({ ...PAYS, text: "Otra cosa." }))), refused(await f.drop(KEEPER, pays))], [[409, "already_kept"], [409, "already_kept"]]);
  // Who said it is part of what they say yes to.
  assert.deepEqual([refused(await f.keep(KEEPER, pays, yes({ ...PAYS, said_by: "Nora Vega" }))), refused(await f.keep(KEEPER, pays, yes({ ...PAYS, said_on: null }))), (await f.known(KEEPER))[0].said.by],
    [[409, "already_kept"], [409, "already_kept"], "Inés Lumbre"]);
  await f.remove(KEEPER, f.bakery, kept.body.text.id, 1);
  assert.deepEqual([refused(await f.keep(KEEPER, pays, yes(PAYS))), refused(await f.keep(KEEPER, pays, yes(POSTERS))), await f.known(KEEPER)], [[409, "already_kept"], [409, "already_kept"], []], "a late retry does not bring it back");
  assert.deepEqual([(await f.drop(KEEPER, posters)).status, (await f.drop(KEEPER, posters)).status, refused(await f.keep(KEEPER, posters, yes(POSTERS)))], [200, 200, [409, "already_thrown"]]);

  // Two presses at once are one.
  const [{ id }] = (await f.propose(KEEPER, [PHOTOS])).body.proposed, both = await Promise.all([1, 2, 3].map(() => f.keep(KEEPER, id, yes(PHOTOS))));
  assert.deepEqual([both.map(one => one.status), new Set(both.map(one => one.body.text.id)).size, (await f.known(KEEPER)).length], [[200, 200, 200], 1, 1]);
  // What is written already is not proposed again.
  assert.deepEqual((await f.propose(KEEPER, [{ ...PHOTOS, title: "Las fotos" }])).body.proposed, [{ id: null, state: "known" }]);
});

test("how many fit, what is refused, and what nobody decides about in time", async t => {
  const f = await agency(t), many = (n, from = 0) => Array.from({ length: n }, (_, i) => ({ ...PHOTOS, title: `Nota ${from + i}`, text: `Una cosa distinta, la ${from + i}.` }));
  for (const wrong of [[], many(11), "no", [null], [{ ...PAYS, more: 1 }], [{ ...PAYS, title: "" }], [{ ...PAYS, title: "dos\nlíneas" }], [{ ...PAYS, title: "a".repeat(81) }], [{ ...PAYS, text: "a".repeat(2001) }],
    [{ ...PAYS, text: "Paga\u202E bien" }], [{ ...PAYS, said_by: "" }], [{ ...PAYS, said_on: "2026-02-30" }], [{ ...PAYS, said_on: "ayer" }], [{ ...PAYS, said_on: "2026-11-13" }], [{ ...PAYS, over: "no" }]])
    assert.deepEqual(refused(await f.propose(KEEPER, wrong)), [400, "invalid_request"], JSON.stringify(wrong).slice(0, 90));
  assert.equal((await f.propose(KEEPER, [PAYS, { ...PAYS, said_on: "2027-01-01" }])).body.place, 1);
  assert.equal((await f.rows()).length, 0);
  assert.deepEqual([(await f.propose(KEEPER, many(10))).status, (await f.propose(KEEPER, many(10, 10))).body.waiting], [200, 20]);
  const full = await f.propose(KEEPER, many(1, 20));
  assert.deepEqual([refused(full), full.body.waiting, full.body.limit, (await f.rows()).length], [[409, "too_many_waiting"], 20, 20, 20]);
  assert.equal((await f.propose(KEEPER, many(10))).status, 200, "the same ones again still answer");
  const [{ id }, { id: second, title, text }] = await f.waiting(KEEPER);
  await f.drop(KEEPER, id);
  assert.deepEqual([(await f.propose(KEEPER, many(1, 20))).status, (await f.propose(WRITER, many(1))).status], [200, 200]);
  // Thirty days later nobody gets it, and its words go with the next write of anybody.
  await f.db.run("UPDATE oiksys_proposed_texts SET at = at - $1", [30 * DAY]);
  assert.deepEqual([await f.waiting(KEEPER), (await f.all(KEEPER)).body.clients, told(await f.keep(KEEPER, second, yes({ title, text, said_by: null, said_on: null })))], [[], [], NOBODY]);
  assert.equal((await f.propose(WRITER, [PAYS])).status, 200);
  assert.deepEqual((await f.rows()).filter(row => row.title !== null).map(row => row.person), [WRITER]);
  for (const [method, path, body] of [["PUT", f.at(f.bakery), {}], ["GET", f.at(f.bakery, id), null], ["DELETE", f.at(f.bakery, id, "/keep"), {}]]) assert.equal((await f.as(KEEPER, method, path, body)).status, 405);
  assert.deepEqual([refused(await f.as(KEEPER, "GET", f.at(f.bakery) + "?all=1")), refused(await f.keep(KEEPER, "no", yes(PAYS))), refused(await f.as(KEEPER, "POST", f.at(f.bakery, id, "/keep"), { ids: [id] }))], [[400, "invalid_request"], [400, "invalid_request"], [400, "invalid_request"]]);
});

test("the words that nobody decided about go by themselves, when nobody comes any more", async t => {
  let tick;
  const prune = t.mock.method(ProposedTexts.prototype, "prune"), f = await agency(t, { setTimer: run => { tick = run; return { unref() { return this; } }; } });
  const beat = async () => { tick(); await prune.mock.calls.at(-1).result; return (await f.rows()).map(row => [row.title, row.body, row.said_by, row.said_on, row.outcome]); };
  const waits = [PAYS.title, PAYS.text, PAYS.said_by, PAYS.said_on, null], gone = [null, null, null, null, "expired"];
  assert.equal((await f.propose(KEEPER, [PAYS])).status, 200);
  f.clock.now += 29 * DAY;
  assert.equal((await f.propose(WRITER, [PAYS])).status, 200);
  assert.deepEqual(await beat(), [waits, waits], "not one day before");
  f.clock.now += 2 * DAY;
  assert.deepEqual(await beat(), [gone, waits]);
  // Somebody is writing that one: it is left for the next time, and nobody waits for anybody. PGlite has one connection, and there each one would wait for the other.
  f.clock.now += 30 * DAY;
  if (process.env.OIKSYS_TEST_PG_URL) await f.db.tx(async tx => {
    await tx.query("SELECT 1 FROM oiksys_proposed_texts WHERE outcome IS NULL FOR UPDATE");
    assert.deepEqual(await beat(), [gone, waits]);
  });
  assert.deepEqual(await beat(), [gone, gone]);
});

test("the door: its own scope, only the listener, and what the agent gets of the client is recorded", async t => {
  const f = await agency(t);
  await f.write(KEEPER, f.bakery, randomUUID(), 0, { title: "Cómo paga", text: "Al contado." });
  assert.deepEqual([refused(await f.look(KEEPER, f.bakery, { token: "a".repeat(64) })), refused(await f.look(KEEPER, f.bakery, { headers: { "x-peer": "tool" } })), refused(await f.look(KEEPER, f.bakery, { method: "GET" }))], [[401, "invalid_service"], [404, "not_found"], [405, "method_not_allowed"]]);
  assert.equal((await f.records()).length, 0);
  const { body } = await f.look(KEEPER);
  assert.deepEqual([body.texts.map(one => one.text), body.missing, (await f.records()).map(row => [row.person_id, row.client_id, JSON.parse(row.versions).length])], [["Al contado."], ["approves", "contact", "tone", "never"], [[KEEPER, f.bakery, 1]]]);
  assert.deepEqual(refused(await f.agent(KEEPER, null, { path: "/internal/proposed-texts/v1/look" })), [400, "invalid_request"]);
  assert.equal((await f.agent(KEEPER, f.bakery, { path: "/internal/proposed-texts/v1/keep" })).status, 405, "no way for an agent to say yes");
});

test("what is missing is read in the words, by hand or by an agent, and not in a word that only looks like one", () => {
  const of = (...texts) => missingOf(texts.map(([title, text]) => ({ title, text })));
  assert.deepEqual(of(), TOPICS);
  assert.deepEqual(of(["Administración", "Pagan a 60 días, y la factura lleva su número de pedido."]), ["approves", "contact", "tone", "never"]);
  assert.deepEqual(of(["Página", "La página web es de 2019."], ["Dudas", "No sé qué quiere de tu parte."]), TOPICS);
  assert.deepEqual(of(["Carteles", "Inés da el visto bueno."], ["Trato", "Siempre de usted."], ["Avisos", "Llamar a Pau por la mañana."], ["Fotos", "Nunca de archivo."]), ["pays"]);
  assert.deepEqual(missingOf([], true), ["approves", "pays", "tone", "never"]);
});

test("what draws nothing goes out of what is proposed, said yes to or written by hand, and what was written before says the same without it", async t => {
  const f = await agency(t), dirty = { ...PAYS, title: "Cómo pa\u00adga", text: "\ufeffPa\u200bga por reci\u2060bo,\u3164el día 5.\u200b", said_by: "Inés\u200b Lumbre" }, clean = { title: "Cómo paga", text: "Paga por recibo, el día 5." };
  const first = (await f.propose(KEEPER, [dirty])).body;
  assert.ok(!first.missing.includes("pays"), "a word cut in two is read whole");
  assert.deepEqual((await f.propose(KEEPER, [{ ...dirty, ...clean }])).body.proposed, [{ id: first.proposed[0].id, state: "waiting" }]);
  const [waits] = await f.waiting(KEEPER);
  assert.deepEqual([waits.title, waits.text, waits.said.by], [clean.title, clean.text, "Inés Lumbre"]);
  // The yes of a page that sends them too, twice: its answer was lost.
  for (let i = 0; i < 2; i++) assert.equal((await f.keep(KEEPER, waits.id, yes(dirty))).status, 200);
  assert.deepEqual([(await f.known(WRITER)).map(one => [one.title, one.text]), (await f.rows()).map(row => row.outcome)], [[[clean.title, clean.text]], ["kept"]]);
  // By hand, and saved again as it was: one version.
  const id = randomUUID();
  for (let i = 0; i < 2; i++) assert.equal((await f.write(KEEPER, f.bakery, id, 0, { title: "Fo\u200btos", text: "Siempre\u00ad suyas." })).status, 200);
  assert.deepEqual((await f.known(WRITER)).filter(one => one.id === id).map(one => [one.title, one.text, one.version]), [["Fotos", "Siempre suyas.", 1]]);
  // One from before is read as it is, and nobody is asked to change it for the same words.
  await f.db.run("INSERT INTO oiksys_context_versions (context_id, version, title, body, author, at) SELECT context_id, 2, title, $2, author, at FROM oiksys_context_versions WHERE context_id=$1", [id, "Siempre\u200b suyas."]);
  assert.equal((await f.known(WRITER)).find(one => one.id === id).text, "Siempre\u200b suyas.");
  assert.deepEqual((await f.propose(KEEPER, [{ ...PHOTOS, title: "Fotos", text: "Siempre suyas.", over: id }])).body.proposed, [{ id: null, state: "known" }]);
});

test("of the company itself nothing is missing, for its page and for an agent, and only its exact name says that it is the company", async t => {
  const f = await agency(t), office = await f.client("La oficina"), bar = await f.client("La Oficina");
  const said = async client => {
    await f.give(KEEPER, client, ...ALL);
    return [(await f.look(KEEPER, client)).body.missing, (await f.propose(KEEPER, [PHOTOS], client)).body.missing, (await f.onPage(KEEPER, client)).body.missing];
  };
  assert.deepEqual(await said(office), [[], [], []]);
  assert.equal((await f.onPage(KEEPER, office)).body.whole_team, false);
  assert.deepEqual(told(await f.onPage(STRANGER, office)), NOBODY);
  for (const id of [OWNER, WRITER, STRANGER]) await f.give(id, office, ...READS);
  assert.equal((await f.onPage(WRITER, office)).body.whole_team, true, "a guest is not a team member");
  assert.equal((await f.onPage(KEEPER, office)).body.readers, 4);
  await f.give(STRANGER, office, "clientes.leer");
  assert.equal((await f.onPage(WRITER, office)).body.whole_team, false, "seeing the entry is not enough");
  assert.deepEqual(await said(bar), [TOPICS, TOPICS, TOPICS], "a bar with that name is a client");
  assert.equal((await f.onPage(KEEPER, bar)).body.whole_team, undefined);
  // With another name it is one more client from then on, and nothing of what was written changes.
  await f.db.run("UPDATE oiksys_clients SET name='Obrador Lumbre 2' WHERE id=$1", [office]);
  assert.deepEqual(await said(office), [TOPICS, TOPICS, TOPICS]);
});
