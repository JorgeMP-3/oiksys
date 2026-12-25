// The written guide «Tu primer día» (/next/guias/primer-dia/): a native page of the new frame, for the office team on
// their first day. How to enter, the menu, Inicio and Mi vista, Clientes, what each application is for, what to do
// with «Sin acceso», how to report a problem and how to connect their own agent.
// No name of a screen is written by hand: they are the menu's and the pages' own (es.js), the applications are the
// modules of the role matrix of the installation in the order of the menu (menu-model.js), plus Plane where the
// menu opens it. A new module of the matrix is a new row.
import T from "../public/_frame/v1/es.js";
import PAGES from "../public/_frame/v1/pages.js";
import { guideMenu } from "./render-frame-menu.mjs";
import { menuAreas, planeArea, sectionName, FOOT, HELP } from "../public/_frame/v1/menu-model.js";
import { INTERFACE_GUIDE } from "./frame-entry.mjs";
import { WRITTEN_GUIDES } from "./pages.mjs";
import { frameDocument, installation } from "./render-frame.mjs";

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
// «A, B y C», as a person writes a list.
const listed = (names) => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} y ${names.at(-1)}`);

/**
 * The applications of «Para qué sirve cada aplicación», in the order of the menu.
 * @returns {{ id: string, label: string, place: string, href: string, text: string, out?: boolean }[]}
 */
export function firstDayApps({ matrix, site }) {
  const t = T.firstDay, f = T.frame;
  const modules = (matrix?.sections ?? []).filter((s) => s.status === "module");
  const row = (place) => (s) => ({ id: s.id, label: sectionName(matrix, s), place, href: s.href, text: s.description ?? "" });
  const areas = menuAreas(matrix);
  const placed = new Set([...FOOT, ...areas.flatMap((area) => area.entries)]);
  const plane = installation(site).plane;
  return [
    // As in menuFor: a module that is in none of the lists goes to the top of the menu.
    ...modules.filter((s) => !placed.has(s.id)).map(row(T.interfaceGuide.top)),
    ...(!areas.length && plane ? [{ id: "plane", label: f.entries.plane, place: T.interfaceGuide.top, href: plane, text: t.plane, out: true }] : []),
    ...areas.flatMap((area) => [
      ...(area === planeArea(areas) && plane ? [{ id: "plane", label: f.entries.plane, place: area.label ?? f.groups[area.id], href: plane, text: t.plane, out: true }] : []),
      ...area.entries.map((id) => modules.find((s) => s.id === id)).filter(Boolean).map(row(area.label ?? f.groups[area.id])),
    ]),
    ...FOOT.map((id) => modules.find((s) => s.id === id)).filter(Boolean).map(row(T.interfaceGuide.foot)),
  ];
}

export function firstDayGuidePage({ site, lockup, matrix }) {
  const t = T.firstDay, f = T.frame;
  const mcpGuide = WRITTEN_GUIDES.find(([id]) => id === "mcp");
  if (!mcpGuide) throw new Error("first-day guide: Guías has no written guide «mcp»");
  const help = HELP.filter(([id]) => id !== "incidencias" || site?.issuesEnabled).map(([id]) => f.help[id]);
  // The names the texts mention are the menu's and the pages' own.
  const names = { ...guideMenu(matrix), tray: f.entries.tray, clients: f.entries.clients,
    help: f.groups.help, helpList: listed(help), tools: f.groups.tools, profile: f.profile,
    views: T.views.title, login: T.entry.login, menu: f.menu, permissions: T.permissions.title, role: T.role.title, agentPage: T.agent.title,
    planeTitle: T.planeLink.title, planeConnect: T.planeLink.connect, issues: f.help.incidencias, mcpGuide: mcpGuide[1], interface: T.interfaceGuide.title };
  const fill = (text) => text.replace(/\{([a-zA-Z]+)\}/g, (mark, name) => names[name] ?? mark);
  const say = (text) => esc(fill(text));
  // A row that is true only for some sessions comes hidden: shell.js shows a [data-ok-if] row when the session has it.
  const WHEN = { views: ' data-ok-if="views" hidden' };
  const mark = (when) => { if (when !== undefined && !WHEN[when]) throw new Error(`first-day guide: no such condition «${when}»`); return WHEN[when] ?? ""; };
  const items = (list) => `<ul class="ok-list is-plain">\n${list.map(([title, text, when]) => `<li class="ok-item"${mark(when)}><div><b class="ok-item-title">${say(title)}</b><p>${say(text)}</p></div></li>`).join("\n")}\n</ul>`;
  const app = ({ label: name, place, href, text, out }) => `<li class="ok-item"><div><a class="ok-item-title" href="${esc(href)}"${out ? ' target="_blank" rel="noopener"' : ""}>${esc(name)}</a>`
    + `<p class="ok-meta">${esc(place)}${out ? esc(t.outside) : ""}</p><p>${say(text)}</p></div></li>`;
  const link = ([before, name, after], href) => `${say(before)}<a class="ok-link" href="${esc(href)}">${say(name)}</a>${say(after)}`;
  const section = (id, title, body) => `<section class="ok-section" aria-labelledby="ok-s-${id}">\n<h2 class="ok-h2" id="ok-s-${id}">${say(title)}</h2>\n${body}\n</section>`;
  const guides = T.guides;
  return frameDocument({ site, lockup, title: t.pageTitle, current: "guias", back: "/guias/", script: "/_frame/v1/page.js", main: `<header class="ok-ph">
<div class="ok-ph-main"><ol class="ok-crumbs"><li><a href="${PAGES.guias}">${esc(guides.title)}</a></li><li aria-current="page">${esc(t.title)}</li></ol>
<h1 class="ok-h1">${esc(t.title)}</h1><p class="ok-lede">${say(t.lede)}</p></div>
</header>
${section("enter", t.enterTitle, items(t.enter))}
${section("menu", t.menuTitle, `${items(t.menu)}\n<p class="ok-meta">${say(t.menuNote)}</p>`)}
${section("home", t.homeTitle, items(t.home))}
${section("apps", t.appsTitle, `<p class="ok-meta">${say(t.appsLede)}</p>\n<ul class="ok-list is-plain">\n${firstDayApps({ matrix, site }).map(app).join("\n")}\n</ul>\n<p>${say(t.planeLink)}</p>`)}
${section("denied", t.deniedTitle, `<p data-ok-admins-named="${esc(fill(t.deniedNamed))}">${say(t.denied)}</p>\n<p>${say(t.deniedMore)}</p>`)}
${section("problem", t.problemTitle, `<p>${site?.issuesEnabled ? link(t.problem, PAGES.incidencias) : say(t.problemPlain)}</p>`)}
${section("agent", t.agentTitle, `<p>${link(t.agent, PAGES["conectar-plane"])}</p>`)}
${section("before", t.beforeTitle, `<p>${link(t.before, INTERFACE_GUIDE)}</p>`)}` });
}
