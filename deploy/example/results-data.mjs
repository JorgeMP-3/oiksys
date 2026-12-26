// The invented results of the example company: what Plane answers to Resultados (nexo-resultados.v1 and nexo-paid.v1).
// One client gets better, one gets worse and one has days that its CRM never gave. Every figure is counted from the same
// days, so a period, its breakdown and its series always agree, and the same address gives the same figures all day.
import { dayOf, expiredDays } from "./plan-data.mjs";

const DAY = 86400_000, iso = (ms) => new Date(ms).toISOString().slice(0, 10);
const midnight = (now = new Date()) => Date.parse(dayOf(now));
const agoOf = (day) => Math.round((midnight() - Date.parse(day)) / DAY);
const daysOf = (from, to) => Array.from({ length: Math.round((Date.parse(to) - Date.parse(from)) / DAY) + 1 }, (_, i) => iso(Date.parse(from) + i * DAY));
/** The same text gives always the same number, from 0 to 1. */
function chance(text) {
  let h = 2166136261;
  for (const letter of text) h = Math.imul(h ^ letter.codePointAt(0), 16777619);
  h = Math.imul(h ^ (h >>> 15), 0x5bd1e995);
  return ((h ^ (h >>> 13)) >>> 0) / 2 ** 32;
}
// Fewer people write on a Sunday than on a Monday.
const WEEK = [0.55, 1.2, 1.15, 1.1, 1.1, 1.05, 0.85];
const weekday = (ago) => WEEK[new Date(midnight() - ago * DAY).getUTCDay()];

