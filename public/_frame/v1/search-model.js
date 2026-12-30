// OikSys frame v1 · the decisions of the search box, kept apart from the DOM so tests/ can run them
// (docs/contracts/oiksys-busqueda-v1.md is what the BFF answers; search.js is the box).
import { clientPageOf } from "./client-id.js";

// The BFF takes 2 to 100 characters; the box asks WAIT ms after the last key and gives a request TIMEOUT ms.
export const MIN = 2, MAX = 100, WAIT = 200, TIMEOUT = 10_000;
// The BFF allows each session a burst of 10 searches and 5 a second (429 with Retry-After beyond that). One box
// asks at most once every WAIT ms, so it stays within that by itself; several tabs of one session may not.
// A 429 is asked again once, after what Retry-After says: RETRY_DEFAULT without it, and never more than RETRY_MAX.
export const RATE_PER_SECOND = 5, RETRY_DEFAULT = 1000, RETRY_MAX = 3000;
/** How long to wait before the one retry of a 429, in ms, from its Retry-After header (seconds). */
export function retryDelay(header) {
  const seconds = typeof header === "string" && /^\s*\d+(\.\d+)?\s*$/.test(header) ? Number(header) : NaN;
  return seconds > 0 ? Math.min(Math.round(seconds * 1000), RETRY_MAX) : RETRY_DEFAULT;
}
// The sources of oiksys-busqueda.v1, in the order their groups are shown.
export const SOURCES = ["clientes", "herramientas", "respuestas"];
// Of each group, how many are shown: the same that the BFF gives of each source.
export const MOST = 10;

// What is asked for the text in the box: trimmed, and nothing with fewer than MIN characters.
export function queryOf(text) {
  const query = String(text ?? "").trim().slice(0, MAX);
  return query.length >= MIN ? query : "";
}
// Each server knows its sources. An older one rejects an explicit request for `respuestas`.
export const searchUrl = (query) => `/api/bff/v1/buscar?q=${encodeURIComponent(query)}`;

// A result goes where the contract says, and only inside the portal: a path of this origin.
const inside = (url) => typeof url === "string" && /^\/(?![/\\])/.test(url);

/**
 * The answer of the BFF as the box shows it. A source that failed, or that the answer does not bring, is named
 * as failed: it is never an empty group that would read as «nothing exists». `sin_permiso` shows nothing.
 * In the frame a client goes to its own page (`clients`: the address of Clients in pages.js) when its ID is an
 * OikSys client ID; any other result keeps the address the BFF gives.
 * @param {{ clients?: string }} [o]
 * @returns {{ groups: { id: string, items: { title: string, url: string, context: string, previous?: boolean }[] }[], failed: string[],
 *   more: string[], total: number, down: boolean, mark?: string }}  down: no source answered; mark: what this person may do now, as the BFF writes it.
 */
export function resultsOf(body, { clients } = {}) {
  if (!Array.isArray(body?.fuentes)) throw new Error("search_answer");
  const groups = [], failed = [], more = [];
  // The two original sources are required. On an older server the third one does not exist.
  const sources = SOURCES.filter(id => id !== "respuestas" || body.fuentes.some(entry => entry?.fuente === id));
  for (const id of sources) {
    const section = body.fuentes.find((entry) => entry?.fuente === id);
    if (section?.estado === "sin_permiso") continue;
    if (!section || !["ok", "parcial"].includes(section.estado) || !Array.isArray(section.resultados)) { failed.push(id); continue; }
    const items = section.resultados.map((result) => ({ result, url: (id === "clientes" && clientPageOf(result?.id, clients)) || result?.url }))
      .filter(({ result, url }) => typeof result?.titulo === "string" && result.titulo.trim() && inside(url))
      .map(({ result, url }) => ({ title: result.titulo.trim(), url, context: typeof result.contexto === "string" ? result.contexto.trim() : "",
        ...(id === "respuestas" && result.anterior === true ? { previous: true } : {}) }));
    if (items.length) groups.push({ id, items });
    if (section.estado === "parcial") more.push(id);
  }
  return { groups, failed, more, total: count(groups), down: failed.length === sources.length, ...(typeof body.permisos === "string" ? { mark: body.permisos } : {}) };
}
const count = (groups) => groups.reduce((sum, group) => sum + group.items.length, 0);

/**
 * The answer of the BFF with what waits for this person (search-waiting.js), which goes after the clients: whoever writes the
 * name of a client wants the client first, and then what there is of it.
 */
export function together(found, own) {
  const at = found.groups[0]?.id === "clientes" ? 1 : 0, groups = [...found.groups.slice(0, at), ...own.groups, ...found.groups.slice(at)];
  return { ...found, groups, total: count(groups), failed: [...found.failed, ...own.failed], more: [...found.more, ...own.more], partial: own.partial, pending: own.pending,
    down: found.down && !own.groups.length && !own.pending.length };
}
/** The groups in the order they already have on screen (`placed`, their ids), and after them the ones that come later: nothing moves under whoever is about to press. */
export const inPlace = (groups, placed) => [...placed.flatMap((id) => groups.filter((group) => group.id === id)), ...groups.filter((group) => !placed.includes(group.id))];

/**
 * The line above the results, in the words of es.js (`search`). `quiet`: it only counts the results, which the
 * list already shows, so it is for who cannot see the list.
 */
