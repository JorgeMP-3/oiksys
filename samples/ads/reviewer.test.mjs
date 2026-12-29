// node --test samples/ads/reviewer.test.mjs
import assert from "node:assert/strict";
import test from "node:test";
import { AHEAD, bench, dayFrom, FAULTS, HOW_MANY, MIX, TODAY } from "./bench.mjs";
import { ask, faults, none, QUESTIONS } from "./opinion.mjs";
import { best, CHOICES, DOZEN, dozens, lost, measure, measured, nobody, panelRules, per1000, review, stops, usualRules } from "./reviewer.mjs";
import { add, dear, learn } from "./usual.mjs";

const adverts = bench(), rules = usualRules(adverts), SEEDS = ["a", "b", "c", "d"];
const near = (a, b, by = 1e-6) => assert.ok(Math.abs(a - b) <= by, `${a} is not ${b}`);
/** An advert by hand: €10 a day, €25 a contact at most. */
const one = (now, days = [], next = []) => ({ target: 2500, perDay: 1000, days, next, truth: { before: now, now, fault: null } });

test("the 200 are always the same, and what is seen agrees with their truth", () => {
  assert.equal(adverts.length, HOW_MANY); assert.deepEqual(bench(), adverts);
  assert.equal(new Set(adverts.map(({ id }) => id)).size, HOW_MANY);
  for (const { days, next, target, truth, text, body } of adverts) {
    assert.ok(text && body && target > 0 && days.length >= 8 && days.length <= 35); assert.equal(next.length, AHEAD);
    assert.equal(days.at(-1).date, dayFrom(-1)); assert.equal(next[0].date, TODAY);
    assert.ok(days.filter(day => day.spend === null).length <= 1);
    if (!truth.fault) assert.equal(truth.now, truth.before);
  }
});

test("40 have a fault: it began a few days ago, and from then on they are bad", () => {
  const faulty = adverts.filter(({ truth }) => truth.fault), count = {};
  for (const { truth: { fault, before, now }, target, body, caption, text } of faulty) {
    count[fault.kind] = (count[fault.kind] ?? 0) + 1;
    assert.ok(fault.since < TODAY && fault.since >= "2027-01-04", fault.since); assert.ok(now >= target * MIX.fault && now >= before * MIX.fault - 1);
    if (fault.kind === "cut") assert.match(body, /\p{L}$/u); if (fault.kind === "unreadable") assert.ok(caption);
    if (fault.kind === "ended") assert.ok(fault.last < fault.since, text);
  }
  assert.deepEqual(count, { ...FAULTS });
});

test("over many adverts, a contact costs what its truth says", () => {
  let due = 0, got = 0;
  for (const seed of SEEDS) for (const { next, truth } of bench(seed)) { due += next.reduce((n, day) => n + day.spend, 0) / truth.now; got += next.reduce((n, day) => n + day.results, 0); }
  near(got / due, 1, 0.03);
});

test("the euros, by hand", () => {
  // Bad: of each €10, half is wasted. Good: each €10 brings €20 of contacts, so stopping it loses €10 a day.
  near(lost(one(5000), "go", rules).cents, 15000); near(lost(one(5000), "stop", rules).cents, 0);
  near(lost(one(1250), "stop", rules).cents, 30000); near(lost(one(1250), "go", rules).cents, 0);
  near(lost(one(2500), "go", rules).cents, 0); near(lost(one(2500), "stop", rules).cents, 0);
  // Two adverts that spend €300 each in the 30 days, and €150 lost: €250 of each 1,000.
  near(per1000([{ advert: one(5000), lost: { cents: 15000 } }, { advert: one(1250), lost: { cents: 0 } }]), 250);
});

test("what is watched is looked at each week, and stops the first time that it goes badly", () => {
  const day = (index, results) => ({ date: dayFrom(index), spend: 1000, results }), next = Array.from({ length: AHEAD }, (_, i) => day(i, 0)), days = [day(-1, 0)];
  const seen = [], after = when => ({ decide: list => { seen.push(list.length); return { choice: list.length > when ? "stop" : "watch" }; } });
  assert.equal(stops(one(5000, days, next), "watch", after(8)), 14); assert.deepEqual(seen, [8, 15]);
  assert.equal(stops(one(5000, days, next), "watch", after(99)), AHEAD); assert.equal(stops(one(5000, days, next), "go", after(0)), AHEAD); assert.equal(stops(one(5000, days, next), "stop", after(99)), 0);
  near(lost(one(5000, days, next), "watch", after(8)).cents, 7000);
});