// ── The CRM ──
// Brand, vehicle, model and channel, with its leads a day before and after the day everything changed.
const STORIES = [
  { turn: 19, won: [0.2, 0.24], lines: [["Surna", "Escapadas", "Salina", "web", 1.9, 3.9], ["Surna", "Escapadas", "Salina", "teléfono", 1.1, 1.7], ["Surna", "Habitaciones", "Albor", "web", 2.4, 2.3], ["Surna", "Habitaciones", "Albor", "teléfono", 1.3, 1.1],
    ["Surna", "Spa", null, "web", 1.4, 1.5], ["Surna", "Spa", null, "teléfono", 0.9, 0.9], [null, null, null, "web", 0.7, 0.6]] },
  { turn: 14, won: [0.24, 0.2], lines: [["Nortelia", "Sol", "Cendal", "web", 3.7, 0.8], ["Nortelia", "Sol", "Cendal", "teléfono", 1.4, 0.7], ["Nortelia", "Progresivas", "Nacarí", "web", 1.9, 2.1], ["Nortelia", "Progresivas", "Nacarí", "teléfono", 1.1, 1.2],
    ["Nortelia", "Infantil", null, "web", 1.2, 1.2], ["Nortelia", "Infantil", null, "teléfono", 0.7, 0.6], [null, null, null, "web", 0.5, 0.5]] },
  { turn: 0, won: [0.2, 0.2], silent: [9, 13], young: true, lines: [["Calamiga", "Empresas", "Desayunos de equipo", "web", 2.5, 2.5], ["Calamiga", "Empresas", "Desayunos de equipo", "teléfono", 1.3, 1.3], ["Calamiga", "Reparto", null, "web", 1.6, 1.6], ["Calamiga", "Brunch", null, "web", 0.8, 0.8], ["Calamiga", "Brunch", null, "teléfono", 0.6, 0.6]] },
];
const SOURCE = { web: { name: "Formularios de la web", provider: "CRM Web" }, teléfono: { name: "Centralita", provider: "CRM Ejemplo" } };
const silent = (story, ago) => ago < 0 || Boolean(story.silent && ago >= story.silent[0] && ago <= story.silent[1]);
const counted = new Map();
/** The count of a day of one client, made once: every table and every series of its report adds up the same ones. */
function countOf(story, line, unit, day) {
  const key = `${STORIES.indexOf(story)} ${day} ${unit} ${line.slice(0, 4).join("/")}`;
  if (!counted.has(key)) counted.set(key, countNow(story, line, unit, day));
  return counted.get(key);
}
function countNow(story, line, unit, day) {
  const ago = agoOf(day), key = `${STORIES.indexOf(story)} ${story.lines.indexOf(line)} ${ago}`, rate = (ago > story.turn ? line[4] : line[5]) * weekday(ago) * (ago === 0 ? 0.4 : 1);
  const leads = Math.floor(rate * (0.8 + 0.4 * chance(key)) + chance("part " + key));
  if (unit === "lead") return leads;
  return Array.from({ length: leads }, (_, i) => chance(`won ${i} ${key}`)).filter((luck) => luck < story.won[ago > story.turn ? 0 : 1]).length;
}
function segmentOf(story, lines, unit, query) {
  const windows = { current: daysOf(query.get("from"), query.get("to")), previous: daysOf(query.get("compare_from"), query.get("compare_to")) };
  // This CRM did not keep its opportunities before: what was there is not known, and it is not zero.
  const unknown = (key) => story.young && unit === "opportunity" && key === "previous";
  const sum = (some, key, share = 1) => (unknown(key) ? null : Math.round(windows[key].filter((day) => !silent(story, agoOf(day))).reduce((all, day) => all + some.reduce((n, line) => n + countOf(story, line, unit, day), 0), 0) * share));
  const both = (some, share) => ({ current: sum(some, "current", share), previous: sum(some, "previous", share) });
  const by = (some, keyOf) => [...Map.groupBy(some, keyOf).values()];
  const weekly = query.get("granularity") === "week", dayOf = (day, key) => (silent(story, agoOf(day)) || unknown(key) ? null : lines.reduce((n, line) => n + countOf(story, line, unit, day), 0));
  const points = (key) => (!weekly ? windows[key].map((day) => ({ date: day, metrics: { total: dayOf(day, key) } }))
    : Array.from({ length: Math.ceil(windows[key].length / 7) }, (_, i) => windows[key].slice(i * 7, i * 7 + 7)).map((week) => {
      const values = week.map((day) => dayOf(day, key));
      return { period: { from: week[0], to: week.at(-1) }, metrics: { total: values.includes(null) ? null : values.reduce((a, b) => a + b, 0) } };
    }));
  const partial = [...windows.current, ...windows.previous].some((day) => silent(story, agoOf(day))) || unknown("previous");
  return { unit, status: partial ? "partial" : "complete", series: { granularity: weekly ? "week" : "day", current: points("current"), previous: points("previous") },
    table: { total: { total: both(lines) }, rows: by(lines, (line) => `${line[0]}/${line[1]}`).map((own) => ({ brand: own[0][0], vehicle: own[0][1],
      channels: { total: both(own), ...Object.fromEntries(by(own, (line) => line[3]).map((some) => [some[0][3], both(some)])) },
      ...(own.some((line) => line[3] === "web") ? { meta: both(own.filter((line) => line[3] === "web"), 0.6) } : {}) })) },
    models: { rows: by(lines, (line) => `${line[0]}/${line[1]}/${line[2]}`).map((own) => ({ brand: own[0][0], vehicle: own[0][1], model: own[0][2], channels: { total: both(own) } })) } };
}
/** GET /api/sections/results of one client: `index` is its place in the example, and the fourth has no CRM. */
export function reportOf(index, name, query) {
  const story = STORIES[index];
  if (!story) return { schema_version: "nexo-resultados.v1", report: null };
  const tables = (lines) => ["lead", "opportunity"].map((unit) => segmentOf(story, lines, unit, query));
  return { schema_version: "nexo-resultados.v1", unavailable: [{ dimension: "comercial" }], report: { project_id: query.get("project_id"), project_name: name, totals: tables(story.lines),
    sources: Object.entries(SOURCE).map(([channel, { name: source, provider }]) => ({ external_source_id: channel, name: source, provider, tables: tables(story.lines.filter((line) => line[3] === channel)) })) } };
}

/**
 * The days a read asks for, as Anuncios takes them (period=last_30_days|month, or custom with from and to), and how much of
 * thirty days they are. They are days of Madrid, as in Resultados and in Plan, whatever the clock of the machine says.
 */
