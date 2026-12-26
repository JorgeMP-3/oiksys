// OikSys frame v1 · Plan: the month read from Plane (nexo-planificador.v1), turned into what the page shows: what each
// campaign lacks to go out, how it stands against the calendar, and whose turn it is. No DOM, no text and no requests
// (tests/frame-plan-model.test.mjs). A campaign is one root work item: its pieces are not enumerated, native completion does
// not prove approval, and what the read does not say is unknown, never done.
import { alerts, brandOf, currentMonth, decision, modelOf, nextOf, total } from "../../planner-model.js";

export const AREAS = ["accounts", "studio", "paid"], STEPS = ["offer", "legal", "piece", "ads"];
/** How a campaign stands, the most urgent first. */
export const STANDING = ["late", "tight", "preparing", "live", "paused", "finished", "cancelled", "unknown"];
export const SHOWS = ["all", "late", "tight", "pending", "live", "alerts", "undecided"];
/** What a month can be narrowed by. The product is the brand and the model of its offer, when Plane has them. */
export const EVERY = Object.freeze({ project: "all", show: "all", type: "all", brand: "all", model: "all" });
const DAY_MS = 86400_000, SOON = 3, OFFER_ENDS = 7;
const daysTo = (day, today) => (day && today ? Math.round((Date.parse(day + "T12:00:00Z") - Date.parse(today + "T12:00:00Z")) / DAY_MS) : null);

// ── The chain of one campaign ──
const LEGAL = { generado: "done", aportado: "done", descuadre: "bad", faltan_datos: "stop", sin_plantilla: "stop", condicion_no_cumplida: "stop" };
// The phases of Plane the page has words for. Who reviews has to tell the two reviews apart. Any other one is not known here.
const REVIEWS = ["proposal_review", "final_review"], PHASES = [...REVIEWS, "briefing", "needs_information", "ready_for_design", "producing", "needs_attention"];
/**
 * The four steps, each with what the read says (`state`) and how it is drawn (`mark`): "done" only where it is
 * established, "stop" where somebody has something to do, "bad" where it is wrong already, "now" while it is being made
 * and "" for what is still to come or not known.
 */
export function steps(row) {
  const active = row.ads?.active ?? 0, has = row.offer?.state === "available", group = row.state?.group;
  const offer = !has ? "missing" : row.offer.expired === true ? "expired" : row.offer.expired === false ? "available" : "undated";
  const legal = !has ? "waiting" : row.offer.legal_status ?? "unknown";
  const piece = group === "cancelled" ? "cancelled" : row.phase === "production" ? "approved" : PHASES.includes(row.phase) ? row.phase : group === "completed" ? "completed" : "unknown";
  const ads = active > 0 ? "running" : row.ads?.linked === 0 ? "missing" : row.ads?.linked > 0 && row.ads.active === 0 ? "paused" : "unknown";
  const made = piece === "approved" || piece === "completed";
  return [
    { id: "offer", state: offer, mark: offer === "available" ? "done" : offer === "expired" && active ? "bad" : "stop" },
    { id: "legal", state: legal, mark: LEGAL[legal] ?? "" },
    { id: "piece", state: piece, mark: made ? "done" : REVIEWS.includes(piece) || piece === "producing" ? "now" : ["needs_information", "needs_attention"].includes(piece) ? "stop" : "" },
    { id: "ads", state: ads, mark: ads === "running" ? "done" : ads === "missing" && made && offer === "available" ? "stop" : "" },
  ];
}
// What is not known, what waits for another step and what was stopped on purpose is not something it lacks.
const NOT_LACKING = { legal: ["unknown", "waiting"], ads: ["unknown", "paused"] };
/**
 * What Plane calls the state of a piece without a phase, or null. What is finished or cancelled says so here, with that
 * name beside it: a state named «Aprobada» does not prove an approval.
 */
export const calledInPlane = (row) => (row.phase === "production" || PHASES.includes(row.phase) ? null : row.state?.name?.trim() || null);
/** What it lacks to go out, in the order of the chain. */
export const lacks = (row) => steps(row).filter(({ id, state, mark }) => mark !== "done" && !NOT_LACKING[id]?.includes(state)).map(({ id }) => id);

/**
 * How it stands, and why. The day it goes out (`due_date`) is not in today's read of Plane: without it, only the end of
 * the offer says that there is no time left.
 */
export function standing(row, today) {
  const ads = steps(row)[3].state, left = daysTo(row.due_date, today), offer = row.offer?.state === "available" ? daysTo(row.offer.valid_until, today) : null;
  if (row.state?.group === "cancelled") return { id: "cancelled" };
  if (ads === "running") return { id: "live" };
  if (ads === "paused") return { id: "paused" };
  if (ads === "unknown") return { id: row.state?.group === "completed" ? "finished" : "unknown" };
  if (left !== null && left < 0) return { id: "late", why: "due" };
  if (row.offer?.expired === true) return { id: "late", why: "offer" };
  if (left !== null && (left === 0 || left <= SOON && lacks(row).some((id) => id !== "ads"))) return { id: "tight", why: "due" };
  if (offer !== null && offer >= 0 && offer <= OFFER_ENDS) return { id: "tight", why: "offer" };
  return { id: "preparing" };
}

