// The written guide «La interfaz nueva» (/next/guias/interfaz/): for the team.
// What changes, where each thing is now, and what to do if something is missing. The table «Antes → Ahora» is
// not written by hand: its rows are what «Menú completo» can have (the sections of the role matrix, the frame's own pages and those of Ayuda)
// with the names the menu shows, beside where the menu of the previous interface had them (BEFORE and the role matrix).
// A new section is a new row. After them, the blocks of the Inicio of before (es.js: interfaceGuide.blocks) and the addresses of
// before that lead to a page of the frame without being one of the menu (src/frame-pages.mjs: ALIASES).
// The names the texts mention are never written by hand: they are the menu's and the pages' own (es.js).
import T from "../public/_frame/v1/es.js";
import W from "../public/_frame/v1/es-work.js";
import P from "../public/_frame/v1/es-pieces.js";
import PAGES from "../public/_frame/v1/pages.js";
import { guideMenu, inHelp, PROBLEMS } from "./render-frame-menu.mjs";
import { sectionName, FOOT, HELP } from "../public/_frame/v1/menu-model.js";
import { ALIASES } from "./frame-pages.mjs";
import { WRITTEN_GUIDES } from "./guides.mjs";
import { INSTALLATION } from "./installation.mjs";
import { frameDocument, installation } from "./render-frame.mjs";

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

// The groups of the previous menu, by the `group` of each section of the matrix.
const BEFORE = { general: "General", departments: "Departamentos", applications: "Herramientas" };

/**
 * The rows of «Antes → Ahora»: Inicio, the frame's own pages, the sections in the order of the matrix, Plane, the pages of
 * Ayuda and what is at the foot of the menu. Which ones each person has in their menu depends on their role, so they are said to
 * be in «Menú completo», where everybody finds what they may open.
 * @returns {{ id: string, before: string[], place: string, label: string, href: string, out?: boolean }[]}
 *   `before` is the steps of a path («General», «Planificador»); `label` is the linked name.
 */
export function interfaceRows({ matrix, site }) {
  const t = T.interfaceGuide, f = T.frame, all = W.frame.all, plane = installation(site).plane;
  const tools = [["correo", INSTALLATION.correo], ["vault", INSTALLATION.vault]].filter(([, address]) => address);
  const sections = (matrix?.sections ?? []).filter((s) => s.status !== "soon");
  const entry = (place) => (s) => ({ id: s.id, before: [BEFORE[s.group], s.label].filter(Boolean), place, label: sectionName(matrix, s), href: s.status === "module" ? s.href : PAGES[s.id] });
  const own = (id) => ({ id, before: [t.fresh], place: all, label: f.entries[id], href: PAGES[id] }), of = (id) => sections.filter((s) => s.id === id);
  return [...of("home").map(entry(t.own)), own("clients"),
    ...sections.filter(({ id }) => id !== "home" && !FOOT.includes(id)).map(entry(all)),
    ...(plane ? [{ id: "plane", before: [t.plane], place: all, label: f.entries.plane, href: plane, out: true }] : []),
    ...tools.map(([id, address]) => ({ id, before: [t.plane], place: all, label: T.search.pages["app-" + id], href: address + "/", out: true })),
    ...HELP.filter(([id]) => id !== "incidencias" || site?.issuesEnabled).map(([id]) => ({ id, before: [t.portal, f.help[id]], place: W.frame.help, ...inHelp(id) })),
    ...FOOT.flatMap(of).map(entry(t.foot))];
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
  const t = T.interfaceGuide, f = T.frame, g = T.guides, i = T.inicio;
  // The names the texts mention are the menu's own, and those of the blocks, the ones they had.
  const pieces = matrix.sections.find((s) => s.id === "studio" && s.status === "ready");
  const names = { ...guideMenu(matrix), look: T.profile.look, studio: pieces && sectionName(matrix, pieces), many: P.many, team: P.views.team,
    notices: i.notices.title, quick: i.quick.title, work: i.work.title, notifications: i.notifications.title, org: i.org.title, ownClients: i.clients, inbox: i.inbox.title,
    role: T.role.title, permissions: T.permissions.title, agent: T.agent.title, session: T.profile.session, skip: f.skip, issues: PROBLEMS,
    views: T.views.title, apps: T.profile.apps, viewAs: T.profile.viewAs.title, whoSees: T.whoSees.title, stored: T.stored.title, secondFactor: T.profile.secondFactor.title,
    // What the search finds is what its own box says («Buscar clientes y herramientas»): if that grows, so does this.
    found: T.search.hint.replace(/^Buscar /, "") };
  if (names.found === T.search.hint) throw new Error("interface guide: the hint of the search box no longer starts with «Buscar »");
  const say = (text) => esc(text.replace(/\{([a-zA-Z]+)\}/g, (mark, name) => names[name] ?? mark));
  const path = (steps) => steps.map(esc).join(" › ");
  const row = ({ before, place, label: name, href, out }) => `<tr><td>${path(before)}</td><td>${esc(place)} › <a class="ok-link" href="${esc(href)}"${out ? ' target="_blank" rel="noopener"' : ""}>${esc(name)}</a>${out ? esc(t.outside) : ""}</td></tr>`;
  // The blocks of the Inicio of before that this installation can have: each one, in the page that has it now.
  const pages = { all: [W.frame.all, PAGES.all], ...Object.fromEntries(interfaceRows({ matrix, site }).map(({ id, label, href }) => [id, [label, href]])) };
  const blocks = t.blocks.filter(([, id]) => pages[id]).map(([before, id, after]) => `<tr><td>${esc(names.home)} › ${say(before)}</td><td><a class="ok-link" href="${esc(pages[id][1])}${id === "studio" ? "?vista=equipo" : ""}">${esc(pages[id][0])}</a>${say(after)}</td></tr>`);
  const extra = t.extra.map(([before, after]) => `<tr><td>${say(before)}</td><td><a class="ok-link" href="${PAGES.perfil}">${esc(names.profile)}</a>${say(after)}</td></tr>`);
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
${items(t.changes.filter(([title, text]) => (text !== "{applications}" || names.applications) && (!title.startsWith("{studio}") || names.studio)))}
</section>
<section class="ok-section" aria-labelledby="ok-s-profile">
<h2 class="ok-h2" id="ok-s-profile">${say(t.profileTitle)}</h2>
${items(t.profile.filter(([title]) => title !== "{secondFactor}" || INSTALLATION.secondFactor))}
</section>
<section class="ok-section" aria-labelledby="ok-s-where">
<h2 class="ok-h2" id="ok-s-where">${esc(t.whereTitle)}</h2>
<p class="ok-meta">${say(t.whereLede)}</p>
<div class="ok-table-wrap" tabindex="0" role="group" aria-labelledby="ok-s-where">
<table class="ok-table" aria-labelledby="ok-s-where">
<thead><tr>${t.columns.map((name) => `<th scope="col">${esc(name)}</th>`).join("")}</tr></thead>
<tbody>
${[...interfaceRows({ matrix, site }).map(row), ...blocks, ...extra, ...alias].join("\n")}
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
<p>${site?.issuesEnabled ? `${say(before)}<a class="ok-link" href="${inHelp("incidencias").href}">${say(link)}</a>${say(after)}` : say(t.missingPlain)}</p>
</section>` });
}
