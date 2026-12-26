// What Resultados understands of the answers: the dates, whether it goes better or worse, and what is not known.
import test from "node:test";
import assert from "node:assert/strict";
import { adsOf, advertsOf, FIGURES, reportOf } from "../deploy/example/results-data.mjs";
import * as facts from "../public/_frame/v1/results-facts.js";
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

test("a unit of the CRM that could not be read is named, and is not taken for one that does not exist", () => {
  const read = { unit: "lead", table: { total: { total: { current: 3, previous: 2 } } } }, unread = { unit: "opportunity", status: "unavailable" };
  assert.deepEqual(facts.unreadOf({ totals: [read, unread], sources: [] }, null), ["opportunity"]);
  assert.deepEqual(facts.unreadOf({ totals: [read], sources: [] }, null), []);
  assert.deepEqual(facts.unreadOf(null, null), []);
  assert.match(R.missing.unread(["opportunity"]), /oportunidades/);
});

test("the page waits only for what is being read: without one of the two parts it says what the other has", () => {
  const group = { leads: { current: 4, previous: 2 }, cpl: { current: 1, previous: 1 } }, loading = { kind: "loading", groups: [] };
  const says = (answer, ads) => { const { said, waiting } = facts.saidOf({ answer, segments: [], ads }); return [said?.kind ?? null, waiting]; };
  assert.deepEqual(says({ kind: "ready", report: null }, { kind: "absent", groups: [] }), [null, false], "only the report, and there is none");
  assert.deepEqual(says(null, { kind: "empty", groups: [] }), [null, false], "only the ads, and there are none");
  assert.deepEqual(says(null, loading), [null, true]);
  assert.deepEqual(says({ kind: "loading" }, { kind: "ready", groups: [group] }), [null, true]);
  assert.deepEqual(says({ kind: "down" }, { kind: "ready", groups: [group] }), ["good", false]);
});

test("with ads in two currencies it is said of the one that can be compared, and which one it is", () => {
  const euros = { currency: "EUR", leads: { current: 4, previous: 2 }, cpl: { current: 1, previous: 1 } }, dollars = { currency: "USD", leads: { current: 9, previous: null }, cpl: { current: 2, previous: null } };
  const says = (groups, segments = []) => { const { said, part } = facts.saidOf({ answer: null, segments, ads: { kind: "ready", groups } }); return [said.kind, part]; };
  assert.deepEqual(says([dollars, euros]), ["good", "EUR"], "the first one has nothing before");
  assert.deepEqual(says([dollars, { ...dollars, currency: "GBP" }]), ["unknown", "USD"]);
  assert.deepEqual(says([euros, { ...euros, leads: { current: 1, previous: 3 } }]), ["good", ""], "the same currency, counted in two ways");
  assert.deepEqual(says([euros]), ["good", null], "it is of everything there is");
  assert.match(R.byPart("EUR"), /en EUR\. Los de otra moneda/);
  assert.doesNotMatch(R.byPart(""), /en /);
  assert.match(R.apart("Uno y Dos", 2), /^Uno y Dos tienen también cifras en otra moneda/);
  assert.match(R.apart("Uno, Dos, Tres y Cuatro", 4), /^4 clientes tienen/);
});

test("whoever has one client still sees what comes for a project that is not in their list", () => {
  const [one, two] = [{ project: "p", identifier: "UNO", name: "Uno" }, { project: "q", identifier: "DOS", name: "Dos" }], own = { item: { project: { id: "p" } } }, other = { item: { project: { id: "z", name: "Otra" } } };
  assert.deepEqual(facts.rowsFor([own, other], one, [one]), [own, other]);
  assert.deepEqual(facts.rowsFor([own, other], one, [one, two]), [own], "with more than one, it is in «Todos los clientes»");
  assert.deepEqual(facts.rowsFor([own, other], null, [one, two]), [own, other]);
  assert.deepEqual(facts.othersOf([own.item, other.item, other.item], [one, two]).map(({ id, name }) => [id, name]), [[null, "Otra"]]);
});

test("impressions and CTR are said when the answer brings them, and only then", () => {
  const client = { project: "p" }, row = { project: { id: "p" }, currency: "EUR", source: "meta", spend: "10", leads: 2, cpl: "5" };
  const [full] = facts.adsOf(client, [{ ...row, impressions: 1200, ctr: "1.5" }], [row]), [bare] = facts.adsOf(client, [{ ...row, impressions: null }], [row]);
  assert.deepEqual([full.impressions, full.ctr], [{ current: 1200, previous: null }, { current: 1.5, previous: null }]);
  assert.deepEqual([bare.impressions, bare.ctr], [undefined, undefined]);
});
