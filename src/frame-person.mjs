// What the frame shows of the person who opens a page, written by the server in the document before it leaves
// (docs/contracts/oiksys-frame-v1.md, «The frame written by the server»). The build leaves a mark in each place; here
// each mark becomes HTML. The menu arrives already decided: only what this person can really open, in their order. This
// file draws it and decides nothing. The answer that carries it is `private, no-store`.
import PAGES from "../public/_frame/v1/pages.js";
import T from "../public/_frame/v1/es-work.js";
import { todayParts } from "../public/_frame/v1/work-dates.js";
import ICONS from "./work-icons.mjs";

const t = T.frame;
const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
export const glyph = (name) => `<svg class="ok-ic" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name] ?? ICONS.apps}</svg>`;

export const initialsOf = (name) => String(name).split(/\s+/).filter(Boolean).slice(0, 2).map((part) => [...part][0].toUpperCase()).join("");

// Todo: each group of what this person may open, with one line about each.
// One sentence goes without its full stop, as the second line of every other list.
const line = (about) => (/^[^.]*\.$/.test(about) ? about.slice(0, -1) : about);
// `note`: why the tools are not there, that a list without them would not say.
const groupOf = (make, notes) => ({ id, items }) => `<section class="ok-all-group" aria-labelledby="ok-all-${esc(id)}" data-ok-all-group><h2 class="ok-group" id="ok-all-${esc(id)}">${esc(T.all.groups[id] ?? id)}</h2>
${notes[id] ?? ""}<ul>${items.map(({ label, href, icon, about = "", out = false, health = "" }) => `<li><a href="${esc(href)}"${health ? ` data-ok-health="${esc(health)}"` : ""}${out ? ' target="_blank" rel="noopener"' : ""}>${glyph(icon)}<span><b>${esc(label)}</b>${about ? `<small>${esc(line(about))}</small>` : ""}</span>${out ? glyph("out") : ""}</a></li>`).join("")}${id === "tools" && make ? `<li><a href="${esc(make)}">${glyph("plus")}<span><b>${esc(T.all.tool)}</b></span></a></li>` : ""}</ul></section>`;

// Only destinations of this person. A saved order changes the catalogue, never the navigation.
function navigation(catalogue, foot, here, current, search) {
  const pages = catalogue.find(group => group.id === "pages")?.items ?? [];
  const find = id => pages.find(item => item.id === id);
  const admin = foot.find(item => item.id === "administration"), all = foot.find(item => item.id === "all");
  const main = [find("home"), find("clients"), all && { ...all, label: t.applications, icon: "apps" }].filter(Boolean);
  const link = ({ id, href, label }) => `<li><a href="${esc(href)}"${id === here.id ? ' aria-current="page"' : ""}>${esc(label)}</a></li>`;
  const bar = admin ? [...main, admin] : main;
  const own = current === "help" || here.id === "perfil" || bar.some(item => item.id === here.id) ? "" : `<li class="ok-topnav-here"><a${here.href ? ` href="${esc(here.href)}"` : ""} aria-current="page">${here.title}</a></li>`;
  const tab = ["home", "clients", "administration", "perfil", "help", "incidencias"].includes(current) ? current : "all";
  const tabs = main.map(({ id, href, icon, label }) => `<li><a href="${esc(href)}"${id === tab ? ' aria-current="page"' : ""}>${glyph(icon)}<span>${esc(label)}</span></a></li>`);
  const face = [find("incidencias"), foot.find(item => item.id === "help"), admin].filter(Boolean);
  return {
    pages: `<ul>${bar.map(link).join("")}${own}</ul>`,
    tabs: `<ul>${tabs.join("")}${search ? '<li data-ok-find></li>' : ""}</ul>`,
    foot: face.map(({ id, label, href }) => `<a href="${esc(href)}"${id === current ? ' aria-current="page"' : ""}><b>${esc(label)}</b>${id === "incidencias" ? '<small data-ok-problem-update></small>' : id === "administration" ? '<small data-ok-departure-update></small>' : ""}</a>`).join(""),
  };
}
// The agents' piece of the mark (brand/oiksys-mark-small.svg): with the small face of a person, it is their agent.
const PIECE = '<svg viewBox="22 -3 72 106" aria-hidden="true"><path d="M63.14,3.82c9.59,2.72 17.95,8.35 24.08,15.87c-1,0.18 -2,0.37 -3,0.56c-5.59,1.08 -11.04,0.84 -15.83,4.52c-6.26,4.82 -8.61,13.98 -9.99,21.38c-1.76,9.4 -1.95,19.14 -4.65,28.35c-1.17,3.97 -3.16,7.53 -5.07,11.17c-1.95,3.74 -4.35,7.48 -8.24,9.45c-1.01,0.51 -2.14,0.87 -3.32,1.13c-9.7,-2.69 -18.16,-8.36 -24.35,-15.95c1,-0.18 2,-0.36 3,-0.56c5.4,-1.05 10.52,-0.86 15.28,-4.12c5.16,-3.54 7.69,-10.34 9.26,-16.14c3.5,-12.9 2.04,-27.62 8.15,-39.74c2.71,-5.37 5.42,-12 11.09,-14.87c1.06,-0.54 2.35,-0.82 3.58,-1.06z"/></svg>';
function agentOf(face) {
  return `<details class="ok-agent-menu" data-ok-drop><summary aria-label="${esc(t.agent)}"><span class="ok-topbar-own is-agent">${PIECE}<span class="ok-topbar-face" aria-hidden="true">${face}</span></span></summary>
<div class="ok-who-menu"><div><b>${esc(t.agent)}</b><p>${esc(t.agentAbout)}</p><ul aria-live="polite"></ul></div><a href="${PAGES.perfil}?ver=agente">${esc(t.agentMore)}</a></div></details>`;
}

