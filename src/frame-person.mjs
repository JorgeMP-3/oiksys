// What the frame shows of the person who opens a page, written by the server in the document before it leaves
// (docs/contracts/oiksys-frame-v1.md, «The frame written by the server»). The build leaves a mark in each place; here
// each mark becomes HTML. The menu arrives already decided: only what this person can really open, in their order. This
// file draws it and decides nothing. The answer that carries it is `private, no-store`.
import T from "../public/_frame/v1/es-work.js";
import ICONS from "./work-icons.mjs";

const t = T.frame, IN_MENU = 6, IN_TABS = 4;
const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
export const glyph = (name) => `<svg class="ok-ic" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name] ?? ICONS.apps}</svg>`;

/** One entry. A link that leaves the portal opens beside it, so nobody loses their place. */
const entry = (current) => ({ id, label, href, icon, out = false }) =>
  `<li><a href="${esc(href)}"${id === current ? ' aria-current="page"' : ""}${out ? ' target="_blank" rel="noopener"' : ""}>${glyph(icon)}<span>${esc(label)}</span></a></li>`;
const entries = (items, current) => (items.length ? `<ul>${items.map(entry(current)).join("")}</ul>` : "");
export const initialsOf = (name) => String(name).split(/\s+/).filter(Boolean).slice(0, 2).map((part) => [...part][0].toUpperCase()).join("");

/**
 * @typedef {{ id: string, label: string, href: string, icon: string, out?: boolean }} Entry
 * @param {string} html  a document of the build, with its marks
 * @param {{ person: { name: string, role: string }, menu: Entry[], foot: Entry[], search: boolean, data: object }} o
 *   menu: the entries of this person in their order (the first six are the menu and the first four, the bar of the
 *   phone); foot: Todo, Ayuda and, for who administers, Administración; data: what the scripts of the page read.
 */
export function writeFrame(html, { person, menu, foot, search = false, data = {} }) {
  const current = /data-ok-current="([^"]*)"/.exec(html)?.[1] ?? "", all = foot.find((item) => item.id === "all");
  // On the phone, a page that has no place of its own in the bar is under «Todo».
  const tabs = [...menu.slice(0, IN_TABS), ...(all ? [all] : [])], tab = tabs.some((item) => item.id === current) ? current : "all";
  const marks = {
    menu: entries(menu.slice(0, IN_MENU), current), foot: entries(foot, current), tabs: entries(tabs, tab),
    name: esc(person.name), role: esc(person.role), initials: esc(initialsOf(person.name)),
    // Data, not a script: the browser never runs this type, and «<» cannot close it.
    data: `<script type="application/json" id="ok-data">${JSON.stringify({ ...data, search }).replaceAll("<", "\\u003c")}</script>`,
  };
  return html.replace(/<!--ok:([a-z]+)-->/g, (mark, name) => marks[name] ?? mark);
}
