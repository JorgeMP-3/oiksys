// What the frame shows of the person who opens a page, written by the server in the document before it leaves
// (docs/contracts/oiksys-frame-v1.md, «The frame written by the server»). The build leaves a mark in each place; here
// each mark becomes HTML. The menu arrives already decided: only what this person can really open, in their order. This
// file draws it and decides nothing. The answer that carries it is `private, no-store`.
import PAGES from "../public/_frame/v1/pages.js";
import T from "../public/_frame/v1/es-work.js";
import ICONS from "./work-icons.mjs";

const t = T.frame, IN_MENU = 6, IN_TABS = 4;
// The pages that hang from Ayuda without being it: the written guides, the sheets of the applications and the map.
const OF_HELP = new Set(["guias", "aplicaciones", "conexiones"]);
const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
export const glyph = (name) => `<svg class="ok-ic" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name] ?? ICONS.apps}</svg>`;

/** One entry. A link that leaves the portal opens beside it, so nobody loses their place. */
const entry = (current) => ({ id, label, href, icon, out = false, health = "" }) =>
  `<li><a href="${esc(href)}"${health ? ` data-ok-health="${esc(health)}"` : ""}${id === current ? ' aria-current="page"' : ""}${out ? ' target="_blank" rel="noopener"' : ""}>${glyph(icon)}<span>${esc(label)}</span></a></li>`;
const entries = (items, current) => (items.length ? `<ul>${items.map(entry(current)).join("")}</ul>` : "");
export const initialsOf = (name) => String(name).split(/\s+/).filter(Boolean).slice(0, 2).map((part) => [...part][0].toUpperCase()).join("");

// Todo: each group of what this person may open, with one line about each.
// One sentence goes without its full stop, as the second line of every other list.
const line = (about) => (/^[^.]*\.$/.test(about) ? about.slice(0, -1) : about);
// `note`: why the tools are not there, that a list without them would not say.
const groupOf = (make, note = "") => ({ id, items }) => `<section class="ok-all-group" aria-labelledby="ok-all-${esc(id)}" data-ok-all-group><h2 class="ok-group" id="ok-all-${esc(id)}">${esc(T.all.groups[id] ?? id)}</h2>
${id === "tools" ? note : ""}<ul>${items.map(({ label, href, icon, about = "", out = false, health = "" }) => `<li><a href="${esc(href)}"${health ? ` data-ok-health="${esc(health)}"` : ""}${out ? ' target="_blank" rel="noopener"' : ""}>${glyph(icon)}<span><b>${esc(label)}</b>${about ? `<small>${esc(line(about))}</small>` : ""}</span>${out ? glyph("out") : ""}</a></li>`).join("")}${id === "tools" && make ? `<li><a href="${esc(make)}">${glyph("plus")}<span><b>${esc(T.all.tool)}</b></span></a></li>` : ""}</ul></section>`;

/**
 * @typedef {{ id: string, label: string, href: string, icon: string, out?: boolean, health?: string }} Entry
 * @param {string | object} html  a document of the build, or the three pieces of frame.json
 * @param {{ person: { name: string, role: string }, menu: Entry[], foot: Entry[], search: boolean, data: object }} o
 *   menu: the entries of this person in their order (the first six are the menu and the first four, the bar of the
 *   phone); foot: Todo, Ayuda and, for who administers, Administración; data: what the scripts of the page read.
 * @param {{ current?: string, path?: string }} [module]  the entry a module names, or its path
 */
export function writeFrame(html, { person, menu, foot, search = false, data = {} }, module) {
  // The page can identify a link but cannot add one or write a title into the markup.
  const catalogue = data.catalogue ?? [], all = foot.find((item) => item.id === "all");
  const here = module && catalogue.flatMap(group => group.items).find(item =>
    module.current ? item.id === module.current : item.href.startsWith("/") && module.path?.startsWith(item.href));
  const named = module ? here?.id ?? "" : /data-ok-current="([^"]*)"/.exec(html)?.[1] ?? "", current = !module && OF_HELP.has(named) ? "help" : named;
  const side = menu.slice(0, IN_MENU);
  const underAll = ![...side, ...foot].some(item => item.id === current);
  // On the phone, a page that has no place of its own in the bar is under «Menú».
  const tabs = [...menu.slice(0, IN_TABS), ...(all ? [{ ...all, label: t.allShort }] : [])], tab = tabs.some((item) => item.id === current) ? current : "all";
  const marks = {
    title: esc(here?.label), menu: entries(side, current), foot: entries(foot, underAll ? "all" : current), tabs: entries(tabs, tab),
    name: esc(person.name), role: esc(person.role), initials: esc(initialsOf(person.name)),
  };
  const fill = text => text.replace(/<!--ok:([a-z]+)-->/g, (mark, name) => marks[name] ?? mark);
  if (module) return { ...html, rail: fill(html.rail), top: fill(html.top), bar: fill(html.bar), current, search, guides: data.guides, can: data.can ?? [], catalogue };
  const make = data.can?.includes("tools") ? PAGES.guias + "?abrir=crear" : null;
  const late = data.partial?.includes("tools"), without = make && !catalogue.some((group) => group.id === "tools" && group.items.length);
  const note = late ? `${esc(T.all.toolsDown)} <a href="${esc(all?.href ?? "")}">${esc(T.all.toolsAgain)}</a>` : without ? esc(T.all.noTools) : "";
  marks.catalogue = catalogue.filter((group) => group.items.length || (group.id === "tools" && (make || note))).map(groupOf(make, note && `<p class="ok-all-note">${note}</p>\n`)).join("");
  // Data, not a script: the browser never runs this type, and «<» cannot close it.
  marks.data = `<script type="application/json" id="ok-data">${JSON.stringify({ ...data, search }).replaceAll("<", "\\u003c")}</script>`;
  return fill(html);
}