/**
 * The frame of a module (moduleFrame, render-layout.mjs) with the entry it marks and its name, which is the title. `current` is the
 * entry that page names; one that names none is the one its address starts with. An entry this person does not have gives no
 * name: the page then says its own.
 */
export function aroundModule(html, { data }, { current = "", at = "" }) {
  const items = (data.catalogue ?? []).flatMap((group) => group.items);
  const own = current ? items.find((item) => item.id === current) : items.find((item) => !item.out && item.href.length > 1 && at.startsWith(item.href));
  return html.replaceAll("[[title]]", () => esc(own?.label)).replaceAll("[[current]]", () => esc(own?.id ?? current));
}

/**
 * @typedef {{ id: string, label: string, href: string, icon: string, out?: boolean, health?: string }} Entry
 * @param {string} html  a document of the build, with its marks
 * @param {{ person: { name: string, role: string, photo?: { src: string, width: number, height: number } | null }, menu: Entry[], foot: Entry[], search: boolean, data: object }} o
 *   menu: the entries of this person in their order; foot: Todo, Ayuda and, for who administers, Administración; data: what the scripts of the page read.
 *   list: Clientes is opened by its list and not by one client, so its place has the look of the list from the first paint and nothing moves when it is drawn.
 */
export function writeFrame(html, { person, foot, search = false, list = false, data = {}, now = new Date() }) {
  // The written guides, the sheets of the applications and their map are under Ayuda, which opens them.
  const named = /data-ok-current="([^"]*)"/.exec(html)?.[1] ?? "", current = ["guias", "aplicaciones", "conexiones"].includes(named) ? "help" : named, all = foot.find((item) => item.id === "all");
  // Its name leads to it, except the one of a page inside another, as a written guide of Ayuda.
  const title = /class="ok-band-title"[^>]*>([^<]*)</.exec(html)?.[1] ?? "", here = { id: named, title, href: [...foot, ...(data.catalogue ?? []).flatMap((group) => group.items)].find((item) => !item.out && (item.id === named || item.id === current) && esc(item.label) === title)?.href };
  const catalogue = data.catalogue ?? [], make = data.can?.includes("tools") ? PAGES.guias + "?abrir=crear" : null;
  const late = data.partial?.includes("tools"), without = make && !catalogue.some((group) => group.id === "tools" && group.items.length);
  const note = late ? `${esc(T.all.toolsDown)} <a href="${esc(all?.href ?? "")}">${esc(T.all.toolsAgain)}</a>` : without ? esc(T.all.noTools) : "";
  const paragraph = text => text && `<p class="ok-all-note">${text}</p>\n`;
  const notes = { tools: paragraph(note), applications: data.partial?.includes("links")
    ? paragraph(`${esc(T.all.linksDown)} <a href="${esc(all?.href ?? "")}">${esc(T.all.toolsAgain)}</a>`) : "" };
  const { date, name: weekday, day } = todayParts(now, data.time_zone);
  const face = person.photo ? `<img src="${esc(person.photo.src)}" width="${Number(person.photo.width)}" height="${Number(person.photo.height)}" alt="">` : esc(initialsOf(person.name));
  const home = catalogue.some(group => group.items.some(item => item.id === "home"));
  const marks = {
    ...navigation(catalogue, foot, here, current, search),
    agent: agentOf(face),
    notices: home ? `<a href="${PAGES.home}?ver=llegado"><b>${esc(T.home.views.arrived)}</b><small data-ok-notices></small></a>` : "",
    own: home ? `<a class="ok-topbar-own" href="${PAGES.home}?ver=llegado" data-ok-view="arrived" title="${esc(T.home.views.arrived)}">${glyph("notice")}<span class="ok-sr">${esc(T.home.views.arrived)}</span><span class="ok-views-n" data-ok-view-count></span></a>` : "",
    day: `<time class="ok-topbar-day" datetime="${date}" data-ok-day><b>${esc(weekday)}</b> <span>${esc(day)}</span></time>`,
    catalogue: catalogue.filter((group) => group.items.length || notes[group.id] || (group.id === "tools" && make)).map(groupOf(make, notes)).join(""),
    name: esc(person.name), role: esc(person.role), initials: face, list: list ? '<section class="ok-list-area is-directory" aria-busy="true"></section>' : "",
    // Data, not a script: the browser never runs this type, and «<» cannot close it.
    data: `<script type="application/json" id="ok-data">${JSON.stringify({ ...data, ...(current === "perfil" ? { role: person.role } : {}), search }).replaceAll("<", "\\u003c")}</script>`,
  };
  // Over the blue of the list, the names of the bar are light, as clients.js leaves them. Only where the list has its place: in any other page they would be white on white.
  const page = list && html.includes("<!--ok:list-->") ? html.replace('<div class="ok-topbar">', '<div class="ok-topbar" data-ok-ground="hero">') : html;
  return page.replace(/<!--ok:([a-z]+)-->/g, (mark, name) => marks[name] ?? mark);
}