export function windowOf(query, now = new Date()) {
  const today = midnight(now), period = query?.get("period"), custom = period === "custom", month = period === "month";
  const from = custom ? query.get("from") : month ? iso(today).slice(0, 8) + "01" : iso(today - 30 * DAY), to = custom ? query.get("to") : iso(month ? today : today - DAY);
  return { from, to, share: ((Date.parse(to) - Date.parse(from)) / DAY + 1) / 30 };
}

// ── The ads ──
// How the leads and the spend of thirty days are shared out among them: the client that gets worse falls at the end.
const SHAPE = [(ago) => (ago <= 19 ? 1.15 : 0.8), (ago) => (ago <= 14 ? 0.62 : 1.3), () => 1, () => 1];
/** Spend and leads of a window. The last thirty days, and the thirty before, are exactly the ones of `figures`. */
export function adsOf(index, [spend, leads, spendBefore, leadsBefore], from, to) {
  const share = (total, shape, digits) => {
    // What has been counted up to each day, rounded there: the days always add up to the total.
    const until = (ago) => {
      const block = Math.floor((ago - 1) / 30), whole = (at) => (at === 0 ? total[0] : total[1]);
      if (ago <= 0) return 0;
      const weights = Array.from({ length: 30 }, (_, i) => shape(block * 30 + i + 1) * weekday(block * 30 + i + 1) * (0.85 + 0.3 * chance(`ads ${index} ${block * 30 + i + 1}`)));
      const part = weights.slice(0, ago - block * 30).reduce((a, b) => a + b, 0) / weights.reduce((a, b) => a + b, 0);
      return Array.from({ length: block }, (_, i) => whole(i)).reduce((a, b) => a + b, 0) + Math.round(whole(block) * part * digits) / digits;
    };
    return Math.round((until(agoOf(from)) - until(agoOf(to) - 1)) * digits) / digits;
  };
  return { spend: share([spend, spendBefore], () => 1, 100), leads: share([leads, leadsBefore], SHAPE[index] ?? SHAPE[2], 1) };
}

// Spend and leads of the last thirty days and of the thirty before, client by client in the order of the directory.
export const FIGURES = [[4212.4, 318, 3890, 287], [3640, 241, 3410, 252], [2318.5, 187, 2400, 179], [1402.2, 76, 1310, 93]];
// The adverts, written once for every page that names one: Piezas, the page of a client, Resultados and Inicio. `share` is
// what each one takes of the spend and of the leads of its client, so that they add up to it. `campaign`, its number in
// plan-data.mjs. `says` and `since`, what is wrong with it and for how many days; `doubt`, that Jev is not sure; `stopped`, that
// it ran in these days and no longer does. Of one «sin_datos» nobody knows its leads yet, and that is not zero.
const ADVERTS = [
  { client: 0, campaign: 124, name: "Albor, imagen con precio", verdict: "bien", share: [0.21, 0.22], ctr: "2.04" },
  { client: 0, campaign: 124, name: "Albor, vídeo corto", verdict: "bien", share: [0.16, 0.15], ctr: "1.87" },
  { client: 0, campaign: 124, name: "Albor, carrusel", verdict: "vigilar", share: [0.18, 0.09], ctr: "1.12", doubt: true, says: "La misma persona lo ha visto 4 veces", since: 3 },
  { client: 0, campaign: 125, name: "Mirador, carrusel", verdict: "bien", share: [0.25, 0.3], ctr: "2.31" },
  { client: 0, campaign: 125, name: "Mirador, imagen con precio", verdict: "bien", share: [0.2, 0.24], ctr: "2.18" },
  { client: 1, campaign: 129, name: "Cendal, vídeo corto", verdict: "mal", share: [0.3, 0.1], ctr: "0.48", says: "Cada lead cuesta el doble que hace un mes", since: 14 },
  { client: 1, campaign: 129, name: "Cendal, imagen con precio", verdict: "bien", share: [0.48, 0.62], ctr: "1.94" },
  { client: 1, campaign: 130, name: "Infantil, historia", verdict: "bien", share: [0.22, 0.28], ctr: "1.71", stopped: true },
  { client: 2, campaign: 118, name: "Desayunos, carrusel", verdict: "bien", share: [0.5, 0.55], ctr: "2.26" },
  { client: 2, campaign: 118, name: "Desayunos, imagen", verdict: "bien", share: [0.36, 0.37], ctr: "1.90" },
  { client: 2, campaign: 119, name: "Puertas abiertas, historia", verdict: "sin_datos", share: [0.14, 0.08], ctr: null },
];
/** The adverts of a client, by its place in the example, with what each one spent and brought in those dates. */
export function advertsOf(index, from, to) {
  const all = FIGURES[index] && adsOf(index, FIGURES[index], from, to), taken = [0, 0];
  // Rounded on what has been shared out up to each one, and not one by one: they add up to the total to the cent.
  const part = (total, which, share, digits) => { const until = () => Math.round(total * taken[which] * digits), before = until(); taken[which] += share; return (until() - before) / digits; };
  return ADVERTS.filter((one) => one.client === index).map(({ share: [money, people], ...one }) => {
    const spend = part(all.spend, 0, money, 100), brought = part(all.leads, 1, people, 1), leads = one.verdict === "sin_datos" ? null : brought;
    return { ...one, spend: spend.toFixed(2), leads, cpl: leads ? (spend / leads).toFixed(2) : null, impressions: Math.round(spend * 137) };
  });
}

