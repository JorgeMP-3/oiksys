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

// The person: their name, light or dark, their profile and the way out. A <details>, so it opens without a script. In the bar at the
// top it has what the menu at the side has at its foot too.
const person = (place) => `<details class="ok-who is-${place}" data-ok-who>
<summary><span class="ok-avatar" aria-hidden="true"><!--ok:initials--></span><span class="ok-who-name"><b><!--ok:name--></b><small><!--ok:role--></small></span><span class="ok-sr">${esc(t.person)}</span></summary>
<div class="ok-who-menu">
<div class="ok-modes" role="group" aria-label="${esc(t.mode)}"><button type="button" data-ok-mode-set="light" aria-pressed="false">${glyph("sun")}${esc(t.light)}</button><button type="button" data-ok-mode-set="dark" aria-pressed="false">${glyph("moon")}${esc(t.dark)}</button></div>
<a href="${PAGES.perfil}">${esc(t.profile)}</a>
${place === "bar" ? "<!--ok:foot-->\n" : ""}<button type="button" data-ok-logout>${esc(t.logout)}</button>
</div>
</details>`;

/**
 * @param {object} o
 * @param {string} o.current  the entry of the menu it belongs to
 * @param {string} o.title  the name of the page: the only text of its band
 * @param {{ id: string, label: string, href: string }[]} [o.views]  the second band, only where there are views
 * @param {{ id: string, label: string }} [o.action]  the main action; hidden until the page says this person has it
 * @param {boolean} [o.fresh]  false on a page of before inside the frame, which brings its own heading
 * @param {boolean} [o.bar]  the bar at the top in the place of the menu at the side (oiksys-frame-v1.md, «The bar at the top»). On a phone the frame is the same
 * @param {"hero"} [o.ground]  what the page puts under the first part of the bar, which has none of its own
 * @param {string} o.main  the content, already escaped; of a page of before, its whole <main>
 */
export function workDocument({ site, lockup, current, title, script, styles, main, views = [], action = null, fresh = true, bar = false, ground = null }) {
  const { name, theme, logo } = installation(site), home = esc(t.home(name)), brand = `<a class="ok-brand" href="${PAGES.home}" aria-label="${home}">${lockup}</a>`, skip = `<a class="ok-skip ok-btn is-primary is-sm" href="#ok-main">${esc(t.skip)}</a>`;
  const band = `<header class="ok-band">
<a class="ok-band-back" href="?" data-ok-back hidden>${glyph("back")}<span>${esc(title)}</span></a>
${fresh ? `<h1 class="ok-band-title" tabindex="-1">${esc(title)}</h1>` : `<p class="ok-band-title" aria-hidden="true">${esc(title)}</p>`}<span class="ok-band-count" data-ok-count></span>
<div class="ok-band-end">${search()}${action ? `<button class="ok-btn is-primary ok-band-action" type="button" data-ok-action="${esc(action.id)}" hidden>${glyph("plus")}<span>${esc(action.label)}</span></button>` : ""}</div>
</header>`;
  return `${head({ title: `${title} · OikSys`, theme, logo, script, styles })}
<body class="ok ok-work" data-ok-issues="${site?.issuesEnabled ? "1" : "0"}" data-ok-current="${esc(current)}">
<div class="ok-frame${bar ? " is-bar" : ""}">
${bar ? skip : `<aside class="ok-side" id="ok-rail">
${skip}
${brand}
<nav class="ok-menu" aria-label="${esc(t.nav)}"><!--ok:menu--></nav>
<nav class="ok-menu is-foot" aria-label="${esc(t.more)}"><!--ok:foot--></nav>
${person("side")}
</aside>`}
<div class="ok-page">
<section class="ok-crown" aria-label="${esc(t.crown)}">
${brand}
${person("top")}
</section>
${bar ? `<div class="ok-topbar"${ground ? ` data-ok-ground="${ground}"` : ""}>
<div class="ok-topbar-main">
${brand}
<nav class="ok-topnav" aria-label="${esc(t.nav)}"><!--ok:pages--></nav>
${band}
</div>
<div class="ok-topbar-me"><!--ok:day--><!--ok:own-->
${person("bar")}
</div>
</div>` : band}
${views.length ? `<nav class="ok-views" aria-label="${esc(t.views)}">${views.map(({ id, label, href }, i) => `<a href="${esc(href)}" data-ok-view="${esc(id)}"${i ? "" : ' aria-current="true"'}>${esc(label)}<span class="ok-views-n" data-ok-view-count></span></a>`).join("")}</nav>` : ""}
${fresh ? `<main class="ok-stage" id="ok-main" tabindex="-1">
${main}
</main>` : `<div class="ok-stage is-old">
${main}
</div>`}
</div>
<nav class="ok-bar" aria-label="${esc(t.tabs)}"><!--ok:tabs--></nav>
</div>
<!--ok:data-->
</body>
</html>
`;
}

