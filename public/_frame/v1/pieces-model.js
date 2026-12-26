// OikSys frame v1 · Group Studio cards by stage and determine which counts are complete.
// Read pending and to_review from GET /api/sections/studio and ready_to_publish from GET /api/sections/paid.
import { displayDate } from "../../display-dates.js";
import { blockOf } from "./dept-model.js";
import { oldest, pieceKeyOf, versionOf } from "./home-model.js";

// The path of a piece, in order. «Published» is not here: no read says it today.
export const COLUMNS = ["todo", "doing", "review", "approved"];
// The list each column is built from, and the section that carries it.
export const SOURCE = { todo: "pending", doing: "pending", review: "to_review", approved: "ready_to_publish" };
export const SECTION = { pending: "studio", to_review: "studio", ready_to_publish: "paid" };

// `phase` of a row of `pending` (Plane, nexo_estudio.py) → its column. Plane folds the native phases
// generating_proposal, proposal_review, producing_deliverables and final_review into `producing`, so a piece
// waiting for review also comes in `pending`: flowOf takes it out of «doing» when `to_review` lists it.
const PHASE_COLUMN = { briefing: "todo", needs_information: "todo", ready_for_design: "todo", producing: "doing", needs_attention: "doing" };
/** A phase this page does not know is open work: it is shown in progress, never dropped. */
export const columnOfPhase = (phase) => PHASE_COLUMN[phase] ?? "doing";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * How a link opens the page: `?mias=1` (the person's own pieces), `?persona=<id>` (one person's) and
 * `?vista=rendimiento` (the second view). Anything else is ignored: the page opens as usual.
 * @returns {{ view: "flow" | "performance", who: string }}  who: "0" the team, "1" mine, or a person's id
 */
export function opening(search) {
  const params = new URLSearchParams(search), person = params.get("persona") ?? "";
  return { view: params.get("vista") === "rendimiento" ? "performance" : "flow",
    who: params.get("mias") === "1" ? "1" : UUID.test(person) ? person.toLowerCase() : "0" };
}

const DAY = /^\d{4}-\d{2}-\d{2}$/, KINDS = ["design", "video"];
const dayIn = (value) => (typeof value === "string" && DAY.test(value) && displayDate(value) ? value : "");

/**
 * The filters an address carries, so a filtered view can be shared and Back returns to the one before: who
 * (`?mias=1`, `?persona=<id>`), `?proyecto=<project id>`, `?tipo=design|video`, `?desde=` and `?hasta=` (days). What
 * is not one of those values is ignored, never sent on: the filter is then as the page opens.
 * @returns {{ who: string, project_id: string, kind: string, from: string, to: string }}
 */
export function filtersOf(search) {
  const params = new URLSearchParams(search), project = params.get("proyecto") ?? "", kind = params.get("tipo") ?? "";
  return { who: opening(search).who, project_id: UUID.test(project) ? project.toLowerCase() : "", kind: KINDS.includes(kind) ? kind : "all",
    from: dayIn(params.get("desde")), to: dayIn(params.get("hasta")) };
}

/**
 * The address of a view with its filters: the query string that `opening` and `filtersOf` read back, in one order,
 * and "" for the page as it opens. A filter that says nothing is not written.
 * @param {"flow" | "performance"} view
 * @param {{ who?: string, project_id?: string, kind?: string, from?: string, to?: string }} filters
 */
export function pieceAddress(view, { who = "0", project_id = "", kind = "all", from = "", to = "" } = {}) {
  const params = new URLSearchParams();
  if (view === "performance") params.set("vista", "rendimiento");
  if (who === "1") params.set("mias", "1");
  else if (UUID.test(who)) params.set("persona", who.toLowerCase());
  if (UUID.test(project_id)) params.set("proyecto", project_id.toLowerCase());
  if (KINDS.includes(kind)) params.set("tipo", kind);
  if (dayIn(from)) params.set("desde", from);
  if (dayIn(to)) params.set("hasta", to);
  const text = params.toString();
  return text ? "?" + text : "";
}