/** The CRM of a client in those dates, source by source: the same leads and opportunities as its report in Resultados. */
export function crmOf(index, from, to) {
  const { report } = reportOf(index, "", new URLSearchParams({ from, to, compare_from: from, compare_to: to }));
  return (report?.sources ?? []).map(({ external_source_id: id, provider, name, tables: [leads, opportunities] }) => {
    const met = opportunities.table.total.total.current;
    // The forms of the web do not say what was sold in the end.
    return { source_id: id, provider, source_name: name, complete: leads.status === "complete", leads: leads.table.total.total.current, appointments: met, sales: id === "web" ? null : Math.round(met * 0.4) };
  });
}

// What is wrong now: the same three things Inicio says, with when each one began.
const day = (ago) => iso(midnight() - ago * DAY);
export const ALERTS = ADVERTS.filter((one) => one.says).map(({ client, name, verdict, says, since }) => ({ client, ad: name, verdict, value: says, since }));
export const OFFERS = [{ client: 0, id: "o1", name: "Oferta de la habitación Albor", ended: expiredDays, ads: ADVERTS.filter((one) => one.campaign === 124).map((one) => one.name) }];
/**
 * GET /api/sections/paid for the clients this person sees: like Plane, only what is in a project of theirs.
 * @param {{ id: string, name: string, plane_project_id: string | null, index: number }[]} clients
 */
export function paidOf(clients, figures, query) {
  const from = query.get("from") ?? day(30), to = query.get("to") ?? day(1), own = clients.filter((client) => client.plane_project_id && (!query.has("project_id") || client.plane_project_id === query.get("project_id")));
  const of = (at) => own.find((client) => client.index === at), project = ({ plane_project_id: id, name }) => ({ id, name }), client = ({ id, name }) => ({ id, name });
  const link = (key) => `/demo/browse/${encodeURIComponent(key)}/`;
  return { schema_version: "nexo-paid.v1", workspace_slug: "demo", platforms: ["meta"], generated_at: new Date().toISOString(), next_cursor: {}, ready_to_publish: { items: [] },
    stats: { items: own.filter((one) => figures[one.index]).map((one) => {
      const { spend, leads } = adsOf(one.index, figures[one.index], from, to);
      return { project: project(one), client: client(one), period: { from, to }, currency: "EUR", source: "meta", spend: spend.toFixed(2), leads, cpl: leads ? String(spend / leads) : null };
    }) },
    alerts: { items: ALERTS.filter((one) => of(one.client)).map((one, i) => ({ ad: { name: one.ad }, project: project(of(one.client)), client: client(of(one.client)), verdict: one.verdict, value: one.value, since: day(one.since), href: link(`ad-${i + 1}`) })) },
    offer_alerts: { items: OFFERS.filter((one) => of(one.client)).map((one) => ({ work_item: { id: one.id, name: one.name, href: link(one.id) }, project: project(of(one.client)), client: client(of(one.client)), state: "vencida", valid_until: day(one.ended),
      active_ads: one.ads.length, ads: one.ads.map((name, i) => ({ name, href: link(`${one.id}-${i + 1}`) })) })) } };
}
