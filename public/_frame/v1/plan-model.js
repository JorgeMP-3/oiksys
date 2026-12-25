// OikSys frame v1 · Plan: the month read from Plane (nexo-planificador.v1), turned into what the page shows: what each
// campaign lacks to go out, how it stands against the calendar, and whose turn it is. No DOM, no text and no requests
// (tests/plan-model.test.mjs). A campaign is one root work item: its pieces are not enumerated, native completion does
// not prove approval, and what the read does not say is unknown, never done.
import { alerts, currentMonth, decision, nextOf, NO_BRAND, NO_MODEL, total, visibleRow } from "../../planner-model.js";

export const AREAS = ["accounts", "studio", "paid"], STEPS = ["offer", "legal", "piece", "ads"];
/** How a campaign stands, the most urgent first. */
export const STANDING = ["late", "tight", "preparing", "live", "paused", "finished", "cancelled"];
export const SHOWS = ["all", "late", "tight", "pending", "live", "alerts", "undecided"];
const DAY_MS = 86400_000, SOON = 3, OFFER_ENDS = 7;
const daysTo = (day, today) => (day && today ? Math.round((Date.parse(day + "T12:00:00Z") - Date.parse(today + "T12:00:00Z")) / DAY_MS) : null);

// ── The chain of one campaign ──
const LEGAL = { generado: "done", aportado: "done", descuadre: "bad", faltan_datos: "stop", sin_plantilla: "stop", condicion_no_cumplida: "stop" };
/**
 * The four steps, each with what the read says (`state`) and how it is drawn (`mark`): "done" only where it is
 * established, "stop" where somebody has something to do, "bad" where it is wrong already, "now" while it is being made
 * and "" for what is still to come or not known.
 */
export function steps(row) {
  const active = row.ads?.active ?? 0, has = row.offer?.state === "available", group = row.state?.group;
  const offer = !has ? "missing" : row.offer.expired === true ? "expired" : row.offer.expired === false ? "available" : "undated";
  const legal = !has ? "waiting" : row.offer.legal_status ?? "unknown";
  const piece = row.phase === "production" ? "approved" : row.phase === "proposal_review" || row.phase === "final_review" ? "review"
    : group === "cancelled" ? "cancelled" : row.phase ? row.phase : group === "completed" ? "completed" : "unknown";
  const ads = row.ads == null ? "unknown" : active > 0 ? "running" : row.ads.linked > 0 ? "paused" : "missing";
  const made = piece === "approved" || piece === "completed";
  return [
    { id: "offer", state: offer, mark: offer === "available" ? "done" : offer === "expired" && active ? "bad" : "stop" },
    { id: "legal", state: legal, mark: LEGAL[legal] ?? "" },
    { id: "piece", state: piece, mark: made ? "done" : piece === "review" || piece === "producing" ? "now" : ["needs_information", "needs_attention"].includes(piece) ? "stop" : "" },
    { id: "ads", state: ads, mark: ads === "running" ? "done" : ads === "missing" && made && offer === "available" ? "stop" : "" },
  ];
}
const stepOf = (row, id) => steps(row).find((step) => step.id === id);
// What is not known, what waits for another step and what was stopped on purpose is not something it lacks.
const NOT_LACKING = { legal: ["unknown", "waiting"], ads: ["unknown", "paused"] };
/** What it lacks to go out, in the order of the chain. */
export const lacks = (row) => steps(row).filter(({ id, state, mark }) => mark !== "done" && !NOT_LACKING[id]?.includes(state)).map(({ id }) => id);

/**
 * How it stands, and why. The day it goes out (`due_date`) is not in today's read of Plane: without it, only the end of
 * the offer says that there is no time left.
 */