// ── Whose turn it is ──
/** What each area has to do about a campaign. Who waits for another area is told so, and not that it is their turn. */
export function tasksOf(row) {
  const [offer, legal, piece, ads] = steps(row).map((step) => step.state), out = [], add = (area, id) => out.push({ area, id });
  if (piece === "cancelled") return out;
  if (offer !== "available") add("accounts", "offer-" + offer);
  if (LEGAL[legal] && LEGAL[legal] !== "done") add("accounts", "legal");
  // With adverts linked the piece has already gone out: there is nothing left to prepare.
  if (piece !== "approved" && !["running", "paused"].includes(ads)) add("studio", offer === "missing" ? "waiting" : piece);
  if (piece === "approved" && ads === "missing") add("paid", out.length ? "blocked" : "publish");
  if (offer === "expired" && ads === "running") add("paid", "expired");
  return out;
}
const TASKS = ["offer-expired", "offer-missing", "offer-undated", "legal", "final_review", "proposal_review", "needs_attention", "needs_information", "producing", "ready_for_design", "briefing", "completed", "unknown", "expired", "publish", "blocked", "waiting"];

// ── The month ──
function passes(row, list, { value, filters }) {
  const { show, project, type, brand, model } = { ...EVERY, ...filters };
  if (project !== "all" && row.project_id !== project || type !== "all" && row.vn_vo !== type) return false;
  if (brand !== "all" && brandOf(row) !== brand || model !== "all" && modelOf(row) !== model) return false;
  if (show === "alerts") return alerts(row).length > 0;
  if (show === "undecided") return decision(row, nextOf(value, list)).id === "pendiente";
  if (show === "pending") return steps(row)[3].state === "missing" && row.state?.group !== "cancelled";
  // An advert of last month that is still running is still being paid for.
  if (list === "previous") return show === "all" || show === "live" && row.ads?.active > 0;
  return show === "all" || standing(row, value.today).id === show;
}
const byDay = (today) => (a, b) => STANDING.indexOf(standing(a, today).id) - STANDING.indexOf(standing(b, today).id) || String(a.due_date ?? "9999").localeCompare(String(b.due_date ?? "9999")) || a.work_item.name.localeCompare(b.work_item.name, "es");
const rowsOf = (state, list) => (state.value[list] ?? []).filter((row) => passes(row, list, state)).sort(byDay(state.value.today));
export const narrowed = ({ filters }) => Object.values(filters).filter((one) => one !== "all").length;

/** The campaign of the month before that this one goes on from, when the read brings it. */
export const before = (value, row) => (value.previous ?? []).find((one) => one.continued?.id === row.work_item.id || row.origin?.id === one.work_item.id) ?? null;
/**
 * Those of the month before that do not go on in a campaign that is already here: each one asks for a decision. And those
 * that do go on but have something wrong: nothing in the row of the new one says it.
 */
const left = (state) => {
  const prior = new Set(state.value.current.map((row) => before(state.value, row)?.work_item.id));
  return rowsOf(state, "previous").filter((row) => !prior.has(row.work_item.id) || alerts(row).length > 0);
};

/** How many campaigns each choice of «Cómo van» would leave, with the other filters as they are. */
export const countsOf = (state) => Object.fromEntries(SHOWS.map((show) => { const own = { ...state, filters: { ...state.filters, show } }; return [show, rowsOf(own, "current").length + left(own).length]; }));
/** What became of the campaigns of the month before: how many there were, go on in this one and wait for a decision. */
export function carriedOf(state) {
  const next = state.value.month, choices = rowsOf({ ...state, filters: { ...state.filters, show: "all" } }, "previous").map((row) => decision(row, next).id);
  return { of: choices.length, on: choices.filter((id) => id === "sigue").length, undecided: choices.filter((id) => id === "pendiente").length };
}
/** What there is to choose from: the types and the products of the campaigns of both months, by name. */
export function choicesOf({ current = [], previous = [] }) {
  const rows = [...current, ...previous], byName = (a, b) => a.localeCompare(b, "es"), brands = new Map();
  for (const row of rows) if (row.vehicle?.brand?.trim()) { const brand = brandOf(row); brands.set(brand, (brands.get(brand) ?? new Set()).add(modelOf(row))); }
  const loose = brands.size > 0 && rows.some((row) => !row.vehicle?.brand?.trim());
  return { types: [...new Set(rows.map((row) => row.vn_vo).filter(Boolean))].sort(byName), loose,
    products: [...brands].sort(([a], [b]) => byName(a, b)).map(([brand, models]) => ({ brand, models: [...models].sort(byName) })) };
}

