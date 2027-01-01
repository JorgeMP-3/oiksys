// OikSys frame v1 · the decisions of the search box, kept apart from the DOM so tests/ can run them
// (docs/contracts/oiksys-busqueda-v1.md is what the BFF answers; search.js is the box).
import { clientPageOf, refsOf } from "./client-id.js";
import { isCompany } from "./known-topics.js";
import { clean } from "./typed.js";
import { fold, formsOf, seen, wordsOf, writtenOf } from "./search-words.js";

export { fold };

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
// The sources of oiksys-busqueda.v1, in the order they are shown. An older server has only the two of `ALWAYS`.
export const SOURCES = ["clientes", "contactos", "respuestas", "herramientas", "personas"];
const ALWAYS = ["clientes", "herramientas"];
// Of each group, how many are shown: they are drawn large, and with more of them the rest would be out of sight.
export const MOST = 6;
/** A text of es.js with its names in place. */
export const fill = (text, values) => text.replace(/\{(\w+)\}/g, (mark, name) => values[name] ?? mark);
const sentences = (...parts) => parts.filter(Boolean).join(". ");

// What is asked for the text in the box: trimmed, and nothing with fewer than MIN characters.
export function queryOf(text) {
  // A telephone copied from a list of contacts brings marks that nobody sees.
  const query = clean(String(text ?? "")).slice(0, MAX);
  return query.length >= MIN ? query : "";
}
// Each server knows its sources. An older one rejects an explicit request for `respuestas`. `question`: what was written whole, when `query` is one word of it.
export const searchUrl = (query, question = "") => `/api/bff/v1/buscar?q=${encodeURIComponent(query)}${question ? `&pregunta=${encodeURIComponent(question)}` : ""}`;

// A result goes where the contract says, and only inside the portal: a path of this origin.
const inside = (url) => typeof url === "string" && /^\/(?![/\\])/.test(url);

// What each result says of itself, in the words of es.js (`search.said`): its name, one line with what it is and of whom, and what it looks like.
const written = (value) => (typeof value === "string" ? value.trim() : "");
const officeFirst = (a, b) => Number(isCompany(b.look.client?.nombre)) - Number(isCompany(a.look.client?.nombre));
function aboutAnswer(one, t) {
  if (!one.cliente) return written(one.contexto);
  if (isCompany(one.cliente.nombre)) return one.anterior === true ? t.said.officeConfirmed : t.said.office;
  return fill(one.anterior === true ? t.said.confirmed : t.said.known, { client: written(one.cliente.nombre) });
}
const SAID = {
  clientes: (one, t) => ({ title: written(one.titulo), context: sentences(isCompany(one.titulo) ? t.said.officeLine : t.said.client, written(one.contexto)), look: { client: one.cliente ?? { nombre: written(one.titulo) } } }),
  contactos: (one, t) => { const client = written(one.cliente?.nombre), role = written(one.contexto);
    return { title: written(one.titulo), context: sentences(written(one.telefono), fill(role ? t.said.role : t.said.contact, { role, client })), look: { client: one.cliente } }; },
  // Its name is only a part of what is read large.
  respuestas: (one, t) => ({ ...(one.cliente ? { name: written(one.asunto) } : {}), title: one.cliente ? sentences(written(one.asunto).replace(/\.$/, ""), written(one.contexto)) : written(one.titulo),
    context: aboutAnswer(one, t),
    look: one.cliente ? { client: one.cliente } : { icon: "source" } }),
  herramientas: (one, t) => ({ title: written(one.titulo), context: t.said.tool, look: { icon: "tool" } }),
  personas: (one, t) => ({ title: written(one.titulo), context: one.fuera === true ? t.said.out : one.administra === true ? t.said.admin : written(one.contexto), look: { person: { name: written(one.titulo), photo: inside(one.foto) ? one.foto : null } } }),
};

/**
 * The answer of the BFF as the search shows it. A source that failed, or that the answer does not bring, is named
 * as failed: it is never an empty group that would read as «nothing exists». `sin_permiso` shows nothing.
 * A client goes to its own page (`clients`: the address of Clients in pages.js) when its ID is an
 * OikSys client ID; any other result keeps the address the BFF gives.
 * @param {{ clients?: string }} o
 * @param {object} t  the `search` words of es.js; @param {(name: string, all: string) => number} [order]  of the second look: what goes first in each group
 * @returns {{ groups: { id: string, items: { title: string, url: string, context: string, look: object }[] }[], failed: string[],
 *   more: string[], total: number, down: boolean, mark?: string }}  down: no source answered; mark: what this person may do now, as the BFF writes it.
 */
