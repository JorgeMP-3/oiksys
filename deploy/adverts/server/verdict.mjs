// Says how a campaign is doing, from its figures alone. No network, no database, no words for the screen, no AI.
//
// The one figure a person has to give is the target: what one result may cost at most. A result is whatever the company
// wants from an advert: somebody who writes, calls or buys.
//
// The idea behind every rule. What was spent should have brought «spent / target» results. Results arrive one by one and by
// chance, as calls do, so fewer than expected is only bad news when chance does not explain it (Poisson, under 5%).
//
// What is not known is never a zero: a day that could not be read has `null` in both figures, and is counted apart.
// Money is whole cents of one currency. Whoever calls keeps currencies apart: they are never added.
//
// It comes from the rules `ad-verdict.v3` of the earlier product. What changed is said beside each rule.

export const RULES = Object.freeze({
  minResults: 20,       // from here on, the price of a result is judged as it is
  noResultsAfter: 3,    // without results: spending what this many should cost
  expensiveOver: 1.5,   // times the target
  chance: 0.05,         // what chance alone would do less often than this is taken as real
  recentDays: 7,        // «getting worse» looks at the last days
  graceDays: 3,         // a campaign that has just started is left alone while it has spent little
  missingShare: 0.1,    // with more days than this that could not be read, nothing is said
});

/** The verdicts, and what each one asks of a person. */
export const VERDICTS = Object.freeze({
  "no-results": "look", expensive: "look", worse: "look",
  pricey: "watch",
  unknown: "unknown",
  good: "good",
});
const GROUPS = ["look", "watch", "unknown", "good"];

/** P(X <= k) for a Poisson of that mean. In logarithms, so that a large mean does not vanish. */
export function atMost(k, mean) {
  if (k < 0) return 0;
  if (mean <= 0) return 1;
  let log = -mean, sum = Math.exp(log);
  for (let i = 1; i <= k; i++) { log += Math.log(mean / i); sum += Math.exp(log); }
  return Math.min(1, sum);
}

const whole = value => Number.isSafeInteger(value) && value >= 0;

function read(days) {
  let last = "";
  for (const { date, spend, results } of days) {
    if (!/^\d{4}-\d\d-\d\d$/.test(date) || Number.isNaN(Date.parse(date))) throw new TypeError(`not a day: ${date}`);
    if (date <= last) throw new TypeError(`days repeated or out of order: ${date}`);
    if (!(spend === null && results === null) && !(whole(spend) && whole(results))) throw new TypeError(`figures of ${date}`);
    last = date;
  }
}

function add(days, target) {
  const known = days.filter(day => day.spend !== null);
  if (days.length && !known.length) return { spent: null, results: null, cost: null, expected: null, over: null };
  const spent = known.reduce((sum, day) => sum + day.spend, 0);
  const results = known.reduce((sum, day) => sum + day.results, 0);
  return {
    spent, results,
    cost: results ? spent / results : null,
    expected: target === null ? null : spent / target,
    over: target === null ? null : spent - results * target,
  };
}

const dayBefore = (date, days) => new Date(Date.parse(date) - days * 864e5).toISOString().slice(0, 10);

/**
 * @param {{date: string, spend: number|null, results: number|null}[]} days in order. A day in which the campaign did not
 *   exist is left out. One that could not be read has `null` twice.
 * @param {number|null} target cents that one result may cost at most
 * @returns {{verdict: string, group: string, why: string|null, spent: number|null, results: number|null, cost: number|null,
 *   expected: number|null, over: number|null, missing: string[], recent: object, before: object, atStake: number|null}}
 *   `why` says which rule left it in «unknown». `over` is what was spent beyond what its results are worth. `atStake`
 *   is the part of it that the verdict speaks of, and orders the list.
 */
export function judge(days, target, rules = RULES) {
  read(days);
  const goal = typeof target === "number" && Number.isFinite(target) && target > 0 ? target : null;
  const total = add(days, goal);
  const missing = days.filter(day => day.spend === null).map(day => day.date);
  const from = days.length ? dayBefore(days.at(-1).date, rules.recentDays - 1) : "";
  const recent = add(days.filter(day => day.date >= from), goal);
  const before = add(days.filter(day => day.date < from), goal);
  const say = (verdict, why = null, atStake = total.over) =>
    ({ verdict, group: VERDICTS[verdict], why, ...total, missing, recent, before, atStake });

  // The earlier rules compared with the average of the company when nobody gave a target. Then a company where all goes
  // badly saw nothing wrong. Here, without a target nothing is said.
  if (goal === null) return say("unknown", "no-target");
  if (total.spent === null) return say("unknown", "missing-days");
  if (!total.spent) return say("unknown", "no-spend");
  if (missing.length > days.length * rules.missingShare) return say("unknown", "missing-days");
  const active = days.filter(day => day.spend).length;
  if (active <= rules.graceDays && total.spent < goal) return say("unknown", "just-started");

  if (!total.results) return total.spent >= goal * rules.noResultsAfter ? say("no-results") : say("unknown", "few-results");

  let verdict;
  if (total.results < rules.minResults) {
    if (atMost(total.results, total.spent / (goal * rules.expensiveOver)) < rules.chance) verdict = "expensive";
    else verdict = 1 - atMost(total.results - 1, total.expected) < rules.chance ? "good" : "unknown";
  } else if (total.cost <= goal) verdict = "good";
  else verdict = total.cost <= goal * rules.expensiveOver ? "pricey" : "expensive";
  if (verdict === "expensive") return say(verdict);

  // The earlier rule only looked at the last week. A campaign that was always like this is not getting worse: it also has
  // to cost more than before.
  const dearer = recent.spent !== null && before.results > 0 && (recent.cost === null || recent.cost > before.cost);
  if (dearer && atMost(recent.results, recent.expected) < rules.chance) return say("worse", null, recent.over);
  return say(verdict, verdict === "unknown" ? "few-results" : null);
}

/** The worst first: by what it asks of a person and, within that, by the money it is about. */
export function rank(judged) {
  const weight = ({ group, atStake, spent }) => group === "look" || group === "watch" ? atStake : spent;
  return [...judged].sort((a, b) => GROUPS.indexOf(a.group) - GROUPS.indexOf(b.group) || weight(b) - weight(a));
}