/**
 * The query of each read for the filters of the page. Paid Media's read has no `kind`: the approved column cannot
 * be filtered by it, and `kind` says so.
 * @param {{ who?: string, project_id?: string, kind?: string, from?: string, to?: string }} filters
 */
export function queries({ who = "0", project_id = "", kind = "all", from = "", to = "" } = {}) {
  const shared = [];
  if (project_id) shared.push(["project_id", project_id]);
  if (who === "1") shared.push(["mine", "1"]);
  else if (who !== "0") shared.push(["assignee_ids", who]);
  if (from) shared.push(["from", from]);
  if (to) shared.push(["to", to]);
  const byKind = kind !== "all";
  return { studio: new URLSearchParams(byKind ? [...shared, ["kind", kind]] : shared).toString(), paid: new URLSearchParams(shared).toString(),
    chosen: shared.length > 0 || byKind, kind: byKind };
}

/** A list as the page holds it: the rows of every page read so far and the cursor of the next one. */
export const emptyList = () => ({ rows: [], cursor: null, down: false });

// What tells two rows of a list apart: the piece, and in review also what is reviewed (several formats of one piece).
const rowKey = (item) => (item?.work_item?.id ? [item.work_item.id, item.what ?? "", item.approval?.execution_id ?? ""].join("|") : null);

/**
 * Adds a page of a list to what the page already holds. A page that did not arrive is «not available», never
 * empty; if rows were already there they stay, with their cursor, so the next page can be asked again.
 */
export function addPage(list, value, cursor) {
  const block = blockOf(value);
  if (block.kind === "down") return list.rows.length ? list : { rows: [], cursor: null, down: true };
  const seen = new Set(list.rows.map(rowKey).filter(Boolean));
  const fresh = block.items.filter((item) => { const key = rowKey(item); return !key || (!seen.has(key) && seen.add(key)); });
  return { rows: [...list.rows, ...fresh], cursor: typeof cursor === "string" && cursor ? cursor : null, down: false };
}

const dayOf = (value) => (typeof value === "string" && displayDate(value.slice(0, 10)) ? value.slice(0, 10) : null);
const names = (people) => (Array.isArray(people) ? people.map((person) => person?.display_name).filter(Boolean).join(", ") : "");

/**
 * The card of a piece.
 * @param {"todo"|"doing"|"review"|"approved"} column
 * @param {object} item   the row of the read
 * @param {object} o
 * @param {string} o.today  the person's day, YYYY-MM-DD
 * @param {(href: unknown) => string | null} o.link  a link inside the installation's Plane, or null
 * @param {object} o.labels  the Spanish words (es.js → dept.flow.labels)
 * @param {object[]} [o.projects]  the person's projects (session.user.projects), to name the client
 * @param {object} [o.piece]  the same piece as `pending` gave it, when a review row does not carry kind, people or due date
 */
export function cardOf(column, item, { today, link, labels, projects = [], piece = null }) {
  const work = item.work_item ?? {}, own = piece ?? item;
  const identifier = item.project?.identifier ?? own.project?.identifier ?? (typeof work.key === "string" ? work.key.replace(/-\d+$/, "") : "");
  const project = projects.find((p) => (item.project?.id && p.id === item.project.id) || (identifier && p.identifier === identifier));
  // A due date is said of a piece that is still being made or reviewed, and so is «late»: an approved piece is
  // done, whatever date its row may carry.
  const dated = column !== "approved" && Object.hasOwn(own, "due_date");
  const due = dated ? dayOf(own.due_date) : null, assignees = names(own.assignees), reviewers = names(item.reviewers);
  const late = Boolean(due) && due < today;
  const since = dayOf(column === "approved" ? item.approved_at : item.since);
  return {
    key: rowKey(item),
    name: typeof work.name === "string" && work.name ? work.name : labels.untitled,
    href: link(item.href ?? work.href),
    client: project?.name || item.project?.name || own.project?.name || identifier || labels.noClient,
    kind: own.kind === "video" ? labels.video : own.kind === "design" ? labels.design : null,
    // Where exactly it is inside its column: the phase, or what waits for review.
    step: column === "review" ? (labels.what[item.what] ?? labels.review) : column === "approved" ? null : (labels.phases[item.phase] ?? labels.openWork),
    // Who has it: a review row and an approved one only say it when the read does.
    who: assignees ? labels.assigned(assignees) : Array.isArray(own.assignees) ? labels.unassigned : null,
    reviewers: reviewers ? labels.reviewers(reviewers) : null,
    due: due ? { iso: due, late, text: (late ? labels.late : labels.due)(displayDate(due)) } : dated ? { iso: null, late: false, text: labels.noDue } : null,
    since: since ? { iso: since, text: (column === "approved" ? labels.approvedOn : labels.since)(displayDate(since)) } : null,
    // The order inside a column: the earliest due date first (so what is late leads) and no date last; in review
    // and approved, what has waited longest.
    formats: Array.isArray(item.formats) && item.formats.length ? item.formats.join(" · ") : null,
    sort: column === "review" || column === "approved" ? since ?? "9999" : due ?? "9999",
    item,
  };
}

