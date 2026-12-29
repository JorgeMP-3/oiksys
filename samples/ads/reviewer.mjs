// What is done with each advert, and what each decision costs in euros. No words and no page.
import { AHEAD } from "./bench.mjs";
import { ask, faults, none } from "./opinion.mjs";
import { add, CUTS, dear, learn } from "./usual.mjs";
import { judge } from "./verdict.mjs";

export const CHOICES = ["go", "watch", "stop"];
export const DOZEN = 12;
const WEEK = 7;

// ── The arithmetic. Each one gets the days until today and the target, and nothing else ─────────────────────────────
/** The rules of the panel, as they are. What they cannot say yet is watched. */
export const panelRules = { id: "panel", decide(days, target) {
  const said = judge(days, target);
  return { choice: ["no-results", "expensive"].includes(said.verdict) ? "stop" : said.verdict === "good" ? "go" : "watch" };
} };
/** The one that also knows how adverts usually do, which it learns from the figures of all these. */
export function usualRules(adverts) {
  const usual = learn(adverts);
  return { id: "usual", usual, decide(days, target) {
    const sure = dear(days, target, usual);
    return { choice: sure >= CUTS.stop ? "stop" : sure < CUTS.go ? "go" : "watch", sure };
  } };
}
export const nobody = { id: "nobody", decide: () => ({ choice: "go" }) };

/** The figures decide. An opinion can only add a warning: what was let go is watched. It never stops, and never saves one from stopping. */
export function review({ days, target, ...advert }, rules, model = none) {
  const said = rules.decide(days, target), warnings = rules === nobody ? [] : faults(model(ask(advert)));
  return { ...said, ...add(days, target), warnings, choice: warnings.length && said.choice === "go" ? "watch" : said.choice };
}

// ── The euros ───────────────────────────────────────────────────────────────
/** The day on which it stops, from 0, today, to 30, never. What is watched is looked at each week, with the figures of that week. */
export function stops({ days, next, target }, choice, rules) {
  if (choice === "stop") return 0;
  if (choice === "watch") for (let day = WEEK; day < AHEAD; day += WEEK) if (rules.decide([...days, ...next.slice(0, day)], target).choice === "stop") return day;
  return AHEAD;
}
/**
 * Cents that are lost in the next 30 days: `kept`, spent beyond what its contacts are worth, or `missed`, what a good one would
 * have brought beyond what it spends. It is worked out with what a contact really costs, so that chance is not in it twice.
 */
export function lost(advert, choice, rules) {
  const { target, perDay, truth } = advert, day = stops(advert, choice, rules), worth = target / truth.now;
  const kept = Math.max(0, 1 - worth) * perDay * day, missed = Math.max(0, worth - 1) * perDay * (AHEAD - day);
  return { day, kept, missed, cents: kept + missed };
}
/** Euros lost of each 1,000 that those adverts would spend in the 30 days. */
export const per1000 = some => some.reduce((n, one) => n + one.lost.cents, 0) / some.reduce((n, one) => n + one.advert.perDay * AHEAD, 0) * 1000;

/** What would have been best, knowing the truth. */
export const best = ({ target, truth }) => truth.now <= target ? "go" : "stop";
/** So near the target that one thing or the other changes little. */
export const nearly = ({ target, truth }) => Math.abs(target / truth.now - 1) < 0.15;

/** Everything of the 200 for some rules: what they say of each one and what it costs. */
export const measure = (adverts, rules, model) => adverts.map(advert => { const said = review(advert, rules, model); return { advert, said, choice: said.choice, lost: lost(advert, said.choice, rules) }; });
/** The same for what a person said. What they watch is looked at by the reviewer. */
export const measured = (adverts, choices, rules) => adverts.map((advert, i) => ({ advert, choice: choices[i], lost: lost(advert, choices[i], rules) }));

/**
 * The 200 in sixteen dozens, and eight left over. In each one there are two or three adverts with a fault, as in the 200, and no text is
 * twice. That is all that is arranged: how many go well is left to chance.
 */
export function dozens(adverts) {
  const faulty = adverts.filter(one => one.truth.fault), clean = adverts.filter(one => !one.truth.fault), list = [];
  const take = (from, dozen) => { const at = from.findIndex(one => dozen.every(other => other.text !== one.text)); dozen.push(...from.splice(at < 0 ? 0 : at, 1)); };
  for (let n = 0; faulty.length || n < 16; n++) {
    const dozen = [], bad = n % 2 ? 3 : 2;
    for (let i = 0; i < bad; i++) take(faulty, dozen);
    while (dozen.length < DOZEN) take(clean, dozen);
    // The faulty ones are not always the first: by the number of each one, which says nothing.
    list.push(dozen.sort((a, b) => Number(a.id.slice(1)) * 37 % 101 - Number(b.id.slice(1)) * 37 % 101));
  }
  return list;
}