export function standing(row, today) {
  const ads = stepOf(row, "ads").state, left = daysTo(row.due_date, today), offer = row.offer?.state === "available" ? daysTo(row.offer.valid_until, today) : null;
  if (row.state?.group === "cancelled") return { id: "cancelled" };
  if (ads === "running") return { id: "live" };
  if (ads === "paused") return { id: "paused" };
  if (row.state?.group === "completed" && ads === "unknown") return { id: "finished" };
  if (left !== null && left < 0) return { id: "late", why: "due" };
  if (row.offer?.expired === true) return { id: "late", why: "offer" };
  if (left !== null && (left === 0 || left <= SOON && lacks(row).some((id) => id !== "ads"))) return { id: "tight", why: "due" };
  if (offer !== null && offer <= OFFER_ENDS) return { id: "tight", why: "offer" };
  return { id: "preparing" };
}

// ── Whose turn it is ──
/** What each area has to do about a campaign. Who waits for another area is told so, and not that it is their turn. */
export function tasksOf(row) {
  const [offer, legal, piece, ads] = steps(row).map((step) => step.state), out = [], add = (area, id) => out.push({ area, id });
  if (piece === "cancelled") return out;
  if (offer !== "available" && ads !== "paused") add("accounts", "offer-" + offer);
  if (LEGAL[legal] && LEGAL[legal] !== "done" && ads !== "paused") add("accounts", "legal");
  // With adverts linked the piece has already gone out: there is nothing left to prepare.
  if (piece === "completed" ? ads === "missing" : piece !== "approved" && !["running", "paused"].includes(ads)) add("studio", offer === "missing" ? "waiting" : piece);
  if (piece === "approved" && ads === "missing") add("paid", "publish");
  if (offer === "expired" && ads === "running") add("paid", "expired");
  return out;
}
const TASKS = ["offer-expired", "offer-missing", "offer-undated", "legal", "review", "needs_attention", "needs_information", "producing", "ready_for_design", "briefing", "completed", "unknown", "expired", "publish", "waiting"];

// ── The month ──
const brandOf = (row) => row.vehicle?.brand?.trim() || NO_BRAND, modelOf = (row) => (row.vehicle?.brand ? row.vehicle.model?.trim() || NO_MODEL : NO_BRAND);
/** Whether the campaign passes what the person has chosen. `list`: "current" or "previous". */
function passes(row, list, { value, filters, brand, model }) {
  const { show } = filters, own = show === "late" || show === "tight";
  return visibleRow(row, own ? { ...filters, show: "all" } : filters, nextOf(value, list)) && (!own || list === "current" && standing(row, value.today).id === show)
    && (!brand || brandOf(row) === brand) && (!brand || model === "all" || modelOf(row) === model);
}
const byDay = (today) => (a, b) => STANDING.indexOf(standing(a, today).id) - STANDING.indexOf(standing(b, today).id) || String(a.due_date ?? "9999").localeCompare(String(b.due_date ?? "9999")) || a.work_item.name.localeCompare(b.work_item.name, "es");
const rowsOf = (state, list) => (state.value[list] ?? []).filter((row) => passes(row, list, state)).sort(byDay(state.value.today));
export const narrowed = ({ filters, brand }) => [filters.type, filters.dealer, filters.show].filter((one) => one !== "all").length + Number(Boolean(brand));

/** The campaign of the month before that this one goes on from, when the read brings it. */
export const before = (value, row) => (value.previous ?? []).find((one) => one.continued?.id === row.work_item.id || row.origin?.id === one.work_item.id) ?? null;
/** Those of the month before that do not go on in a campaign that is already here: each one asks for a decision. */
const left = (state) => { const here = new Set((state.value.current ?? []).map((row) => row.work_item.id)); return rowsOf(state, "previous").filter((row) => !here.has(row.continued?.id)); };

