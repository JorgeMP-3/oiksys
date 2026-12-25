// OikSys frame v1 · Group Studio cards by stage and determine which counts are complete.
// Read pending and to_review from GET /api/sections/studio and ready_to_publish from GET /api/sections/paid.
import { displayDate } from "../../display-dates.js";
import { blockOf } from "./dept-model.js";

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

// The views that are not the flow, each with the word that names it in the address.
const VIEW_IN_ADDRESS = [["performance", "rendimiento"], ["team", "equipo"]];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * How a link opens the page: `?mias=1` (the person's own pieces), `?persona=<id>` (one person's),
 * `?vista=rendimiento` (creative performance) and `?vista=equipo` («Mi organización»). Anything else is ignored: the
 * page opens as usual.
 * @returns {{ view: "flow" | "performance" | "team", who: string }}  who: "0" the team, "1" mine, or a person's id
 */
export function opening(search) {
  const params = new URLSearchParams(search), person = params.get("persona") ?? "";
  return { view: VIEW_IN_ADDRESS.find(([, name]) => name === params.get("vista"))?.[0] ?? "flow",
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
 * @param {"flow" | "performance" | "team"} view
 * @param {{ who?: string, project_id?: string, kind?: string, from?: string, to?: string }} filters
 */
export function pieceAddress(view, { who = "0", project_id = "", kind = "all", from = "", to = "" } = {}) {
  const params = new URLSearchParams();
  const vista = VIEW_IN_ADDRESS.find(([id]) => id === view)?.[1];
  if (vista) params.set("vista", vista);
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
    client: project?.name || identifier || labels.noClient,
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
