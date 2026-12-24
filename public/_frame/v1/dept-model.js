// OikSys frame v1 · the pages of a department (Paid Media, and the lists of Estudio): what each list of GET /api/sections/<section>
// says, decided without DOM. Same fields and the same rules as today's page (block() in /shell.js): a list that
// did not arrive is «not available», never empty, and a figure without a reading is said, never zero.
import { displayDate } from "../../display-dates.js";
import { metricValue } from "../../display-numbers.js";

// The lists of each page: the name of its block → the field of the answer that carries it. Estudio › Piezas is the
// flow of a piece and has its own model (pieces-model.js); it keeps this file's rules for a list and a row.
export const BLOCKS = {
  paid: { ready: "ready_to_publish", stats: "stats", alerts: "alerts", offer_alerts: "offer_alerts" },
};
const METRICS = ["spend", "impressions", "ctr", "leads", "cpl"];
const VERDICT_TONE = { bien: "good", vigilar: "warn", mal: "bad" };

// What the filters of the page send as they start: the person has chosen nothing.
const AS_THEY_START = { mine: "0", kind: "all" };
/** Whether a read (its query string) carries a filter the person chose; the page of a list is not one. */
export const filtersChosen = (query) =>
  [...new URLSearchParams(query)].some(([key, value]) => !key.startsWith("cursor_") && AS_THEY_START[key] !== value);

/** @returns {{ kind: "down" } | { kind: "ready", items: object[] }} */
export function blockOf(value) {
  const items = Array.isArray(value) ? value : value?.items;
  if (value?.error || value?.state === "unavailable" || !Array.isArray(items)) return { kind: "down" };
  return { kind: "ready", items };
}

// The native figures of a row: only those the answer carries, with their period and currency.
function metricsOf(holder, metrics, labels) {
  const values = METRICS.filter((key) => Object.hasOwn(metrics, key)).map((key) => [labels.metrics[key], metricValue(key, metrics[key], holder.currency)]);
  const period = holder.period && displayDate(holder.period.from) && displayDate(holder.period.to) ? `${displayDate(holder.period.from)} – ${displayDate(holder.period.to)}` : "";
  return { period, currency: typeof holder.currency === "string" ? holder.currency : "", values };
}

/**
 * One row of a list, as the page shows it.
 * @param {string} key  the block (pending, review, performance, ready, stats, alerts, offer_alerts)
 * @param {object} item  the row of the answer
 * @param {(href: unknown) => string | null} link  a link inside the installation's Plane, or null
 * @param {object} labels  the Spanish words (es.js → dept.labels)
 */
export function rowOf(key, item, link, labels) {
  const work = item.work_item;
  const facts = [], add = (text) => { if (text) facts.push(String(text)); };
  add(item.project?.identifier ?? item.client?.name);
  const day = item.due_date ?? item.date;
  if (item.phase) add(labels.phases[item.phase] ?? labels.openWork);
  if (item.kind) add(item.kind === "video" ? labels.video : labels.design);
  if (item.what) add(labels.what[item.what] ?? labels.review);
  if (item.assignees?.length) add(item.assignees.map((person) => person.display_name).join(", "));
  if (item.reviewers?.length) add(labels.reviewers(item.reviewers.map((person) => person.display_name).join(", ")));
  if (item.value !== undefined) add(item.value ?? labels.noReading);
  if (item.formats?.length) add(item.formats.join(" · "));
  const verdict = typeof item.verdict === "string" ? item.verdict : item.verdict?.state;
  const known = verdict && Object.hasOwn(labels.verdicts, verdict);
  const metrics = [];
  if (item.metrics) metrics.push(metricsOf(item, item.metrics, labels));
  if (key === "stats") metrics.push(metricsOf(item, item, labels));
  return {
    name: work?.name ?? item.ad?.name ?? item.creative?.name ?? item.project?.name ?? item.name ?? labels.untitled,
    href: link(item.href ?? work?.href),
    date: day && displayDate(day) ? { iso: day, text: displayDate(day) } : null,
    facts,
    verdict: verdict ? { text: known ? labels.verdicts[verdict] : labels.verdicts.sin_datos, tone: (known && VERDICT_TONE[verdict]) || "" } : null,
    metrics,
    offer: key === "offer_alerts" ? {
      state: labels.offer[item.state] ?? labels.offer.unknown,
      until: item.valid_until && displayDate(item.valid_until) ? { iso: item.valid_until, text: labels.validUntil(displayDate(item.valid_until)) } : null,
      ads: Number.isInteger(item.active_ads) && item.active_ads >= 0 ? labels.activeAds(item.active_ads) : labels.adsUnknown,
      links: (item.ads ?? []).map((ad) => ({ name: ad.name ?? labels.ad, href: link(ad.href) })),
    } : null,
    delivery: link(item.delivery?.href),
  };
}

/** Why a section could not be read: "ended" (no session), "denied" or "down". */
export function sectionFailure(error) {
  return error?.status === 401 ? "ended" : error?.status === 403 ? "denied" : "down";
}
