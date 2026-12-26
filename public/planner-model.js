// «Planificador» (nexo-planificador.v1): it groups and labels what Plane gives. It computes no new figures: the spending
// and the leads of a group are sums of what each piece brings in the same currency, and what is missing is said, it is
// never zero. No DOM, to test it with node --test.
import T from "./es.js";
const MONTHS = T.planner.months;
export const NO_BRAND = T.planner.noOffer, NO_MODEL = T.planner.noModel;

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
export const count = (value) => Number.isFinite(value) ? integer.format(value) : "—";
export const shortDate = (iso) => iso ? new Intl.DateTimeFormat("es-ES", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(iso + "T12:00:00Z")) : "";

// An alert only if there are active ads: the same as Paid Media warns of.
export function alerts(row) {
  const out = [], active = row.ads?.active ?? 0;
  if (active && row.offer?.state === "available" && row.offer.expired === true) out.push(T.planner.alertExpired);
  if (active && row.offer?.state === "available" && row.offer.expired == null) out.push(T.planner.alertUndated);
  if (row.offer?.legal_status === "descuadre") out.push(T.planner.legalMismatch);
  return out;
}

// The decision is not saved in Plane (v1): its effect is shown.
export function decision(row, nextMonth) {
  if (row.continued) return { id: "sigue", text: T.planner.continues(monthName(nextMonth)), tone: "good", link: row.continued };
  if (row.ads && row.ads.linked > 0 && row.ads.active === 0) return { id: "pausada", text: T.planner.paused, tone: "neutral" };
  if (row.ads?.active > 0) return { id: "pendiente", text: T.planner.undecided, tone: "warn" };
  return { id: "sin_clon", text: T.planner.notCloned(monthName(nextMonth)), tone: "neutral" };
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

export const brandOf = (row) => row.vehicle?.brand?.trim() || NO_BRAND;
export const modelOf = (row) => row.vehicle?.brand ? row.vehicle?.model?.trim() || NO_MODEL : NO_BRAND;
// The month in which a piece goes on: the chosen one for those of the previous month, the next one for those of the
// chosen month.
export const nextOf = (value, list) => list === "previous" ? value.month : shiftMonth(value.month, 1);

// Joins the pages of a reading: each page repeats the first one of the list with no cursor, so duplicates are removed.
export function merge(pages) {
  const [first] = pages, seen = { current: new Map(), previous: new Map() };
  for (const page of pages) for (const list of ["current", "previous"]) for (const row of page[list] ?? []) seen[list].set(row.work_item.id, row);
  return { ...first, current: [...seen.current.values()], previous: [...seen.previous.values()] };
}