/**
 * The page: its columns, in the order of the flow.
 * @param {{ pending: object, review: object, approved: object | null }} lists  what addPage holds; `approved` is null
 *   for who may not read Paid Media: the column is then not shown.
 * @returns {{ key: string, state: "ready" | "down", cards: object[], count: { n: number, bound: "exact" | "atLeast" | "inView" } | null, more: boolean }[]}
 *   A count is «exact» when its list was read whole, «atLeast» while it has more pages, and only «inView» for
 *   «doing» while `to_review` is not whole: pieces not yet read there may still leave «doing».
 */
export function flowOf({ pending, review, approved }, context) {
  const inReview = new Set(review.rows.map((item) => item.work_item?.id).filter(Boolean));
  const pieces = new Map(pending.rows.filter((item) => item.work_item?.id).map((item) => [item.work_item.id, item]));
  const rows = {
    todo: pending.rows.filter((item) => columnOfPhase(item.phase) === "todo"),
    doing: pending.rows.filter((item) => columnOfPhase(item.phase) === "doing" && !inReview.has(item.work_item?.id)),
    review: review.rows,
    approved: approved?.rows ?? [],
  };
  const lists = { todo: pending, doing: pending, review, approved };
  const reviewWhole = !review.down && !review.cursor;
  return COLUMNS.filter((key) => lists[key]).map((key) => {
    const list = lists[key];
    if (list.down) return { key, state: "down", cards: [], count: null, more: false };
    const cards = rows[key].map((item) => cardOf(key, item, { ...context, piece: key === "review" ? pieces.get(item.work_item?.id) : null }))
      .sort((a, b) => (a.sort < b.sort ? -1 : a.sort > b.sort ? 1 : a.name.localeCompare(b.name, "es", { numeric: true })));
    const bound = key === "doing" && !reviewWhole ? "inView" : list.cursor ? "atLeast" : "exact";
    return { key, state: "ready", cards, count: { n: cards.length, bound }, more: Boolean(list.cursor) };
  });
}

// ── The page people work in (pieces-view.js) ─────────────────────────────────────────────────────────────────────
// The order of the list: first what waits for somebody's yes, then what is being made, what is to be made and, last, what
// has left Estudio. The path above it (COLUMNS) keeps the order a piece goes through.
export const GROUPS = ["review", "doing", "todo", "approved"];
const STEP_IN_ADDRESS = { todo: "hacer", doing: "curso", review: "revision", approved: "publicar" };

