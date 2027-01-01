// What a person writes in Inicio over a question and has not sent (docs/contracts/oiksys-unsent-v1.md): the correction of the one that their agent prepared, an answer
// half written and what they would say in the conversation. Over HTTP, on the real portal and a real database, in an invented company.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import test from "node:test";

process.env.OIKSYS_INSTALLATION_DIR = fileURLToPath(new URL("../deploy/workshop/", import.meta.url));
const { MATRIX } = await import("../src/installation-roles.mjs"), { company } = await import("../test-support/context-company.mjs");

const [OWNER, ASKER, ANSWERER, WRITER, STRANGER, GUEST] = [1, 2, 3, 4, 7, 8].map(n => `00000000-0000-4000-8000-00000000000${n}`);
const NAMES = { [OWNER]: "Luis Pardo", [ASKER]: "Lucía Ramos", [ANSWERER]: "Marta Gil", [WRITER]: "Pedro Salas", [STRANGER]: "Hugo Prado", [GUEST]: "Clara Soto" };
const AREAS = { paid: "Paid Media", studio: "Estudio" }, ROLES = { [ASKER]: "studio", [ANSWERER]: "paid", [WRITER]: "paid", [STRANGER]: "studio" };
const matrix = { ...MATRIX, roles: [...MATRIX.roles, ...Object.entries(AREAS).map(([id, label]) => ({ ...MATRIX.roles.find(role => role.id === "carpentry"), id, label }))] };
const READS = ["clientes.leer", "context.leer"], EDITS = [...READS, "context.editar"], ALL = [...EDITS, "context.confirmar"], UNSENT = "/api/bff/v1/unsent";
const QUESTION = "¿Les podemos ofrecer pagar a 45 días?", OTHER = "¿Les podemos ofrecer pagar a 60 días?", PAYS = { title: "Cómo paga", text: "A 30 días." };
const code = ({ status, body }) => [status, body.error?.code ?? null], NOT_THERE = [404, "not_found"];

/** Lucía asks, and Marta and Pedro are of Paid: she also confirms. Hugo does not have that client. Each has an agent that may write. */
async function agency(t) {
  const f = await company(t, { names: NAMES, guests: [GUEST], roles: ROLES, matrix }), connection = Object.fromEntries(Object.keys(NAMES).map(id => [id, randomUUID()]));
  const agent = async (who, action, fields = {}) => {
    const [{ agents_generation }] = await f.db.query("SELECT agents_generation FROM oiksys_users WHERE id=$1", [who]);
    const { status, body } = await f.agent(who, undefined, { path: "/internal/requests/v1/" + action, connection: connection[who], program: "Claude Code", client_id: undefined, agents_generation, ...fields });
    assert.equal(status, 200, JSON.stringify(body));
    return body;
  };
  for (const who of Object.keys(NAMES)) await f.db.run("INSERT INTO permisos_persona VALUES ($1,'mcp','editar','\"*\"',$2,0) ON CONFLICT (user_id, app, action) DO UPDATE SET clients=excluded.clients", [who, OWNER]);
  const bakery = await f.client("Panadería Calamiga"), at = (id, step = "") => `/api/bff/v1/requests/${id}${step}`;
  for (const [who, allowed] of [[ASKER, READS], [ANSWERER, ALL], [WRITER, EDITS]]) await f.give(who, bakery, ...allowed);
  const prepared = async (question = QUESTION) => (await agent(ASKER, "ask", { client_id: bakery, area: "paid", question, about: null, another: true })).request.id;
  const send = (id, question = QUESTION, area = "paid") => f.as(ASKER, "PUT", at(id), { client_id: bakery, area, question, about: null });
  const asked = async () => { const id = await prepared(); assert.equal((await send(id)).status, 200); return id; };
  const keep = (who, thing, words) => f.as(who, "PUT", UNSENT, { thing, mark: randomUUID(), words });
  const kept = async who => { const { status, body } = await f.as(who, "GET", UNSENT); assert.equal(status, 200, JSON.stringify(body)); return body.unsent.map(({ thing, words }) => [thing, words]); };
  const see = async (who, id) => (await f.as(who, "GET", at(id))).body.request, rows = () => f.db.query("SELECT person, thing FROM oiksys_unsent");
  return { ...f, agent, bakery, at, prepared, send, asked, keep, kept, see, rows };
}

