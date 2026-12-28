// node --test samples/ads/verdict.test.mjs
import assert from "node:assert/strict";
import test from "node:test";
import { campaigns, DAYS, sum, TARGET } from "./figures.mjs";
import { atMost, judge, rank, RULES } from "./verdict.mjs";
import { IDEAS, headline, why } from "./words.js";

const GOAL = 2000;
const date = index => new Date(Date.UTC(2026, 0, 1 + index)).toISOString().slice(0, 10);
/** Days from pairs of [spend, results]; `null` is a day that could not be read. */
const days = (...list) => list.map((day, i) => ({ date: date(i), spend: day ? day[0] : null, results: day ? day[1] : null }));
const even = (count, spend, results) => days(...Array.from({ length: count }, (_, i) => [Math.round(spend / count), Math.floor((i + 1) * results / count) - Math.floor(i * results / count)]));
const says = (list, target = GOAL) => judge(list, target).verdict;
const because = (list, target = GOAL) => { const { verdict, why: reason } = judge(list, target); assert.equal(verdict, "unknown"); return reason; };

test("the chance of so few results is the one of Poisson", () => {
  assert.ok(Math.abs(atMost(0, 3) - Math.exp(-3)) < 1e-12);
  assert.ok(Math.abs(atMost(2, 4) - 13 * Math.exp(-4)) < 1e-12);
  assert.equal(atMost(5, 0), 1); assert.equal(atMost(-1, 5), 0);
  assert.ok(atMost(1000, 1000) > 0.5 && atMost(1000, 1000) < 0.52, "a large mean does not vanish");
});

test("without results it warns when it has spent what three should cost, and not a cent before", () => {
  assert.equal(says(days([1200, 0], [1200, 0], [1200, 0], [1200, 0], [1200, 0])), "no-results");
  assert.equal(because(days([1200, 0], [1200, 0], [1200, 0], [1200, 0], [1199, 0])), "few-results");
});

test("with twenty results the price is judged as it is", () => {
  for (const [price, verdict] of [[2000, "good"], [2001, "pricey"], [3000, "pricey"], [3001, "expensive"]])
    assert.equal(says(days(...Array(20).fill([price, 1]))), verdict, String(price));
});

test("with fewer, only what chance does not explain is said", () => {
  assert.equal(because(even(20, 30000, 5)), "few-results");
  assert.equal(says(even(20, 30000, 4)), "expensive");
  assert.equal(says(even(20, 20000, 17)), "good");
  assert.equal(because(even(20, 20000, 10)), "few-results");
});

test("a week that chance does not explain is «worse», if it was better before", () => {
  const well = Array(21).fill([2000, 2]);
  const worse = judge(days(...well, ...Array(7).fill([2000, 0])), GOAL);
  assert.equal(worse.verdict, "worse"); assert.equal(worse.recent.spent, 14000); assert.equal(worse.atStake, 14000);
  assert.equal(says(days(...well, ...Array(7).fill([2000, 1]))), "good", "a normal week");
  assert.equal(says(days(...well, ...Array(7).fill([200, 0]))), "good", "too little spent that week");
  // It was always like this: it is dear, but it does not get worse.
  const always = Array.from({ length: 28 }, (_, i) => [2700, i % 7 < 5 ? 1 : 0]);
  assert.notEqual(says(days(...always), 2600), "worse");
});

test("what is not known is not a zero", () => {
  const list = [...Array(10).fill([2000, 1]), null, ...Array(14).fill([2000, 1])];
  const j = judge(days(...list), GOAL);
  assert.equal(j.verdict, "good"); assert.equal(j.spent, 48000); assert.equal(j.results, 24); assert.deepEqual(j.missing, [date(10)]);
  assert.equal(because(days(...Array(20).fill([2000, 0]), null, null, null)), "missing-days");
  assert.equal(because(days(null, null)), "no-spend");
  assert.equal(because([]), "no-spend");
  assert.equal(because(days([0, 0], [0, 0])), "no-spend");
  assert.equal(judge(days([500, 0]), GOAL).cost, null, "no results have no price");
});

test("without a target nothing is said, and the figures stay", () => {
  for (const none of [null, undefined, 0, -5, NaN, Infinity, "2000"]) {
    const j = judge(even(20, 60000, 20), none);
    assert.equal(j.why, "no-target"); assert.equal(j.cost, 3000); assert.equal(j.expected, null);
  }
});

