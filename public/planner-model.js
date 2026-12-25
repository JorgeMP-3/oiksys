// Planificador (nexo-planificador.v1): it groups and labels what Plane gives. It computes no new figures: the spending
// and the leads of a group are sums of what each piece brings in the same currency, and what is missing is said, it is
// never zero. No DOM, to test it with node --test.
import { dinero } from "./dinero.js";
const MONTHS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
export const NO_BRAND = "Sin ficha de oferta", NO_MODEL = "Sin producto";

export const shiftMonth = (month, delta) => {
  const [year, number] = month.split("-").map(Number), index = year * 12 + number - 1 + delta;
  return `${Math.floor(index / 12)}-${String(index % 12 + 1).padStart(2, "0")}`;
};
export const monthName = (month) => MONTHS[Number(month.slice(5)) - 1];
export const monthLabel = (month) => { const name = monthName(month); return name[0].toUpperCase() + name.slice(1); };
export const currentMonth = (now = new Date()) => {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en", { timeZone: "Europe/Madrid", year: "numeric", month: "2-digit" }).formatToParts(now).map((p) => [p.type, p.value]));
  return `${parts.year}-${parts.month}`;
};

const integer = new Intl.NumberFormat("es-ES");
// Money, with the shell's single formatter (#421): the Planificador only adds up euros.
export const money = (value) => dinero(value, "EUR");
export const count = (value) => Number.isFinite(value) ? integer.format(value) : "—";
export const shortDate = (iso) => iso ? new Intl.DateTimeFormat("es-ES", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(iso + "T12:00:00Z")) : "";

const PHASES = { briefing: "Briefing", needs_information: "Falta información", ready_for_design: "Lista para diseñar", producing: "En producción",
  needs_attention: "Necesita atención", proposal_review: "Propuesta en revisión", final_review: "Revisión final", production: "Lista para publicar" };
const GROUPS = { backlog: "Pendiente", unstarted: "Sin empezar", started: "En marcha", completed: "Hecha", cancelled: "Cancelada", triage: "Por clasificar" };
export const stateLabel = (row) => PHASES[row.phase] ?? row.state?.name ?? GROUPS[row.state?.group] ?? "Sin estado";
export const ORDERS = { new_campaign: "Campaña nueva", modify_elements: "Cambio de elementos", modify_price: "Cambio de precio", clone: "Clon del mes anterior" };
export const LEGALS = { generado: "Legal generado", aportado: "Legal aportado", sin_plantilla: "Sin plantilla de legal", faltan_datos: "Faltan datos para el legal",
  condicion_no_cumplida: "No cumple la condición del legal", descuadre: "Descuadre en el legal" };
const LEGAL_TONE = { generado: "good", aportado: "good", descuadre: "bad", faltan_datos: "warn", condicion_no_cumplida: "warn", sin_plantilla: "warn" };

// Validity of the offer as Plane gives it: inclusive, and with no date = unknown, never in force.
export function validity(offer) {
  if (!offer || offer.state !== "available") return { text: "Sin ficha de oferta", tone: "muted" };
  if (offer.expired === true) return { text: `Oferta caducada el ${shortDate(offer.valid_until)}`, tone: "bad" };
  if (offer.expired === false) return { text: `Oferta hasta el ${shortDate(offer.valid_until)}`, tone: "good" };
  return { text: "Oferta sin fecha de validez", tone: "warn" };
}
export const legal = (offer) => offer?.state === "available" && offer.legal_status ? { text: LEGALS[offer.legal_status] ?? offer.legal_status, tone: LEGAL_TONE[offer.legal_status] ?? "muted" } : null;

// An alert only if there are active ads: the same as Paid Media warns of (#1079).
export function alerts(row) {
  const out = [], active = row.ads?.active ?? 0;
  if (active && row.offer?.state === "available" && row.offer.expired === true) out.push("Oferta caducada con anuncios activos");
  if (active && row.offer?.state === "available" && row.offer.expired == null) out.push("Oferta sin fecha con anuncios activos");
  if (row.offer?.legal_status === "descuadre") out.push("Descuadre en el legal");
  return out;
}

// The decision is not saved in Plane (v1): its effect is shown.
export function decision(row, nextMonth) {
  if (row.continued) return { id: "sigue", text: `Sigue en ${monthName(nextMonth)}`, tone: "good", link: row.continued };
  if (row.ads && row.ads.linked > 0 && row.ads.active === 0) return { id: "pausada", text: "Anuncios pausados", tone: "neutral" };
  if (row.ads?.active > 0) return { id: "pendiente", text: "Sin decidir", tone: "warn" };
  return { id: "sin_clon", text: `No se ha clonado a ${monthName(nextMonth)}`, tone: "neutral" };
}

// The result of a piece: the first group of Analysis (currency, definition of lead, source) and how many more there
// are.
export function result(row) {
  if (row.results == null) return null;
  const [first, ...rest] = row.results;
  return first ? { spend: first.spend, leads: first.leads, cpl: first.cpl, currency: first.currency, more: rest.length } : { empty: true };
}

