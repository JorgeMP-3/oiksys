// The same as tests/reworded.test.mjs with any other application (docs/contracts/oiksys-proposals-v1.md, «When a permission has new words»): Tareas changes what «Copiar» says while a list of eight tasks waits.
import assert from "node:assert/strict";
import test from "node:test";
import { agency, COPY, grant, PIECE } from "../test-support/agency.mjs";
import { companyWithTasks } from "../test-support/company-with-tasks.mjs";

const start = await companyWithTasks({ after: (fn) => test.after(fn) });
const { changeRows, rewordedIn } = await import("../public/_frame/v1/proposals-model.js");

test("a list for two clients that waited says it once, with its tasks, and nothing is created", { timeout: 90_000 }, async (t) => {
  const { company, member, owner, b, c, agent, lists, decide, set, a } = await agency(t, start);
  const ready = async () => { const { status, body } = await company.prepare(agent, { item: PIECE, copies: [{ client: b }, { client: c }] }); assert.equal(status, 200, JSON.stringify(body)); return (await lists()).at(-1); };
  const update = () => company.db.run("UPDATE oiksys_app_read_grants SET stamp=$1 WHERE operation=$2", ["b".repeat(64), COPY]);
  const one = await ready();
  await update();
  assert.equal((await decide(member, one, "approve")).status, 404);
  const [over] = await lists();
  assert.deepEqual([over.id, over.state, over.waited, over.subject], [one.id, "ended", true, "Cartel de otoño"]);
  assert.deepEqual(over.parts.map(({ client, state, made, outcome, reason, lines, items }) => [client.name, state, made, outcome, reason, lines, items.length]), ["Cubiertas Benimar", "Canalones Cierzo"].map((name) => [name, "stopped", 0, Array(4).fill("none"), "words_changed", [one.purpose], 4]));
  const [row] = changeRows({ proposals: [over] });
  assert.deepEqual([row.label, row.context, rewordedIn(row.list), row.list.waited], ["Sin terminar", "0 de 8 tareas creadas · Cubiertas Benimar y Canalones Cierzo", [one.purpose], true]);
  assert.ok(company.plane.asked.every(({ method }) => method === "GET"), "nothing was created");
  assert.deepEqual(await lists(owner), []);
  assert.equal((await decide(member, over, "read")).status, 200);
  assert.deepEqual(await lists(), []);
  // With one of its clients lost too, it goes without a word, as before.
  assert.equal((await member.api(agent.consent, "PUT")).status, 200);
  await ready();
  await update();
  await set([grant(member.id, [a, b])]);
  assert.deepEqual(await lists(), []);
});
