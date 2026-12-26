// The written guide «La interfaz nueva» (/next/guias/interfaz/): for the team.
// What changes, where each thing is now, and what to do if something is missing. The table «Antes → Ahora» is
// not written by hand: its rows are the entries of the frame's menu (menu-model.js: TOP, AREAS, FOOT, HELP) with
// the names the menu shows (es.js: frame.groups, frame.entries, frame.help), beside where the menu of the
// previous interface had them (BEFORE and the role matrix). A new entry of the menu is a new row. After them, the addresses of
// before that lead to a page of the frame without being one of the menu (src/frame-pages.mjs: ALIASES).
// The names the texts mention are never written by hand: they are the menu's and the pages' own (es.js).
import T from "../public/_frame/v1/es.js";
import PAGES from "../public/_frame/v1/pages.js";
import { guideMenu } from "./render-frame-menu.mjs";
import { menuAreas, planeArea, sectionName, FOOT, HELP, TOP } from "../public/_frame/v1/menu-model.js";
import { ALIASES } from "./frame-pages.mjs";
import { WRITTEN_GUIDES } from "./guides.mjs";
import { INSTALLATION } from "./installation.mjs";
import { frameDocument, installation } from "./render-frame.mjs";

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

// The groups of the previous menu, by the `group` of each section of the matrix.
const BEFORE = { general: "General", departments: "Departamentos", applications: "Herramientas" };

/**
 * The rows of «Antes → Ahora», in the order of the menu.
 * @returns {{ id: string, before: string[], place: string, label: string, href: string, out?: boolean }[]}
 *   `before` and `place` are the steps of a path («General», «Planificador»); `label` is the linked name.
 */
export function interfaceRows({ matrix, site }) {
  const t = T.interfaceGuide, f = T.frame;
  const sections = Object.fromEntries((matrix?.sections ?? []).filter((s) => s.status !== "soon").map((s) => [s.id, s]));
  const entry = (place) => (id) => {
    const s = sections[id];
    return s && { id, before: [BEFORE[s.group], s.label].filter(Boolean), place, label: sectionName(matrix, s), href: s.status === "module" ? s.href : PAGES[id] };
  };
  const plane = installation(site).plane;
  // As in menuFor: a section that is in none of the lists goes to the top of the menu.
  const areas = menuAreas(matrix);
  const placed = new Set([...TOP, ...FOOT, ...areas.flatMap((area) => area.entries)]);
  // Clientes is the frame's own entry, right after TOP (menuFor): nothing of the previous menu led to it.
  const own = { id: "clients", before: [t.fresh], place: t.top, label: f.entries.clients, href: PAGES.clients };
  // «Bandeja» too, right after «Inicio» (menuFor).
  const tray = { id: "tray", before: [t.fresh], place: t.top, label: f.entries.tray, href: PAGES.tray };
  const rows = [...TOP.slice(0, 1).map(entry(t.top)), tray, ...TOP.slice(1).map(entry(t.top)), own, ...Object.keys(sections).filter((id) => !placed.has(id)).map(entry(t.top)),
    !areas.length && plane ? { id: "plane", before: [t.plane], place: t.top, label: f.entries.plane, href: plane, out: true } : null,
    ...areas.flatMap((area) => [...area.entries.map(entry(area.label ?? f.groups[area.id])),
      area === planeArea(areas) && plane ? { id: "plane", before: [t.plane], place: area.label ?? f.groups[area.id], label: f.entries.plane, href: plane, out: true } : null]),
    ...FOOT.map(entry(t.foot)),
    ...HELP.filter(([id]) => id !== "incidencias" || site?.issuesEnabled).map(([id]) => ({ id, before: [t.portal, f.help[id]], place: f.groups.help, label: f.help[id], href: PAGES[id] }))];
  return rows.filter(Boolean);
}

/**
 * The addresses of before that are not a page of the menu, each with the page of the frame it leads to.
 * @returns {{ path: string, before: string, key: string, label: string, href: string }[]}
 *   It throws if an address has no words for «before» or leads to a page the guide cannot name: a new address
 *   in that table needs its row here.
 */
export function aliasRows({ matrix }) {
  // The names are the menu's: Inicio as the role matrix calls it, the pages of Ayuda as the frame does.
  const t = T.interfaceGuide, names = { home: (matrix?.sections ?? []).find((section) => section.id === "home")?.label, ...T.frame.help };
  return Object.entries(ALIASES).map(([path, key]) => {
    if (!t.aliases[path] || !names[key] || !PAGES[key]) throw new Error(`interface guide: no row for ${path} → ${key}`);
    return { path, before: t.aliases[path], key, label: names[key], href: PAGES[key] };
  });
}

