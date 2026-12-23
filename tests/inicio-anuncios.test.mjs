// Summary of Paid Media in Inicio (#150): how the totals of oiksys-ads.v1 are joined without mixing groups.
import { test } from "node:test";
import assert from "node:assert/strict";
import { resumenPaid, delta, money } from "../public/inicio-anuncios.js";

const group = (currency, definition, spend, leads, previous = { spend: spend / 2, leads: leads / 2 }, origin = "meta") => ({
  currency, definition_id: definition, data_origin: origin,
  current: { spend: spend.toFixed(2), leads }, previous: previous && { spend: previous.spend.toFixed(2), leads: previous.leads },
  change: { leads_percent: previous?.leads ? ((leads - previous.leads) / previous.leads * 100).toFixed(2) : null },
});
const clients = [{ id: "a", name: "Grupo Ejemplo" }, { id: "b", name: "Autodemo" }, { id: "c", name: "Coches Demo" }];

test("suma solo los grupos de la misma moneda, forma de contar y origen; manda el de más gasto", () => {
  const totals = new Map([
    ["a", { groups: [group("EUR", "leads-7d", 1000, 200)] }],
    ["b", { groups: [group("EUR", "leads-7d", 600, 100), group("USD", "leads-7d", 5000, 10)] }],
    ["c", { groups: [group("EUR", "leads-1d", 50, 5)] }],
  ]);
  const r = resumenPaid(clients, totals);
  assert.equal(r.currency, "USD", "el grupo con más gasto manda, aunque sea de un solo cliente");
  assert.equal(r.otherGroups, 2);
  const eur = resumenPaid(clients.slice(0, 2), new Map([["a", totals.get("a")], ["b", { groups: [totals.get("b").groups[0]] }]]));
  assert.equal(eur.spend, 1600);
  assert.equal(eur.leads, 300);
  assert.equal(eur.cpl, 1600 / 300);
  assert.equal(eur.otherGroups, 0);
  assert.deepEqual(eur.top.map((row) => row.name), ["Grupo Ejemplo", "Autodemo"]);
  assert.equal(Math.round(eur.change.leads), 100);
  assert.equal(Math.round(eur.change.cpl), 0, "el CPL no cambia si gasto y leads se doblan");
});

test("sin periodo anterior en algún cliente, no hay cambio que enseñar", () => {
  const r = resumenPaid(clients.slice(0, 2), new Map([
    ["a", { groups: [group("EUR", "x", 100, 10)] }],
    ["b", { groups: [group("EUR", "x", 100, 10, null)] }],
  ]));
  assert.equal(r.change.leads, null);
  assert.equal(r.change.spend, null);
  assert.equal(r.change.cpl, null);
});

test("sin leads, el CPL es desconocido; sin grupos, no hay resumen", () => {
  const r = resumenPaid(clients.slice(0, 1), new Map([["a", { groups: [group("EUR", "x", 80, 0, { spend: 40, leads: 0 })] }]]));
  assert.equal(r.cpl, null);
  assert.equal(money(r.cpl, "EUR"), "—");
  assert.equal(resumenPaid(clients, new Map()), null);
});

test("formato español", () => {
  assert.equal(delta(13.66), "+13,7 %");
  assert.equal(delta(-4.6), "−4,6 %");
  assert.equal(delta(null), null);
  assert.match(money(62934, "EUR"), /^62\.934\s€$/);
  assert.match(money(4.73, "EUR"), /^4,73\s€$/);
});
