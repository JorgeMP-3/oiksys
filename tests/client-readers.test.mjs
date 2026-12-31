// The list of other readers is a separate permission read. A name already on screen never puts a person in it.
import assert from "node:assert/strict";
import { test } from "node:test";
import { colleaguesOf, readersOf } from "../public/_frame/v1/client-readers.js";

const client = "cl_" + "1".repeat(26), at = (n) => `2026-12-${n}T10:00:00Z`;
const [bea, nora, luis, marta, clara, other] = ["Bea Soto", "Nora Vidal", "Luis Pardo", "Marta Roble", "Clara Pardo", "Nora Rey"].map((name, i) => ({ id: "00000000-0000-4000-8000-00000000000" + i, name }));
const empty = { schema_version: "oiksys.client-colleagues.v1", client_id: client, people: [], unnamed: 0 };
const where = { timeZone: "Europe/Madrid", today: "2026-12-30", work: [], questions: [], texts: [] };

test("a failed, wrong, partial or repeated list cannot claim the client has a sole reader", () => {
  for (const body of [null, {}, ...[{ schema_version: "old" }, { client_id: "other" }, { people: null }, { unnamed: undefined }, { unnamed: -1 }, { people: [nora, nora] }, { people: [{ ...nora, name: "nora@example.test" }] }, { people: [{ ...nora, name: "" }] }].map((delta) => ({ ...empty, ...delta }))])
    assert.throws(() => colleaguesOf(body, client), /colleagues_invalid/);
  const known = (people, unnamed) => readersOf(colleaguesOf({ ...empty, people, unnamed }, client), where);
  assert.equal(known([], 0).count, 0);
  assert.equal(known([], 2).line, "2 personas");
  assert.equal(known([luis], 0).line, "Luis Pardo");
  assert.equal(known([luis], 1).line, "Luis y 1 más");
  assert.equal(known([nora, luis, marta], 0).line, "Luis, Marta y Nora");
  assert.equal(known([nora, luis, marta], 6).line, "Luis, Marta y 7 más");
  assert.equal(known([nora, other], 0).line, "Nora Rey y Nora Vidal");
});

test("actions join by person, newest first, then names, with the company's day", () => {
  const people = [luis, bea, clara, nora, marta];
  const work = [{ id: "app:campaigns", answer: { work: [
    { name: "Cartel de Reyes", person: nora, state: "Por aprobar", since: "2026-12-29T23:10:00Z" },
    { name: "Otro cartel", person: other, state: "Aprobada", since: at(30) },
    { name: "El horno", person: marta, state: "Aprobada", since: at(28) },
  ] } }];
  const questions = [{ asked_by: luis, asked_at: at(29) }];
  const texts = [{ title: "Pedidos", confirmed: { by: marta, at: at(27) }, written_by: nora, written_at: at(26) }];
  const read = () => readersOf({ people, unnamed: 0 }, { ...where, work, texts, questions });
  assert.equal(read().line, "Nora, Luis y 3 más");
  assert.deepEqual(read().rows.map(({ name, did }) => [name, did]), [
    ["Nora Vidal", "Subió «Cartel de Reyes» hoy"], ["Luis Pardo", "Te preguntó ayer"], ["Marta Roble", "Aprobó «El horno» el 28 dic"], ["Bea Soto", ""], ["Clara Pardo", ""],
  ]);
  work.push({ id: "app:appointments", answer: { work: [{ name: "Encargos", last: { person: clara, did: "La movió", at: at(30) }, due: "2027-01-08" }] } });
  assert.equal(read().rows[0].did, "Movió la cita del 8 de enero hoy");
  texts[0].confirmed.at = "2026-12-30T12:00:00Z";
  assert.equal(read().rows[0].did, "Confirmó «Pedidos» hoy");
});
