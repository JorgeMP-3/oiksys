// What the frame shows of the person who opens a page, written by the server in the document before it leaves
// (docs/contracts/oiksys-frame-v1.md, «The frame written by the server»). The build leaves a mark in each place; here
// each mark becomes HTML. The menu arrives already decided: only what this person can really open, in their order. This
// file draws it and decides nothing. The answer that carries it is `private, no-store`.
import PAGES from "../public/_frame/v1/pages.js";
import { halves } from "../public/_frame/v1/menu-model.js";
import T from "../public/_frame/v1/es-work.js";
import { todayParts } from "../public/_frame/v1/work-dates.js";
import ICONS from "./work-icons.mjs";

const t = T.frame, IN_MENU = 6, IN_TABS = 4;
const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
export const glyph = (name) => `<svg class="ok-ic" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name] ?? ICONS.apps}</svg>`;

/** One entry. A link that leaves the portal opens beside it, so nobody loses their place. `named`: how its name is written. */
const entry = (current, named = esc) => ({ id, label, href, icon, out = false, health = "" }) =>
  `<li><a href="${esc(href)}"${health ? ` data-ok-health="${esc(health)}"` : ""}${id === current ? ' aria-current="page"' : ""}${out ? ' target="_blank" rel="noopener"' : ""}>${glyph(icon)}<span>${named(label)}</span></a></li>`;
const entries = (items, current, named) => (items.length ? `<ul>${items.map(entry(current, named)).join("")}</ul>` : "");
// In the bar of the phone, each of its two lines ends by itself in «…».
export const inLines = (label) => halves(label).map((half) => `<span>${esc(half)}</span>`).join(" ");
export const initialsOf = (name) => String(name).split(/\s+/).filter(Boolean).slice(0, 2).map((part) => [...part][0].toUpperCase()).join("");

// Todo: each group of what this person may open, with one line about each.
// One sentence goes without its full stop, as the second line of every other list.
const line = (about) => (/^[^.]*\.$/.test(about) ? about.slice(0, -1) : about);
// `note`: why the tools are not there, that a list without them would not say.
const kindOf = kind => T.all.kinds[kind] ? ` <span class="ok-app-kind" title="${esc(T.all.access[kind])}">${esc(T.all.kinds[kind])}</span>` : "";
const groupOf = (make, notes) => ({ id, items }) => `<section class="ok-all-group" aria-labelledby="ok-all-${esc(id)}" data-ok-all-group><h2 class="ok-group" id="ok-all-${esc(id)}">${esc(T.all.groups[id] ?? id)}</h2>
${notes[id] ?? ""}<ul>${items.map(({ label, href, icon, kind, about = "", out = false, health = "" }) => `<li><a href="${esc(href)}"${health ? ` data-ok-health="${esc(health)}"` : ""}${out ? ' target="_blank" rel="noopener"' : ""}>${glyph(icon)}<span><b>${esc(label)}</b>${kindOf(kind)}${about ? `<small>${esc(line(about))}</small>` : ""}</span>${out ? glyph("out") : ""}</a></li>`).join("")}${id === "tools" && make ? `<li><a href="${esc(make)}">${glyph("plus")}<span><b>${esc(T.all.tool)}</b></span></a></li>` : ""}</ul></section>`;

/**
 * The bar at the top: Inicio, Clientes and, in one list that opens, each application and tool of this person, in their order, and
 * «Menú completo» with the rest. A page that is none of the first two has its own name after them, lit: a person always reads there where they are.
 * @param {{ id: string, title: string, href?: string }} here  the page that is open; its title is already escaped
 */
