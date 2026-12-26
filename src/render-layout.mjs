// The frame of the application, as the build writes it: the rail and its phone bar, the band with the title and the
// main action, the band of the views, and the place of the page. It is the same document for everybody: what depends on
// the person is a mark (<!--ok:menu-->) that the server fills on each request (src/frame-person.mjs), so the first image
// of every page already has the menu, the search and the name. No inline styles or scripts (CSP).
import T from "../public/_frame/v1/es-work.js";
import F from "../public/_frame/v1/es.js";
import PAGES from "../public/_frame/v1/pages.js";
import { INTERFACE_GUIDE } from "./frame-entry.mjs";
import { glyph } from "./frame-person.mjs";
import { installation } from "./render-frame.mjs";

const t = T.frame, s = F.search;
const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

// The icon of the tab goes with the look the installation opens with, as in the rest of the pages (render-frame.mjs).
const head = ({ title, theme, logo, script, styles = [] }, icons = logo && theme === "company" ? "/brand" : "/_frame/v1/brand") => `<!doctype html>
<html lang="es" data-ok-theme-default="${theme}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex">
<meta name="theme-color" content="#eceef2" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#0b0b0f" media="(prefers-color-scheme: dark)">
<title>${esc(title)}</title>
<link rel="icon" href="${icons}/favicon.svg" type="image/svg+xml">
<link rel="icon" href="${icons}/favicon-32.png" sizes="32x32" type="image/png">
<link rel="apple-touch-icon" href="${icons}/apple-touch-icon.png">
<link rel="manifest" href="/manifest.webmanifest">
<script src="/_frame/v1/pre.js"></script>
<link rel="stylesheet" href="/_frame/v1/tokens.css">
<link rel="stylesheet" href="/_frame/v1/frame.css">
<link rel="stylesheet" href="/_frame/v1/work.css">
${styles.map((href) => `<link rel="stylesheet" href="${href}">`).join("\n")}
<script type="module" src="${script}"></script>
</head>`;

// The search box: the markup search.js gives life to (oiksys-frame.v1, «Search»).
const search = () => `<div class="ok-search-box" data-ok-search>
<button class="ok-btn is-quiet is-icon ok-search-open" type="button" aria-expanded="false" data-ok-search-open>${glyph("search")}<span class="ok-sr">${esc(s.open)}</span></button>
<div class="ok-search">
${glyph("search")}
<input class="ok-search-input" type="text" role="combobox" aria-label="${esc(s.hint)}" placeholder="${esc(t.search)}" aria-expanded="false" aria-controls="ok-search-list" aria-autocomplete="list" aria-keyshortcuts="Control+K Meta+K /" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="100" enterkeyhint="search" data-ok-search-input>
<kbd aria-hidden="true" data-ok-search-keys>Ctrl K</kbd>
<button class="ok-btn is-quiet is-icon is-sm ok-search-close" type="button" data-ok-search-close>${glyph("close")}<span class="ok-sr">${esc(s.close)}</span></button>
</div>
<div class="ok-search-panel" data-ok-search-panel hidden>
<div class="ok-search-list" role="listbox" id="ok-search-list" aria-label="${esc(s.results)}" data-ok-search-list></div>
<p class="ok-search-note" role="status" data-ok-search-note></p>
</div>
</div>`;

// The person: their name, light or dark, their profile and the way out. A <details>, so it opens without a script.
const person = (place) => `<details class="ok-who is-${place}" data-ok-who>
<summary><span class="ok-avatar" aria-hidden="true"><!--ok:initials--></span><span class="ok-who-name"><b><!--ok:name--></b><small><!--ok:role--></small></span><span class="ok-sr">${esc(t.person)}</span></summary>
<div class="ok-who-menu">
<div class="ok-modes" role="group" aria-label="${esc(t.mode)}"><button type="button" data-ok-mode-set="light" aria-pressed="false">${glyph("sun")}${esc(t.light)}</button><button type="button" data-ok-mode-set="dark" aria-pressed="false">${glyph("moon")}${esc(t.dark)}</button></div>
<a href="${PAGES.perfil}">${esc(t.profile)}</a>
<button type="button" data-ok-logout>${esc(t.logout)}</button>
</div>
</details>`;

// The portal document and the frame a module requests have the same three pieces. A module keeps its own heading.
export function frameChrome({ site, lockup, title, action, fresh = false }) {
  const home = esc(t.home(installation(site).name)), heading = title == null ? "<!--ok:title-->" : esc(title);
  const rail = `<aside class="ok-side" id="ok-rail">
<a class="ok-skip ok-btn is-primary is-sm" href="#ok-main">${esc(t.skip)}</a>
<a class="ok-brand" href="${PAGES.home}" aria-label="${home}">${lockup}</a>
<nav class="ok-menu" aria-label="${esc(t.nav)}"><!--ok:menu--></nav>
<nav class="ok-menu is-foot" aria-label="${esc(t.more)}"><!--ok:foot--></nav>
${person("side")}
</aside>`;
  const top = `<section class="ok-crown" aria-label="${esc(t.crown)}">
<a class="ok-brand" href="${PAGES.home}" aria-label="${home}">${lockup}</a>
${person("top")}
</section>
<header class="ok-band">
<a class="ok-band-back" href="?" data-ok-back hidden>${glyph("back")}<span>${heading}</span></a>
${fresh ? `<h1 class="ok-band-title" tabindex="-1">${heading}</h1>` : `<p class="ok-band-title" aria-hidden="true">${heading}</p>`}<span class="ok-band-count" data-ok-count></span>
<div class="ok-band-end">${search()}${action ? `<button class="ok-btn is-primary ok-band-action" type="button" data-ok-action="${esc(action.id)}" hidden>${glyph(action.icon ?? "plus")}<span>${esc(action.label)}</span></button>` : ""}</div>
</header>`;
  const bar = `<nav class="ok-bar" aria-label="${esc(t.tabs)}"><!--ok:tabs--></nav>`;
  return { rail, top, bar };
}

