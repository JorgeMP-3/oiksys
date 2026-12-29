// The arithmetic that also knows how adverts usually do. No network, no words, no AI, and it never sees the truth.
//
// verdict.mjs, the rules of the panel, looks at one advert alone. With few figures it can say nothing. This one first learns
// from the figures of all the adverts of a company what they usually cost, in times the target, and how much they differ. Each
// advert begins from there, and its own figures move it (Bayes, with the costs spread as a lognormal and the contacts as Poisson).

export const CUTS = Object.freeze({ stop: 0.8, go: 0.4 });   // how sure it has to be that a contact costs over the target
const STEPS = Array.from({ length: 71 }, (_, i) => -3 + i * 0.1);  // the logarithm of the cost, in times the target
const ON = 30;                                                       // the step where it costs just the target

const known = days => days.filter(day => day.spend !== null);
/** What an advert spent, in contacts that it should have brought, and the ones that it did. */
export function add(days, target) {
  const read = known(days), spent = read.reduce((n, day) => n + day.spend, 0);
  return { spent, due: spent / target, got: read.reduce((n, day) => n + day.results, 0) };
}
/** How well each cost explains those figures, from 0 to 1, where 1 is the one that does it best. */
function fits({ due, got }) {
  const logs = STEPS.map(x => -got * x - due * Math.exp(-x)), top = Math.max(...logs);
  return logs.map(log => Math.exp(log - top));
}
const total = list => list.reduce((n, one) => n + one, 0);
/** How usual each cost is, before looking at an advert. */
function begin({ typical, spread }) {
  const weights = STEPS.map(x => Math.exp(-(((x - Math.log(typical)) / spread) ** 2) / 2)), all = total(weights);
  return weights.map(one => one / all);
}

/** What adverts usually cost, in times the target, and how much they differ: what explains best the figures of all of them. */
export function learn(adverts) {
  const all = adverts.map(({ days, target }) => fits(add(days, target)));
  let best = null;
  for (let typical = 0.5; typical <= 2.5; typical += 0.05) for (let spread = 0.15; spread <= 1.2; spread += 0.05) {
    const usual = begin({ typical, spread });
    let said = 0;
    for (const fit of all) { let sum = 0; for (let i = 0; i < fit.length; i++) sum += fit[i] * usual[i]; said += Math.log(sum); }
    if (!best || said > best.said) best = { typical, spread, said };
  }
  return { typical: best.typical, spread: best.spread };
}

/** From 0 to 1, how likely it is that a contact of this advert costs more than the target. */
export function dear(days, target, usual) {
  const before = begin(usual), after = fits(add(days, target)).map((fit, i) => fit * before[i]);
  // The step that is the target itself goes half to each side.
  return total(after.map((one, i) => i > ON ? one : i === ON ? one / 2 : 0)) / total(after);
}
