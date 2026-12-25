// OikSys frame v1 · what the search box finds besides what the server searches (search.js): the pieces and the people. They
// are the lists this person already reads in Piezas and when giving somebody a task, so there is nothing new to allow. Each
// one is asked for once, when somebody searches; whoever has no such list is not told about it.
import PAGES from "./pages.js";
import { read } from "./dom.js";
import { pieceKeyOf } from "./home-model.js";

const text = (value) => (typeof value === "string" ? value.trim() : ""), UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** @param {object} body  GET /api/sections/studio @returns {{ title: string, url: string, context: string }[]} */
export function piecesOf(body, page) {
  if (!/^nexo-estudio\.v[12]$/.test(body?.schema_version)) throw new Error("studio");
  const seen = new Set();
  // What waits for review is also in `pending`: it is one piece, and it opens as Piezas has it.
  return ["to_review", "pending"].flatMap((list) => (Array.isArray(body[list]) ? body[list] : body[list]?.items ?? []).filter((item) => text(item?.work_item?.name) && (list === "to_review" || !seen.has(item.work_item.id))).map((item) => {
    seen.add(item.work_item.id);
    return { title: text(item.work_item.name), url: `${page}?abre=${encodeURIComponent(pieceKeyOf(item))}`, context: text(item.client?.name ?? item.project?.name) };
  }));
}
/** The people of `GET /api/work/v1/people`, each one where `to` says that their things are. */
export const peopleOf = (body, to) => (body?.people ?? []).filter((one) => UUID.test(one?.id) && text(one.name)).map((one) => ({ title: text(one.name), url: to.url(one.id), context: to.context }));

/**
 * @param {{ items: { id: string, href: string }[] }[]} catalogue  what this person may open
 * @param {object} t  the `search` words of es.js
 * @returns {{ id: string, rows: () => Promise<object[]> }[]}
 */
export function moreOf(catalogue, t, { get = read } = {}) {
  const has = (id) => catalogue.some((group) => group.items.some((item) => item.id === id)), absent = (error) => { if ([403, 404, 409].includes(error?.status)) return null; throw error; };
  // The pieces of a person say more of them than their permissions: that is where it leads when there are pieces.
  const to = has("studio") ? { url: (id) => `${PAGES.studio}?persona=${id}`, context: t.theirs } : has("administration") ? { url: (id) => `/equipo/?abre=${id}`, context: t.record } : null;
  return [...(has("studio") ? [{ id: "piezas", rows: () => get("/api/sections/studio").then((body) => piecesOf(body, PAGES.studio), absent) }] : []),
    ...(to ? [{ id: "personas", rows: () => get("/api/work/v1/people").then((body) => peopleOf(body, to), absent) }] : [])];
}
