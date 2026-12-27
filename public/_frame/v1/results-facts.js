// OikSys frame v1 · Resultados: what the answers mean, decided without a screen. What may be compared, and how, is in
// /results-model.js and is not decided again here: a unit is never added to another, and what is not known is not zero.
import { hasReading, metricDelta, previousPeriod, shiftDate } from "../../results-model.js";
import { CLIENT_PERIODS as PERIODS } from "./clients-model.js";
import { CLIENT_ID } from "./client-id.js";
import { blockOf } from "./dept-model.js";
import { reportRows } from "./report-model.js";
export { PERIODS };

export const DEFAULT = "last_30_days", ALL = "todos";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const todayIs = (now = new Date()) => new Intl.DateTimeFormat("sv-SE").format(now);

/** The dates of a period, the same ones Clientes asks for with that name: until yesterday, but the month until today. */
export function datesOf(key, today) {
  const first = today.slice(0, 8) + "01", days = { last_7_days: 7, last_30_days: 30, last_90_days: 90 }[key];
  if (days) return { from: shiftDate(today, -days), to: shiftDate(today, -1) };
  if (key === "month") return { from: first, to: today };
  const to = shiftDate(first, -1);
  return { from: to.slice(0, 8) + "01", to };
}
/** What the dates are compared with when the person does not say: the period before, of the same days. Null: not a period. */
export const beforeOf = ({ from, to }) => { const range = previousPeriod(from, to); return range && { from: range.compare_from, to: range.compare_to }; };
const same = (a, b) => a?.from === b?.from && a?.to === b?.to;
/** The name of what is being seen, or «other» when no period has these dates today. */
export const periodOf = ({ dates, before }, today) => (before ? "other" : PERIODS.find((key) => same(datesOf(key, today), dates)) ?? "other");

/**
 * What the address asks for. It carries dates and not «the last 30 days», so whoever receives it sees the same figures
 * on any day. A link can also name a period (`periodo`), as those of Clientes do.
 */
export function placeOf(search, today) {
  const params = new URLSearchParams(search), one = (name) => (params.getAll(name).length === 1 ? params.get(name) : null);
  const range = (from, to) => { const dates = { from: one(from), to: one(to) }; return beforeOf(dates) ? dates : null; };
  const asked = one("cliente"), key = one("periodo"), dates = range("desde", "hasta") ?? (PERIODS.includes(key) ? datesOf(key, today) : null), before = dates && range("antes_desde", "antes_hasta");
  return { client: asked && (asked === ALL || CLIENT_ID.test(asked) || UUID.test(asked)) ? asked : params.has("cliente") ? "?" : null, dates, before: same(before, dates && beforeOf(dates)) ? null : before,
    unit: one("dato"), source: one("fuente"), by: ["channels", "models"].includes(one("por")) ? one("por") : "brands", series: ["day", "week"].includes(one("serie")) ? one("serie") : null };
}
export function queryOf({ client, dates, before, unit, source, by, series }) {
  return "?" + new URLSearchParams(Object.entries({ cliente: client, desde: dates.from, hasta: dates.to, antes_desde: before?.from, antes_hasta: before?.to, dato: unit, fuente: source, por: by === "brands" ? null : by, serie: series }).filter(([, value]) => value));
}

/** The clients of this person: the projects Plane lets them read, with the name and the page each has in the registry. */
export function clientsOf(projects, registry) {
  const known = new Map(registry.filter((client) => client.plane).map((client) => [client.plane, client]));
  return projects.filter((project) => UUID.test(project?.id ?? "")).map((project) => {
    const own = known.get(project.id);
    return { project: project.id, identifier: project.identifier ?? null, id: own?.id ?? project.id, page: own?.id ?? null, name: own?.name ?? (project.name || project.identifier || project.id) };
  }).sort((a, b) => a.name.localeCompare(b.name, "es", { sensitivity: "base" }));
}
export const clientOf = (clients, id) => clients.find((client) => client.id === id || client.project === id) ?? null;

// ── The report of the CRM (nexo-resultados.v1) ──
export const sourceKey = (source) => String(source.external_source_id ?? source.name ?? "");
/** The segments that are seen, one for each unit: those of all the CRMs together, or of one of them. */
export function segmentsOf(report, source) {
  const sources = report?.sources ?? [], own = source === null ? null : sources.find((one) => sourceKey(one) === source);
  return own?.tables ?? (report?.totals?.length ? report.totals : sources[0]?.tables) ?? [];
}
/** The units the CRM has and could not be read this time: without them, what is missing would look like what is not there. */
export function unreadOf(report, source) {
  const seen = segmentsOf(report, source);
  return seen.filter((segment) => segment && !segment.table && !seen.some((other) => other?.table && other.unit === segment.unit)).map((segment) => segment.unit);
}
/**
 * Whether the CRM gave its sources and no figure of all of them: then the first one is not the whole, and which one comes
 * first is chance. Each is said apart, and the whole is not known.
 */