/**
 * @param {object} o
 * @param {string} o.current  the entry of the menu it belongs to
 * @param {string} o.title  the name of the page: the only text of its band
 * @param {{ id: string, label: string, href: string, hidden?: boolean }[]} [o.views]  the second band, only where there are views; `hidden` until the page says that this company has it
 * @param {{ id: string, label: string, icon?: string }} [o.action]  the main action; hidden until the page says this person has it
 * @param {boolean} [o.fresh]  false on a page that has not changed yet: the band says so
 * @param {string} o.main  the content, already escaped; of a page that has not changed, its whole <main>
 */
export function workDocument({ site, lockup, current, title, script, styles, main, views = [], action = null, fresh = true }) {
  const { theme, logo } = installation(site), { rail, top, bar } = frameChrome({ site, lockup, title, action, fresh });
  return `${head({ title: `${title} · OikSys`, theme, logo, script, styles })}
<body class="ok ok-work" data-ok-issues="${site?.issuesEnabled ? "1" : "0"}" data-ok-current="${esc(current)}">
<div class="ok-frame">
${rail}
<div class="ok-page">
${top}
${views.length ? `<nav class="ok-views" aria-label="${esc(t.views)}"${views.filter((view) => !view.hidden).length < 2 ? " hidden" : ""}>${views.map(({ id, label, href, hidden }, i) => `<a href="${esc(href)}" data-ok-view="${esc(id)}"${hidden ? " hidden" : ""}${i ? "" : ' aria-current="true"'}>${esc(label)}<span class="ok-views-n" data-ok-view-count></span></a>`).join("")}</nav>` : ""}
${fresh ? `<main class="ok-stage" id="ok-main" tabindex="-1">
${main}
</main>` : `<div class="ok-stage is-old"><aside class="ok-old-note" aria-label="${esc(t.notice)}">${esc(t.unchanged)}</aside>
${main}
</div>`}
</div>
${bar}
</div>
<!--ok:data-->
</body>
</html>
`;
}

const VIEWS = [["mine", "?"], ["arrived", "?ver=llegado"], ["later", "?ver=tarde"]];
/**
 * Inicio: what waits for the person. The list and the open item are drawn by home-view.js in its place, and above them, until
 * the day the installation says, the line of the first days (new-interface.js). `guide`: where the change is explained.
 * Without that page there is nowhere to send anybody, and there is no line.
 */
export const homePage = ({ guide = INTERFACE_GUIDE, ...o }) => workDocument({ ...o, current: "home", title: T.titles.home, script: "/_frame/v1/home.js",
  views: VIEWS.map(([id, href]) => ({ id, label: T.home.views[id], href })), action: { id: "new-todo", label: T.todo.new }, main: `<div class="ok-app-root" data-ok-home${guide && installation(o.site).newInterfaceUntil ? ` data-ok-new-interface="${installation(o.site).newInterfaceUntil}" data-ok-new-guide="${esc(guide)}"` : ""}></div>` });
/** Clientes: the list, and beside it the open one (clients-view.js). */
export const clientsPage = (o) => workDocument({ ...o, current: "clients", title: T.titles.clients, script: "/_frame/v1/clients.js",
  action: { id: "new-client", label: T.clients.new }, main: `<div class="ok-app-root" data-ok-clients></div>` });
/**
 * A tool of the team inside the frame: the build leaves the name of the tool and its box to be filled when somebody opens
 * it (toolInFrame, src/tools.mjs). `data-ok-frame` tells the box to pass on the look (public/herramientas/caja.js).
 */
export const toolPage = (o) => workDocument({ ...o, current: "tool:[[tool]]", title: "[[title]]", script: "/_frame/v1/tool.js", main: "<!--ok:box-->" }).replace("<html ", '<html data-ok-frame="next" ');
/** Todo: everything this person may open. The server writes the list (src/frame-person.mjs), so it needs no reads. */
export const allPage = (o) => workDocument({ ...o, current: "all", title: T.titles.all, script: "/_frame/v1/all.js",
  main: `<div class="ok-all"><p class="ok-all-filter"><label><span class="ok-sr">${esc(T.all.filter)}</span><input type="search" placeholder="${esc(T.all.filter)}" autocomplete="off" spellcheck="false" enterkeyhint="done" data-ok-all-filter></label></p>
<!--ok:catalogue-->
<p class="ok-none" role="status" data-ok-all-none hidden><b>${esc(T.all.none)}</b></p></div>` });
