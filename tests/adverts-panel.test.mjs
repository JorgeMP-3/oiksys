import { test } from "node:test";
import assert from "node:assert/strict";
import { advertiser, source } from "../deploy/adverts/server/source.mjs";
import { judge, VERDICTS } from "../deploy/adverts/server/verdict.mjs";
import { add, chosenCampaigns, look, NETWORKS, PERIODS, read, START, warning } from "../deploy/adverts/server/panel.mjs";

const clients = ["cl_a", "cl_b", "cl_c"];
const data = read(source(() => "2026-12-29", { sampleAgency: true })(clients));
const choices = ["", ...clients].flatMap(client => ["", ...NETWORKS].flatMap(where => PERIODS.flatMap(days =>
  ["", "running", "stopped"].map(state => ({ ...START, client, where, days, state })))));

test("an installation without the agency has no sample adverts or pictures even with the same client IDs", () => {
  const ordinary = source()(clients);
  assert.deepEqual(read(ordinary).adverts, []);
  for (const card of data.adverts.filter(one => one.picture)) assert.equal(ordinary.picture(card.id), undefined);
});

test("whatever is chosen, the total is the sum of the cards, and the one of the days", () => {
  for (const choice of choices) {
    const { adverts, now, byDay } = look(data, choice), name = JSON.stringify(choice);
    assert.equal(now.spent, adverts.reduce((n, one) => n + one.spent, 0), name);
    assert.equal(now.results, adverts.reduce((n, one) => n + one.results, 0), name);
    assert.equal(now.spent, byDay.reduce((n, day) => n + (day.Meta?.spent ?? 0) + (day.Google?.spent ?? 0), 0), name);
    assert.equal(now.results, byDay.reduce((n, day) => n + (day.Meta?.results ?? 0) + (day.Google?.results ?? 0), 0), name);
    assert.equal(now.missing, byDay.reduce((n, day) => n + day.missing, 0), name);
    assert.equal(now.missing, adverts.reduce((n, ad) => n + ad.missing, 0), name);
    assert.equal(byDay.length, choice.days);
  }
});

test("no advert is lost: the ones that did not spend are counted", () => {
  for (const choice of choices) {
    const { adverts, silent } = look(data, choice);
    const all = data.adverts.filter(one => (!choice.client || one.client === choice.client) && (!choice.where || one.where === choice.where) && (!choice.state || one.stopped === (choice.state === "stopped")));
    assert.equal(adverts.length + silent, all.length);
  }
  assert.equal(new Set(data.adverts.map(one => one.id)).size, data.adverts.length, "no identifier twice");
  assert.equal(data.adverts.length, 32);
  assert.ok(!data.adverts.some(ad => advertiser(ad.client).id === "lumbre" && ad.where === "Meta"));
});

test("one client never shows a figure of another", () => {
  for (const client of clients) {
    const seen = look(data, { ...START, client });
    assert.ok(seen.adverts.length && seen.adverts.every(one => one.client === client));
  }
  const whole = look(data, START).now.spent, parts = clients.map(client => look(data, { ...START, client }).now.spent);
  assert.equal(whole, parts.reduce((a, b) => a + b, 0));
});

test("what is said of an advert does not change with the period", () => {
  const said = days => Object.fromEntries(look(data, { ...START, days }).adverts.map(one => [one.id, JSON.stringify(one.warning)]));
  const week = said(7), all = said(90);
  for (const id of Object.keys(week)) assert.equal(week[id], all[id]);
  assert.ok(Object.values(all).some(one => one.includes("campaign")) && Object.values(all).includes("null"));
  assert.ok(data.adverts.filter(one => one.stopped).every(one => warning(one) === null), "nothing of what has stopped");
});

test("the orders: without contacts it is the dearest, and never the cheapest", () => {
  const dearest = look(data, { ...START, days: 90, order: "dearest" }).adverts.filter(one => one.spent !== null), cheapest = look(data, { ...START, days: 90, order: "cheapest" }).adverts.filter(one => one.spent !== null);
  const none = dearest.filter(one => one.cost === null).length;
  assert.ok(none > 0 && dearest.slice(0, none).every(one => one.cost === null) && cheapest.slice(-none).every(one => one.cost === null));
  const costs = cheapest.slice(0, -none).map(one => one.cost);
  assert.deepEqual(costs, [...costs].sort((a, b) => a - b));
});

test("there is a before only when there are days for it, and a day not read is not a zero", () => {
  assert.equal(look(data, { ...START, days: 90 }).before, null);
  assert.ok(look(data, { ...START, days: 30 }).before.spent > 0);
  assert.deepEqual(add([{ date: "2026-12-01", spend: null, results: null }, { date: "2026-12-02", spend: 500, results: 0 }]), { spent: 500, results: 0, cost: null, missing: 1 });
  assert.deepEqual(add([{ date: "2026-12-01", spend: null, results: null }]), { spent: null, results: null, cost: null, missing: 1 });
  assert.ok(look(data, { ...START, days: 90 }).now.missing > 0);
});

test("the campaigns: the worst first, and what has stopped apart", () => {
  const { running, stopped } = chosenCampaigns(data, START);
  assert.equal(running[0].group, "look");
  assert.ok(stopped.length === 1 && !running.some(one => one.stopped));
});

test("a campaign that was put right last week does not send anybody to look at it", () => {
  const day = (n, results) => ({ date: new Date(Date.UTC(2026, 10, 1 + n)).toISOString().slice(0, 10), spend: 5000, results });
  const days = Array.from({ length: 35 }, (_, n) => day(n, n < 28 ? 0 : 6));
  const one = list => read({ dates: days.map(day => day.date), clients: [{ id: "c", target: 2500,
    campaigns: [{ id: "k", where: "Meta", ends: null, days: list, adverts: [{ id: "x", ends: null, days: list }] }] }] });
  assert.equal(one(days).campaigns[0].group, "look");
  assert.equal(one(days).campaigns[0].mended, true);
  assert.equal(warning(one(days).adverts[0]), null);
  const bad = days.map(d => ({ ...d, results: 0 }));
  assert.equal(warning(one(bad).adverts[0]).group, "look");
});

test("the built-in examples still cover each verdict on every weekday", () => {
  let today;
  const figures = source(() => today, { sampleAgency: true });
  for (let n = 0; n < 7; n++) {
    today = new Date(Date.UTC(2027, 0, 1 + n)).toISOString().slice(0, 10);
    const panel = read(figures(clients)), { running, stopped } = chosenCampaigns(panel, START);
    assert.equal(panel.dates.at(-1), new Date(Date.UTC(2027, 0, n)).toISOString().slice(0, 10));
    assert.deepEqual(new Set(running.map(c => c.verdict)), new Set(Object.keys(VERDICTS)), today);
    assert.ok(running.some(c => c.mended), today);
    for (const campaign of [...running, ...stopped]) {
      assert.ok(campaign.days.length <= 35 && campaign.days.every(day => day.date >= panel.dates.at(-35)));
      assert.equal(campaign.spent, judge(campaign.days, campaign.target).spent);
    }
    const all = look(panel, START).adverts;
    assert.deepEqual(new Set(all.map(one => one.format)), new Set(["image", "video", "carousel", "group", "search"]));
    assert.ok(all.some(one => one.missing === 1 && one.spent > 0));
    assert.ok(all.some(one => one.missing > 0 && one.spent === null && one.cost === null && one.results === null));
  }
});
