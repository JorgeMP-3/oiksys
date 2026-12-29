import { test } from "node:test";
import assert from "node:assert/strict";
import { agency } from "./agency.mjs";
import { add, chosenCampaigns, look, NETWORKS, PERIODS, read, START, warning } from "./panel.mjs";

const data = read(agency());
const choices = ["", "brizal", "lumbre", "timon"].flatMap(client => ["", ...NETWORKS].flatMap(where => PERIODS.flatMap(days =>
  ["", "running", "stopped"].map(state => ({ ...START, client, where, days, state })))));

test("whatever is chosen, the total is the sum of the cards, and the one of the days", () => {
  for (const choice of choices) {
    const { adverts, now, byDay } = look(data, choice), name = JSON.stringify(choice);
    assert.equal(now.spent, adverts.reduce((n, one) => n + one.spent, 0), name);
    assert.equal(now.results, adverts.reduce((n, one) => n + one.results, 0), name);
    assert.equal(now.spent, byDay.reduce((n, day) => n + day.Meta.spent + day.Google.spent, 0), name);
    assert.equal(now.results, byDay.reduce((n, day) => n + day.Meta.results + day.Google.results, 0), name);
    assert.equal(byDay.length, choice.days);
  }
});

test("no advert is lost: the ones that did not spend are counted", () => {
  for (const choice of choices) {
    const { adverts, silent } = look(data, choice);
    const all = data.adverts.filter(one => (!choice.client || one.client.id === choice.client) && (!choice.where || one.where === choice.where) && (!choice.state || one.stopped === (choice.state === "stopped")));
    assert.equal(adverts.length + silent, all.length);
  }
  assert.equal(new Set(data.adverts.map(one => one.id)).size, data.adverts.length, "no identifier twice");
  assert.ok(data.adverts.length > 40);
});

test("one client never shows a figure of another", () => {
  for (const client of ["brizal", "lumbre", "timon"]) {
    const seen = look(data, { ...START, client });
    assert.ok(seen.adverts.length && seen.adverts.every(one => one.client.id === client));
  }
  const whole = look(data, START).now.spent, parts = ["brizal", "lumbre", "timon"].map(client => look(data, { ...START, client }).now.spent);
  assert.equal(whole, parts.reduce((a, b) => a + b, 0));
});

test("what is said of an advert does not change with the period", () => {
  const said = days => Object.fromEntries(look(data, { ...START, days }).adverts.map(one => [one.id, JSON.stringify(warning(one))]));
  const week = said(7), all = said(35);
  for (const id of Object.keys(week)) assert.equal(week[id], all[id]);
  assert.ok(Object.values(all).some(one => one.includes("campaign")) && Object.values(all).includes("null"));
  assert.ok(data.adverts.filter(one => one.stopped).every(one => warning(one) === null), "nothing of what has stopped");
});

test("the orders: without contacts it is the dearest, and never the cheapest", () => {
  const dearest = look(data, { ...START, days: 35, order: "dearest" }).adverts, cheapest = look(data, { ...START, days: 35, order: "cheapest" }).adverts;
  const none = dearest.filter(one => one.cost === null).length;
  assert.ok(none > 0 && dearest.slice(0, none).every(one => one.cost === null) && cheapest.slice(-none).every(one => one.cost === null));
  const costs = cheapest.slice(0, -none).map(one => one.cost);
  assert.deepEqual(costs, [...costs].sort((a, b) => a - b));
});

test("there is a before only when there are days for it, and a day not read is not a zero", () => {
  assert.equal(look(data, { ...START, days: 35 }).before, null);
  assert.ok(look(data, { ...START, days: 14 }).before.spent > 0);
  assert.deepEqual(add([{ date: "2026-12-01", spend: null, results: null }, { date: "2026-12-02", spend: 500, results: 0 }]), { spent: 500, results: 0, cost: null, missing: 1, unread: false });
  assert.equal(add([{ date: "2026-12-01", spend: null, results: null }]).unread, true, "nothing could be read: it is not zero");
  assert.ok(look(data, { ...START, days: 35 }).now.missing > 0);
});

test("the campaigns: the worst first, and what has stopped apart", () => {
  const { running, stopped } = chosenCampaigns(data, START);
  assert.equal(running[0].group, "look");
  assert.ok(stopped.length === 3 && !running.some(one => one.stopped));
});

test("a campaign that was put right last week does not send anybody to look at it", () => {
  const day = (n, results) => ({ date: new Date(Date.UTC(2026, 10, 1 + n)).toISOString().slice(0, 10), spend: 5000, results });
  const days = Array.from({ length: 35 }, (_, n) => day(n, n < 28 ? 0 : 6));
  const advert = { id: "x", where: "Meta", days: days.slice(-3) }, one = list => read([{ id: "c", target: 2500, campaigns: [{ id: "k", where: "Meta", stopped: false, days: list, adverts: [advert] }] }]);
  assert.equal(one(days).campaigns[0].group, "look"); assert.equal(one(days).campaigns[0].mended, true); assert.equal(warning(one(days).adverts[0]), null);
  const bad = days.map(d => ({ ...d, results: 0 }));
  assert.equal(warning(one(bad).adverts[0]).group, "look");
});