test("the arithmetic never sees the truth: with another one, it says the same", () => {
  const lies = adverts.map(advert => ({ ...advert, truth: { before: 1, now: 1, fault: null }, next: [] })), others = usualRules(lies);
  assert.deepEqual(others.usual, rules.usual);
  lies.forEach((advert, i) => { for (const with_ of [[others, rules], [panelRules, panelRules]]) assert.equal(review(advert, with_[0]).choice, review(adverts[i], with_[1]).choice); });
});

test("it learns how adverts usually do from their figures, and says how sure it is with reason", () => {
  let said = 0, true_ = 0, many = 0;
  for (const seed of SEEDS) {
    const all = bench(seed), usual = learn(all);
    near(usual.typical, MIX.typical, 0.2); near(usual.spread, MIX.spread, 0.15);
    // Of the ones of which it is 60 to 95 % sure, that many are bad. Before the fault, because the figures cannot know of it.
    for (const { days, target, truth } of all) { const sure = dear(days, target, usual); if (!truth.fault && sure > 0.6 && sure < 0.95) { said += sure; true_ += truth.now > target; many++; } }
  }
  assert.ok(many > 80); near(true_ / many, said / many, 0.1);
});

test("a day that was not read is not a zero", () => {
  const day = { date: "2027-01-01", spend: 1000, results: 1 };
  assert.deepEqual(add([day, { date: "2027-01-02", spend: null, results: null }], 2500), { spent: 1000, due: 0.4, got: 1 });
  near(dear([], 2500, { typical: 1, spread: 0.5 }), 0.5);
});

test("on other benches too, it loses less than the rules of the panel, and those less than doing nothing", () => {
  for (const seed of ["bench-1", ...SEEDS]) {
    const all = bench(seed), mine = usualRules(all), [usual, panel, nothing, watched] = [measure(all, mine), measure(all, panelRules), measure(all, nobody), measured(all, all.map(() => "watch"), mine)].map(per1000);
    assert.ok(usual < panel && panel < nothing, `${seed}: ${usual} ${panel} ${nothing}`); assert.ok(usual < watched, "watching all of them is not a trick");
    near(per1000(measured(all, all.map(best), mine)), 0);
  }
});

test("sixteen dozens: no advert twice, no text twice in one, and two or three with a fault", () => {
  const all = dozens(adverts); assert.equal(all.length, 16); assert.equal(new Set(all.flat().map(({ id }) => id)).size, 16 * DOZEN);
  for (const dozen of all) { assert.equal(dozen.length, DOZEN); assert.equal(new Set(dozen.map(({ text }) => text)).size, DOZEN); assert.ok([2, 3].includes(dozen.filter(({ truth }) => truth.fault).length)); }
});

test("a model gets what is seen and no more, and without one the figures decide", () => {
  const asked = ask(adverts[0]); assert.deepEqual(Object.keys(asked), ["today", "title", "text", "body", "button", "picture", "questions"].filter(name => name !== "body"));
  assert.doesNotMatch(JSON.stringify(asked), /truth|target|spend|results|Brizal|Lumbre|Timón/); assert.deepEqual(Object.keys(QUESTIONS).sort(), Object.keys(FAULTS).sort());
  assert.deepEqual(faults(none(asked)), []);
  for (const advert of adverts) { const { choice, warnings } = review(advert, rules); assert.equal(choice, rules.decide(advert.days, advert.target).choice); assert.deepEqual(warnings, []); }
});

test("an opinion can only add a warning: it neither stops nor saves", () => {
  const says = yes => () => ({ by: "test", answers: Object.fromEntries(Object.keys(QUESTIONS).map(name => [name, { yes, no: 1 - yes, cannot_tell: 0 }])) });
  const turns = { go: "watch", watch: "watch", stop: "stop" };
  for (const advert of adverts) { const alone = review(advert, rules).choice; assert.equal(review(advert, rules, says(1)).choice, turns[alone]); assert.equal(review(advert, rules, says(0)).choice, alone); }
  for (const broken of [null, {}, { answers: null }, { answers: { ended: { yes: "1", no: 0, cannot_tell: 0 } } }, { answers: { ended: { yes: 9, no: 0, cannot_tell: 0 } } }, { answers: { ended: { yes: 1, no: 1, cannot_tell: 0 } } }]) assert.deepEqual(faults(broken), []);
  assert.deepEqual(CHOICES, ["go", "watch", "stop"]);
});
