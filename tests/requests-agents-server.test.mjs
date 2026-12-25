// The stand-in of deploy/example/requests-agents answers the same as the server of Peticiones. In a file of its own,
// because the portal, when it starts, stops for some seconds everything else in its process.
import assert from "node:assert/strict";
import { test } from "node:test";
import { send } from "../deploy/example/requests-agents/door.mjs";
import { startStandIn } from "../deploy/example/requests-agents/stand-in.mjs";
import { ANSWERS, ASKS, CHANGE } from "../deploy/example/requests-agents/texts.mjs";

const QUESTION = { to: ANSWERS, kind: "question", subject: "¿Sigue vigente?", text: "Antes de publicar.", previous_id: CHANGE.id };
async function standIn(t) { const server = await startStandIn(); t.after(() => server.close()); return server; }

// The same journey through the stand-in and through the server with the permissions of OikSys. What the tests and
// the measurement find with the first is worth something only while both answer the same.
async function journey({ address, agents, person, threads }) {
  const seen = [], reply = answer => answer && { text: answer.text, source: answer.source, holds_today: answer.holds_today, revision: answer.revision, sheet: answer.sheet?.text, dated: answer.last_confirmed_at === answer.created_at };
  const row = one => one && { state: one.state, previous: one.previous_id ?? null, replaces: one.replaces ? [one.replaces.id, one.replaces.answer.holds_today] : null, confirms: one.confirms ?? null, reference: one.reference && [one.reference.answer.text, one.reference.answer.holds_today], needs_human: one.needs_human, agent_rounds: one.agent_rounds, draft: one.draft?.text ?? null, answer: reply(one.answer), rounds: one.rounds.map(round => [round.feedback.text, round.draft?.text ?? null, round.answer.text, round.answer.holds_today]) };
  const act = async (area, action, rest = {}) => {
    const { status, data } = await send(address, agents[area], { action, ...rest });
    const items = data.items?.filter(one => !one.sample || one.id === CHANGE.id).map(row);
    // Each one has other examples, with their sheets: only those that come with this request count.
    seen.push({ area, action, ...rest, id: undefined, status, code: data.error?.code, waiting: data.request_id, item: row(data.item), items, guides: items?.length ? data.guides.filter(guide => guide.client_id === client_id).map(guide => guide.text) : [] });
    return data.item?.id;
  };
  /** Who is responsible for the area that answers, with the draft they have read and the answer in force that it is about. */
  const lead = async (action, extra) => {
    const { draft, reference } = (await threads()).find(one => one.id === id);
    await person({ action, id, ...(action === "approve" && { draft_id: draft.id }), ...(reference && !extra?.confirms && { replaces: reference.id }), ...extra });
  };
  // The portal has its own identifier for the client, and the stand-in the one of its file.
  const { client_id } = (await threads()).find(one => one.id === CHANGE.id);
  let id;
  const subject = { q: CHANGE.subject };
  await act(ASKS, "search", subject);
  await act(ASKS, "ask", { ...QUESTION, client_id: "cl_another", previous_id: undefined });
  id = await act(ASKS, "ask", { client_id, ...QUESTION });
  const first = { id, text: CHANGE.current, source: CHANGE.source }, back = { id, feedback: "Falta hasta qué día vale." };
  await act(ANSWERS, "search", subject); await act(ANSWERS, "pending"); await act(ASKS, "pending");
  await act(ASKS, "answer", first); await act(ASKS, "answer", back); await act(ASKS, "close", { id });
  await act(ANSWERS, "answer", first); await act(ANSWERS, "answer", first); await act(ASKS, "search", { id });
  await assert.rejects(async () => person({ action: "approve", id, draft_id: "another", replaces: CHANGE.id }), "only the draft they have read");
  await assert.rejects(() => lead("approve", { replaces: undefined }), "they have to say what happens to the earlier answer");
  await lead("approve");
  await act(ASKS, "search", subject); await act(ASKS, "search", { q: CHANGE.previous }); await act(ASKS, "search", { id: CHANGE.id }); await act(ASKS, "pending"); await act(ANSWERS, "pending");
  await act(ANSWERS, "answer", back); await act(ASKS, "answer", { ...first, ...back }); await act(ASKS, "answer", back);
  await act(ANSWERS, "pending"); await act(ANSWERS, "answer", { id, text: "La ficha no lo dice.", source: "Sin ficha" });
  await lead("approve");
  await act(ASKS, "answer", back); await act(ANSWERS, "pending"); await act(ANSWERS, "answer", first); await act(ASKS, "search", subject);
  await lead("answer", { text: "Hasta el 31 de enero.", source: CHANGE.source });
  // Nothing of it reaches an agent any more, nor can it ask the same area again. Its person closes it.
  await act(ASKS, "ask", { client_id, ...QUESTION, previous_id: undefined });
  await act(ANSWERS, "pending"); await act(ASKS, "pending"); await act(ASKS, "answer", back); await act(ASKS, "close", { id });
  await person({ as: ASKS, action: "close", id });
  await act(ASKS, "close", { id }); await act(ASKS, "search", subject);
  // Somebody asks again, and the answer is that it still holds: the same answer, confirmed today.
  const last = id;
  id = await act(ASKS, "ask", { client_id, ...QUESTION, previous_id: last });
  await act(ANSWERS, "answer", { id, text: "Sigue igual.", source: CHANGE.source });
  await lead("approve", { confirms: last });
  await act(ASKS, "pending"); await act(ASKS, "close", { id }); await act(ASKS, "search", subject);
  // Each server gives its own identifiers: here, a name.
  return JSON.parse(JSON.stringify(seen).replaceAll(last, "first").replaceAll(id, "second").replaceAll(client_id, "client"));
}

test("an answer that lacks something goes back in the same request, and after two a person has to answer", async t => {
  const seen = await journey(await standIn(t)), last = seen.findLast(step => step.items?.length).items[0], codes = seen.map(step => step.code).filter(Boolean);
  assert.deepEqual([last.state, last.answer.text, last.rounds.length, last.answer.revision], ["closed", "Hasta el 31 de enero.", 2, 3]);
  assert.equal(last.answer.holds_today, true);
  assert.equal(codes.filter(code => code === "human_required").length, 4);
  // The sheet comes with the work, to who has to answer, and afterwards in the answer that cites it.
  assert.deepEqual(seen.filter(step => step.guides?.length).map(step => [step.area, step.action]), [[ANSWERS, "pending"], [ANSWERS, "pending"]]);
  assert.equal(seen.findLast(step => step.action === "search" && step.q === CHANGE.previous).items[0].answer.sheet, CHANGE.current);
});

test("the stand-in answers the same as the server of Peticiones", async t => {
  const real = await import("../deploy/example/requests-agents/portal.mjs").then(portal => portal.startPortal()).catch(error => { if (error.code !== "ERR_MODULE_NOT_FOUND") throw error; });
  if (!real) return t.skip("the packages of the repository are not installed here");
  t.after(() => real.close());
  const [one, other] = await Promise.all([journey(await standIn(t)), journey(real)]);
  for (const [i, step] of one.entries()) assert.deepEqual(step, other[i], `step ${i}`);
});
