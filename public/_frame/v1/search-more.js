// OikSys frame v1 · what the search box finds besides what the server searches (search.js): the pieces and the people. They
// are the lists this person already reads in Piezas and when giving somebody a task, so there is nothing new to allow. Each
// one is asked for once, when somebody searches; whoever has no such list is not told about it.
import PAGES from "./pages.js";
import { read } from "./dom.js";
import { pieceKeyOf } from "./home-model.js";

const text = (value) => (typeof value === "string" ? value.trim() : ""), UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

const itemsOf = (body, list) => (Array.isArray(body[list]) ? body[list] : body[list]?.items ?? []);
/** @param {object} body  GET /api/sections/studio @returns {{ title: string, url: string, context: string }[]} */
export function piecesOf(body, page) {
  if (!/^nexo-estudio\.v[12]$/.test(body?.schema_version)) throw new Error("studio");
  const seen = new Set();
  // What waits for review is also in `pending`: it is one piece, and it opens as Piezas has it.
  return ["to_review", "pending"].flatMap((list) => itemsOf(body, list).filter((item) => text(item?.work_item?.name) && (list === "to_review" || !seen.has(item.work_item.id))).map((item) => {
    seen.add(item.work_item.id);
    return { title: text(item.work_item.name), url: `${page}?abre=${encodeURIComponent(pieceKeyOf(item))}`, context: text(item.client?.name ?? item.project?.name) };
  }));
}
const oneOf = (id, name, to) => ({ title: text(name), url: to.url(id), context: to.context }), known = (id, name) => UUID.test(id) && text(name);
/** The people who have one of those pieces, each one where their pieces are. */
export function teamOf(body, to) {
  const team = new Map(["to_review", "pending"].flatMap((list) => itemsOf(body, list)).flatMap((item) => item?.assignees ?? []).filter((one) => known(one?.id, one?.display_name)).map((one) => [one.id.toLowerCase(), one.display_name]));
  return [...team].map(([id, name]) => oneOf(id, name, to));
}
/** The people of `GET /api/work/v1/people`, each one where `to` says that their things are. */
export const peopleOf = (body, to) => (body?.people ?? []).filter((one) => known(one?.id, one?.name)).map((one) => oneOf(one.id, one.name, to));

/**
 * @param {{ items: { id: string, href: string }[] }[]} catalogue  what this person may open
 * @param {object} t  the `search` words of es.js
 * @returns {{ id: string, rows: () => Promise<{ rows: object[], cut?: boolean } | null> }[]}  `cut`: there are more than the server gives at once
 */
export function moreOf(catalogue, t, { get = read } = {}) {
  const has = (id) => catalogue.some((group) => group.items.some((item) => item.id === id)), absent = (error) => { if ([403, 404, 409].includes(error?.status)) return null; throw error; };
  // With Piezas, one answer says the pieces and who has them. In a company without them, the people of its own team have a record.
  if (has("studio")) {
    const asked = get("/api/sections/studio"), of = (rows) => () => asked.then((body) => ({ rows: rows(body), cut: ["to_review", "pending"].some((list) => Boolean(body.next_cursor?.[list])) }), absent);
    return [{ id: "piezas", rows: of((body) => piecesOf(body, PAGES.studio)) }, { id: "personas", rows: of((body) => teamOf(body, { url: (id) => `${PAGES.studio}?persona=${id}`, context: t.theirs })) }];
  }
  return has("administration") ? [{ id: "personas", rows: () => get("/api/work/v1/people").then((body) => ({ rows: peopleOf(body, { url: (id) => `/equipo/?abre=${id}`, context: t.record }) }), absent) }] : [];
}