export function resultsOf(body, { clients } = {}, t, order = null) {
  if (!Array.isArray(body?.fuentes)) throw new Error("search_answer");
  const groups = [], failed = [], more = [], sources = SOURCES.filter((id) => ALWAYS.includes(id) || body.fuentes.some((entry) => entry?.fuente === id));
  for (const id of sources) {
    const section = body.fuentes.find((entry) => entry?.fuente === id);
    if (section?.estado === "sin_permiso") continue;
    if (!section || !["ok", "parcial"].includes(section.estado) || !Array.isArray(section.resultados)) { failed.push(id); continue; }
    const items = section.resultados.filter((result) => written(result?.titulo)).map((result) => ({ ...SAID[id](result, t), url: (id === "clientes" && clientPageOf(result.id, clients)) || result.url })).filter(({ url }) => inside(url));
    if (items.length) {
      const shown = order ? inOrder(items, order) : items;
      if (id === "clientes" || id === "respuestas") shown.sort(officeFirst);
      groups.push({ id, items: shown.slice(0, MOST) });
    }
    if (section.estado === "parcial" || items.length > MOST) more.push(id);
  }
  return { groups, failed, more, total: count(groups), down: failed.length === sources.length, ...(typeof body.permisos === "string" ? { mark: body.permisos } : {}) };
}
/** The clients of `bff.my-clients.v1` as the search says them, for whoever has not written anything yet. */
export const clientsOf = (body, page, t) => (Array.isArray(body?.clients) ? body.clients : []).map(({ id, name, line, logo, colour }) => ({ ...SAID.clientes({ titulo: name, contexto: line, cliente: { nombre: name, logo, colour } }, t), url: clientPageOf(id, page) })).filter(({ title, url }) => title && url).sort(officeFirst);

/** Only the clients in a fresh directory can be offered for a question. Equal names keep their distinct references. */
export function placesOf(body, page) {
  if (body?.schema_version !== "oiksys.bff-my-clients.v1" || !Array.isArray(body.clients)) return null;
  const clients = body.clients.filter((one) => written(one?.name) && clientPageOf(one.id, page));
  if (clients.length !== body.clients.length) return null;
  const refs = refsOf(clients);
  return clients.map(({ id, name, logo, colour }) => ({ id, name, office: isCompany(name), ref: refs.get(id), url: clientPageOf(id, page),
    look: { client: { nombre: name, logo, colour } } })).sort(officeFirst);
}
export const count = (groups) => groups.reduce((sum, group) => sum + group.items.length, 0);

/**
 * The answer of the BFF with what waits for this person (search-waiting.js) and with the answers of Ayuda (search-help.js). Whoever
 * writes the name of a client wants the client first and who to call there, then what there is of it, and the help at the end.
 * @param {object} own  what search-waiting.js finds; @param {{ found: object[], pending: boolean, failed: boolean }} [help]
 */
export function together(found, own, help = { found: [], pending: false, failed: false }, { page = "", t } = {}) {
  const first = found.groups.filter(({ id }) => TOP.includes(id));
  const helps = help.found.map(({ id, title, about }) => ({ title, context: sentences(t.said.help, about), url: `${page}?abrir=${encodeURIComponent(id)}`, look: { icon: "help" } }));
  const groups = [...first, ...own.groups, ...found.groups.filter((group) => !first.includes(group)), ...(helps.length ? [{ id: "ayuda", items: helps }] : [])];
  return { ...found, groups, total: count(groups), failed: [...found.failed, ...own.failed, ...(help.failed ? ["ayuda"] : [])], more: [...found.more, ...own.more], partial: own.partial, pending: [...own.pending, ...(help.pending ? ["ayuda"] : [])],
    down: found.down && !groups.length && !own.pending.length && !help.pending };
}
/** Whether it is known that there is nothing: everybody has answered, and nobody by halves. */
export const isNothing = (found) => !found.total && ![found.pending, found.failed, found.partial].some((names) => names?.length);
/** When everything has answered and there is nothing: the same words, asked in Ayuda. */
export const inHelp = (found, text, page, t) => (found.total || found.pending?.length ? null : { title: fill(t.inHelp, { text }), context: t.said.help, url: `${page}?buscar=${encodeURIComponent(text.slice(0, 80))}`, look: { icon: "help" } });
const TOP = ["clientes", "contactos"];
/**
 * The groups in the order they already have on screen (`placed`, their ids), and after them the ones that come later: nothing moves under whoever is about to press.
 * Of the ones that come together, the clients and who to call there, then what is called just as they wrote, what is called so and something else, and then what only speaks of it.
 * @param {(name: string, line: string) => number} [named]  how much it is called so (`namesOf`); @param {boolean} [whole]  false: what only speaks of it is left for later, because somebody has not answered yet
 */
export function inPlace(groups, placed, named = () => 1, whole = true) {
  const turn = ({ id, items }) => (TOP.includes(id) ? 0 : 3 - Math.max(...items.map((item) => named(seen(item.name ?? item.title), seen(item.context ?? "")))));
  const late = groups.filter(({ id }) => !placed.includes(id)).map((group) => ({ group, turn: turn(group) })).filter((one) => whole || one.turn < 3).sort((a, b) => a.turn - b.turn);
  return [...placed.flatMap((id) => groups.filter((group) => group.id === id)), ...late.map(({ group }) => group)];
}