/** The name of a client, or the short one of its project in Plane. */
export const nameOf = (project) => project?.name || project?.identifier || "";
/** Client by client: its campaigns, those of the month before that nobody has decided, and whether it has a cycle. */
export function byClient(state) {
  const { value } = state, clients = new Map((value.projects ?? []).map(({ project, cycles }) => [project.id, { project, cycle: cycles?.current?.state !== "missing", rows: [], previous: [] }]));
  const of = (id) => clients.get(id) ?? clients.set(id, { project: { id, name: "" }, cycle: true, rows: [], previous: [] }).get(id);
  for (const row of rowsOf(state, "current")) of(row.project_id).rows.push(row);
  for (const row of left(state)) of(row.project_id).previous.push(row);
  const rank = (one) => one.rows.length ? STANDING.indexOf(standing(one.rows[0], value.today).id) : STANDING.length;
  return [...clients.values()].filter((one) => one.rows.length || one.previous.length || (narrowed({ filters: { ...state.filters, project: "all" } }) === 0 && ["all", one.project.id].includes(state.filters.project))).sort((a, b) => rank(a) - rank(b) || nameOf(a.project).localeCompare(nameOf(b.project), "es"));
}
/** The same month by what presses: what somebody looks at on the phone. */
export function byStanding(state) {
  const rows = rowsOf(state, "current"), previous = left(state);
  return [...STANDING.map((id) => ({ id, rows: rows.filter((row) => standing(row, state.value.today).id === id) })), { id: "previous", rows: previous }].filter((group) => group.rows.length);
}
/** What an area has to do this month, by what it is. */
export function byTask(state, area) {
  const rows = rowsOf(state, "current").map((row) => ({ row, tasks: tasksOf(row).filter((task) => task.area === area) }));
  return TASKS.map((id) => ({ id, rows: rows.filter(({ tasks }) => tasks.some((task) => task.id === id)).map(({ row }) => row) })).filter((group) => group.rows.length);
}
/** How many campaigns wait for each area, without those that wait for another one. */
export const waiting = (state, area) => rowsOf(state, "current").filter((row) => tasksOf(row).some((task) => task.area === area && task.id !== "waiting" && task.id !== "blocked")).length;
/**
 * The spend and the leads of some campaigns of the month, or of all that are seen. One whose reading is missing is not a
 * zero: it stays out of the sum, and `without` says how many there are. `mixed`: they cannot be added up. Null: with
 * pages still to be read, no sum is true.
 */
export function figuresOf(state, rows = rowsOf(state, "current")) {
  if (state.partial) return null;
  const whole = rows.filter(({ results }) => results?.every((group) => group.spend != null && Number.isFinite(group.leads)));
  return { spend: null, leads: null, cpl: null, mixed: false, ...total(whole), without: rows.length - whole.length };
}
/** One campaign of either month, with the list it is in. */
export function find(value, id) {
  for (const list of ["current", "previous"]) { const row = (value?.[list] ?? []).find((one) => one.work_item.id === id); if (row) return { row, list, project: (value.projects ?? []).find(({ project }) => project.id === row.project_id)?.project ?? { id: row.project_id, name: "" }, alerts: alerts(row), next: nextOf(value, list), choice: decision(row, nextOf(value, list)) }; }
  return null;
}

// ── The address: a copied one, Back and a refresh lead to the same place, and so do the ones people already have ──
const MONTH = /^[1-9]\d{3}-(0[1-9]|1[0-2])$/;
export function planState(address, now = currentMonth()) {
  const url = new URL(address, "http://local.invalid"), q = url.searchParams, view = q.get("vista");
  const one = (name, allowed) => (allowed.includes(q.get(name)) ? q.get(name) : "all");
  let open = null;
  // «previous-» is from the page before this one, which kept the two months apart.
  try { open = /^#campaign-(?:previous-)?(.+)$/.exec(decodeURIComponent(url.hash))?.[1] ?? null; } catch { /* not an address of ours */ }
  return { month: MONTH.test(q.get("month")) ? q.get("month") : now, view: [...AREAS, "areas"].includes(view) ? view : "month", open,
    filters: { project: q.get("proyecto") || q.get("dealer") || "all", show: one("show", SHOWS), type: one("type", ["vn", "vo"]), brand: q.get("brand") || "all", model: q.get("model") || "all" } };
}
export function planAddress(address, { month, view, open = null, filters }, now = currentMonth()) {
  const url = new URL(address, "http://local.invalid");
  const { project, ...own } = { ...EVERY, ...filters };
  // A campaign is of one month: its link says which, or next month it would lead to nothing.
  for (const [key, value] of Object.entries({ month: month === now && !open ? null : month, vista: view === "month" ? null : view, dealer: null, proyecto: project, ...own })) {
    if (value == null || value === "all") url.searchParams.delete(key); else url.searchParams.set(key, value);
  }
  url.hash = open ? `campaign-${open}` : "";
  return url.pathname + url.search + url.hash;
}
// A finished list restarts on the next response; its fresh cursor must not reopen pagination.
export function remainingCursors(previous, next = {}) {
  return Object.fromEntries(["current", "previous"].map((key) => [key, previous == null || previous[key] ? next?.[key] ?? null : null]));
}