export function interfaceGuidePage({ site, lockup, matrix }) {
  const t = T.interfaceGuide, f = T.frame, g = T.guides;
  // The names the texts mention are the menu's own.
  const names = { ...guideMenu(matrix), tray: f.entries.tray, clients: f.entries.clients, help: f.groups.help,
    profile: f.profile, look: T.profile.look, logout: f.logout,
    role: T.role.title, permissions: T.permissions.title, agent: T.agent.title, session: T.profile.session, skip: f.skip, issues: f.help.incidencias,
    tools: f.groups.tools, views: T.views.title, apps: T.profile.apps, viewAs: T.profile.viewAs.title, whoSees: T.whoSees.title, stored: T.stored.title, secondFactor: T.profile.secondFactor.title,
    // What the search finds is what its own box says («Buscar clientes y herramientas»): if that grows, so does this.
    found: T.search.hint.replace(/^Buscar /, "") };
  if (names.found === T.search.hint) throw new Error("interface guide: the hint of the search box no longer starts with «Buscar »");
  const say = (text) => esc(text.replace(/\{([a-zA-Z]+)\}/g, (mark, name) => names[name] ?? mark));
  const path = (steps) => steps.map(esc).join(" › ");
  const row = ({ before, place, label: name, href, out }) => `<tr><td>${path(before)}</td><td>${esc(place)} › <a class="ok-link" href="${esc(href)}"${out ? ' target="_blank" rel="noopener"' : ""}>${esc(name)}</a>${out ? esc(t.outside) : ""}</td></tr>`;
  const extra = t.extra.map(([before, after]) => `<tr><td>${say(before)}</td><td><a class="ok-link" href="${PAGES.perfil}">${esc(f.profile)}</a>${say(after)}</td></tr>`);
  const alias = aliasRows({ matrix }).map(({ before: was, label: name, href }) => `<tr><td>${esc(was)}</td><td><a class="ok-link" href="${esc(href)}">${esc(name)}</a></td></tr>`);
  const [before, link, after] = t.missing;
  // The guide of the mobile app is the written guide of Guías, with the title Guías gives it.
  const [mobileBefore, mobileLink, mobileAfter] = t.mobile, mobileGuide = WRITTEN_GUIDES.find(([id]) => id === "movil");
  if (mobileGuide?.[1] !== mobileLink) throw new Error("interface guide: the title of the mobile guide is not the one Guías shows");
  // A row that is true only for some sessions (es.js: "search", "views") comes hidden: shell.js shows a
  // [data-ok-if] row when the session has that on.
  const WHEN = { search: ' data-ok-if="search" hidden', views: ' data-ok-if="views" hidden' };
  const mark = (when) => { if (when !== undefined && !WHEN[when]) throw new Error(`interface guide: no such condition «${when}»`); return WHEN[when] ?? ""; };
  const items = (list) => `<ul class="ok-list is-plain">\n${list.map(([title, text, when]) => `<li class="ok-item"${mark(when)}><div><b class="ok-item-title">${say(title)}</b><p>${say(text)}</p></div></li>`).join("\n")}\n</ul>`;
  return frameDocument({ site, lockup, title: t.pageTitle, current: "guias", script: "/_frame/v1/page.js", main: `<header class="ok-ph">
<div class="ok-ph-main"><ol class="ok-crumbs"><li><a href="${PAGES.guias}">${esc(g.title)}</a></li><li aria-current="page">${esc(t.title)}</li></ol>
<h1 class="ok-h1">${esc(t.title)}</h1><p class="ok-lede">${say(t.lede)}</p></div>
</header>
<section class="ok-section" aria-labelledby="ok-s-changes">
<h2 class="ok-h2" id="ok-s-changes">${esc(t.changesTitle)}</h2>
${items(t.changes.filter(([, text]) => text !== "{applications}" || names.applications))}
</section>
<section class="ok-section" aria-labelledby="ok-s-profile">
<h2 class="ok-h2" id="ok-s-profile">${say(t.profileTitle)}</h2>
${items(t.profile.filter(([title]) => title !== "{secondFactor}" || INSTALLATION.secondFactor))}
</section>
<section class="ok-section" aria-labelledby="ok-s-where">
<h2 class="ok-h2" id="ok-s-where">${esc(t.whereTitle)}</h2>
<p class="ok-meta">${esc(t.whereLede)}</p>
<div class="ok-table-wrap" tabindex="0" role="group" aria-labelledby="ok-s-where">
<table class="ok-table" aria-labelledby="ok-s-where">
<thead><tr>${t.columns.map((name) => `<th scope="col">${esc(name)}</th>`).join("")}</tr></thead>
<tbody>
${[...interfaceRows({ matrix, site }).map(row), ...extra, ...alias].join("\n")}
</tbody>
</table>
</div>
</section>
<section class="ok-section" aria-labelledby="ok-s-denied">
<h2 class="ok-h2" id="ok-s-denied">${esc(t.deniedTitle)}</h2>
<p>${say(t.denied)}</p>
</section>
<section class="ok-section" aria-labelledby="ok-s-mobile">
<h2 class="ok-h2" id="ok-s-mobile">${esc(t.mobileTitle)}</h2>
<p>${say(mobileBefore)}<a class="ok-link" href="${PAGES["guia-movil"]}">${say(mobileLink)}</a>${say(mobileAfter)}</p>
</section>
<section class="ok-section" aria-labelledby="ok-s-keys">
<h2 class="ok-h2" id="ok-s-keys">${esc(t.keysTitle)}</h2>
${items(t.keys)}
</section>
<section class="ok-section" aria-labelledby="ok-s-missing">
<h2 class="ok-h2" id="ok-s-missing">${esc(t.missingTitle)}</h2>
<p>${site?.issuesEnabled ? `${say(before)}<a class="ok-link" href="${PAGES.incidencias}">${say(link)}</a>${say(after)}` : say(t.missingPlain)}</p>
</section>` });
}