const VIEWS = [["mine", "?"], ["arrived", "?ver=llegado"]];
/**
 * Inicio: what waits for the person. The list and the open item are drawn by home-view.js in its place, and above them, until
 * the day the installation says, the line of the first days (new-interface.js). `guide`: where the change is explained.
 * Without that page there is nowhere to send anybody, and there is no line.
 */
export const homePage = ({ guide = INTERFACE_GUIDE, ...o }) => workDocument({ ...o, bar: true, ground: "hero", current: "home", title: T.titles.home, script: "/_frame/v1/home.js", styles: ["/_frame/v1/pieces.css", "/_frame/v1/talk.css", "/_frame/v1/home.css"],
  views: VIEWS.map(([id, href]) => ({ id, label: T.home.views[id], href })), main: `<div class="ok-app-root" data-ok-home${guide && installation(o.site).newInterfaceUntil ? ` data-ok-new-interface="${installation(o.site).newInterfaceUntil}" data-ok-new-guide="${esc(guide)}"` : ""}></div>` });
/** Clientes: the list, and beside it the open one (clients-view.js). */
export const clientsPage = (o) => workDocument({ ...o, bar: true, current: "clients", title: T.titles.clients, script: "/_frame/v1/clients.js", styles: ["/_frame/v1/pieces.css", "/_frame/v1/talk.css", "/_frame/v1/client.css"],
  action: { id: "new-client", label: T.clients.new }, main: `<div class="ok-app-root" data-ok-clients></div>` });
/**
 * A tool of the team inside the frame: the build leaves the name of the tool and its box to be filled when somebody opens
 * it (toolInFrame, src/tools.mjs). `data-ok-frame` tells the box to pass on the look (public/herramientas/caja.js).
 */
export const toolPage = (o) => workDocument({ ...o, current: "tool:[[tool]]", title: "[[title]]", script: "/_frame/v1/tool.js", main: "<!--ok:box-->" }).replace("<html ", '<html data-ok-frame="next" ');
/**
 * The frame around a page that the portal does not write, the one of a module: half a page. The server fills it for whoever
 * asks (aroundModule, src/frame-person.mjs), and public/_frame/v1/mount.js puts the page of the module in its place.
 */
export const moduleFrame = (o) => workDocument({ ...o, current: "[[current]]", title: "[[title]]", script: "/_frame/v1/mount.js", fresh: false, main: "<!--ok:module-->" }).replace('<div class="ok-frame">', '<div class="ok-frame is-module">');
/** Todo: everything this person may open. The server writes the list (src/frame-person.mjs), so it needs no reads. */
export const allPage = (o) => workDocument({ ...o, current: "all", title: T.titles.all, script: "/_frame/v1/all.js",
  main: `<div class="ok-all"><p class="ok-all-filter"><label><span class="ok-sr">${esc(T.all.filter)}</span><input type="search" placeholder="${esc(T.all.filter)}" autocomplete="off" spellcheck="false" enterkeyhint="done" data-ok-all-filter></label></p>
<!--ok:catalogue-->
<p class="ok-none" role="status" data-ok-all-none hidden><b>${esc(T.all.none)}</b></p></div>` });
