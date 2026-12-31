// What a list that an agent prepared does when something under it is put back or changed half way (docs/contracts/oiksys-proposals-v1.md):
// Tareas or its way out from an older copy, and the key of another account. The portal, Tareas, its way out and an invented Plane are the real ones.
import assert from "node:assert/strict";
import test from "node:test";
import { agency, PIECE, stranger, workshop } from "../test-support/agency.mjs";
import { bookshop, cafe, companyWithTasks, memberThere, ownerThere } from "../test-support/company-with-tasks.mjs";

const start = await companyWithTasks({ after: (fn) => test.after(fn) }), limit = { timeout: 90_000 };
const B = "Cubiertas Benimar", C = "Canalones Cierzo", outcomes = (one) => one.parts.map(({ state, reason, outcome }) => [state, reason, outcome]);

/** The agency, with a list of one copy that its person has said yes to. `after(n)`: what happens when Plane has created the task number `n`. */
async function open(t) {
  const all = await agency(t, start), { company, owner, member, agent, lists, decide, until } = all, { plane } = company;
  const prepare = async (client) => { const { status, body } = await company.prepare(agent, { item: PIECE, copies: [{ client }] }); assert.equal(status, 200, JSON.stringify(body)); return (await lists()).findLast(({ state }) => state === "prepared"); };
  const copy = async (client, after) => {
    let n = 0;
    plane.after = async ({ method }) => { if (method === "POST") await after(++n); };
    assert.equal((await decide(member, await prepare(client), "approve")).status, 200);
    return until(({ state }) => state === "ended");
  };
  /** Nobody reaches Plane while `change` is made, as when a machine is put back. */
  const meanwhile = (change) => { plane.fault = () => 503; setTimeout(() => { change(); plane.fault = () => null; }, 1200); };
  const read = async () => { for (const one of await lists()) assert.equal((await decide(member, one, "read")).status, 200); };
  const connectsAnother = async () => {
    assert.equal((await owner.api("/api/tareas/_key/people/" + member.id, "PUT", { account: "iria@example.test" })).status, 200);
    assert.equal((await member.api("/api/tareas/_key/me", "PUT", { key: "plane_api_iria" })).status, 200);
  };
  return { ...all, prepare, copy, meanwhile, read, connectsAnother };
}

test("Tareas put back from an older copy, and a piece that has changed since: what is there is said, and it is not created again", limit, async (t) => {
  const { company, member, copy, meanwhile, made, read, prepare, decide } = await open(t), { written, plane } = company, [piece] = plane.projects[bookshop].tasks;
  const back = (name) => meanwhile(() => { piece.name = name; for (const table of ["creations", "parts", "pieces"]) written.exec("DELETE FROM " + table); });
  assert.deepEqual(outcomes(await copy(B, (n) => { if (n === 2) back("Cartel de invierno"); })), [["stopped", "changed", ["done", "done", "none", "none"]]]);
  assert.deepEqual(made(cafe).map(({ name }) => name), ["Cartel de otoño", "Guion · Cartel de otoño"]);
  await read();
  // It is known again, also for whoever wants another one.
  const again = await prepare(B);
  assert.match(again.parts[0].items[0].notes[0], /con 2 de sus 4 tareas/);
  assert.equal((await decide(member, again, "discard")).status, 200);
  // With all of them there it is whole. The step of Lucía was still waiting for its person, and it is said.
  assert.deepEqual([outcomes(await copy(C, (n) => { if (n === 4) back("Cartel de primavera"); })), made(workshop).length], [[["done", null, ["done", "done", "differs", "done"]]], 4]);
});

test("whoever says yes to a copy and is out of that project in Plane is told, and nothing is made when they come back", limit, async (t) => {
  const { company, member, lists, prepare, decide, until, made } = await open(t), { plane } = company, one = await prepare(B);
  plane.projects[cafe].left = [memberThere];
  assert.equal((await decide(member, one, "approve")).status, 200);
  assert.deepEqual(outcomes(await until(({ state }) => state === "ended")), [["stopped", "outside", Array(4).fill("none")]]);
  plane.projects[cafe].left = [];
  await new Promise((go) => setTimeout(go, 1200));
  assert.deepEqual([made(cafe), (await lists()).length], [[], 1]);
});

test("the way out put back from an older copy goes on with what this part had created, and with nothing else", limit, async (t) => {
  const { company, copy, made, read } = await open(t), forget = () => company.keep.db.exec("DELETE FROM created");
  assert.deepEqual(outcomes(await copy(B, (n) => { if (n === 2) forget(); })), [["done", null, Array(4).fill("done")]]);
  await read();
  // The last step is there, and its person is still to be set.
  assert.deepEqual(outcomes(await copy(C, (n) => { if (n === 4) forget(); })), [["done", null, Array(4).fill("done")]]);
  for (const project of [cafe, workshop]) assert.deepEqual(made(project).map(({ assignees }) => assignees), [[memberThere], [memberThere], [ownerThere], []]);
});

test("with the key of another account in the middle nothing else is created: its person said yes to do it as themselves", limit, async (t) => {
  const { company, copy, made, connectsAnother } = await open(t), { plane } = company;
  plane.projects[cafe].members[stranger] = 15;
  plane.projects[bookshop].tasks[0].assignees.push(stranger);
  const last = await copy(B, (n) => { if (n === 1) { plane.fault = () => 503; setTimeout(() => { plane.fault = () => null; connectsAnother(); }, 1200); } });
  // Plane did not answer to the second one, and nobody knows what became of it.
  assert.deepEqual(outcomes(last), [["stopped", "changed", ["done", "unknown", "none", "none"]]]);
  assert.deepEqual(made(cafe).map(({ name, created_by }) => [name, created_by]), [["Cartel de otoño", memberThere]]);
});

test("a copy that was whole before the key of another account came is done, also if its answer was lost", limit, async (t) => {
  const { wire, copy, made, connectsAnother } = await open(t);
  let lost = 0;
  wire.gateway = async (url, options) => {
    const answer = await fetch(url, options);
    if (!url.endsWith("/aprobada") || lost++) return answer;
    assert.equal((await answer.json()).done, true);
    await connectsAnother();
    throw new Error("the answer was lost");
  };
  assert.deepEqual(outcomes(await copy(B, () => {})), [["done", null, Array(4).fill("done")]]);
  assert.deepEqual([made(cafe).length, lost], [4, 2]);
});