export const apartOf = (report, source) => source === null && !report?.totals?.length && (report?.sources?.length ?? 0) > 1;
export const totalOf = (segment) => segment?.table?.total?.total ?? {};
const diffOf = ({ current, previous }) => (hasReading(current) && hasReading(previous) ? current - previous : null);

/** The readings a series lacks: how many, of how many, and their dates when they are all together. */
export function gapOf(points) {
  const lost = (points ?? []).map((point, i) => (hasReading(point.metrics?.total) ? -1 : i)).filter((i) => i >= 0);
  if (!lost.length) return null;
  const first = points[lost[0]], last = points[lost.at(-1)], together = lost.at(-1) - lost[0] === lost.length - 1 && lost.length < points.length;
  return { count: lost.length, of: points.length, from: together ? first.date ?? first.period?.from ?? null : null, to: together ? last.date ?? last.period?.to ?? null : null };
}
/** What has come in up to each day: day by day it goes up and down, and added up it shows when both periods part. */
export function addedUp({ current, previous, ...series }) {
  const add = (points) => { let sum = 0; return (points ?? []).map((point) => (hasReading(point.metrics?.total) ? { ...point, metrics: { total: (sum += point.metrics.total) } } : point)); };
  return { ...series, current: add(current), previous: add(previous) };
}
/**
 * The day the difference begins: the last one with less than a tenth of what it is at the end. Null when it is small,
 * when it was there from the start, or when something is missing.
 */
export function partedOf(series) {
  const { current, previous } = addedUp(series), at = (points, i) => points[i]?.metrics?.total, last = current.length - 1, end = at(current, last) - at(previous, last);
  if (gapOf(current) || gapOf(previous) || !(Math.abs(end) >= 0.05 * at(previous, last))) return null;
  const from = current.findLastIndex((_, i) => (at(current, i) - at(previous, i)) / end < 0.1) + 1;
  return from >= current.length / 5 ? current[from].date ?? current[from].period?.from ?? null : null;
}
/**
 * Whether the change of a unit can be believed. What is missing can only add: with days missing now, more is still more,
 * but fewer may be only what is missing; and the other way round for the period before.
 */
