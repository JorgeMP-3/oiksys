import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { alerts, board, decision, legal, merge, NO_BRAND, result, shiftMonth, summary, total, validity, visibleRow } from "../public/planner-model.js";

const value = JSON.parse(readFileSync(new URL("./fixtures/planificador/noviembre.json", import.meta.url)));
const row = (key) => [...value.current, ...value.previous].find((r) => r.work_item.key === key);

test("the months cross the year", () => {
  assert.equal(shiftMonth("2026-12", 1), "2027-01");
  assert.equal(shiftMonth("2026-01", -1), "2025-12");
});

test("brand, product and client come from the offer sheet and the project; with no sheet it goes last", () => {
  const brands = board(value);
  assert.deepEqual(brands.map((b) => b.name), ["Surna", "Marea", NO_BRAND]);
  const lumen = brands[0].models.find((m) => m.name === "Salina");
  assert.deepEqual(lumen.dealers.map((d) => d.project.name), ["Hotel Cala Surna", "Óptica Nortelia"]);
  const dealer = lumen.dealers[0];
  assert.deepEqual(dealer.current.map((r) => r.work_item.key), ["PRUEBAH-412"]);
  assert.deepEqual(dealer.previous.map((r) => r.work_item.key), ["PRUEBAH-377", "PRUEBAH-380"]);
  // The model with most spending of the month goes first within the brand.
  assert.equal(brands[0].models[0].name, "Salina");
});

test("the decision is the effect there is in Plane, never an invented decision", () => {
  assert.equal(decision(row("PRUEBAH-377"), "2026-11").id, "sigue");
  assert.equal(decision(row("PRUEBAH-377"), "2026-11").link.key, "PRUEBAH-412");
  assert.equal(decision(row("PRUEBAH-380"), "2026-11").id, "pausada");
  assert.equal(decision(row("PRUEBAH-383"), "2026-11").id, "pendiente");
  assert.equal(decision(row("CARH-214"), "2026-12").id, "sin_clon");
});

test("validity and legal text with the states of Plane; with no date it is not in force", () => {
  assert.equal(validity(row("PRUEBAH-412").offer).tone, "good");
  assert.equal(validity(row("PRUEBAH-418").offer).tone, "bad");
  assert.deepEqual(validity(row("CARH-210").offer), { text: "Oferta sin fecha de validez", tone: "warn" });
  assert.equal(validity(row("PRUEBAH-420").offer).text, "Sin ficha de oferta");
  assert.equal(legal(row("PRUEBAH-415").offer).text, "Faltan datos para el legal");
  assert.equal(legal(row("PRUEBAH-420").offer), null);
});

test("the alerts require active ads", () => {
  assert.deepEqual(alerts(row("PRUEBAH-418")), ["Oferta caducada con anuncios activos"]);
  assert.deepEqual(alerts(row("BRISA-90")), ["Oferta sin fecha con anuncios activos"]);
  assert.deepEqual(alerts(row("CARH-210")), []);
  assert.deepEqual(alerts(row("PRUEBAH-383")), ["Descuadre en el legal"]);
});

test("with no read of results the result is unknown, not zero; the sums, only in one currency", () => {
  assert.equal(result(row("CARH-210")), null);
  assert.deepEqual(result(row("PRUEBAH-415")), { empty: true });
  assert.equal(result(row("PRUEBAH-412")).leads, 12);
  assert.equal(total([row("CARH-210")]), null);
  const sum = total([row("PRUEBAH-412"), row("PRUEBAH-418")]);
  assert.equal(sum.leads, 14); assert.equal(sum.spend.toFixed(2), "171.55");
  const dollars = { ...row("PRUEBAH-418"), results: [{ ...row("PRUEBAH-418").results[0], currency: "USD" }] };
  assert.deepEqual(total([row("PRUEBAH-412"), dollars]), { mixed: true });
});

test("the filters only change what is shown: kind, client and which pieces", () => {
  assert.equal(visibleRow(row("PRUEBAH-418"), { type: "vn" }), false);
  assert.equal(visibleRow(row("PRUEBAH-420"), { type: "vo" }), false);
  assert.equal(visibleRow(row("CARH-210"), { dealer: "00000000-0000-4000-8000-0000000000a1" }), false);
  const undecided = board(value, { show: "undecided" }).flatMap((b) => b.models.flatMap((m) => m.dealers.flatMap((d) => [...d.current, ...d.previous])));
  assert.deepEqual(undecided.map((r) => r.work_item.key).sort(), ["BRISA-90", "PRUEBAH-383", "PRUEBAH-412", "PRUEBAH-418"]);
  const s = summary(value);
  assert.equal(s.pieces, 6); assert.equal(s.previous, 5); assert.equal(s.continued, 2); assert.equal(s.undecided, 2);
});

test("on following cursors the pages are joined without repeating pieces", () => {
  const first = { ...value, current: value.current.slice(0, 3), next_cursor: { current: "c1", previous: null } };
  const second = { ...value, current: value.current.slice(3), next_cursor: { current: null, previous: null } };
  const merged = merge([first, second]);
  assert.equal(merged.current.length, value.current.length);
  assert.equal(merged.previous.length, value.previous.length);
});
