// The same thing is not done twice without its person reading it (docs/contracts/oiksys-proposals-v1.md): a list prepared again, two that wait
// for the same copy, and an agent that asks until it is told. The portal, Tareas, its way out and an invented Plane are the real ones of an installation.
import assert from "node:assert/strict";
import test from "node:test";
import { agency, PIECE, people, workshop } from "../test-support/agency.mjs";
import { bookshop, cafe, companyWithTasks } from "../test-support/company-with-tasks.mjs";

const start = await companyWithTasks({ after: (fn) => test.after(fn) });
const B = "Cubiertas Benimar", C = "Canalones Cierzo", four = (what) => Array(4).fill(what);
const ended = ({ state }) => state === "ended", outcomes = (one) => one.parts.map(({ state, reason, outcome }) => [state, reason, outcome]);

/** The agency, with what each of these tests does all the time. */
async function open(t) {
  const all = await agency(t, start), { company, member, agent, lists, decide, until } = all;
  /** Copying to two clients spends nearly all that a person and their agents may ask Plane in a minute (`charge`, in way-out.mjs), and on a slow
   * machine what had been read is read again and passes it. The agent does what it is told: it tries later, for as long as that lasts. */
  const prepare = async (input, until = Date.now() + 70_000) => {
    const said = await company.prepare(agent, input);
    if (said.body.error?.code !== "try_later" || Date.now() > until) return said;
    await new Promise((go) => setTimeout(go, 5_000));
    return prepare(input, until);
  };
  const ask = async (copies, item = PIECE) => { const { status, body } = await prepare({ item, copies }); return [status, body.error?.code ?? body.result, ...(body.reason ? [body.reason] : [])]; };
  const last = async () => (await lists()).findLast(({ state }) => state === "prepared");
  const yes = async (one) => { assert.equal((await decide(member, one, "approve")).status, 200); return until(ended); };
  const read = async () => { for (const one of (await lists()).filter(ended)) assert.equal((await decide(member, one, "read")).status, 200); };
  return { ...all, prepare, ask, last, yes, read };
}
const notes = (one) => one.parts.map(({ items }) => items.flatMap((item) => item.notes ?? []));
const AGAIN = /^Ya se copió aquí el \d{1,2} de [a-z]+ a las? \d{1,2}:\d\d\. Si dices que sí, habrá otra copia\.$/;

test("a list that was done says so when it is prepared again, with its day, in each client where it was and only there", { timeout: 240_000 }, async (t) => {
  const { prepare, ask, last, yes, read, made } = await open(t);
  assert.deepEqual(await ask([{ client: B }, { client: C }]), [200, "prepared"]);
  assert.deepEqual(await ask([{ client: C }, { client: B }]), [409, "already_proposed"], "the clients the other way round are the same list");
  assert.deepEqual(notes(await last()), [[], []], "the first time there is nothing to say");
  assert.deepEqual(outcomes(await yes(await last())), Array(2).fill(["done", null, four("done")]));
  await read();
  const again = await prepare({ item: PIECE, copies: [{ client: C }, { client: B }] });
  assert.equal(again.status, 200);
  assert.doesNotMatch(JSON.stringify(again.body), /copió|notes/, "it is for its person");
  for (const said of notes(await last())) { assert.equal(said.length, 1); assert.match(said[0], AGAIN); }
  // Whoever wants another one has read it and says yes.
  assert.deepEqual(outcomes(await yes(await last())), Array(2).fill(["done", null, four("done")]));
  assert.deepEqual([made(cafe).length, made(workshop).length], [8, 8]);
});

test("a copy that was left half way is said as it was", { timeout: 240_000 }, async (t) => {
  const { company, owner, member, agent, ask, last, yes, read } = await open(t);
  let posts = 0;
  company.plane.after = async ({ method }) => { if (method === "POST" && ++posts === 2) await member.api(agent.consent, "DELETE"); };
  assert.deepEqual(await ask([{ client: B }]), [200, "prepared"]);
  assert.deepEqual(outcomes(await yes(await last())), [["stopped", "access", ["done", "done", "none", "none"]]]);
  await read();
  assert.equal((await member.api(agent.consent, "PUT")).status, 200);
  // With another title it is the same piece, and there would be two of it all the same.
  assert.deepEqual(await ask([{ client: B, title: "Cartel de invierno" }, { client: C }]), [200, "prepared"]);
  const [there, nowhere] = notes(await last());
  assert.match(there[0], /^Ya se copió aquí el .+ a las? \d{1,2}:\d\d, con 2 de sus 4 tareas\. Si dices que sí, habrá otra copia\.$/);
  assert.deepEqual([nowhere, (await owner.api("/api/bff/v1/proposals")).body.proposals], [[], []]);
});