/** Client by client: its campaigns, those of the month before that nobody has decided, and whether it has a cycle. */
export function byClient(state) {
  const { value } = state, clients = new Map((value.projects ?? []).map(({ project, cycles }) => [project.id, { project, cycle: cycles?.current?.state === "available", rows: [], previous: [] }]));
  const of = (id) => clients.get(id) ?? clients.set(id, { project: { id, name: "" }, cycle: true, rows: [], previous: [] }).get(id);
  for (const row of rowsOf(state, "current")) of(row.project_id).rows.push(row);
  for (const row of left(state)) of(row.project_id).previous.push(row);
  return [...clients.values()].filter((one) => !narrowed(state) || one.rows.length || one.previous.length).sort((a, b) => a.project.name.localeCompare(b.project.name, "es"));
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
export const waiting = (state, area) => rowsOf(state, "current").filter((row) => tasksOf(row).some((task) => task.area === area && task.id !== "waiting")).length;
/** How many there are of each kind, whatever kind is being shown. */
export const kinds = (state) => Object.fromEntries(SHOWS.map((show) => { const one = { ...state, filters: { ...state.filters, show } }; return [show, rowsOf(one, "current").length + (["alerts", "undecided"].includes(show) ? left(one).length : 0)]; }));
/** The money and the leads of what is being shown, or null when they cannot be added. */
export const figuresOf = (state, list = "current") => { const sum = state.partial ? null : total(rowsOf(state, list)); return sum && !sum.mixed ? sum : null; };
/** The brands and the models there are in the two months. */
export function vehicles(value) {
  const all = new Map();
  for (const row of [...value.current ?? [], ...value.previous ?? []]) { const brand = brandOf(row); if (!all.has(brand)) all.set(brand, new Set()); if (brand !== NO_BRAND) all.get(brand).add(modelOf(row)); }
  return [...all].map(([brand, models]) => ({ brand, models: [...models].sort((a, b) => a.localeCompare(b, "es")) })).sort((a, b) => (a.brand === NO_BRAND) - (b.brand === NO_BRAND) || a.brand.localeCompare(b.brand, "es"));
}
/** One campaign of either month, with the list it is in. */
export function find(value, id) {
  for (const list of ["current", "previous"]) { const row = (value?.[list] ?? []).find((one) => one.work_item.id === id); if (row) return { row, list, project: (value.projects ?? []).find(({ project }) => project.id === row.project_id)?.project ?? { id: row.project_id, name: "" }, alerts: alerts(row), next: nextOf(value, list), choice: decision(row, nextOf(value, list)) }; }
  return null;
}

// ── The address: a copied one, Back and a refresh lead to the same place, and so do the ones people already have ──
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
export function planState(address, now = currentMonth()) {
  const url = new URL(address, "http://local.invalid"), q = url.searchParams, view = q.get("vista");
  const one = (name, allowed) => (allowed.includes(q.get(name)) ? q.get(name) : "all");
  let open = null;
  // «previous-» is from the page before this one, which kept the two months apart.
  try { open = /^#campaign-(?:previous-)?(.+)$/.exec(decodeURIComponent(url.hash))?.[1] ?? null; } catch { /* not an address of ours */ }
  return { month: MONTH.test(q.get("month")) ? q.get("month") : now, view: [...AREAS, "areas"].includes(view) ? view : "month", open, brand: q.get("brand"), model: q.get("model") || "all",
    filters: { type: one("type", ["vn", "vo"]), dealer: q.get("dealer") || "all", show: one("show", SHOWS) } };
}
export function planAddress(address, { month, view, open = null, brand, model, filters }, now = currentMonth()) {
  const url = new URL(address, "http://local.invalid");
  for (const [key, value] of Object.entries({ month: month === now ? null : month, vista: view === "month" ? null : view, brand, model: brand ? model : null, ...filters })) {
    if (value == null || value === "all") url.searchParams.delete(key); else url.searchParams.set(key, value);
  }
  url.hash = open ? `campaign-${open}` : "";
  return url.pathname + url.search + url.hash;
}
// A finished list restarts on the next response; its fresh cursor must not reopen pagination.
export function remainingCursors(previous, next = {}) {
  return Object.fromEntries(["current", "previous"].map((key) => [key, previous == null || previous[key] ? next?.[key] ?? null : null]));
}