export function doubtful(segment) {
  const diff = diffOf(totalOf(segment));
  if (diff === null || segment.status === "complete") return false;
  const now = Boolean(gapOf(segment.series?.current)), before = Boolean(gapOf(segment.series?.previous));
  return now || before ? (now && diff <= 0) || (before && diff >= 0) : true;
}
/** The same, of a change that can be believed: «least» when days are missing, because what is missing can only make it greater. */
export const sureOf = (segment) => !doubtful(segment) && (segment.status === "complete" || !diffOf(totalOf(segment)) || "least");
/** The same, of a row of its table: with days missing, nothing is known of one that goes the other way than the whole. */
export const sureOfRow = (segment, row) => { const sure = sureOf(segment); return sure === "least" && Math.sign(diffOf(row) ?? 0) !== Math.sign(diffOf(totalOf(segment))) ? false : sure; };
const together = (tones) => { const all = new Set(tones.filter((tone) => tone !== "neutral")); return all.size > 1 ? "mixed" : [...all][0] ?? "neutral"; };
/** Better, worse, the same, some of each, or not known: `parts` has how much each unit that can be compared has moved. */
export function verdictOf(segments) {
  const known = segments.filter((segment) => diffOf(totalOf(segment)) !== null && metricDelta(totalOf(segment)).tone !== "missing");
  if (!known.length) return { kind: segments.some((segment) => gapOf(segment.series?.current)) ? "incomplete" : "unknown", parts: [] };
  if (known.some(doubtful)) return { kind: "incomplete", parts: [] };
  const tones = known.map((segment) => metricDelta(totalOf(segment)).tone), kind = together(tones);
  // With the first one as it was, what moved is another: both are said, and neither as better or worse.
  return { kind: tones[0] === "neutral" && kind !== "neutral" ? "mixed" : kind, parts: known.map((segment) => [segment.unit, diffOf(totalOf(segment))]) };
}
const label = (row, labels) => [row.brand ?? labels.noBrand, row.vehicle ?? (row.brand ? labels.noVehicle : null)].filter(Boolean).join(", ");
/** The brand that moved most in the direction of the whole, and its channel when most of it is there. */
export function whyOf(segment, labels) {
  const change = diffOf(totalOf(segment));
  const most = (list) => list.filter((one) => one.diff && Math.sign(one.diff) === Math.sign(change)).sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff))[0];
  const top = change ? most((segment.table?.rows ?? []).map((row) => ({ row, diff: diffOf(row.channels?.total ?? {}) }))) : null;
  if (!top || Math.abs(top.diff) < Math.abs(change) / 2) return null;
  const channel = most(Object.entries(top.row.channels).filter(([name]) => name !== "total").map(([name, comparison]) => ({ name, diff: diffOf(comparison) })));
  return { name: label(top.row, labels), unit: segment.unit, diff: top.diff, channel: channel && Math.abs(channel.diff) >= Math.abs(top.diff) / 2 ? channel.name : null };
}
// The channels of every brand together. With one reading missing the sum is not known. Meta is counted in its channel too:
// it goes last and says so, or it would look like one more to add.
const META = Symbol("meta");
function channelsOf(segment, labels) {
  const all = new Map(), add = (name, comparison) => all.set(name, [...(all.get(name) ?? []), comparison]);
  for (const row of segment.table?.rows ?? []) { for (const [name, comparison] of Object.entries(row.channels ?? {})) if (name !== "total") add(name, comparison); if (row.meta) add(META, row.meta); }
  const sum = (list, key) => (list.every((one) => hasReading(one?.[key])) ? list.reduce((n, one) => n + one[key], 0) : null);
  return [...all].map(([name, list]) => ({ label: name === META ? labels.meta : name.charAt(0).toUpperCase() + name.slice(1), inside: name === META, comparison: { current: sum(list, "current"), previous: sum(list, "previous") } }));
}
/** What explains the change, from what moved most to what is not known. `by`: brands, channels or models. */
export function causesOf(segment, by, labels) {
  const rows = by === "channels" ? channelsOf(segment, labels) : by === "models" ? reportRows(segment, labels).models : (segment.table?.rows ?? []).map((row) => ({ label: label(row, labels), comparison: row.channels?.total ?? {} }));
  return rows.map((row) => ({ ...row, comparison: row.comparison ?? {}, diff: diffOf(row.comparison ?? {}) })).sort((a, b) => Boolean(a.inside) - Boolean(b.inside) || (b.diff === null ? -1 : Math.abs(b.diff)) - (a.diff === null ? -1 : Math.abs(a.diff)));
}

// ── The ads (nexo-paid.v1) ──
const decimal = (value) => (value == null || value === "" || !Number.isFinite(Number(value)) ? null : Number(value));
const text = (value) => (typeof value === "string" && value.trim() ? value.trim() : null);
/** Whose a row is: by its project, and with an answer that does not say its ID, by its short name. */
export const isOf = (item, client) => (item.project?.id ? item.project.id === client.project : text(item.project?.identifier) ? item.project.identifier === client.identifier : item.project?.name === client.name);

/**
 * What is said of one client, or of all (`client` null). Whoever has only one client has no «Todos» to go to: what comes
 * for a project that is not in their list is said there, and nothing is kept silent.
 */
export const rowsFor = (rows, client, clients) => rows.filter(({ item }) => !client || isOf(item, client) || (clients.length < 2 && !clients.some((one) => isOf(item, one))));
/** The projects with figures of the ads that are not in the list of clients, as one more row each: without a page to open. */
export function othersOf(items, clients) {
  const all = new Map();
  for (const item of items) if (item.project && !clients.some((client) => isOf(item, client))) {
    const { id = null, identifier = null, name = null } = item.project, key = id ?? identifier ?? name;
    if (key && !all.has(key)) all.set(key, { id: null, project: id, identifier, page: null, name: name || identifier || key });
  }
  return [...all.values()].sort((a, b) => a.name.localeCompare(b.name, "es", { sensitivity: "base" }));
}

/**
 * The figures of the ads of one client in both periods: one group for each currency and platform, never added. `alone`: the
 * period before has no row for it. `asked`: the dates of both; a row that says it is of others is not compared, and `uneven`
 * has its own, those of now or those of before.
 */
