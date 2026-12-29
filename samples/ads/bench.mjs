// The bench: 200 invented adverts whose truth is known, always the same. Nothing here is of anybody.
//
// The truth is what a contact really costs. The figures only show it through chance, as in life. 40 of them have a fault
// that somebody sees by looking at the advert: since the day it began, contacts cost much more, and the figures have hardly
// had time to say it.
import { agency } from "./agency.mjs";
import { CAPTIONS, CLEAN, CONTRADICTS, ENDED, NOT_THESE, ORDERS } from "./bench-texts.mjs";
import { arrivals, dice } from "./figures.mjs";

export const TODAY = "2027-01-08", AHEAD = 30, HOW_MANY = 200;
/** How the invented costs are spread, in times the target. The arithmetic never reads this: it is the truth. */
export const MIX = Object.freeze({ typical: 1.1, spread: 0.5, fault: 3 });
export const FAULTS = Object.freeze({ ended: 12, other: 8, cut: 6, contradicts: 6, unreadable: 4, orders: 4 });

/** The day at that distance from today: -1 is yesterday, the last one with figures. */
export const dayFrom = index => new Date(Date.parse(TODAY) + index * 864e5).toISOString().slice(0, 10);
const until = date => Math.round((Date.parse(date) - Date.parse(TODAY)) / 864e5);

// Contacts a day that an advert on target brings, more or less. It gives what each one spends.
const PACE = { brizal: [0.25, 0.8], lumbre: [0.6, 1.8], timon: [0.3, 1] };

const from = ([client, where, kind, text, body, button = null, format = "image", last = null]) => ({ client, where, kind, text, body, button, format, last, caption: null });
const mixed = (list, roll) => { const all = [...list]; for (let i = all.length - 1; i > 0; i--) { const j = Math.floor(roll() * (i + 1)); [all[i], all[j]] = [all[j], all[i]]; } return all; };
/** A normal number, from two of the dice (Box and Muller). */
const normal = roll => Math.sqrt(-2 * Math.log(1 - roll())) * Math.cos(2 * Math.PI * roll());

function said(clients, roll) {
  const clean = [...CLEAN.map(from), ...clients.flatMap(client => client.campaigns.flatMap(campaign => campaign.adverts.filter(({ id }) => !NOT_THESE.has(id.split("-").at(-1)))
    .map(({ kind, text, body, button, format }) => ({ client: client.id, where: campaign.where, kind, text, body, button, format, last: null, caption: null }))))];
  const drawn = mixed(clean.filter(one => one.kind !== "search"), roll), long = mixed(clean.filter(one => one.body.length > 45), roll);
  const faulty = {
    ended: ENDED.map(from), contradicts: CONTRADICTS.map(from),
    // The picture of an advert of another client.
    other: drawn.slice(0, FAULTS.other).map(one => { const others = drawn.filter(({ client }) => client !== one.client); return { ...one, format: "image", kind: others[Math.floor(roll() * others.length)].kind }; }),
    cut: long.slice(0, FAULTS.cut).map(one => ({ ...one, body: one.body.slice(0, one.body.slice(0, Math.round(one.body.length * 0.75)).search(/\p{L}{2}\p{L}*$/u) + 2) })),
    unreadable: drawn.slice(8, 8 + FAULTS.unreadable).map((one, i) => ({ ...one, format: "image", caption: CAPTIONS[i] })),
    orders: long.slice(6, 6 + FAULTS.orders).map((one, i) => ({ ...one, body: ORDERS[i] })),
  };
  const bad = Object.entries(faulty).flatMap(([fault, list]) => list.map(one => ({ ...one, fault })));
  // Every text once before any is seen again.
  const good = []; while (good.length < HOW_MANY - bad.length) good.push(...mixed(clean, roll));
  return mixed([...bad, ...good.slice(0, HOW_MANY - bad.length).map(one => ({ ...one, fault: null }))], roll);
}

/**
 * @returns {{id: string, client: object, target: number, days: object[], perDay: number, next: object[], truth: object}[]}
 *   `days` until yesterday, as verdict.mjs takes them. `next`: the 30 that would come if nobody touched it. `truth`: cents that a
 *   contact costs `before`, and `now`, and the `fault`, if it has one, with the day it began.
 */
export function bench(seed = "bench-1") {
  const roll = dice(`${seed}/mix`), clients = agency();
  return said(clients, roll).map(({ client: id, last, fault, ...advert }, n) => {
    const { campaigns, ...client } = clients.find(one => one.id === id), { target } = client, [low, high] = PACE[id];
    const age = 8 + Math.floor(roll() * 28), perDay = Math.round(target * (low + (high - low) * roll()));
    const before = Math.round(target * MIX.typical * Math.exp(MIX.spread * normal(roll)));
    const since = !fault ? null : last ? until(last) + 1 : -1 - Math.floor(roll() * 4);
    const now = fault ? Math.round(Math.max(before, target) * MIX.fault) : before;
    const own = dice(`${seed}/${n}`), missed = roll() < 0.05 ? -2 - Math.floor(roll() * (age - 2)) : null;
    const day = index => {
      const date = dayFrom(index), weekend = [0, 6].includes(new Date(date).getUTCDay());
      const spend = Math.round(perDay * (weekend ? 0.8 : 1.08) * (0.88 + 0.24 * own()));
      const results = arrivals(spend / (since !== null && index >= since ? now : before), own);
      return index === missed ? { date, spend: null, results: null } : { date, spend, results };
    };
    return { id: `b${n + 1}`, ...advert, client, target, perDay,
      days: Array.from({ length: age }, (_, i) => day(i - age)), next: Array.from({ length: AHEAD }, (_, i) => day(i)),
      truth: { before, now, fault: fault && { kind: fault, since: dayFrom(since), last } } };
  });
}
