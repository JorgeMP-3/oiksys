// OikSys frame v1 · «Mi organización» (block `org.work`): the open pieces of the team, per person, decided from the
// answers of GET /api/sections/studio (nexo-estudio.v1 and v2) alone: `pending` (assignees, phase, due date) and
// `to_review` (reviewers). Both lists are paged by cursor, so a figure is a total only when its list was read to
// the end; otherwise it is a minimum and the block says so. A list that did not arrive is unknown, never zero.
// No DOM here.
const SCHEMAS = ["nexo-estudio.v1", "nexo-estudio.v2"];
// The name of each list here → the field of the answer that carries it (and of `next_cursor`).
const LISTS = { pending: "pending", review: "to_review" };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** How many reads of the section one load of Inicio makes at most: the first page and three more. */
export const ORG_READS = 4;
/** How long, from the start, further pages are still asked for: Inicio does not wait for a long team. */
export const ORG_BUDGET_MS = 8_000;

/**
 * Whether to ask for one more page, and how long to wait for it. The first page waits as the page of Estudio does;
 * a further one is asked only inside the budget and gets what is left of it. What is not read stays a minimum.
 * @param {number} reads    the reads already made
 * @param {number} elapsed  milliseconds since the first read started
 * @returns {number | null} the timeout of the next read, or null to stop
 */
export function orgNext(reads, elapsed) {
  if (reads === 0) return 65_000;
  return reads < ORG_READS && elapsed < ORG_BUDGET_MS ? Math.max(1_000, ORG_BUDGET_MS - elapsed) : null;
}

/**
 * What has been read so far, with one more answer. `state` is null for the first answer. A list is
 * `{ items, next, cut }`: `next` is the cursor of its next page and `cut` says a page of it could not be used; a
 * list that did not arrive in the first answer is null. A list with no page left is not touched again: an answer
 * asked for another list's page repeats this one's first page.
 * @returns the new state, or null when the answer is not the contract's (the caller keeps what it had)
 */
export function orgFold(state, value) {
  if (!SCHEMAS.includes(value?.schema_version)) return null;
  const folded = {};
  for (const [key, field] of Object.entries(LISTS)) {
    const before = state?.[key];
    if (state && !before?.next) { folded[key] = before ?? null; continue; }
    const raw = value[field], items = Array.isArray(raw) ? raw : raw?.items;
    if (raw?.error || raw?.state === "unavailable" || !Array.isArray(items)) { folded[key] = before ? { ...before, next: null, cut: true } : null; continue; }
    const cursor = value.next_cursor?.[field], given = typeof cursor === "string" && cursor !== "";
    // The cursor just sent, back again, would read the same page for ever: the list stops there, incomplete.
    const next = given && cursor !== before?.next ? cursor : null;
    folded[key] = { items: [...(before?.items ?? []), ...items], next, cut: given && !next };
  }
  return folded;
}

/** The query of the next read: the cursor of every list with a page left. Empty when everything was read. */
export function orgQuery(state) {
  const params = new URLSearchParams();
  for (const [key, field] of Object.entries(LISTS)) if (state?.[key]?.next) params.set("cursor_" + field, state[key].next);
  return params.toString();
}

/**
 * Piezas with the pieces of one person: the address that page defines (`?persona=<id>`, `opening` in
 * pieces-model.js), only for the kind of ID it accepts, a UUID. Anything else is no link.
 */
export const piecesOf = (page, id) => (typeof page === "string" && page && typeof id === "string" && UUID.test(id) ? `${page}?persona=${id.toLowerCase()}` : null);

/** Today as a piece's date is written (a day, not an instant), in the browser's own zone. */
export const dayOf = (now = new Date()) => new Intl.DateTimeFormat("sv-SE", { year: "numeric", month: "2-digit", day: "2-digit" }).format(now);

const personOf = (value) => {
  const id = typeof value?.id === "string" && value.id ? value.id : null, name = typeof value?.display_name === "string" && value.display_name.trim() ? value.display_name.trim() : null;
  return id || name ? { key: id ? "id:" + id.toLowerCase() : "name:" + name, id, name } : null;
};

/**
 * @param {ReturnType<typeof orgFold>} state  what was read (reading stopped: a list with `next` still has pages)
 * @param {{ today: string, page?: string }} o  today as YYYY-MM-DD and the address of Piezas
 * @returns {{ kind: "down" } | { kind: "empty" } | { kind: "ready",
 *   totals: { open: number | null, late: number | null, review: number | null },
 *   partial: { open: boolean, review: boolean }, missing: { open: boolean, review: boolean },
 *   people: { id: string | null, name: string | null, open: number | null, late: number | null, review: number | null, href: string | null }[],
 *   unassigned: { open: number | null, late: number | null, review: number | null } | null }}
 *   A figure is null when its list did not arrive. `partial` marks the figures that are a minimum. A piece counts
 *   once however many pages repeat it and once for each person assigned to it; it is late when its due date is
 *   before today. `people` goes from the most late pieces to the fewest, then open, then to review, then by name.
 */
export function orgBlock(state, { today, page } = {}) {
  const { pending = null, review = null } = state ?? {};
  if (!pending && !review) return { kind: "down" };
  const people = new Map(), seen = new Set();
  const rowOf = (value) => {
    const person = personOf(value);
    if (!person) return null;
    if (!people.has(person.key)) people.set(person.key, { id: person.id, name: person.name, open: pending ? 0 : null, late: pending ? 0 : null, review: review ? 0 : null, href: piecesOf(page, person.id) });
    return people.get(person.key);
  };
  const distinct = (list) => [...new Set((Array.isArray(list) ? list : []).map(rowOf).filter(Boolean))];
  const totals = { open: pending ? 0 : null, late: pending ? 0 : null, review: review ? 0 : null };
  let unassigned = null;
  const none = () => { unassigned ??= { open: pending ? 0 : null, late: pending ? 0 : null, review: review ? 0 : null }; };
  for (const item of pending?.items ?? []) {
    const id = item?.work_item?.id;
    if (typeof id === "string" && id) { if (seen.has(id)) continue; seen.add(id); }
    const late = DAY.test(item?.due_date) && DAY.test(today) && item.due_date < today, who = distinct(item?.assignees);
    totals.open++;
    if (late) totals.late++;
    if (!who.length) { none(); unassigned.open++; if (late) unassigned.late++; }
    for (const person of who) { person.open++; if (late) person.late++; }
  }
  for (const item of review?.items ?? []) {
    totals.review++;
    const who = distinct(item?.reviewers);
    // A review that nobody has counts below, so it is said here too.
    if (!who.length) { none(); unassigned.review++; }
    for (const person of who) person.review++;
  }
  const partial = { open: Boolean(pending && (pending.next || pending.cut)), review: Boolean(review && (review.next || review.cut)) };
  const missing = { open: !pending, review: !review };
  if (!totals.open && !totals.review && !partial.open && !partial.review && !missing.open && !missing.review) return { kind: "empty" };
  const order = (a, b) => (b.late ?? 0) - (a.late ?? 0) || (b.open ?? 0) - (a.open ?? 0) || (b.review ?? 0) - (a.review ?? 0) || (a.name ?? "").localeCompare(b.name ?? "", "es");
  return { kind: "ready", totals, partial, missing, people: [...people.values()].sort(order), unassigned };
}