export function adsOf(client, now, before, asked = null) {
  const other = (item, dates) => (asked && item?.period?.from && item.period.to && !same(item.period, dates) ? { from: item.period.from, to: item.period.to } : null);
  const key = (item) => `${item.currency ?? ""}|${item.source ?? ""}`, old = before.filter((item) => isOf(item, client));
  return now.filter((item) => isOf(item, client)).map((item) => {
    const past = old.find((one) => key(one) === key(item)), short = other(item, asked?.now), shortBefore = other(past, asked?.before), pair = (name) => ({ current: decimal(item[name]), previous: short || shortBefore ? null : decimal(past?.[name]) });
    // Not every answer has these two: without them there is no place that says «sin lectura».
    const more = ["impressions", "ctr"].filter((name) => decimal(item[name]) !== null || decimal(past?.[name]) !== null);
    return { currency: item.currency ?? "EUR", ...(asked && { source: text(item.source), uneven: short ? { now: short } : shortBefore ? { before: shortBefore } : null }), alone: !past, spend: pair("spend"), leads: pair("leads"), cpl: pair("cpl"), ...Object.fromEntries(more.map((name) => [name, pair(name)])) };
  }).sort((a, b) => (b.spend.current ?? 0) - (a.spend.current ?? 0));
}
/** The same five seconds for whoever sees the ads and not the report. */
export function adsVerdictOf({ leads, cpl }) {
  const many = metricDelta(leads).tone, cost = metricDelta(cpl, "lower-good").tone, parts = [["lead", diffOf(leads)]];
  if (many === "missing") return { kind: "unknown", parts: [] };
  return { kind: cost === "missing" || cost === "neutral" || many === "neutral" || many === cost ? many : many === "good" ? "dearer" : "cheaper", parts };
}

/** Of several platforms: each with how much it has moved. When all go the same way, that way; if not, some of each. */
export function platformsVerdictOf(groups) {
  if (groups.length === 1 && !groups[0].uneven) return adsVerdictOf(groups[0]);
  const all = groups.map((group) => ({ group, said: group.uneven ? { kind: "unknown" } : adsVerdictOf(group) })), kinds = new Set(all.map(({ said }) => said.kind));
  if (kinds.has("unknown")) return { kind: "unknown", parts: [] };
  return { kind: kinds.size > 1 ? "mixed" : [...kinds][0], parts: [], platforms: all.map(({ group }) => [group.source, group.currency, diffOf(group.leads)]) };
}

/**
 * What the page says of a client before any figure: by its CRM and, for whoever does not see it or when there is none, by its
 * ads. `waiting` only while one of the two is really on its way: what nobody is reading never comes.
 */
export function saidOf({ answer, segments, ads, each = false }) {
  const said = segments.length ? verdictOf(segments) : answer?.kind !== "loading" && ads.kind === "ready" ? (each ? platformsVerdictOf(ads.groups) : adsVerdictOf(ads.groups[0])) : null;
  return { said, waiting: !said && (answer?.kind === "loading" || ads.kind === "loading") };
}

/** What is wrong now: ads that ask for a look and offers that ended with ads running. A list that did not come is `null`. */
export function wrongOf(answer, link) {
  const list = (value) => { const block = blockOf(value); return block.kind === "ready" ? block.items : null; };
  const alerts = list(answer.alerts)?.map((item, i) => ({ key: `ad ${i}`, item, name: text(item.ad?.name) ?? text(item.work_item?.name), verdict: item.verdict?.state ?? item.verdict ?? "sin_datos", value: text(item.value == null ? null : String(item.value)), since: text(item.since)?.slice(0, 10) ?? null, href: link(item.href ?? item.work_item?.href) }));
  const offers = list(answer.offer_alerts)?.map((item, i) => ({ key: `offer ${i}`, item, offer: item.state === "vencida" ? "ended" : item.state === "sin_fecha" ? "undated" : "unknown", name: text(item.work_item?.name) ?? text(item.name), until: text(item.valid_until), href: link(item.work_item?.href ?? item.href),
    running: Number.isInteger(item.active_ads) && item.active_ads >= 0 ? item.active_ads : null, ads: (item.ads ?? []).map((ad) => ({ name: text(ad.name), href: link(ad.href) })) }));
  // The ones that go badly, then the offers, then the ones to be watched.
  const weight = (row) => (row.verdict === "mal" ? 0 : row.offer ? 1 : 2);
  return { rows: [...(alerts ?? []), ...(offers ?? [])].sort((a, b) => weight(a) - weight(b)), lost: [...(alerts ? [] : ["alerts"]), ...(offers ? [] : ["offers"])] };
}
