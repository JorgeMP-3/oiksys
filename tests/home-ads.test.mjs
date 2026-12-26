// Summary of Paid Media in Inicio: how the totals of oiksys-ads.v1 are joined without mixing groups.
import { test } from "node:test";
import assert from "node:assert/strict";
import { summarizePaidMedia, delta, money } from "../public/inicio-anuncios.js";

const group = (currency, definition, spend, leads, previous = { spend: spend / 2, leads: leads / 2 }, origin = "meta") => ({
  currency, definition_id: definition, data_origin: origin,
  current: { spend: spend.toFixed(2), leads }, previous: previous && { spend: previous.spend.toFixed(2), leads: previous.leads },
  change: { leads_percent: previous?.leads ? ((leads - previous.leads) / previous.leads * 100).toFixed(2) : null },
});
const clients = [{ id: "a", name: "Grupo Ejemplo" }, { id: "b", name: "Hostal Demo" }, { id: "c", name: "Flores Demo" }];

test("it adds only the groups of the same currency, way of counting and origin; the one with most spending leads", () => {
  const totals = new Map([
    ["a", { groups: [group("EUR", "leads-7d", 1000, 200)] }],
    ["b", { groups: [group("EUR", "leads-7d", 600, 100), group("USD", "leads-7d", 5000, 10)] }],
    ["c", { groups: [group("EUR", "leads-1d", 50, 5)] }],
  ]);
  const r = summarizePaidMedia(clients, totals);
  assert.equal(r.currency, "USD", "the group with most spending leads, even if it is of a single client");
  assert.equal(r.otherGroups, 2);
  const eur = summarizePaidMedia(clients.slice(0, 2), new Map([["a", totals.get("a")], ["b", { groups: [totals.get("b").groups[0]] }]]));
  assert.equal(eur.spend, 1600);
  assert.equal(eur.leads, 300);
  assert.equal(eur.cpl, 1600 / 300);
  assert.equal(eur.otherGroups, 0);
  assert.deepEqual(eur.top.map((row) => row.name), ["Grupo Ejemplo", "Hostal Demo"]);
  assert.equal(Math.round(eur.change.leads), 100);
  assert.equal(Math.round(eur.change.cpl), 0, "the CPL does not change if spending and leads double");
});

test("with no previous period in some client, there is no change to show", () => {
  const r = summarizePaidMedia(clients.slice(0, 2), new Map([
    ["a", { groups: [group("EUR", "x", 100, 10)] }],
    ["b", { groups: [group("EUR", "x", 100, 10, null)] }],
  ]));
  assert.equal(r.change.leads, null);
  assert.equal(r.change.spend, null);
  assert.equal(r.change.cpl, null);
});

test("with no leads, the CPL is unknown; with no groups, there is no summary", () => {
  const r = summarizePaidMedia(clients.slice(0, 1), new Map([["a", { groups: [group("EUR", "x", 80, 0, { spend: 40, leads: 0 })] }]]));
  assert.equal(r.cpl, null);
  assert.equal(money(r.cpl, "EUR"), "—");
  assert.equal(summarizePaidMedia(clients, new Map()), null);
});

test("Spanish format", () => {
  assert.equal(delta(13.66), "+13,7 %");
  assert.equal(delta(-4.6), "−4,6 %");
  assert.equal(delta(null), null);
  assert.match(money(62934, "EUR"), /^62\.934\s€$/);
  assert.match(money(4.73, "EUR"), /^4,73\s€$/);
});
