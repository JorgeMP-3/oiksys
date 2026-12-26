// OikSys frame v1 · the last things somebody has opened in this tab: a client, a task, a piece, a person. A page says what is
// open in its title («Name · Page · OikSys»), and that is all that is kept, beside what is half written (work-frame.js):
// of this person only, and gone when they sign out. Having opened something does not allow it: before its name is said
// again, it has to be in the list of today, in a page that is still in the menu. What is not there is forgotten.
import PAGES from "./pages.js";
import { read } from "./dom.js";

const KEEPS = 6, TEAM = "/equipo/", keyOf = (id) => `ok:draft:${id}:recent`;
const clients = ["cliente", "/api/bff/v1/my-clients", (body) => body.clients.map((one) => one.id)];
/** What each page has open: the name it has in the address, and the list that says what this person may see there. */
const KINDS = { [PAGES.clients]: clients, [PAGES.results]: clients, [TEAM]: ["abre", "/api/work/v1/people", (body) => body.people.map((one) => one.id)],
  [PAGES.studio]: ["abre", "/api/sections/studio", async (body) => Object.values(body).flatMap((list) => (Array.isArray(list) ? list : list?.items ?? [])).filter((item) => item?.work_item).map((await import("./home-model.js")).pieceKeyOf)] };
/** Of what is open in Inicio, what somebody goes back to, by the first word of its key; a piece is in Piezas too, and there it is the same one. */
const own = async (name, value) => (await import("./home-model.js"))[name](value, { link: (href) => href }).map((row) => row.key);
const IN_HOME = { tasks: ["/api/sections/plan", (body) => own("taskRows", body)], todos: ["/api/work/v1/todos", (body) => own("todoRows", body)] };
const homeOf = (key) => { const kind = IN_HOME[key.slice(0, key.indexOf(":"))]; return kind ? ["abre", ...kind] : null; };
const whereIs = ({ pathname, searchParams }) => (pathname === PAGES.home && searchParams.get("abre")?.startsWith("pieces:") ? `${PAGES.studio}?${new URLSearchParams({ abre: searchParams.get("abre").slice(7) })}` : null);
const thingOf = (url) => { const { pathname, searchParams } = new URL(url, location.origin), kind = Object.hasOwn(KINDS, pathname) ? KINDS[pathname] : pathname === PAGES.home ? homeOf(searchParams.get("abre") ?? "") : null; return kind && searchParams.get(kind[0]) ? { page: pathname, id: searchParams.get(kind[0]), list: kind[1], ids: kind[2] } : null; };
const stored = (id) => { try { return JSON.parse(sessionStorage.getItem(keyOf(id)) ?? "[]"); } catch { return []; } };
const store = (id, all) => { try { sessionStorage.setItem(keyOf(id), JSON.stringify(all.slice(0, KEEPS))); } catch { /* private mode */ } };
const opened = (id, here) => stored(id).filter((one) => one.url !== here);

/** Whether there is anything to ask for: without the one in front. */
export const anyRecent = (id, here = location.pathname + location.search) => opened(id, here).length > 0;
/**
 * The last one first, without the one in front: only what this person may see now. What could not be read is not said.
 * @param {string} id  the person  @param {{ items: { href: string }[] }[]} catalogue  what they may open
 * @returns {Promise<{ title: string, context: string, url: string }[]>}
 */
export async function recents(id, catalogue, { here = location.pathname + location.search, get = read } = {}) {
  const pages = new Map(catalogue.flatMap((group) => group.items.map((item) => [item.href.split("?")[0], item.label]))), asked = new Map(), gone = new Set();
  const may = ({ list, ids }) => { if (!asked.has(list)) asked.set(list, get(list).then(ids).then((own) => new Set(own))); return asked.get(list); };
  const seen = await Promise.all(opened(id, here).map(async (one) => {
    const thing = thingOf(one.url);
    try {
      if (thing && pages.has(thing.page) && (await may(thing)).has(thing.id)) return { ...one, context: one.context || pages.get(thing.page) };
      gone.add(one.url);
    } catch (error) { if ([403, 404].includes(error?.status)) gone.add(one.url); }
    return null;
  }));
  if (gone.size) store(id, stored(id).filter((one) => !gone.has(one.url)));
  return seen.filter(Boolean);
}
/** Notes what is opened from now on. */
export function remember(id) {
  let last = "";
  const note = () => {
    const parts = document.title.split(" · "), moved = whereIs(new URL(location.href)), url = moved ?? location.pathname + location.search;
    if (parts.length < 3 || parts.at(-1) !== "OikSys" || last === document.title || !thingOf(url)) return;
    last = document.title;
    const one = { title: parts.slice(0, -2).join(" · "), context: moved ? "" : parts.at(-2), url };
    store(id, [one, ...stored(id).filter((other) => other.url !== url && (other.title !== one.title || other.context !== one.context))]);
  };
  new MutationObserver(note).observe(document.querySelector("title"), { childList: true });
  note();
}
