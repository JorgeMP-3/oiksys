// The tools handed in, in Inicio: which rows there are, and what is said when a button does not do what it says.
import assert from "node:assert/strict";
import test from "node:test";
import { createHanded, handedRows } from "../public/_frame/v1/handed-in-home.js";
import { listsOf } from "../public/_frame/v1/home-model.js";
import T from "../public/_frame/v1/es-handed-in.js";

const D = "a".repeat(64), tool = { repository: 7, name: "gasto", state: "new", title: "Gasto", text: "…", owner: "Nora Ejemplo", arrived: 1798600000000, digest: D, open: `/m/~${D}/`, reads: [], everybody: false, roles: [{ id: "paid", label: "Paid Media" }], reader: { state: "one", id: "x", name: "Nora" }, version: "0.1.0" };
const body = (arrived, returned = []) => ({ schema_version: "oiksys-handed-in.v1", arrived, returned });

test("what a tool reads is said the same on its card and in its panel, and a thing with an «y» goes after a comma", () => {
  assert.equal(T.reads(["la lista de clientes", "el gasto y los leads de los anuncios"]), "Lee la lista de clientes, el gasto y los leads de los anuncios.");
  assert.equal(T.reads(["la lista de clientes", "sus herramientas"]), "Lee la lista de clientes y sus herramientas.");
});

test("both kinds wait in «Te toca», for today", () => {
  const rows = handedRows(body([tool], [{ id: "b".repeat(64), version: "0.1.0", title: "Otra", reason: "Falta el mes", at: 1798600000000, by: null }]));
  assert.deepEqual(listsOf(rows).mine.map((group) => [group.id, group.rows.map((row) => [row.label, row.title, row.context])]),
    [["today", [["Herramienta nueva", "Gasto", "Según su archivo, la hizo Nora Ejemplo. Para Paid Media"], ["Herramienta devuelta", "Otra", "Te la devuelve quien administra"]]]]);
  assert.deepEqual(handedRows(body([{ ...tool, open: "https://fuera.example/" }])), [], "it only opens in its own address");
  for (const wrong of [null, {}, { ...body([]), schema_version: "x" }]) assert.throws(() => handedRows(wrong));
});

test("what is sent is what the panel shows, and without an answer nothing is taken for done", async () => {
  const sent = [], done = [];
  let answer = { status: 200, body: { again: false } }, read = 0;
  const handed = createHanded({ send: async (url, value) => { sent.push([url, value]); if (!answer) throw new Error("down"); return answer; }, finished: (...what) => done.push(what), again: async () => { read++; } });
  await handed.publish({ ...tool, who: "c".repeat(64) }); await handed.giveBack(tool, "Falta el mes");
  assert.deepEqual(sent, [["/api/admin/handed-in/publish", { repository: 7, digest: D, who: "c".repeat(64) }], ["/api/admin/handed-in/return", { repository: 7, digest: D, reason: "Falta el mes", reader: "x" }]]);
  assert.deepEqual([done, read], [[[D, "toolPublished"], [D, "toolReturned"]], 0]);
  for (const [next, said] of [[{ status: 409, body: { error: "reader_changed" } }, T.failed.reader_changed], [{ status: 403, body: { error: "own_permissions" } }, T.failed.own_permissions], [{ status: 418, body: null }, T.failed.notReturned], [{ status: 502, body: null }, T.failed.unknown], [null, T.failed.unknown]]) {
    answer = next;
    assert.equal(await handed.giveBack(tool, "x"), false); assert.equal(handed.state(D).problem, said); assert.equal(handed.state(D).busy, null);
  }
  assert.deepEqual([done.length, read], [2, 5], "it is read again each time, and nothing leaves the list");
  assert.equal(handed.state("other").problem, null);
});
