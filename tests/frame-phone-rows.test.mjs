// The phone form of a data table: phoneRows of /_frame/v1/dom.js names each cell after its column and keeps
// the table's roles, and frame.css draws it only on a phone, without showing a row held behind «Ver N más».
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { fakePage } from "../test-support/fake-page.mjs";

const css = (await readFile(new URL("../public/_frame/v1/frame.css", import.meta.url), "utf8")).replace(/\/\*[\s\S]*?\*\//g, "");

test("phoneRows: each cell carries its column's name, the short one where there is one, and every part its role", async (t) => {
  fakePage(t, { respond: () => ({}) });
  const { columnHead, el, phoneRows } = await import("../public/_frame/v1/dom.js");
  const head = el("tr", {}, columnHead("Cliente"), columnHead("Gasto", "is-num"), columnHead("Cambio en leads frente al periodo anterior", "is-num", "Cambio en leads"));
  const first = el("tr", {}, el("th", { scope: "row", text: "Hotel Cala Surna" }), el("td", { class: "is-num", text: "4.212 €" }), el("td", { class: "is-num", text: "+12 %" }));
  const alone = el("tr", {}, el("th", { scope: "row", text: "Gimnasio Ritmara" }), el("td", { colspan: "2", text: "Sin anuncios a la vista" }));
  const table = phoneRows(el("table", { class: "ok-table", "aria-label": "Tus clientes" }, el("thead", {}, head), el("tbody", {}, first, alone)));

  assert.equal(table.getAttribute("class"), "ok-table is-rows");
  assert.equal(table.getAttribute("role"), "table");
  assert.deepEqual(table.children.map((section) => section.getAttribute("role")), ["rowgroup", "rowgroup"]);
  assert.deepEqual(head.children.map((cell) => cell.getAttribute("role")), ["columnheader", "columnheader", "columnheader"]);
  assert.deepEqual(first.children.map((cell) => [cell.getAttribute("role"), cell.getAttribute("data-ok-label")]), [["rowheader", null], ["cell", "Gasto"], ["cell", "Cambio en leads"]]);
  // A cell that spans columns is a sentence about the row, not a figure of one column.
  assert.deepEqual(alone.children.map((cell) => [cell.getAttribute("role"), cell.getAttribute("data-ok-label")]), [["rowheader", null], ["cell", null]]);
  assert.equal(first.getAttribute("role"), "row");
});

test("frame.css: the phone form is drawn only under 30rem, keeps held rows held and the headings for screen readers", () => {
  const phoneRule = /@media \(max-width: 30rem\) \{([\s\S]*?\n)\}/g;
  const phone = Array.from(css.matchAll(phoneRule), ([, body]) => body).join("\n");
  const outside = css.replace(phoneRule, "");
  assert.doesNotMatch(outside, /\.is-rows/, "a rule of the phone form outside the phone block");
  // A row becomes a block with a rule that weighs less than the ones that hide a row (hidden, held behind «Ver N más»).
  assert.match(phone, /\.ok :where\(\.ok-table\.is-rows tbody\) tr[^{]*\{ display: block; \}/);
  assert.doesNotMatch(phone, /\.ok \.ok-table\.is-rows tbody tr[^{]*\{[^}]*display:/);
  assert.doesNotMatch(phone, /\.is-rows thead \{[^}]*display: none/, "hidden headings would leave the cells without a column for a screen reader");
  assert.match(phone, /td\[data-ok-label\]::before \{ content: attr\(data-ok-label\); content: attr\(data-ok-label\) \/ "";/);
});