export function noteOf(found, t) {
  if (found.down) return { text: t.failed, quiet: false };
  // The BFF says its sources by their id. The rest come with their name.
  const { partial = [], pending = [] } = found, names = (ids) => ids.map((id) => (Object.hasOwn(t.groups, id) ? t.groups[id] : id)).join(", ");
  // While somebody has not answered, or could not, nobody knows that there is nothing: only that there is nothing in the rest.
  const none = found.total === 0, unknown = pending.length || found.failed.length;
  const parts = none && unknown ? [] : [none ? t.empty : found.total === 1 ? t.one : `${found.total} ${t.many}`];
  if (pending.length) parts.push(`${t.still} ${names(pending)}`);
  if (found.failed.length) parts.push(`${t.failedIn} ${names(found.failed)}`);
  if (none && found.failed.length && !pending.length) parts.push(t.rest);
  if (partial.length) parts.push(`${t.partial} ${names(partial)}`);
  if (found.more.length) parts.push(`${t.more} ${names(found.more)}`);
  return { text: parts.join(". ") + (parts.length > 1 ? "." : ""), quiet: found.total > 0 && parts.length === 1 };
}

// The pages source: what the person can open without asking anyone, found in the browser. At most PAGES_MAX.
export const PAGES_GROUP = "pages", PAGES_MAX = 5;
// Lower case and without accents, so «guias» finds «Guías».
export const fold = (text) => String(text ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const wordsOf = (text) => fold(text).split(/[^a-z0-9]+/).filter(Boolean);

/**
 * Every page the box can lead to: the entries of this person's menu (so only what they may see), then the
 * views of Ayuda, the list of everything, the person's own page (My profile), the application sheets and written guides of pages.js that have a name in
 * es.js (`search.pages`), and the guides of Guías, recorded or not.
 * @param {object | null} menu  the whole list the server wrote for this person (`catalogue`, and `news`), what menuFor returned, or
 *   null while it is not known
 * @param {Record<string, string>} pages  pages.js
 * @param {object} t  the `search` words of es.js; @param {object} [groups]  the menu's group titles
 * @param {Record<string, { title: string, video: boolean }> | null} [guides]  /guias/titles.json, or null while it is not known
 * @returns {{ title: string, url: string, context: string }[]}  one per address, inside the portal only
 */
export function pagesOf(menu, pages, t, groups = {}, guides = null) {
  const all = [], seen = new Set();
  const add = (title, url, context = "", also = "") => {
    if (typeof title !== "string" || !title.trim() || !inside(url) || seen.has(url)) return;
    seen.add(url);
    all.push({ title: title.trim(), url, context, ...(also ? { also } : {}) });
  };
  for (const group of menu?.catalogue ?? []) for (const item of group.items) add(item.label, item.href, group.id === "pages" ? "" : groups[group.id] ?? "", t.also?.[item.id]);
  // The views of Ayuda with an address of their own, for who has them, and the list of everything they may open.
  const listed = new Map((menu?.catalogue ?? []).flatMap((group) => group.items.map((item) => [item.id, item]))), help = listed.get("guias");
  if (help) for (const [id, title, view, also] of t.views ?? []) if (id === "news" ? menu.news === true : listed.has(id)) add(title, `${help.href}?ver=${view}`, help.label, also);
  if (listed.size) { add(t.all, pages?.all, "", t.also?.all); if (help && pages?.conexiones) add(t.connections, `${help.href}?abrir=conexiones`, help.label); }
  for (const item of menu?.top ?? []) add(item.label, item.href);
  for (const area of menu?.areas ?? []) for (const item of area.items) add(item.label, item.href, groups[area.id] ?? "");
  for (const item of menu?.tools ?? []) add(item.label, item.href, groups.tools ?? "");
  for (const item of menu?.foot ?? []) add(item.label, item.href);
  // My profile is not an entry of the menu (it is the link under it) and every person has it.
  add(t.profile, pages?.perfil);
  for (const item of menu?.help ?? []) add(item.label, item.href, groups.help ?? "");
  for (const [key, url] of Object.entries(pages ?? {})) {
    const kind = /^(app|guia|conectar)-/.exec(key)?.[1];
    if (kind) add(t.pages?.[key], url, kind === "app" ? t.sheet : t.guide);
  }
  // Each one is a place of Guías (render-frame.mjs gives its card this anchor): a video, or its steps in writing.
  if (pages?.guias) for (const [id, guide] of Object.entries(guides ?? {})) add(guide?.title, `${pages.guias}#v-${id}`, guide?.video === true ? t.video : t.guide);
  return all;
}

/**
 * The pages a query finds: every word of the query starts a word of the title, or of what else that page is
 * called (`also`), whatever the accents and the case. Nothing under MIN letters; at most PAGES_MAX, in the order of `all`.
 */
export function pagesFor(all, text) {
  const asked = wordsOf(queryOf(text));
  if (!asked.length) return [];
  return all.filter((page) => { const words = wordsOf(`${page.title} ${page.also ?? ""}`); return asked.every((word) => words.some((own) => own.startsWith(word))); }).slice(0, PAGES_MAX);
}

/** The BFF's answer without what the pages source already shows (a tool of the menu is one result, not two). */
export function withoutPages(found, shown) {
  const urls = new Set(shown.map((page) => page.url));
  const groups = found.groups.map((group) => ({ ...group, items: group.items.filter((item) => !urls.has(item.url)) })).filter((group) => group.items.length);
  return { ...found, groups, total: count(groups) + shown.length };
}

// ↓ and ↑ over `count` results, going round; -1 is «none».
export function step(index, count, by) {
  if (!count) return -1;
  if (index < 0) return by > 0 ? 0 : count - 1;
  return (index + by + count) % count;
}
