// What the panel shows, from the figures alone: which adverts, in what order, and what they add up to. No words, no page.
import { DAYS, dayAt } from "./figures.mjs";
import { judge, rank, RULES } from "./verdict.mjs";

export const NETWORKS = ["Meta", "Google"];
export const PERIODS = [7, 14, DAYS];
export const START = Object.freeze({ client: "", where: "", days: 14, state: "", order: "spent" });

/**
 * Every campaign and every advert, once, with what is said of them. It is judged with all the days there are, and not with
 * the period on the screen: with seven days, nearly everything would be «not known yet». Nothing is said of what has stopped.
 */
export function read(clients) {
  const campaigns = clients.flatMap(client => client.campaigns.map(one => {
    const said = judge(one.days, client.target);
    // What was put right last week still carries the weeks before: then nobody is sent to look at it.
    const mended = said.group === "look" && judge(one.days.slice(-RULES.recentDays), client.target).group === "good";
    return { ...one, client, target: client.target, ...said, mended };
  }));
  const adverts = campaigns.flatMap(campaign => campaign.adverts.map(advert => ({ ...advert, campaign, client: campaign.client, where: campaign.where, stopped: campaign.stopped, own: judge(advert.days, campaign.target) })));
  return { clients, campaigns, adverts };
}

/** What the card warns of. The campaign speaks, because one advert seldom has figures enough, and the advert when its own are. */
export function warning({ stopped, own, campaign }) {
  if (stopped) return null;
  if (own.group === "look") return { of: "advert", group: "look" };
  if (campaign.mended) return null;
  if (campaign.group === "look" || campaign.group === "watch") return { of: "campaign", group: campaign.group };
  return null;
}

/** Spent, results, and what each one cost. A day that could not be read is counted apart and never as a zero. `unread`: none could. */
export function add(days) {
  const known = days.filter(day => day.spend !== null);
  const spent = known.reduce((n, day) => n + day.spend, 0), results = known.reduce((n, day) => n + day.results, 0);
  return { spent, results, cost: results ? spent / results : null, missing: days.length - known.length, unread: days.length > 0 && !known.length };
}

const between = (days, from, to) => days.filter(day => day.date >= from && day.date <= to);

const ORDERS = {
  spent: (a, b) => b.spent - a.spent,
  // Spending without a single contact is the dearest there is. Infinity less infinity is no number, so those are compared apart.
  dearest: (a, b) => a.cost === null && b.cost === null ? b.spent - a.spent : (b.cost ?? Infinity) - (a.cost ?? Infinity),
  cheapest: (a, b) => a.cost === null && b.cost === null ? a.spent - b.spent : (a.cost ?? Infinity) - (b.cost ?? Infinity),
  newest: (a, b) => b.days[0].date.localeCompare(a.days[0].date) || b.spent - a.spent,
};

const fits = (one, { client, where, state }) => (!client || one.client.id === client) && (!where || one.where === where) &&
  (!state || (state === "stopped") === one.stopped);

/** The campaigns of that choice, the worst first. What has stopped goes apart. */
export function chosenCampaigns({ campaigns }, choice) {
  const some = campaigns.filter(one => fits(one, choice));
  return { running: rank(some.filter(one => !one.stopped)), stopped: some.filter(one => one.stopped) };
}

/**
 * @param {{client: string, where: string, days: number, state: string, order: string}} choice
 * @returns the adverts that spent something in the period, `silent`, how many of the choice did not, and three sums that are
 *   always the ones of those adverts: `now`, `before`, of as many days earlier, or `null` when there are none, and `byDay`.
 */
export function look({ adverts }, choice) {
  const from = dayAt(DAYS - choice.days), to = dayAt(DAYS - 1);
  const some = adverts.filter(one => fits(one, choice));
  const shown = some.map(one => { const period = between(one.days, from, to); return { ...one, period, ...add(period) }; })
    .filter(one => one.period.length).sort(ORDERS[choice.order]);
  const earlier = DAYS - choice.days * 2;
  const before = earlier < 0 ? null : add(some.flatMap(one => between(one.days, dayAt(earlier), dayAt(DAYS - choice.days - 1))));
  const byDay = Array.from({ length: choice.days }, (_, n) => {
    const date = dayAt(DAYS - choice.days + n), day = { date, missing: 0 };
    for (const where of NETWORKS) {
      const sum = add(shown.filter(one => one.where === where).flatMap(one => between(one.period, date, date)));
      day[where] = { spent: sum.spent, results: sum.results };
      day.missing += sum.missing;
    }
    return day;
  });
  return { adverts: shown, silent: some.length - shown.length, now: add(shown.flatMap(one => one.period)), before, byDay, from, to };
}
