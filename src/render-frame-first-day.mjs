// The written guide «Tu primer día» (/next/guias/primer-dia/): for the office team on their first
// day. How to enter, the menu, Inicio and «Tu menú», Clientes, what each application is for, what to do
// with «Sin acceso», how to report a problem and how to connect their own agent.
// No name of a screen is written by hand: they are the menu's and the pages' own (es.js), the applications are the
// modules of the role matrix of the installation in its order, plus Plane where there is one. A new module of the matrix is a new row.
import T from "../public/_frame/v1/es.js";
import P from "../public/_frame/v1/es-profile.js";
import PAGES from "../public/_frame/v1/pages.js";
import { guideMenu, inHelp, PROBLEMS } from "./render-frame-menu.mjs";
import { sectionName, FOOT, HELP } from "../public/_frame/v1/menu-model.js";
import { INTERFACE_GUIDE } from "./frame-entry.mjs";
import { WRITTEN_GUIDES } from "./guides.mjs";
import { frameDocument, installation } from "./render-frame.mjs";

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
// «A, B y C», as a person writes a list.
const listed = (names) => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} y ${names.at(-1)}`);

/**
 * The applications of «Para qué sirve cada aplicación»: Plane, the modules in the order of the matrix and, last, what is at the
 * foot of the menu.
 * @returns {{ id: string, label: string, href: string, text: string, out?: boolean }[]}
 */
export function firstDayApps({ matrix, site }) {
  const modules = (matrix?.sections ?? []).filter((s) => s.status === "module"), plane = installation(site).plane, foot = (s) => FOOT.includes(s.id);
  return [...(plane ? [{ id: "plane", label: T.frame.entries.plane, href: plane, text: T.firstDay.plane, out: true }] : []),
    ...[...modules.filter((s) => !foot(s)), ...modules.filter(foot)].map((s) => ({ id: s.id, label: sectionName(matrix, s), href: s.href, text: s.description ?? "" }))];
}

export function firstDayGuidePage({ site, lockup, matrix }) {
  const t = T.firstDay, f = T.frame;
  const mcpGuide = WRITTEN_GUIDES.find(([id]) => id === "mcp");
  if (!mcpGuide) throw new Error("first-day guide: Guías has no written guide «mcp»");
  // Ayuda opens its guides: these are the other things it has.
  const help = HELP.filter(([id]) => id !== "guias" && (id !== "incidencias" || site?.issuesEnabled)).map(([id]) => inHelp(id).label);
  // The names the texts mention are the menu's and the pages' own.
  const names = { ...guideMenu(matrix), helpList: listed(help),
    views: P.menu.title, login: T.entry.login, permissions: P.can.title, role: P.post.title, agentPage: P.agent.title,
    planeTitle: T.planeLink.title, planeConnect: T.planeLink.connect, issues: PROBLEMS, mcpGuide: mcpGuide[1], interface: T.interfaceGuide.title };
  const fill = (text) => text.replace(/\{([a-zA-Z]+)\}/g, (mark, name) => names[name] ?? mark);
  const say = (text) => esc(fill(text));
  // A row that is true only for some sessions comes hidden: shell.js shows a [data-ok-if] row when the session has it.
  const WHEN = { views: ' data-ok-if="views" hidden' };
  const mark = (when) => { if (when !== undefined && !WHEN[when]) throw new Error(`first-day guide: no such condition «${when}»`); return WHEN[when] ?? ""; };
  const items = (list) => `<ul class="ok-list is-plain">\n${list.map(([title, text, when]) => `<li class="ok-item"${mark(when)}><div><b class="ok-item-title">${say(title)}</b><p>${say(text)}</p></div></li>`).join("\n")}\n</ul>`;
  const app = ({ label: name, href, text, out }) => `<li class="ok-item"><div><a class="ok-item-title" href="${esc(href)}"${out ? ' target="_blank" rel="noopener"' : ""}>${esc(name)}</a>`
    + `${out ? `<p class="ok-meta">${esc(t.outside)}</p>` : ""}<p>${say(text)}</p></div></li>`;
  const link = ([before, name, after], href) => `${say(before)}<a class="ok-link" href="${esc(href)}">${say(name)}</a>${say(after)}`;
  const section = (id, title, body) => `<section class="ok-section" aria-labelledby="ok-s-${id}">\n<h2 class="ok-h2" id="ok-s-${id}">${say(title)}</h2>\n${body}\n</section>`;
  const guides = T.guides;
  return frameDocument({ site, lockup, title: t.pageTitle, current: "guias", script: "/_frame/v1/page.js", main: `<header class="ok-ph">
<div class="ok-ph-main"><ol class="ok-crumbs"><li><a href="${PAGES.guias}">${esc(guides.title)}</a></li><li aria-current="page">${esc(t.title)}</li></ol>
<h1 class="ok-h1">${esc(t.title)}</h1><p class="ok-lede">${say(t.lede)}</p></div>
</header>
${section("enter", t.enterTitle, items(t.enter))}
${section("menu", t.menuTitle, `${items(t.menu)}\n<p class="ok-meta">${say(t.menuNote)}</p>`)}
${section("home", t.homeTitle, items(t.home))}
${section("apps", t.appsTitle, `<p class="ok-meta">${say(t.appsLede)}</p>\n<ul class="ok-list is-plain">\n${firstDayApps({ matrix, site }).map(app).join("\n")}\n</ul>\n<p>${say(t.planeLink)}</p>`)}
${section("denied", t.deniedTitle, `<p data-ok-admins-named="${esc(fill(t.deniedNamed))}">${say(t.denied)}</p>\n<p>${say(t.deniedMore)}</p>`)}
${section("problem", t.problemTitle, `<p>${site?.issuesEnabled ? link(t.problem, inHelp("incidencias").href) : say(t.problemPlain)}</p>`)}
${section("agent", t.agentTitle, `<p>${link(t.agent, PAGES["conectar-plane"])}</p>`)}
${section("before", t.beforeTitle, `<p>${link(t.before, INTERFACE_GUIDE)}</p>`)}` });
}