/** What the address says: the view, the step, the filters, the open piece and whether several are being approved. */
export function placeOf(search) {
  const params = new URLSearchParams(search), view = { rendimiento: "performance", equipo: "team" }[params.get("vista")] ?? "flow";
  // Half a period, or one that no read takes, is not asked for: every list would fail for it.
  const filters = filtersOf(search);
  return { view, step: COLUMNS.find((step) => STEP_IN_ADDRESS[step] === params.get("paso")) ?? "", filters: validDates(filters) ? filters : { ...filters, from: "", to: "" }, open: params.get("abre") || null, sheet: view === "flow" && params.get("aprobar") === "1" };
}
/** The query string of a place, with the rest of the address as it was (the choices of the proposal live there). */
export function addressOf(search, { view = "flow", step = "", filters = {}, open = null, sheet = false }) {
  const params = new URLSearchParams(search);
  for (const name of ["vista", "mias", "persona", "proyecto", "tipo", "desde", "hasta", "paso", "aprobar", "abre"]) params.delete(name);
  for (const [name, value] of new URLSearchParams(pieceAddress(view, filters))) params.set(name, value);
  for (const [name, value] of [["vista", view === "team" ? "equipo" : view === "performance" ? "rendimiento" : ""], ["paso", STEP_IN_ADDRESS[step]], ["aprobar", sheet ? "1" : ""], ["abre", open]]) if (value) params.set(name, value);
  const query = params.toString();
  return query ? "?" + query : "";
}

const text = (value) => (typeof value === "string" ? value.trim() : ""), people = (value) => (Array.isArray(value) ? value : []).map((one) => ({ id: text(one?.id).toLowerCase() || null, name: text(one?.display_name) })).filter((one) => one.name);
// What the server compares before it approves (src/format-approvals.mjs). One item that lacks some of it stops the whole request.
const COMPARED = ["project_id", "work_item_id", "execution_id", "expected_review_version", "expected_issue_revision", "artifact_sha256"];
/** Whether whoever approves may decide this piece here: a format, with all that is compared, that nothing blocks. `can`, when the server says it, counts too. */
const decidable = (item) => item.what === "format" && !item.blocked && COMPARED.every((name) => Object.hasOwn(item.approval ?? {}, name)) && (!Array.isArray(item.can) || item.can.includes("approve"));
/**
 * The list of the page: a group for each step that this person may read, in GROUPS' order, with its rows. A row has the
 * shape of the ones of Inicio (home-model.js), so the same actions and the same panel serve it.
 * @param {object} lists  what addPage holds; `pending` and `review` are null for who may not see Estudio, `approved` for who may not see Paid Media
 * @param {{ today: string, link: Function, projects: object[], words: object, approves: boolean, longest?: boolean }} o  longest: in review, the one that has waited longest goes first, and not the ones this person decides
 */
export function groupsOf(lists, { today, link, projects = [], words, approves = false, longest = false, now = Date.now() }) {
  const none = emptyList(), says = (texts) => texts, labels = { untitled: words.untitled, noClient: words.noClient, ...words.kinds, phases: words.phases, openWork: null, what: words.what, review: null, unassigned: words.unassigned, noDue: words.undated, assigned: says, reviewers: says, due: says, late: says, since: says, approvedOn: says };
  const columns = flowOf({ pending: lists.pending ?? none, review: lists.review ?? none, approved: lists.approved }, { today, link, labels, projects }).filter(({ key }) => (key === "approved" ? lists.approved : lists.pending));
  const pending = new Map((lists.pending?.rows ?? []).map((item) => [item.work_item?.id, item]));
  return GROUPS.flatMap((step) => columns.filter(({ key }) => key === step)).map((column) => ({ ...column, rows: column.cards.map((card) => {
    const { item } = card, own = column.key === "review" ? { ...pending.get(item.work_item?.id), ...item } : item, format = item.approval?.execution_id, blocked = format ? text(item.blocked) || null : null, decides = approves && decidable(item);
    return { key: pieceKeyOf(item), source: "pieces", id: format ?? null, step: column.key, title: card.name, name: card.name, href: card.href, kind: own.kind === "video" ? "video" : own.kind === "design" ? "design" : null,
      client: { id: item.client?.id ?? null, name: text(item.client?.name) || card.client }, people: people(own.assignees), assigned: Array.isArray(own.assignees), reviewers: people(item.reviewers), author: text(item.author?.display_name),
      format: text(item.format) || (Array.isArray(item.formats) ? item.formats.join(" · ") : ""), said: item.changes ? words.asked : blocked === "author" ? words.own : card.step, asked: item.changes?.text ? { text: text(item.changes.text), by: text(item.changes.by?.display_name), at: item.changes.at ?? null } : null,
      due: card.due?.iso ?? null, late: Boolean(card.due?.late), dated: Boolean(card.due), since: item.since ?? null, approvedAt: item.approved_at ?? null, body: text(item.note), preview: item.preview?.src ? item.preview : null, approval: item.approval ?? null, blocked,
      work: item.work_item?.id ?? null, delivery: link(item.delivery?.href), ...versionOf(item), approvedBy: text(item.approved_by?.display_name), undo: item.execution_id && Date.parse(item.undo_until) > now ? { id: item.execution_id, until: item.undo_until } : null,
      actions: [...(decides ? ["approve"] : []), ...(decides && item.can?.includes("changes") ? ["changes"] : []), ...(card.href ? ["openPlane"] : [])] };
  }).sort((x, y) => (longest && column.key === "review" ? oldest(x, y) : y.actions.includes("approve") - x.actions.includes("approve"))) }));
}
/** The people a read names, to choose one: who has a piece and who reviews it. */
export function peopleIn(lists, known = new Map()) {
  const all = new Map(known);
  for (const item of [...(lists.pending?.rows ?? []), ...(lists.review?.rows ?? []), ...(lists.approved?.rows ?? [])]) for (const one of people(item.assignees)) if (one.id) all.set(one.id, one.name);
  return all;
}

