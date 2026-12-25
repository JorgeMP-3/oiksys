// The stand-in of deploy/example/requests-agents answers the same as the server of Peticiones. In a file of its own,
// because the portal, when it starts, stops for some seconds everything else in its process.
import assert from "node:assert/strict";
import { test } from "node:test";
import { send } from "../deploy/example/requests-agents/door.mjs";
import { startStandIn } from "../deploy/example/requests-agents/stand-in.mjs";
import { CHANGE, CLIENT, SEED } from "../deploy/example/requests-agents/texts.mjs";

const NORTH = SEED.clients.find(client => client.id !== CLIENT).id;
const QUESTION = { client_id: CLIENT, to: "paid", kind: "question", subject: "¿Sigue vigente?", text: "Antes de publicar.", previous_id: CHANGE.id };
async function standIn(t) { const server = await startStandIn(); t.after(() => server.close()); return server; }

// The same journey through the stand-in and through the server with the permissions of OikSys. What the tests and
// the measurement find with the first is worth something only while both answer the same.
async function journey({ address, agents, person, threads }) {
  const seen = [], reply = answer => answer && { text: answer.text, source: answer.source, holds_today: answer.holds_today, revision: answer.revision, sheet: answer.sheet?.text, dated: answer.last_confirmed_at === answer.created_at };
  const row = one => one && { state: one.state, previous: one.previous_id ?? null, replaces: one.replaces?.id, confirms: one.confirms ?? null, reference: one.reference && [one.reference.answer.text, one.reference.answer.holds_today], needs_human: one.needs_human, agent_rounds: one.agent_rounds, draft: one.draft?.text ?? null, answer: reply(one.answer), rounds: one.rounds.map(round => [round.feedback.text, round.draft?.text ?? null, round.answer.text]) };
  const act = async (area, action, rest = {}) => {
    const { status, data } = await send(address, agents[area], { action, ...rest });
    const items = data.items?.filter(one => !one.sample || one.id === CHANGE.id).map(row);
    // Each one has other examples, with their sheets: only those that come with this request count.
    seen.push({ area, action, ...rest, id: undefined, status, code: data.error?.code, item: row(data.item), items, guides: items?.length ? data.guides.filter(guide => guide.client_id === CLIENT).map(guide => guide.text) : [] });
    return data.item?.id;
  };
  /** Marta, with the draft she has read and the answer in force that it is about. */
  const marta = async (action, extra) => {
    const { draft, reference } = (await threads()).find(one => one.id === id);
    await person({ action, id, ...(action === "approve" && { draft_id: draft.id }), ...(reference && !extra?.confirms && { replaces: reference.id }), ...extra });
  };
  let id;
  const brisa = { q: "Brisa Line" };
  await act("video", "search", brisa);
  await act("video", "ask", { ...QUESTION, client_id: NORTH, previous_id: undefined });
  id = await act("video", "ask", QUESTION);
  const first = { id, text: CHANGE.current, source: CHANGE.source }, back = { id, feedback: "Falta hasta qué día vale." };
  await act("paid", "search", brisa); await act("paid", "pending"); await act("video", "pending");
  await act("video", "answer", first); await act("video", "answer", back); await act("video", "close", { id });
  await act("paid", "answer", first); await act("paid", "answer", first); await act("video", "search", { id });
  await assert.rejects(async () => person({ action: "approve", id, draft_id: "another", replaces: CHANGE.id }), "only the draft she has read");
  await assert.rejects(() => marta("approve", { replaces: undefined }), "she has to say what happens to the earlier answer");
  await marta("approve");
  await act("video", "search", brisa); await act("video", "search", { q: "239" }); await act("video", "search", { id: CHANGE.id }); await act("video", "pending"); await act("paid", "pending");
  await act("paid", "answer", back); await act("video", "answer", { ...first, ...back }); await act("video", "answer", back);
  await act("paid", "pending"); await act("paid", "answer", { id, text: "La ficha no lo dice.", source: "Sin ficha" });
  await marta("approve");
  await act("video", "answer", back); await act("paid", "pending"); await act("paid", "answer", first); await act("video", "search", brisa);
  await marta("answer", { text: "Hasta el 31 de enero.", source: CHANGE.source });
  // Nothing of it reaches an agent any more. Lucía closes it.
  await act("paid", "pending"); await act("video", "pending"); await act("video", "answer", back); await act("video", "close", { id });
  await person({ as: "video", action: "close", id });
  await act("video", "close", { id }); await act("video", "search", brisa);
  // Somebody asks again, and Marta says that it still holds: the same answer, confirmed today.
  const last = id;
  id = await act("video", "ask", { ...QUESTION, previous_id: last });
  await act("paid", "answer", { id, text: "Sigue igual.", source: CHANGE.source });
  await marta("approve", { confirms: last });
  await act("video", "pending"); await act("video", "close", { id }); await act("video", "search", brisa);
  // Each server gives its own identifiers: here, a name.
  return JSON.parse(JSON.stringify(seen).replaceAll(last, "first").replaceAll(id, "second"));
}

test("an answer that lacks something goes back in the same request, and after two a person has to answer", async t => {
  const seen = await journey(await standIn(t)), last = seen.findLast(step => step.items?.length).items[0], codes = seen.map(step => step.code).filter(Boolean);
  assert.deepEqual([last.state, last.answer.text, last.rounds.length, last.answer.revision], ["closed", "Hasta el 31 de enero.", 2, 3]);
  assert.equal(last.answer.holds_today, true);
  assert.equal(codes.filter(code => code === "human_required").length, 3);
  // The sheet comes with the work, to who has to answer, and afterwards in the answer that cites it.
  assert.deepEqual(seen.filter(step => step.guides?.length).map(step => [step.area, step.action]), [["paid", "pending"], ["paid", "pending"]]);
  assert.equal(seen.findLast(step => step.action === "search" && step.q === "239").items[0].answer.sheet, CHANGE.current);
});

test("the stand-in answers the same as the server of Peticiones", async t => {
  const real = await import("../deploy/example/requests-agents/portal.mjs").then(portal => portal.startPortal()).catch(error => { if (error.code !== "ERR_MODULE_NOT_FOUND") throw error; });
  if (!real) return t.skip("the packages of the repository are not installed here");
  t.after(() => real.close());
  const [one, other] = await Promise.all([journey(await standIn(t)), journey(real)]);
  for (const [i, step] of one.entries()) assert.deepEqual(step, other[i], `step ${i}`);
});