test("a campaign that has just started is left alone", () => {
  assert.equal(because(days([600, 0], [600, 0], [600, 0])), "just-started");
  assert.equal(says(days([3000, 0], [3000, 0])), "no-results", "unless it spends a lot at once");
});

test("figures that cannot be are refused", () => {
  const bad = [{ spend: 1.5, results: 0 }, { spend: -1, results: 0 }, { spend: null, results: 0 }, { spend: 5, results: null }, { spend: 5 }, { spend: "5", results: 0 }];
  for (const figures of bad) assert.throws(() => judge([{ date: date(0), ...figures }], GOAL), TypeError);
  assert.throws(() => judge([...days([1, 0]), ...days([1, 0])], GOAL), /repeated/);
  assert.throws(() => judge([{ date: "ayer", spend: 1, results: 0 }], GOAL), /not a day/);
});

test("paying more for a result never makes a campaign look worse", () => {
  const order = ["good", "unknown", "watch", "look"], judged = ["a", "b", "c", "d", "e", "f"].flatMap(seed => campaigns(seed));
  for (const { days: list, name } of judged) {
    let last = "look";
    for (let target = 300; target <= 12000; target += 100) {
      const { group } = judge(list, target);
      if (last === "good") assert.equal(group, "good", `${name} at ${target}`);
      if (group === "look") assert.notEqual(last, "watch", `${name} at ${target}`);
      last = group; assert.ok(order.includes(group));
    }
  }
});

test("the worst first: by group, and then by the money it is about", () => {
  const one = (group, atStake, spent) => ({ group, atStake, spent });
  assert.deepEqual(rank([one("good", -9, 5), one("look", 10, 1), one("unknown", 99, 7), one("look", 30, 1), one("watch", 50, 1), one("good", 0, 8)]).map(j => j.group + j.atStake),
    ["look30", "look10", "watch50", "unknown99", "good0", "good-9"]);
});

test("an advert on target is seldom called bad, and one that costs double is found once it has spent enough", () => {
  let state = 7;
  const roll = () => (state = Math.imul(state, 48271) % 2147483647) < 0 ? (state += 2147483647) / 2147483647 : state / 2147483647;
  const share = (price, spentInTargets) => {
    let bad = 0;
    for (let n = 0; n < 1500; n++) {
      const list = Array.from({ length: 30 }, () => {
        const spend = GOAL * spentInTargets / 30, limit = Math.exp(-spend / price);
        let results = 0; for (let p = roll(); p > limit; p *= roll()) results++;
        return [Math.round(spend), results];
      });
      if (["expensive", "no-results"].includes(says(days(...list)))) bad++;
    }
    return bad / 1500;
  };
  assert.ok(share(GOAL, 40) < 0.03); assert.ok(share(GOAL * 2, 80) > 0.9); assert.ok(share(GOAL * 2, 20) < 0.5, "with little money it is honest: not known yet");
});

test("the invented company shows one of each, and its figures add up", () => {
  const all = campaigns(), judged = all.map(one => ({ ...one, ...judge(one.days, TARGET) }));
  assert.deepEqual(campaigns(), all, "always the same");
  assert.deepEqual(rank(judged).map(one => one.verdict), ["no-results", "expensive", "worse", "pricey", "unknown", "good", "good", "good", "good"]);
  assert.equal(judged.filter(one => one.missing.length).length, 1);
  for (const one of all) {
    assert.deepEqual(sum(one.adverts.map(advert => advert.days)), one.days);
    assert.ok(one.days.length <= DAYS && IDEAS[one.id], one.id);
    assert.equal(judge(one.days, TARGET).spent, one.adverts.reduce((n, advert) => n + judge(advert.days, TARGET).spent, 0));
  }
});

test("there is a sentence for every verdict at every price, without a hole", () => {
  for (const one of campaigns()) for (let target = 500; target <= 8000; target += 100) {
    const j = judge(one.days, target), text = why(j, target);
    assert.match(text, /\.$/); assert.doesNotMatch(text, /undefined|null|NaN|Infinity/, text);
  }
  assert.equal(headline([])[0], "Ninguna campaña va mal");
  assert.equal(RULES.minResults, 20);
});
