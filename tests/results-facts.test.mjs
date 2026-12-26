// What Resultados understands of the answers: the dates, whether it goes better or worse, and what is not known.
import test from "node:test";
import assert from "node:assert/strict";
import { adsOf, advertsOf, FIGURES, reportOf } from "../deploy/example/results-data.mjs";
import R from "../public/_frame/v1/es-results.js";
import { adsVerdictOf, beforeOf, causesOf, datesOf, partedOf, periodOf, placeOf, queryOf, segmentsOf, todayIs, totalOf, verdictOf, whyOf } from "../public/_frame/v1/results-facts.js";

const today = todayIs(), dates = datesOf("last_30_days", today), before = beforeOf(dates), LABELS = { noBrand: "Sin marca", noVehicle: "Sin clasificar", noModel: "Sin producto", meta: "Meta" };
const report = (index) => segmentsOf(reportOf(index, "x", new URLSearchParams({ from: dates.from, to: dates.to, compare_from: before.from, compare_to: before.to, granularity: "day" })).report, null);
const points = (values) => values.map((total, i) => ({ date: `2026-01-${String(i + 1).padStart(2, "0")}`, metrics: { total } }));

test("a sent address opens the same dates on any other day, and gives back what it says", () => {
  const place = placeOf(`?cliente=todos&periodo=last_30_days`, "2026-05-10"), query = queryOf({ ...place, client: "todos" });
  assert.deepEqual(place.dates, { from: "2026-04-10", to: "2026-05-09" });
  assert.equal(query, "?cliente=todos&desde=2026-04-10&hasta=2026-05-09");
  assert.deepEqual(placeOf(query, "2026-07-01").dates, place.dates);
  assert.equal(periodOf(placeOf(query, "2026-07-01"), "2026-07-01"), "other");
  assert.equal(placeOf("?desde=2026-05-10&hasta=2026-05-01", "2026-07-01").dates, null);
});

test("each invented client tells its own story, also when they are read one after the other", () => {
  const [better, worse, missing] = [0, 1, 2].map(report);
  assert.deepEqual([better, worse, missing].map((segments) => verdictOf(segments).kind), ["good", "bad", "incomplete"]);
  assert.notDeepEqual(totalOf(better[0]), totalOf(worse[0]));
  assert.equal(whyOf(worse[0], LABELS).name, "Nortelia, Sol");
  assert.ok(partedOf(worse[0].series), "the day it began is known");
  assert.equal(partedOf(missing[0].series), null);
});

test("the rows of the change add up to it, and Meta, counted in its channel, goes last and is marked", () => {
  for (const segment of report(1)) {
    const { current, previous } = totalOf(segment), channels = causesOf(segment, "channels", LABELS), sum = (rows) => rows.reduce((n, row) => n + row.diff, 0);
    assert.equal(sum(causesOf(segment, "brands", LABELS)), current - previous);
    assert.equal(sum(channels.filter((row) => !row.inside)), current - previous);
    assert.deepEqual(channels.map((row) => row.inside), [false, false, true]);
  }
});

test("the same leads are not better nor worse: what moved is said, and no more than that", () => {
  const segment = (unit, current, previous) => ({ unit, status: "complete", table: { total: { total: { current, previous } }, rows: [] } });
  const said = (...segments) => { const { kind, parts } = verdictOf(segments); return [R.goes[kind] ?? null, R.says[kind](parts)]; };
  assert.deepEqual(said(segment("lead", 104, 104), segment("opportunity", 20, 16)), [null, "Los mismos leads, 4 oportunidades más"]);
  assert.deepEqual(said(segment("lead", 104, 104), segment("opportunity", 15, 16)), [null, "Los mismos leads, 1 oportunidad menos"]);
  assert.deepEqual(said(segment("lead", 110, 104), segment("opportunity", 16, 16)), ["Va mejor", "6 leads más"]);
  assert.deepEqual(said(segment("lead", 104, 104), segment("opportunity", 16, 16)), [null, "Va igual que antes"]);
});

test("what is not known is never a zero nor a verdict", () => {
  const segment = (current, previous, now, then) => ({ unit: "lead", status: "partial", table: { total: { total: { current, previous } }, rows: [] }, series: { current: points(now), previous: points(then) } });
  assert.equal(verdictOf([segment(5, 9, [5, null], [4, 5])]).kind, "incomplete", "fewer may be only what is missing");
  assert.equal(verdictOf([segment(12, 9, [12, null], [4, 5])]).kind, "good", "more is still more");
  assert.equal(verdictOf([segment(5, null, [5], [null])]).kind, "unknown");
  assert.equal(adsVerdictOf({ leads: { current: 12, previous: 10 }, cpl: { current: 9, previous: 6 } }).kind, "dearer");
});

test("the adverts of a client add up to its spend and its leads, to the cent and in any dates", () => {
  const day = (ago) => new Date(Date.now() - ago * 86400_000).toISOString().slice(0, 10);
  for (const [first, last] of [[7, 1], [24, 1], [30, 1], [60, 31], [90, 1]]) for (const index of [0, 1, 2]) {
    const from = day(first), to = day(last), all = adsOf(index, FIGURES[index], from, to), own = advertsOf(index, from, to), dates = `client ${index}, from ${first} to ${last} days ago`;
    assert.equal(own.reduce((sum, one) => sum + Math.round(one.spend * 100), 0), Math.round(all.spend * 100), dates);
    const known = own.reduce((sum, one) => sum + (one.leads ?? 0), 0);
    if (own.some((one) => one.leads === null)) assert.ok(known < all.leads, dates);
    else assert.equal(known, all.leads, dates);
  }
});
