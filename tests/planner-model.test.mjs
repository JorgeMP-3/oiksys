import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { alerts, brandOf, decision, merge, modelOf, NO_BRAND, shiftMonth, total } from "../public/planner-model.js";

const value = JSON.parse(readFileSync(new URL("./fixtures/planificador/noviembre.json", import.meta.url)));
const row = (key) => [...value.current, ...value.previous].find((r) => r.work_item.key === key);

test("the months cross the year", () => {
  assert.equal(shiftMonth("2026-12", 1), "2027-01");
  assert.equal(shiftMonth("2026-01", -1), "2025-12");
});

test("the brand and the product come from the offer sheet; with no sheet, both say so", () => {
  assert.deepEqual([brandOf(row("PRUEBAH-412")), modelOf(row("PRUEBAH-412"))], ["Surna", "Salina"]);
  assert.deepEqual([brandOf(row("PRUEBAH-420")), modelOf(row("PRUEBAH-420"))], [NO_BRAND, NO_BRAND]);
  assert.deepEqual([brandOf({ vehicle: { brand: " Surna " } }), modelOf({ vehicle: { brand: "Surna" } })], ["Surna", "Sin producto"]);
});

test("the decision is the effect there is in Plane, never an invented decision", () => {
  assert.equal(decision(row("PRUEBAH-377"), "2026-11").id, "sigue");
  assert.equal(decision(row("PRUEBAH-377"), "2026-11").link.key, "PRUEBAH-412");
  assert.equal(decision(row("PRUEBAH-380"), "2026-11").id, "pausada");
  assert.equal(decision(row("PRUEBAH-383"), "2026-11").id, "pendiente");
  assert.equal(decision(row("CARH-214"), "2026-12").id, "sin_clon");
});

test("the alerts require active ads", () => {
  assert.deepEqual(alerts(row("PRUEBAH-418")), ["Oferta caducada con anuncios activos"]);
  assert.deepEqual(alerts(row("BRISA-90")), ["Oferta sin fecha con anuncios activos"]);
  assert.deepEqual(alerts(row("CARH-210")), []);
  assert.deepEqual(alerts(row("PRUEBAH-383")), ["Descuadre en el legal"]);
});

test("with no read of results the sum is unknown, not zero; and it is made only in one currency", () => {
  assert.equal(total([row("CARH-210")]), null);
  const sum = total([row("PRUEBAH-412"), row("PRUEBAH-418")]);
  assert.equal(sum.leads, 14); assert.equal(sum.spend.toFixed(2), "171.55");
  const dollars = { ...row("PRUEBAH-418"), results: [{ ...row("PRUEBAH-418").results[0], currency: "USD" }] };
  assert.deepEqual(total([row("PRUEBAH-412"), dollars]), { mixed: true });
});

test("on following cursors the pages are joined without repeating pieces", () => {
  const first = { ...value, current: value.current.slice(0, 3), next_cursor: { current: "c1", previous: null } };
  const second = { ...value, current: value.current.slice(3), next_cursor: { current: null, previous: null } };
  const merged = merge([first, second]);
  assert.equal(merged.current.length, value.current.length);
  assert.equal(merged.previous.length, value.previous.length);
});