// Sum of pieces only if all their readings are in euros and of the same definition of lead.
export function total(rows) {
  const groups = rows.flatMap((row) => row.results ?? []);
  if (!groups.length) return null;
  const keys = new Set(groups.map((g) => `${g.currency}|${g.definition_id}|${g.data_origin}`));
  if (keys.size > 1 || groups[0].currency !== "EUR") return { mixed: true };
  const spend = groups.reduce((sum, g) => sum + (g.spend == null ? 0 : Number(g.spend)), 0);
  const leads = groups.reduce((sum, g) => sum + (Number.isFinite(g.leads) ? g.leads : 0), 0);
  return { spend, leads, cpl: leads ? spend / leads : null };
}

const brandOf = (row) => row.vehicle?.brand?.trim() || NO_BRAND;
const modelOf = (row) => row.vehicle?.brand ? row.vehicle?.model?.trim() || NO_MODEL : NO_BRAND;
const spendOf = (rows) => rows.reduce((sum, row) => sum + (row.results ?? []).reduce((s, g) => s + (g.currency === "EUR" && g.spend != null ? Number(g.spend) : 0), 0), 0);

// The month in which a piece goes on: the chosen one for those of the previous month, the next one for those of the
// chosen month.
export const nextOf = (value, list) => list === "previous" ? value.month : shiftMonth(value.month, 1);

export const SHOWS = { all: "Todo", alerts: "Con alertas", live: "Con anuncios activos", pending: "Sin publicar", undecided: "Sin decidir" };
export function visibleRow(row, { type = "all", dealer = "all", show = "all" } = {}, nextMonth = "") {
  if (type !== "all" && row.vn_vo !== type) return false;
  if (dealer !== "all" && row.project_id !== dealer) return false;
  if (show === "alerts") return alerts(row).length > 0;
  if (show === "live") return (row.ads?.active ?? 0) > 0;
  if (show === "pending") return row.state?.group !== "completed";
  if (show === "undecided") return decision(row, nextMonth).id === "pendiente";
  return true;
}

// Brand → product → client, with the previous month and the current one in the same row. Order: most spending first; what
// has no card goes at the end.
export function board(value, filters = {}) {
  const projects = new Map((value.projects ?? []).map((p) => [p.project.id, p]));
  const brands = new Map();
  const add = (list, row) => {
    const brand = brandOf(row), model = modelOf(row);
    if (!brands.has(brand)) brands.set(brand, new Map());
    const models = brands.get(brand);
    if (!models.has(model)) models.set(model, new Map());
    const dealers = models.get(model);
    if (!dealers.has(row.project_id)) dealers.set(row.project_id, { project: projects.get(row.project_id)?.project ?? { id: row.project_id, name: "Proyecto" }, current: [], previous: [] });
    dealers.get(row.project_id)[list].push(row);
  };
  for (const list of ["current", "previous"]) for (const row of value[list] ?? []) if (visibleRow(row, filters, nextOf(value, list))) add(list, row);
  const last = (name) => name === NO_BRAND || name === NO_MODEL;
  const rank = (a, b) => last(a.name) - last(b.name) || b.spend - a.spend || b.count - a.count || a.name.localeCompare(b.name, "es");
  return [...brands].map(([name, models]) => {
    const list = [...models].map(([model, dealers]) => {
      const rows = [...dealers.values()].map((d) => ({ ...d, spend: spendOf(d.current), total: total(d.current) }))
        .sort((a, b) => b.spend - a.spend || a.project.name.localeCompare(b.project.name, "es"));
      const current = rows.flatMap((d) => d.current), previous = rows.flatMap((d) => d.previous);
      return { name: model, dealers: rows, count: current.length + previous.length, spend: spendOf(current), total: total(current),
        alerts: [...current, ...previous].filter((row) => alerts(row).length).length };
    }).sort(rank);
    return { name, models: list, count: list.reduce((s, m) => s + m.count, 0), spend: list.reduce((s, m) => s + m.spend, 0),
      alerts: list.reduce((s, m) => s + m.alerts, 0) };
  }).sort(rank);
}

// Header figures of the chosen month, over what passes the filters.
export function summary(value, filters = {}) {
  const current = (value.current ?? []).filter((row) => visibleRow(row, filters, nextOf(value, "current")));
  const previous = (value.previous ?? []).filter((row) => visibleRow(row, filters, nextOf(value, "previous")));
  const decisions = previous.map((row) => decision(row, value.month).id);
  return { pieces: current.length, live: current.filter((row) => (row.ads?.active ?? 0) > 0).length,
    pending: current.filter((row) => row.state?.group !== "completed").length,
    alerts: [...current, ...previous].filter((row) => alerts(row).length).length, total: total(current),
    previous: previous.length, continued: decisions.filter((d) => d === "sigue").length, undecided: decisions.filter((d) => d === "pendiente").length };
}

// Joins the pages of a reading: each page repeats the first one of the list with no cursor, so duplicates are removed.
export function merge(pages) {
  const [first] = pages, seen = { current: new Map(), previous: new Map() };
  for (const page of pages) for (const list of ["current", "previous"]) for (const row of page[list] ?? []) seen[list].set(row.work_item.id, row);
  return { ...first, current: [...seen.current.values()], previous: [...seen.previous.values()] };
}
