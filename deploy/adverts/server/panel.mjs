// What the panel shows, from the figures alone. Only the clients of this request reach here.
import { judge, rank, RULES } from "./verdict.mjs";

export const NETWORKS = ["Meta", "Google"];
export const PERIODS = [7, 30, 90];
export const START = Object.freeze({ client: "", where: "", days: 30, state: "", order: "spent" });

// The source reuses immutable day arrays. Keep only the verdict of each such array, never who may see it.
// A different history, target or window always gets its own reading.
const readings = new WeakMap();
function assess(history, target, from) {
  const previous = readings.get(history);
  if (previous?.from === from && previous.target === target) return previous;
  const days = history.filter(day => day.date >= from);
  const verdict = judge(days, target);
  const mended = verdict.group === "look" && judge(days.slice(-RULES.recentDays), target).group === "good";
  const reading = { from, target, days, verdict, mended };
  readings.set(history, reading);
  return reading;
}

/** The last five calendar weeks, whatever the period on the screen and even if the campaign has stopped. */
export function read({ clients, dates }) {
  const from = dates.at(-35), campaigns = [], adverts = [];
  for (const { id: client, target, campaigns: list } of clients) for (const one of list) {
    const { id, where, name, starts, ends } = one, stopped = ends !== null;
    const { days, verdict, mended } = assess(one.days, target, from);
    const campaign = { id, client, where, name, stopped, starts, ends, target, mended: !stopped && mended, days, ...verdict };
    campaigns.push(campaign);
    for (const advert of one.adverts) {
      const own = assess(advert.days, target, from);
      adverts.push({ ...advert, campaign, client, where, stopped: advert.ends !== null || !!advert.paused, own: own.verdict, judged: own.days });
    }
  }
  return { dates, campaigns, adverts };
}

export function warning({ stopped, own, campaign }) {
  if (stopped || campaign.mended) return null;
  if (own.group === "look") return { of: "advert", group: "look" };
  if (campaign.group === "look" || campaign.group === "watch") return { of: "campaign", group: campaign.group };
  return null;
}

/** No activity costs nothing. With only unread days the amount is unknown. */
export function add(days) {
  let spent = 0, results = 0, missing = 0;
  for (const day of days) {
    if (day.spend === null) missing++;
    else { spent += day.spend; results += day.results; }
  }
  if (missing && missing === days.length) return { spent: null, results: null, cost: null, missing };
  return { spent, results, cost: results ? spent / results : null, missing };
}

const ORDERS = {
  spent: (a, b) => b.spent - a.spent,
  // Spending without a single contact is the dearest there is.
  dearest: (a, b) => a.cost === null && b.cost === null ? b.spent - a.spent : (b.cost ?? Infinity) - (a.cost ?? Infinity),
  cheapest: (a, b) => a.cost === null && b.cost === null ? a.spent - b.spent : (a.cost ?? Infinity) - (b.cost ?? Infinity),
  newest: (a, b) => b.starts.localeCompare(a.starts) || b.spent - a.spent,
};
export const orders = Object.keys(ORDERS);

const fits = (one, { client, where, state }) => (!client || one.client === client) && (!where || one.where === where) &&
  (!state || (state === "stopped") === one.stopped);

export function chosenCampaigns({ campaigns }, choice) {
  const some = campaigns.filter(one => fits(one, choice));
  return { running: rank(some.filter(one => !one.stopped)), stopped: rank(some.filter(one => one.stopped)) };
}

function card(one, period) {
  const { id, client, where, format, text, picture, stopped } = one;
  return { id, client, where, format, text, picture, stopped, ...add(period), warning: one.absent ? null : warning(one),
    ...(one.absent ? { absent: one.absent } : {}),
    ...(format === "search" ? { site: one.site, body: one.body } : {}) };
}

/** A detail page keeps the chosen period, even when the advert was outside the list. */
export function detail({ dates, adverts }, campaign, days, open) {
  const from = dates.at(-days);
  const cards = adverts.filter(one => one.campaign === campaign && one !== open)
    .map(one => card(one, one.days.filter(day => day.date >= from)));
  if (!open) return { campaign, adverts: cards };
  const { body, button, starts, ends, own, judged } = open;
  return { campaign, others: cards, advert: { ...card(open, open.days.filter(day => day.date >= from)), body, button, starts, ends, own, days: judged } };
}

/** One pass over each chosen history. The comparison includes adverts that ran only in the earlier period. */
export function look({ dates, adverts }, choice) {
  const period = dates.slice(-choice.days), from = period[0], earlier = dates.at(-2 * choice.days);
  const daily = new Map(period.map(date => [date, { Meta: [], Google: [] }]));
  const shown = [], now = [], before = [];
  let silent = 0, comparable = !!earlier;
  for (const one of adverts) {
    if (!fits(one, choice)) continue;
    if (one.since && one.since > earlier) comparable = false;
    const current = [];
    for (const day of one.days) {
      if (day.date >= from) {
        current.push(day);
        daily.get(day.date)[one.where].push(day);
      } else if (earlier && day.date >= earlier) before.push(day);
    }
    const item = card(one, current);
    if (item.spent === 0 && !item.missing && !one.absent) silent++;
    else { shown.push({ ...item, starts: one.starts }); now.push(...current); }
  }
  const compare = ORDERS[choice.order];
  shown.sort((a, b) => (a.spent === null) - (b.spent === null) || compare(a, b));
  const byDay = Array.from(daily, ([date, networks]) => {
    const day = { date, missing: 0 };
    for (const network of NETWORKS) {
      const { spent, results, missing } = add(networks[network]);
      day[network] = spent === null ? null : { spent, results };
      day.missing += missing;
    }
    return day;
  });
  return { adverts: shown.map(({ starts, ...item }) => item), silent, now: add(now), before: comparable ? add(before) : null, byDay };
}
