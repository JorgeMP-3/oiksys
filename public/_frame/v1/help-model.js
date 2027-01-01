// OikSys frame v1 · Ayuda, without the DOM: which answers are for this person, what a search leaves, and what an old
// address meant. The problems keep the rules of the module `issues` (issues-model.js).
import { fold, has as within, wordsOf } from "./search-words.js";
import T from "./es-help.js";

export const VIEWS = { guides: null, problems: "problemas", news: "novedades" };
/** Where the page is: the view, the open item and the kind (`?tipo=`, kept from the pages Ayuda takes in). `without`: the view asked for, when there is nothing of it here. */
export function placeOf(search, offered = Object.keys(VIEWS)) {
  const query = new URLSearchParams(search), asked = Object.keys(VIEWS).find((id) => VIEWS[id] === query.get("ver")), is = !asked || offered.includes(asked);
  // Among the guides, the address of one that is gone opens the answer that took its place.
  const open = query.get("abrir"), view = is ? asked ?? "guides" : "guides";
  return { view, without: is ? null : asked, open: view === "guides" && Object.hasOwn(NOW, open ?? "") ? NOW[open] : open, kind: query.get("tipo"), filter: (query.get("buscar") ?? "").slice(0, 80) };
}
export function addressOf(search, change) {
  const query = new URLSearchParams(search);
  for (const [name, value] of Object.entries(change)) value ? query.set(name, value) : query.delete(name);
  return query.toString() ? `?${query}` : "";
}