test("a question that somebody corrected is theirs in any page, and the one of the agent does not go over it", async t => {
  const f = await agency(t), id = await f.prepared(), thing = "send:" + id, mine = { question: OTHER, area: "paid" };
  const heard = async () => JSON.stringify([await f.agent(ASKER, "list"), await f.agent(ASKER, "read", { id })]), before = await heard();
  assert.deepEqual([code(await f.keep(ANSWERER, thing, mine)), code(await f.keep(OWNER, thing, mine)), code(await f.keep(ASKER, "request:" + id, PAYS))], Array(3).fill(NOT_THERE), "nobody has it but her, and it is not one to answer yet");
  assert.equal((await f.keep(ASKER, thing, mine)).status, 200);
  assert.deepEqual([await f.kept(ASKER), await f.kept(ANSWERER), await f.kept(OWNER)], [[[thing, mine]], [], []]);
  assert.equal(await heard(), before, "her agent hears nothing of it, not even that there is something");
  assert.deepEqual([code(await f.send(id)), (await f.see(ASKER, id)).state], [[409, "corrected"], "prepared"]);
  // Hers go, and nothing of them stays apart.
  assert.deepEqual([(await f.send(id, OTHER)).body.request.question, await f.rows()], [OTHER, []]);
  // Back to the ones of the agent, they go. One that is thrown away takes hers with it.
  const two = await f.prepared();
  await f.keep(ASKER, "send:" + two, mine);
  assert.equal((await f.keep(ASKER, "send:" + two, null)).status, 200);
  assert.equal((await f.send(two)).status, 200);
  const three = await f.prepared("¿Y a 90 días?");
  await f.keep(ASKER, "send:" + three, mine);
  assert.equal((await f.as(ASKER, "DELETE", f.at(three), { state: "prepared" })).status, 200);
  assert.deepEqual(await f.rows(), []);
});

test("an answer half written is there when they come back, and the one of the agent is not approved over it", async t => {
  const f = await agency(t), id = await f.asked(), thing = "request:" + id, mine = { ...PAYS, text: "A 60 días.", base: null, mine: { text: true } };
  const { request: { draft } } = await f.agent(ANSWERER, "draft", { id, draft_id: null, ...PAYS });
  const heard = async () => JSON.stringify([await f.agent(ANSWERER, "list"), await f.agent(ANSWERER, "read", { id })]), before = await heard();
  assert.deepEqual([code(await f.keep(ASKER, thing, mine)), code(await f.keep(STRANGER, thing, mine)), (await f.keep(ANSWERER, thing, mine)).status], [NOT_THERE, NOT_THERE, 200]);
  assert.equal(await heard(), before);
  assert.deepEqual([await f.kept(ANSWERER), await f.kept(WRITER)], [[[thing, mine]], []]);
  const approve = async () => { const { review } = await f.see(ANSWERER, id); return f.as(ANSWERER, "POST", f.at(id, "/approve"), { draft_id: (await f.see(ANSWERER, id)).draft.id, known: review.known, choice: "new", text_id: null }); };
  assert.deepEqual(code(await approve()), [409, "corrected"]);
  // Another one of her agent leaves what she had half written. Hers, kept by hand, ends it.
  await f.agent(ANSWERER, "draft", { id, draft_id: draft.id, ...PAYS, text: "A 45 días." });
  assert.equal((await f.kept(ANSWERER)).length, 1);
  const { draft: now } = await f.see(ANSWERER, id);
  assert.equal((await f.as(ANSWERER, "PUT", f.at(id, "/draft"), { draft_id: now.id, title: PAYS.title, text: mine.text })).status, 200);
  assert.deepEqual(await f.rows(), []);
  // What somebody else had half written goes too once it is answered.
  await f.keep(WRITER, thing, mine);
  assert.equal((await approve()).status, 200);
  assert.deepEqual([await f.rows(), code(await f.keep(WRITER, thing, mine))], [[], NOT_THERE]);
});

test("what somebody would say in a conversation is there too, and what their agent wrote does not go over it", async t => {
  const f = await agency(t), id = await f.asked(), thing = "say:" + id, text = "¿Para qué campaña es?";
  const { request: { prepared_message: ready } } = await f.agent(ANSWERER, "message", { id, message_id: null, text }), mine = { id: ready.id, text: "¿Es para la de Navidad?" };
  const say = words => f.as(ANSWERER, "PUT", f.at(id, "/messages/" + ready.id), { text: words, last: null }), heard = async () => JSON.stringify(await f.agent(ANSWERER, "read", { id })), before = await heard();
  assert.equal((await f.keep(ANSWERER, thing, mine)).status, 200);
  assert.deepEqual([await heard(), await f.kept(ANSWERER), code(await say(text))], [before, [[thing, mine]], [409, "corrected"]]);
  assert.deepEqual([(await say(mine.text)).status, await f.rows()], [200, []]);
  // Without that client nothing of what they wrote about it is there, and with it again, it is.
  await f.keep(ANSWERER, thing, { id: null, text: "Y otra cosa" });
  await f.give(ANSWERER, []);
  assert.deepEqual([await f.kept(ANSWERER), code(await f.keep(ANSWERER, thing, mine)), (await f.rows()).length], [[], NOT_THERE, 1]);
  await f.give(ANSWERER, f.bakery, ...ALL);
  assert.equal((await f.kept(ANSWERER)).length, 1);
  // A guest has nothing here.
  assert.equal((await f.as(GUEST, "GET", UNSENT)).status, 403);
  await f.db.run("UPDATE oiksys_users SET status='disabled' WHERE id=$1", [ANSWERER]);
  assert.deepEqual(await f.rows(), []);
});