function pagesOf(catalogue, all, here) {
  const of = (id) => catalogue.find((group) => group.id === id)?.items ?? [], pages = ["home", "clients"].flatMap((id) => of("pages").find((item) => item.id === id) ?? []), apps = [...of("applications"), ...of("tools")];
  const link = ({ id, label, href }) => `<li><a href="${esc(href)}"${id === here.id ? ' aria-current="page"' : ""}>${esc(label)}</a></li>`;
  const own = pages.some(({ id }) => id === here.id) ? "" : `<li class="ok-topnav-here"><a${here.href ? ` href="${esc(here.href)}"` : ""} aria-current="page">${here.title}</a></li>`;
  return `<ul>${pages.map(link).join("")}<li><details class="ok-topnav-more" data-ok-drop><summary>${esc(t.applications)}</summary><div class="ok-topnav-list"><ul>${[...apps, ...(all ? [{ ...all, icon: "apps" }] : [])].map(entry(here.id)).join("")}</ul></div></details></li>${own}</ul>`;
}
// The agents' piece of the mark (brand/oiksys-mark-small.svg): with the small face of a person, it is their agent.
const PIECE = '<svg viewBox="22 -3 72 106" aria-hidden="true"><path d="M63.14,3.82c9.59,2.72 17.95,8.35 24.08,15.87c-1,0.18 -2,0.37 -3,0.56c-5.59,1.08 -11.04,0.84 -15.83,4.52c-6.26,4.82 -8.61,13.98 -9.99,21.38c-1.76,9.4 -1.95,19.14 -4.65,28.35c-1.17,3.97 -3.16,7.53 -5.07,11.17c-1.95,3.74 -4.35,7.48 -8.24,9.45c-1.01,0.51 -2.14,0.87 -3.32,1.13c-9.7,-2.69 -18.16,-8.36 -24.35,-15.95c1,-0.18 2,-0.36 3,-0.56c5.4,-1.05 10.52,-0.86 15.28,-4.12c5.16,-3.54 7.69,-10.34 9.26,-16.14c3.5,-12.9 2.04,-27.62 8.15,-39.74c2.71,-5.37 5.42,-12 11.09,-14.87c1.06,-0.54 2.35,-0.82 3.58,-1.06z"/></svg>';
/** What is of this person in the bar: the notices, which are in Inicio, and their agent, which is in Mi perfil. `face`: their photo or their initials. */
function ownOf(catalogue, face, current) {
  // Whoever is in Inicio has it.
  const has = (id) => id === current || catalogue.some((group) => group.items.some((item) => item.id === id));
  return `${has("home") ? `<a class="ok-topbar-own" href="${PAGES.home}?ver=llegado" data-ok-view="arrived" title="${esc(T.home.views.arrived)}">${glyph("notice")}<span class="ok-sr">${esc(T.home.views.arrived)}</span><span class="ok-views-n" data-ok-view-count></span></a>` : ""}<a class="ok-topbar-own is-agent" href="${PAGES.perfil}?ver=agente" title="${esc(t.agent)}">${PIECE}<span class="ok-topbar-face" aria-hidden="true">${face}</span><span class="ok-sr">${esc(t.agent)}</span></a>`;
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
 *   menu: the entries of this person in their order (the first six are the menu and the first four, the bar of the
 *   phone); foot: Todo, Ayuda and, for who administers, Administración; data: what the scripts of the page read.
 */
export function writeFrame(html, { person, menu, foot, search = false, data = {}, now = new Date() }) {
  // The written guides, the sheets of the applications and their map are under Ayuda, which opens them.
  const named = /data-ok-current="([^"]*)"/.exec(html)?.[1] ?? "", current = ["guias", "aplicaciones", "conexiones"].includes(named) ? "help" : named, all = foot.find((item) => item.id === "all");
  // A page that is in neither list of the menu is under «Menú», on a computer too.
  const side = menu.slice(0, IN_MENU), underAll = ![...side, ...foot].some((item) => item.id === current);
  // On the phone, a page that has no place of its own in the bar is under «Menú».
  const tabs = [...menu.slice(0, IN_TABS), ...(all ? [{ ...all, label: t.allShort }] : [])], tab = tabs.some((item) => item.id === current) ? current : "all";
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
  const marks = {
    pages: pagesOf(catalogue, all, here), own: ownOf(catalogue, face, current), day: `<time class="ok-topbar-day" datetime="${date}" data-ok-day><b>${esc(weekday)}</b> <span>${esc(day)}</span></time>`,
    catalogue: catalogue.filter((group) => group.items.length || notes[group.id] || (group.id === "tools" && make)).map(groupOf(make, notes)).join(""),
    menu: entries(side, current), foot: entries(foot, current), tabs: entries(tabs, tab, inLines),
    name: esc(person.name), role: esc(person.role), initials: face,
    // Data, not a script: the browser never runs this type, and «<» cannot close it.
    data: `<script type="application/json" id="ok-data">${JSON.stringify({ ...data, search }).replaceAll("<", "\\u003c")}</script>`,
  };
  return html.replace(/<!--ok:([a-z]+)-->/g, (mark, name) => marks[name] ?? mark);
}