// The guides that are gone, each with the answer that took its place: two that were only a recording of the previous
// interface, the one that compared it with this one, and the one of the page of a client. Nobody offers them any more,
// neither the list nor the search, and their addresses still lead somewhere.
export const NOW = { nexo: "sitios", incidencias: "problema", interfaz: "sitios", cliente: "sitios", "app-issues": "problema" };
/** «Cómo se conecta», as an open item of Ayuda. */
export const MAP = "conexiones";
/** What is written with «%» in a fragment. One that is not well written means nothing here, and does not stop the page. */
const plain = (text) => { try { return decodeURIComponent(text); } catch { return ""; } };
/** What a fragment, or a kind, of the earlier pages meant: a guide of the search box, an application, the map, one problem, the form, or who may tell them. */
export function meantBy(hash, search = "") {
  // Inside the map a fragment is one of its places (`#app-crm`, `#que-vive-donde`).
  if (new URLSearchParams(search).get("abrir") === MAP) return null;
  const text = plain(String(hash).replace(/^#/, "")), guide = /^v-([a-z0-9-]+)$/.exec(text)?.[1], problem = /^ver=([\w.-]+\/[\w.-]+\/[1-9][0-9]*)$/.exec(text)?.[1];
  if (guide) return { ver: null, abrir: NOW[guide] ?? guide };
  if (/^app-[a-z0-9-]+$/.test(text)) return { ver: null, abrir: NOW[text] ?? text };
  if (text === MAP) return { ver: null, abrir: MAP };
  if (problem) return { ver: VIEWS.problems, abrir: problem };
  if (text === "crear") return { ver: VIEWS.problems, abrir: null, form: true };
  if (text === "pedir") return { ver: VIEWS.guides, abrir: null, form: true, kind: "tool" };
  if (text === "admin") return { ver: VIEWS.problems, abrir: null, at: "admin" };
  // The guides of Incidencias were a kind of their own, and are one answer now. In the news it is still an application.
  const query = new URLSearchParams(search);
  if (!text && query.get("tipo") === "incidencias" && !query.get("ver") && !query.get("abrir")) return { ver: null, abrir: NOW.incidencias, tipo: null };
  return null;
}

/** What this person has, from what the server wrote of them: an answer with `when` waits for it. What they may do has «can:» before: seeing the clients is not adding one. */
export function hasOf(data, about) {
  const items = (data.catalogue ?? []).flatMap((group) => group.items), can = data.can ?? [];
  return new Set([...can, ...can.map((id) => "can:" + id), ...(data.notes ?? []), ...items.map((item) => item.id), ...(items.some((item) => item.id.startsWith("tool:")) ? ["tool"] : []), ...(items.some((item) => item.teamProjects) ? ["teamTasks"] : []),
    ...(data.search !== false ? ["search"] : []), ...(about.guides?.length ? ["guides"] : []), ...(data.blocks?.some(({ id }) => id !== "context") ? ["blocks"] : []), ...(about.issues ? ["problems", "shared"] : []), ...(about.kit ? ["kit"] : []), ...(data.news ? ["news"] : []),
    ...(data.sources ?? []).map((id) => "from:" + id), ...["views", "keys", "invitations", "noInvitations", "agents", "wide"].filter((id) => about[id] === true)]);
}
/** What only the session says of a person: the answers that wait for it are the same in Ayuda and in the search. `tokens`: Mi perfil has a place for its keys. */
export function saidBy({ views, capabilities: can }, { tokens }) {
  const may = (id) => can?.[id] === true;
  return { views: views === true, keys: Boolean(tokens) && may("personal_tokens"), invitations: may("invitations"), noInvitations: !may("invitations"), agents: may("agents") };
}
/** The name of the page somebody was in, from its path: of an application, whatever was open in it. `null` if it is not in their menu. */
export const placeOfPage = (path, items) => items.filter(({ href }) => { const own = href.split("?")[0]; return path === own || (own !== "/next/" && own.endsWith("/") && path?.startsWith(own)); }).sort((a, b) => b.href.length - a.href.length)[0]?.label ?? null;
// The kit is wherever the installation says, in a tab of its own; without it, the answer has no button.
const openOf = (open, say, { kit }) => (open?.[1] === "kit" ? (kit ? [say(open[0]), kit, true] : null) : open ? [say(open[0]), open[1]] : null);
/** `names.own`: this person gives themselves a permission. `names.who` null: there is nobody else to ask, and no step sends them to anybody.
 * The answers and the guides of this person, in groups. Each one: { id, group, title, about, steps, points, open: [name, page of pages.js or address, whether it leaves], href, video, old } */
export function guidesFor(about, has, names = {}) {
  const say = (text) => text.replace("{give}", T.give[names.own ? "own" : "ask"]).replace(/\{(who|clients|all|mine|arrived|me)\}/g, (mark, name) => names[name] ?? mark), holds = (need) => (need[0] === "!" ? !has.has(need.slice(1)) : has.has(need));
  // A step may be for whoever has something: `[need, step]`, or several needs. And with nobody to ask, none sends them to anybody.
  const stepsOf = (steps) => steps.flatMap((step) => (typeof step === "string" ? [step] : [step[0]].flat().every(holds) ? [step[1]] : [])).filter((step) => names.who !== null || !step.includes("{who}"));
  const own = Object.entries(T.answers).filter(([, answer]) => [answer[4]?.when ?? []].flat().every(holds))
    .map(([id, [group, title, text, steps, more = {}]]) => ({ id, group, title: say(title), about: say(text), steps: stepsOf(steps).map(say), also: say(more.also ?? ""), points: more.points === true, open: openOf(more.open, say, about), ...(about.whole?.[id] ? { href: about.whole[id] } : {}) }));
  const groups = { ...T.groups, ...about.tools };
  return [...Object.keys(T.groups), ...Object.keys(about.tools).filter((id) => id !== "nexo" && id !== "incidencias")]
    .map((id) => ({ id, name: groups[id], items: [...own, ...about.guides].filter((guide) => guide.group === id) })).filter((group) => group.items.length);
}
const OWN = Object.keys(T.groups);
/** Those whose words, as `said` tells them, have all the ones asked for that count (search-words.js), whatever the accents and the case. */
export function having(items, text, said) {
  const words = wordsOf(text);
  return items.filter((item) => { const own = fold(said(item)); return words.every((word) => within(own, word)); });
}
/** What is left with the words asked and the kind of the address. «nexo» was the kind of the guides of OikSys itself. */
export function matching(groups, text, kind) {
  const kept = (id) => !kind || id === kind || (kind === "nexo" && OWN.includes(id));
  return groups.filter((group) => kept(group.id)).map((group) => ({ ...group, items: having(group.items, text, (guide) => [group.name, guide.title, guide.about, ...guide.steps, guide.also].join(" ")) })).filter((group) => group.items.length);
}
export const kindName = (kind, groups, news) => (kind === "nexo" && groups.length ? "OikSys" : groups.find((group) => group.id === kind)?.name ?? (kind === "house" && news.some((item) => !item.app) ? T.news.house : news.find((item) => item.app === kind)?.name) ?? null);

/** The news by month, newest first: [{ key, name, items }]. */
export function byMonth(news, kind) {
  const months = [];
  for (const item of news.filter((one) => !kind || (one.app ?? "house") === kind)) {
    const at = new Date(item.date), key = item.date.slice(0, 7), name = `${T.news.months[at.getUTCMonth()]} de ${at.getUTCFullYear()}`;
    if (months.at(-1)?.key !== key) months.push({ key, name: name[0].toUpperCase() + name.slice(1), items: [] });
    months.at(-1).items.push(item);
  }
  return months;
}

/** Where a problem goes in the list. The module also says «moved» and «unavailable»: neither is solved. */
export const groupOf = (state) => (state === "open" || state === "closed" ? state : "other");

export const keyOf = ({ repo, number }) => `${repo}/${number}`;
export function problemAt(key) {
  const [, repo, number] = /^([\w.-]+\/[\w.-]+)\/([1-9][0-9]*)$/.exec(key ?? "") ?? [];
  return repo ? { repo, number: Number(number) } : null;
}