/** The clients a read names, for when the session has not brought its own list, and for the one of an address. */
export function clientsIn(lists, known = new Map()) {
  const all = new Map(known);
  for (const item of [...(lists.pending?.rows ?? []), ...(lists.review?.rows ?? []), ...(lists.approved?.rows ?? [])]) { const id = text(item.project?.id).toLowerCase(), name = text(item.project?.name) || text(item.project?.identifier); if (id && name) all.set(id, name); }
  return all;
}

const DAYS = (day, n) => new Date(Date.parse(day + "T12:00:00Z") + n * 86400_000).toISOString().slice(0, 10);
/** The period of the filters: the name of a known one, or «own». The read takes both days or none, and 180 at most. */
export const periodOf = ({ from, to }, today) => (!from && !to ? "30" : ["90", "180"].find((days) => to === today && from === DAYS(today, 1 - Number(days))) ?? "own");
/** The days of a period. The person's own begin as the ones that were set, `now`, and are changed from there. */
export const datesOf = (period, today, now = {}) => (period === "30" ? { from: "", to: "" } : period !== "own" ? { from: DAYS(today, 1 - Number(period)), to: today } : now.from && now.to ? { from: now.from, to: now.to } : { from: DAYS(today, -29), to: today });
export const validDates = ({ from, to }) => (!from && !to) || Boolean(from && to && from <= to && DAYS(from, 179) >= to);

/**
 * One row of «Rendimiento creativo», as figures: a figure without a reading is null, never zero. A piece has one row for
 * each of its adverts, so its identifier alone is not the key of a row.
 */
export function performanceRows(list, { link, words }) {
  return list.map((item, i) => { const own = item.metrics ?? {}, number = (value) => (value == null || value === "" || !Number.isFinite(Number(value)) ? null : Number(value)), period = dayIn(item.period?.from) && dayIn(item.period?.to) ? { from: item.period.from, to: item.period.to } : null;
    const advert = text(item.ad?.name ?? item.creative?.name), title = text(item.work_item?.name) || advert || text(item.name) || words.untitled;
    return { key: `${i}|${text(item.work_item?.id ?? item.href)}`, title, advert: advert === title ? "" : advert, client: text(item.client?.name ?? item.project?.name ?? item.project?.identifier), href: link(item.href ?? item.work_item?.href), currency: text(item.currency) || "EUR", period,
      verdict: ["bien", "vigilar", "mal"].includes(item.verdict?.state ?? item.verdict) ? item.verdict?.state ?? item.verdict : "sin_datos", ...Object.fromEntries(["spend", "impressions", "ctr", "leads", "cpl"].map((name) => [name, number(own[name])])) }; });
}
/** The period that all of them share, to say it once; null when each one has to say its own. */
export const onePeriod = (rows) => (rows[0]?.period && rows.every(({ period }) => period?.from === rows[0].period.from && period.to === rows[0].period.to) ? rows[0].period : null);
