// One yes for a list (docs/contracts/oiksys-proposals-v1.md): the agent of Mateo prepares two copies of a piece, he reads the eight
// tasks in Inicio and says yes once. The portal, Tareas, its way out and an invented Plane are the real ones of an installation.
import assert from "node:assert/strict";
import test from "node:test";
import { agency, COPY, grant, PIECE, workshop } from "../test-support/agency.mjs";
import { cafe, companyWithTasks, memberThere, ownerThere } from "../test-support/company-with-tasks.mjs";

const start = await companyWithTasks({ after: (fn) => test.after(fn) });

test("eight tasks are read whole, one yes creates each of them once, and nobody else learns of it", { timeout: 90_000 }, async (t) => {
  const { company, member, owner, a, b, c, agent, lists, decide, made, until } = await agency(t, start);
  assert.deepEqual((await company.listReads(agent)).body.changes.map(({ id, app, input }) => [id, app, Object.keys(input)]), [[COPY, "Tareas", ["item", "copies"]]]);
  const asked = await company.prepare(agent, { item: PIECE, copies: [{ client: "cubiertas benimar" }, { client: "Canalones Cierzo", due: "2027-02-01", replace: [{ text: "39 €", with: "45 €" }] }] });
  assert.equal(asked.status, 200, JSON.stringify(asked.body));
  assert.deepEqual({ ...asked.body, until: null }, { result: "prepared", operation: COPY, subject: "Cartel de otoño", things: 8, until: null, clients: [{ name: "Cubiertas Benimar", things: 4, without: true }, { name: "Canalones Cierzo", things: 4, without: true }] });
  assert.equal(company.plane.asked.some(({ method }) => method !== "GET"), false, "preparing changes nothing");
  const [one] = await lists();
  const items = (due) => [["Cartel de otoño", ["Mateo"], due, ["Sale en: web"]], ["Guion · Cartel de otoño", ["Mateo"], due, []], ["Diseño · Cartel de otoño", ["Lucía"], due, []], ["Revisión · Cartel de otoño", [], due, []]];
  assert.deepEqual(one.parts.map(({ client, items: those }) => [client, those.map(({ title, who, due, labels }) => [title, who, due, labels])]), [[{ id: b, name: "Cubiertas Benimar" }, items(null)], [{ id: c, name: "Canalones Cierzo" }, items("2027-02-01")]]);
  assert.deepEqual(one.parts.map(({ text }) => text), ["Tejados desde 39 € el metro.", "Tejados desde 45 € el metro."]);
  assert.deepEqual(one.parts[0].without, [{ kind: "person", name: "Iria", item: 3 }, { kind: "label", name: "Urgente" }, { kind: "pictures", count: 1 }]);
  assert.deepEqual([one.subject, one.program, one.leaves, one.undo, one.state], ["Cartel de otoño", "Claude Code", "Plane", false, "prepared"]);
  assert.deepEqual(await lists(owner), [], "nobody else's");
  assert.equal((await decide(owner, one, "approve")).status, 404);
  // Two devices, at once.
  const both = await Promise.all([decide(member, one, "approve"), decide(member, one, "approve")]);
  assert.deepEqual(both.map(({ status }) => status).sort(), [200, 404]);
  const over = await until(({ state }) => state === "ended");
  assert.deepEqual(over.parts.map(({ state, made: n, outcome, reason }) => [state, n, outcome, reason]), Array(2).fill(["done", 4, ["done", "done", "done", "done"], null]));
  for (const [project, price, due] of [[cafe, "39 €", null], [workshop, "45 €", "2027-02-01"]]) {
    const [piece, ...steps] = made(project);
    assert.deepEqual([piece, ...steps].map(({ name, assignees, target_date, parent }) => [name, assignees, target_date ?? null, parent]), [["Cartel de otoño", [memberThere], due, null], ["Guion · Cartel de otoño", [memberThere], due, piece.id], ["Diseño · Cartel de otoño", [ownerThere], due, piece.id], ["Revisión · Cartel de otoño", [], due, piece.id]]);
    assert.equal(piece.description_html, `<p>Tejados desde <strong>${price}</strong> el metro.</p>`);
  }
  assert.deepEqual((await member.api("/api/tareas/v1/lista")).body.unfinished, [], "the page of Tareas does not say anything new");
  assert.equal((await decide(member, over, "read")).body.result, "read");
  assert.deepEqual(await lists(), []);
  const rows = await company.db.query("SELECT subject FROM oiksys_proposals"), parts = await company.db.query("SELECT body, shown, seals FROM oiksys_proposal_parts");
  assert.deepEqual([...rows.map(({ subject }) => subject), ...parts.flatMap(Object.values)].filter(Boolean), [], "no words are kept");
  assert.equal(grant(a, "*").app, "plane-tasks");
});