/** Things of the list, the ones that `order` gives more first. It looks at what is read of each one. */
const inOrder = (items, order) => items.map((item) => ({ item, by: order(seen(item.name ?? item.title), seen(item.title + " " + item.context)) })).sort((a, b) => b.by - a.by).map(({ item }) => item);
/**
 * The second look has one order for everything, whatever it is. What comes later is ordered after it, so that nothing moves under whoever is about to press.
 * @param {string[][]} placed  the groups that are on screen, in the turns they came in: `ids` of the ones that this gave
 */
export function byTurns(groups, placed, order) {
  const late = groups.map(({ id }) => id).filter((id) => !placed.flat().includes(id));
  return [...placed, late].map((ids) => ({ id: ids.join(" "), ids, items: inOrder(groups.filter(({ id }) => ids.includes(id)).flatMap(({ items }) => items), order) })).filter(({ items }) => items.length);
}

/**
 * The line under the results, in the words of es.js (`search`). `quiet`: it only counts the results, which the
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
const APART = /[^a-z0-9]+/;

/**
 * Every page the box can lead to: the entries of this person's menu (so only what they may see), then the
 * views of Ayuda, the list of everything, the person's own page (My profile), the application sheets and written guides of pages.js that have a name in
 * es.js (`search.pages`), and the guides of Guías, recorded or not.
 * @param {object | null} menu  the whole list the server wrote for this person (`catalogue`, and `news`), what menuFor returned, or
 *   null while it is not known
 * @param {Record<string, string>} pages  pages.js
 * @param {object} t  the `search` words of es.js; @param {object} [groups]  the menu's group titles
 * @param {Record<string, { title: string, video: boolean }> | null} [guides]  /guias/titles.json, or null while it is not known
 * @returns {{ title: string, url: string, context: string, look: object }[]}  one per address: of the portal, or of another program that the installation has in its menu (`out`)
 */
export function pagesOf(menu, pages, t, groups = {}, guides = null) {
  const all = [], seen = new Set();
  const add = (title, url, context = "", also = "", icon = "all", out = false) => {
    if (typeof title !== "string" || !title.trim() || !(inside(url) || (out && /^https:\/\//.test(url))) || seen.has(url)) return;
    seen.add(url);
    all.push({ title: title.trim(), url, context, look: { icon }, ...(also ? { also } : {}), ...(out ? { out } : {}) });
  };
  const said = { applications: t.said.app, tools: t.said.tool };
  for (const group of menu?.catalogue ?? []) for (const item of group.items) add(item.label, item.href, sentences(said[group.id], written(item.about)), t.also?.[item.id], item.icon, item.out === true);
  // The views of Ayuda with an address of their own, for who has them, and the list of everything they may open.
  const listed = new Map((menu?.catalogue ?? []).flatMap((group) => group.items.map((item) => [item.id, item]))), help = listed.get("guias");
  if (help) for (const [id, title, view, also] of t.views ?? []) if (id === "news" ? menu.news === true : listed.has(id)) add(title, `${help.href}?ver=${view}`, help.label, also, "help");
  if (listed.size) { add(t.all, pages?.all, "", t.also?.all); if (help && pages?.conexiones) add(t.connections, `${help.href}?abrir=conexiones`, help.label, "", "help"); }
  for (const item of menu?.top ?? []) add(item.label, item.href, "", "", item.icon);
  for (const area of menu?.areas ?? []) for (const item of area.items) add(item.label, item.href, groups[area.id] ?? "", "", item.icon);
  for (const item of menu?.tools ?? []) add(item.label, item.href, groups.tools ?? "", "", "tool");
  for (const item of menu?.foot ?? []) add(item.label, item.href, "", "", item.icon);
  // My profile is not an entry of the menu (it is the link under it) and every person has it.
  add(t.profile, pages?.perfil, "", "", "profile");
  for (const item of menu?.help ?? []) add(item.label, item.href, groups.help ?? "", "", "help");
  for (const [key, url] of Object.entries(pages ?? {})) {
    const kind = /^(app|guia|conectar)-/.exec(key)?.[1];
    if (kind) add(t.pages?.[key], url, kind === "app" ? t.sheet : t.guide, "", "help");
  }
  // Each one is a place of Guías (render-frame.mjs gives its card this anchor): a video, or its steps in writing.
  if (pages?.guias) for (const [id, guide] of Object.entries(guides ?? {})) add(guide?.title, `${pages.guias}#v-${id}`, guide?.video === true ? t.video : t.guide, "", "help");
  return all;
}

/**
 * The pages a query finds: every word of the query that counts starts a word of the title, or of what else that page is
 * called (`also`), whatever the accents and the case. Nothing under MIN letters; at most PAGES_MAX, in the order of `all`, first those that have the words as they were written.
 */
export function pagesFor(all, text) {
  const query = queryOf(text), asked = wordsOf(query, APART).map(formsOf), written = writtenOf(query, APART).map((word) => [word]);
  if (!asked.length) return [];
  const named = (page, words) => words.every((forms) => fold(`${page.title} ${page.also ?? ""}`).split(APART).some((own) => forms.some((form) => own.startsWith(form))));
  const found = all.filter((page) => named(page, asked)), as = found.filter((page) => named(page, written));
  return [...as, ...found.filter((page) => !as.includes(page))].slice(0, PAGES_MAX);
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