test("of two lists that wait and share a copy, the second one does not make it again", { timeout: 240_000 }, async (t) => {
  const { ask, yes, read, lists, made } = await open(t);
  assert.deepEqual([await ask([{ client: B }]), await ask([{ client: C }, { client: B }]), await ask([{ client: B, title: "Otro cartel" }])], Array(3).fill([200, "prepared"]));
  const [one, both, other] = await lists();
  assert.deepEqual(outcomes(await yes(one)), [["done", null, four("done")]]);
  await read();
  // Nobody read in it that the piece was already there. With another title it is another thing, that was read as it is.
  assert.deepEqual(outcomes(await yes(both)), [["done", null, four("done")], ["stopped", "already_copied", four("none")]]);
  await read();
  assert.deepEqual(outcomes(await yes(other)), [["done", null, four("done")]]);
  assert.deepEqual([made(cafe).filter(({ parent }) => !parent).map(({ name }) => name), made(workshop).length], [["Cartel de otoño", "Otro cartel"], 4]);
});

test("an agent does not learn what a piece says by asking for one word after another: its refusals of a day have an end and are written down", { timeout: 240_000 }, async (t) => {
  const { company, a, ask, member, agent, connect, lists, decide } = await open(t), [piece] = company.plane.projects[bookshop].tasks;
  piece.description_html = "<p>Tejados desde <strong>39 €</strong> el metro.</p><p>El cliente Alameda debe 4 facturas.</p>";
  const has = (words) => ask([{ client: B, replace: [{ text: words, with: "x" }, { text: "desde 39 €", with: "x" }] }]);
  assert.deepEqual([await has("facturas"), await has("embargo")], [[409, "refused", "text_split"], [409, "refused", "text_missing"]]);
  // What its person or the company still has to set up says nothing of a piece, and nobody is left out for it.
  const kinds = company.kinds();
  company.kinds(null);
  for (let n = 0; n < 9; n++) assert.deepEqual(await ask([{ client: B }]), [409, "refused", "no_kinds"]);
  company.kinds(kinds);
  for (let n = 0; n < 8; n++) assert.deepEqual(await ask([{ client: a }]), [409, "refused", "same_client"]);
  const asked = company.plane.asked.length;
  assert.deepEqual([await has("demanda"), await ask([{ client: B }])], Array(2).fill([429, "proposal_limit", "day"]));
  assert.deepEqual([company.plane.asked.length, (await lists()).length], [asked, 0], "Plane is not asked, and nothing waits");
  const log = await company.db.query("SELECT person_id, connection_id, program, operation, event, reason, things FROM oiksys_proposal_log ORDER BY id");
  assert.deepEqual(log.map(({ reason }) => reason), ["text_split", "text_missing", ...Array(8).fill("same_client")]);
  assert.deepEqual(log[0], { person_id: member.id, connection_id: agent.id, program: "Claude Code", operation: "plane-tasks.copy@1", event: "not_prepared", reason: "text_split", things: 0 });
  // Another agent of the same person has its own, up to the ones of the person.
  const other = await connect(member, people[1]), prepare = async (client) => { const { status, body } = await company.prepare(other, { item: PIECE, copies: [{ client }] }); return [status, body.error?.code ?? body.result]; };
  assert.deepEqual(await prepare(B), [200, "prepared"]);
  await decide(member, (await lists())[0], "discard");
  for (let n = 0; n < 10; n++) assert.deepEqual(await prepare(a), [409, "refused"]);
  assert.deepEqual(await prepare(B), [429, "proposal_limit"]);
  // It is of today. In what the agents did nothing is said to have been done.
  const { changes } = (await member.api("/api/bff/v1/agent-reads")).body;
  assert.deepEqual(changes.lines.map(({ state }) => state), ["discarded"]);
});
