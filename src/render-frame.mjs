// The two documents of the new frame (#946): the entry page without a session and the frame with one.
// Built once per visible name, like the rest of the site; what depends on the person arrives through
// /_frame/v1/frame.js. No inline styles or scripts (CSP), and no text outside public/_frame/v1/es.js.
import T from "../public/_frame/v1/es.js";
import { sourceLink } from "./source-link.mjs";
import PAGES from "../public/_frame/v1/pages.js";
import { CANONICAL_PATHS } from "./frame-pages.mjs";
import { INBOX_ANCHOR } from "../public/_frame/v1/notices-model.js";
import { sectionName } from "../public/_frame/v1/menu-model.js";
import { GROUPS, hostOf, renderMarkdown, resolveUrl, sortNews } from "./render.mjs";
import { WRITTEN_GUIDES, clock } from "./pages.mjs";
import { FIRST_DAY_GUIDE, INTERFACE_GUIDE } from "./frame-entry.mjs";
import { INSTALLATION } from "./installation.mjs";
import { installationUrl } from "./plugins-manifest.mjs";

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const THEMES = ["oiksys", "company"];
// A link to a page of today that already lives in the frame goes to the frame's.
const TODAY = { ...Object.fromEntries(Object.entries(CANONICAL_PATHS).filter(([address]) => address !== "/").map(([address, key]) => [address, PAGES[key]])), "/shell/#webs": PAGES.webs };
export const framed = (href) => TODAY[href] ?? href;

// The company that runs this installation and its default theme (content/site.json, "installation").
export function installation(site) {
  const { name = "", theme = "oiksys", plane = "", newInterfaceUntil = "", logo = "" } = site?.installation ?? {};
  // The address of the installation's Plane, where the person's work opens: an https origin, or none.
  let origin = "";
  try { const url = new URL(plane); if (url.protocol === "https:" && url.origin === plane) origin = url.origin; } catch { /* none */ }
  // The last day Inicio says the interface is new (YYYY-MM-DD, a real day), or none: the installation's launch is its own.
  const date = /^\d{4}-\d{2}-\d{2}$/.test(newInterfaceUntil) ? new Date(`${newInterfaceUntil}T00:00:00Z`) : null;
  const until = date && !Number.isNaN(date.getTime()) && date.toISOString().startsWith(newInterfaceUntil) ? newInterfaceUntil : "";
  // The company's own logo: an SVG of this site under /brand/, which the build inlines (companyLogo), or none.
  const own = typeof logo === "string" && /^\/brand\/[\w-]+(?:\/[\w-]+)*\.svg$/.test(logo) ? logo : "";
  return { name: String(name), theme: THEMES.includes(theme) ? theme : "oiksys", plane: origin, newInterfaceUntil: until, logo: own };
}

/**
 * How the mark stands to the names, everywhere the brand is shown:
 *   "beside"  the mark at the left of two lines, OikSys and the company under it;
 *   "above"   the mark over the name, as the logo's own guide asks, and the company under both.
 * The owner is choosing between the two (2026-12-25). To change it, change this word; once chosen, the other one goes
 * from here and from frame.css (`.is-beside`, `.is-above`).
 */
export const BRAND_FORM = "beside";

/**
 * The brand of the frame: OikSys, with the company that uses it under it. The company is written, never drawn: its
 * name is in every installation and can be read at this size whatever its length, and its logo may not exist or be of
 * any shape. The logo has its place in the entry page (companyLogo).
 * @param {{ site: object, mark: string, wordmark: string, form?: "beside" | "above" }} o  the SVGs are
 *   public/_frame/v1/brand/oiksys-mark-small.svg and oiksys-wordmark.svg, read by the build.
 */
export function brandLockup({ site, mark, wordmark, form = BRAND_FORM }) {
  const { name } = installation(site);
  return `<span class="ok-brandset is-${form}">${mark}${wordmark}${name ? `<span class="ok-brand-company">${esc(name)}</span>` : ""}</span>`;
}

/**
 * The company's own logo, inlined so that its dark shapes (`currentColor`) follow light and dark, or "" when the
 * installation has none. `logo` is the text of its SVG, read by the build: only its root tag is touched, to give it the
 * frame's class and the company's name.
 */
export function companyLogo({ site, logo = "" }) {
  const { name, logo: path } = installation(site), svg = String(logo).trim();
  return path && /^<svg[\s>]/.test(svg) ? svg.replace(/^<svg/, `<svg class="ok-company-logo" role="img" aria-label="${esc(name)}"`) : "";
}

// The icon of the tab goes with the look the installation opens with: the company's own (the site's, under /brand/) with
// the company's theme and a logo, and the product's otherwise.
const head = ({ title, theme, styles = [], script, logo = "" }, icons = logo && theme === "company" ? "/brand" : "/_frame/v1/brand") => `<!doctype html>
<html lang="es" data-ok-theme-default="${theme}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${esc(title)}</title>
<link rel="icon" href="${icons}/favicon.svg" type="image/svg+xml">
<link rel="icon" href="${icons}/favicon-32.png" sizes="32x32" type="image/png">
<link rel="apple-touch-icon" href="${icons}/apple-touch-icon.png">
<link rel="manifest" href="/manifest.webmanifest">
<script src="/_frame/v1/pre.js"></script>
<link rel="stylesheet" href="/_frame/v1/tokens.css">
<link rel="stylesheet" href="/_frame/v1/frame.css">
${styles.map((href) => `<link rel="stylesheet" href="${href}">`).join("\n")}
<script type="module" src="${script}"></script>
</head>`;

export { head as documentHead };

// Whose door it is, over the sign-in: the company's logo or, without one, its name in a chip.
const doorplate = (name, logo) => logo || (name ? `<div class="ok-inst"><span class="ok-inst-mark" aria-hidden="true"></span><span>${esc(name)}</span></div>` : "");
const seg = (label, attr, values) => `<div class="ok-seg" role="group" aria-label="${esc(label)}">${Object.entries(values).map(([id, text]) => `<button type="button" ${attr}="${id}" aria-pressed="false">${esc(text)}</button>`).join("")}</div>`;

/**
 * @param {{ site: object, lockup: string, mark: string, company?: string, ownOnly?: boolean }} o  lockup: brandLockup; mark: the large disc
 *   (public/_frame/v1/brand/oiksys-mark.svg); company: the company's logo (companyLogo), or "".
 */
export function entryPage({ site, lockup, mark, company = "", ownOnly = false }) {
  const t = T.entry, { name, theme, logo } = installation(site);
  const notices = Object.entries(t.notices).map(([id, text]) => `<div class="ok-alert is-warn" role="alert" data-ok-notice="${id}" hidden><div>${esc(text)}</div></div>`).join("\n");
  return `${head({ title: t.title, theme, logo, styles: ["/_frame/v1/entry.css"], script: "/_frame/v1/entry.js" })}
<body class="ok">
<main class="ok-entry">
<div class="ok-entry-hero">
${lockup}
${logo ? "" : mark}
<h1 class="ok-entry-h1">${esc(t.headline[0])} <em>${esc(t.headline[1])}</em></h1>
<p class="ok-entry-lead">${esc(t.lead)}</p>
<ul class="ok-entry-pieces">${t.pieces.map((piece) => `<li>${esc(piece)}</li>`).join("")}</ul>
</div>
<div class="ok-entry-door">
${doorplate(name, company)}
<h2 class="ok-entry-h2">${esc(t.heading)}</h2>
<p>${esc(t.text)}</p>
${notices}
<div class="ok-entry-actions">
<a class="ok-btn is-primary is-lg" href="/auth/oidc/login" data-ok-login${ownOnly ? "" : " hidden"}>${esc(t.login)} <span class="ok-btn-mark" aria-hidden="true">→</span></a>
${ownOnly ? "" : `<a class="ok-btn is-primary is-lg" href="/auth/login" data-ok-login-plane>${esc(t.loginPlane)}</a>`}
</div>
<p class="ok-entry-small">${esc(t.first)}</p>
${name ? `<p class="ok-entry-foot">${esc(t.foot)} ${esc(name)}</p>` : ""}
</div>
</main>
</body>
</html>
`;
}

const menuButton = (t) => `<button class="ok-btn is-quiet is-icon ok-menu-btn" type="button" aria-controls="ok-rail" aria-expanded="false" data-ok-rail-open><svg class="ok-ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg><span class="ok-sr">${esc(t.menu)}</span></button>`;

// The search box of the top bar (public/_frame/v1/search.js): hidden until shell.js reads in the session that
// search is on. An input with its list of results (WAI-ARIA combobox); on a narrow screen, a button that opens it.
const LENS = `<svg class="ok-ic" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/></svg>`;
const searchBox = (t) => `<div class="ok-search-box" data-ok-search hidden>
<button class="ok-btn is-quiet is-icon ok-search-open" type="button" aria-expanded="false" data-ok-search-open>${LENS}<span class="ok-sr">${esc(t.open)}</span></button>
<div class="ok-search">
${LENS}
<input class="ok-search-input" type="text" role="combobox" aria-label="${esc(t.hint)}" placeholder="${esc(t.hint)}" aria-expanded="false" aria-controls="ok-search-list" aria-autocomplete="list" aria-keyshortcuts="Control+K Meta+K /" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="100" enterkeyhint="search" data-ok-search-input>
<kbd aria-hidden="true" data-ok-search-keys>Ctrl K</kbd>
<button class="ok-btn is-quiet is-icon is-sm ok-search-close" type="button" data-ok-search-close><svg class="ok-ic" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg><span class="ok-sr">${esc(t.close)}</span></button>
</div>
<div class="ok-search-panel" data-ok-search-panel hidden>
<p class="ok-search-note" role="status" data-ok-search-note></p>
<div class="ok-search-list" role="listbox" id="ok-search-list" aria-label="${esc(t.results)}" data-ok-search-list></div>
</div>
</div>`;

// Where the frame's own links go while it lives beside today's shell: the `home` of pages.js.
export const FRAME_HOME = PAGES.home;

/**
 * The frame around a page: the rail (with its scrim) and the top bar. The same markup serves the pages the build
 * renders (frameDocument) and the pages of modules, which receive it through /_frame/v1/frame.json (mount.js).
 * @param {{ site: object, lockup: string, back?: string }} o  back: today's page of the same thing; with it, the
 *   top bar carries the «preview» line of the pages under /next/ and the way back. The line is `hidden`, as is
 *   anything else marked `data-ok-old` (what only makes sense while today's pages are still there): shell.js shows
 *   it unless the session says the frame is the default (`frame_default`), so the default state never flashes it.
 */
export function frameChrome({ site, lockup, back = "" }) {
  const t = T.frame, { name, plane } = installation(site), home = esc(t.home(name));
  const skeleton = `<span class="ok-skel"></span><br><span class="ok-skel"></span><br><span class="ok-skel"></span>`;
  const rail = `<aside class="ok-rail" id="ok-rail" aria-label="${esc(t.rail)}">
<a class="ok-skip ok-btn is-primary is-sm" href="#ok-main" data-ok-skip>${esc(t.skip)}</a>
<a class="ok-brand" href="${FRAME_HOME}" aria-label="${home}">${lockup}</a>
<div data-ok-menu data-ok-plane="${esc(plane)}" role="navigation" aria-label="${esc(t.nav)}" aria-busy="true">${skeleton}</div>
<div class="ok-rail-foot">
<div data-ok-menu-foot></div>
<a class="ok-me" href="${PAGES.perfil}" title="${esc(t.profile)}" data-ok-me><span class="ok-avatar" aria-hidden="true" data-ok-initials></span><span><b data-ok-name></b><small data-ok-role></small></span></a>
</div>
</aside>
<button class="ok-scrim" type="button" hidden><span class="ok-sr">${esc(t.closeMenu)}</span></button>`;
  const top = `<div class="ok-top" role="banner">
${menuButton(t)}
<a class="ok-brand ok-top-brand" href="${FRAME_HOME}" aria-label="${home}">${lockup}</a>
${searchBox(T.search)}
<a class="ok-top-me" href="${PAGES.perfil}" title="${esc(t.profile)}" data-ok-top-me><span class="ok-avatar" aria-hidden="true" data-ok-top-initials></span><span class="ok-sr">${esc(t.profile)}</span></a>
${back ? `<p class="ok-meta ok-top-grow" data-ok-old hidden>${esc(t.preview)}&nbsp;<a class="ok-link" data-ok-back href="${esc(back)}">${esc(t.back)}</a></p>` : ""}
</div>`;
  return { rail, top };
}

// What a module's page needs to put the frame around itself (oiksys-frame.v1, «A page of a module»).
export function frameManifest({ site, lockup }) {
  const { theme } = installation(site);
  return { version: 1, theme, issues: Boolean(site?.issuesEnabled), ...frameChrome({ site, lockup }) };
}

/**
 * «Not found», what the BFF answers to a navigation that leads nowhere: a page of the frame's look with no rail
 * (it is also served without a session and with the frame off), the product's mark, what happened and the way
 * back. outside.js points that way to the frame's Inicio for a browser that is using the new frame.
 */
export function notFoundPage(common) {
  return outsidePage(common, T.notFound);
}

export function accessDeniedPage(common) {
  const { denied, home } = T.standIn;
  return outsidePage(common, { title: denied.generic, heading: denied.generic, text: denied.text, home });
}

function outsidePage({ site, lockup }, t) {
  const { theme, logo } = installation(site);
  return `${head({ title: t.title, theme, logo, script: "/_frame/v1/outside.js" })}
<body class="ok">
<main class="ok-outside">
${lockup}
<h1 class="ok-outside-title">${esc(t.heading)}</h1>
${t.text.map((line) => `<p>${esc(line)}</p>`).join("\n")}
<a class="ok-btn is-primary" href="/" data-ok-home>${esc(t.home)}</a>
</main>
</body>
</html>
`;
}

/**
 * A whole page of the shell inside the frame. `current` is the menu entry it belongs to; `main` is its content,
 * already escaped; `script` is its module script, which starts the frame (shell.js) and then its own content;
 * `back` is today's page of the same thing, for the way back while both frames live side by side.
 */
export function frameDocument({ site, lockup, title, current, main, script, back = "/", styles = [], panel = false }) {
  const { theme, logo } = installation(site), { rail, top } = frameChrome({ site, lockup, back });
  return `${head({ title, theme, logo, styles, script })}
<body class="ok" data-ok-issues="${site?.issuesEnabled ? "1" : "0"}" data-ok-current="${esc(current)}">
<div class="ok-app">
${rail}
<div class="ok-main">
${top}
<main class="ok-sheet${panel ? " is-bare" : ""}" id="ok-main" tabindex="-1">
${main}
</main>
</div>
</div>
</body>
</html>
`;
}

// Inicio is the panel (oiksys → planes/2026-11-interfaz-nueva/direccion.md, «Inicio is the panel»; #1234): one strip
// of notices, what the person has to do and what happened in their pieces, the open work of their organisation,
// then how their clients are doing and what has come in. On a phone, one column in that order.
export function framePage({ site, lockup }) {
  const t = T.frame, i = T.inicio, { plane, newInterfaceUntil } = installation(site), n = i.newInterface;
  // The line of the first days, only where the installation names its last day: hidden, and frame.js shows it
  // until then to who has not closed it (new-interface.js).
  const fresh = newInterfaceUntil ? `<p class="ok-alert ok-new" data-ok-new-interface data-ok-until="${newInterfaceUntil}" hidden><span>${esc(n.text)} <a class="ok-link" href="${INTERFACE_GUIDE}">${esc(n.link)}</a>.</span><button class="ok-btn is-sm" type="button" data-ok-new-interface-close>${esc(n.close)}</button></p>\n` : "";
  return frameDocument({ site, lockup, title: t.title, current: "home", script: "/_frame/v1/frame.js", panel: true, main: `<header class="ok-ph">
<div class="ok-ph-main"><h1 class="ok-h1" data-ok-date>Inicio</h1><p class="ok-lede" data-ok-lede aria-live="polite"></p></div>
<p class="ok-fresh" data-ok-fresh hidden><span class="ok-dot"></span><span></span></p>
</header>
${fresh}<div data-ok-role-notice hidden></div>
<section class="ok-section" aria-labelledby="ok-s-apps" data-ok-apps-section hidden>
<h2 class="ok-h2" id="ok-s-apps">${esc(i.apps.title)} <span class="ok-meta">${esc(i.apps.text)}</span></h2>
<div class="ok-grid is-pairs" data-ok-apps data-ok-plane="${esc(plane)}"></div>
</section>
<section class="ok-section" aria-labelledby="ok-agent-notices-title" data-agent-notices hidden><div class="ok-h2"><h2 class="ok-h2" id="ok-agent-notices-title">${esc(T.agentNotices.title)}</h2><a class="ok-link" href="${esc(PAGES.tray)}?ver=todo#avisos">${esc(i.tray)}</a></div><ul class="ok-list is-plain" data-agent-notices-list></ul></section>
<section class="ok-section" aria-labelledby="ok-s-client-notices" data-ok-client-notices hidden>
<h2 class="ok-h2" id="ok-s-client-notices">${esc(i.clientNotices.title)}</h2>
<ul class="ok-list" data-ok-client-notices-list></ul>
</section>
<section class="ok-section" aria-labelledby="ok-s-notices" data-ok-block="work.notices">
<div class="ok-h2"><h2 class="ok-h2" id="ok-s-notices">${esc(i.notices.title)} <span class="ok-meta">${esc(i.notices.text)}</span></h2><a class="ok-link" href="${esc(PAGES.tray)}?ver=todo#avisos">${esc(i.tray)}</a></div>
<div data-ok-notices aria-busy="true"><div class="ok-card is-sunk"><span class="ok-skel is-figure"></span><br><span class="ok-skel"></span></div></div>
</section>
<section class="ok-section" aria-labelledby="ok-s-quick" data-ok-block="quick.access" data-ok-quick-section hidden>
<h2 class="ok-h2" id="ok-s-quick">${esc(i.quick.title)} <span class="ok-meta">${esc(i.quick.text)}</span></h2>
<nav class="ok-app-actions" data-ok-quick aria-labelledby="ok-s-quick"></nav>
</section>
<div class="ok-cols" data-ok-row data-ok-work-row>
<section class="ok-section" aria-labelledby="ok-s-work" data-ok-block="work.today">
<h2 class="ok-h2" id="ok-s-work">${esc(i.work.title)} <span class="ok-meta">${esc(i.work.order)}</span></h2>
<div class="ok-card" data-ok-work data-ok-plane="${esc(plane)}" aria-busy="true"></div>
</section>
<section class="ok-section" aria-labelledby="ok-s-notifications" data-ok-notifications-section data-ok-block="plane.notifications">
<div class="ok-h2"><h2 class="ok-h2" id="ok-s-notifications">${esc(i.notifications.title)} <span class="ok-meta" data-ok-notifications-count></span></h2><a class="ok-link" href="${esc(plane || "#")}" data-ok-notifications-all hidden>${esc(i.notifications.all)}</a><a class="ok-link" href="${esc(PAGES.tray)}?ver=todo#en-mis-piezas">${esc(i.tray)}</a></div>
<div class="ok-card" data-ok-notifications data-ok-plane="${esc(plane)}" aria-busy="true"></div>
</section>
</div>
<section class="ok-section" aria-labelledby="ok-s-org" data-ok-org-section data-ok-block="org.work">
<div class="ok-h2"><h2 class="ok-h2" id="ok-s-org">${esc(i.org.title)} <span class="ok-meta">${esc(i.org.text)}</span></h2><a class="ok-link" href="${esc(PAGES.studio)}">${esc(i.org.open)}</a></div>
<div class="ok-card ok-org" data-ok-org aria-busy="true"></div>
</section>
<div class="ok-cols" data-ok-row>
<section class="ok-section" aria-labelledby="ok-s-clients" data-ok-block="ads.clients">
<div class="ok-h2"><h2 class="ok-h2" id="ok-s-clients">${esc(i.clients)} <span class="ok-meta">${esc(i.period)}</span></h2><a class="ok-link" href="/anuncios/" data-ok-clients-ads>${esc(i.open)}</a><a class="ok-link" href="${esc(PAGES.clients)}" data-ok-clients-all hidden>${esc(i.all)}</a></div>
<div class="ok-card" data-ok-clients aria-busy="true"></div>
</section>
<section class="ok-section" id="${INBOX_ANCHOR}" aria-labelledby="ok-s-inbox" data-ok-block="reception.inbox" data-ok-inbox-section>
<div class="ok-h2"><h2 class="ok-h2" id="ok-s-inbox">${esc(i.inbox.title)} <span class="ok-meta ok-num" data-ok-inbox-count></span></h2><a class="ok-link" href="${esc(PAGES.tray)}?ver=todo#ha-entrado">${esc(i.tray)}</a></div>
<p class="ok-meta">${esc(i.inbox.text)}</p>
<div class="ok-card" data-ok-inbox data-ok-plane="${esc(plane)}" aria-busy="true"></div>
</section>
</div>` });
}

// A filter of one page: buttons that show the items of one kind (page.js). `options` is [value, text][].
const filter = (label, options) => `<div class="ok-filters"><div class="ok-seg" role="group" aria-label="${esc(label)}" data-ok-filter>${options.map(([value, text], i) => `<button type="button" data-ok-filter-value="${esc(value)}" aria-pressed="${i === 0}">${esc(text)}</button>`).join("")}</div></div>`;

const MONTHS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

/**
 * Noticias: the house notices and the releases of each application, as they were published, newest first and by
 * month. Same data as today's page (content/news.json, read with `gh` at build time); the example file is never shown.
 * @param {{ site: object, lockup: string, news: { example?: boolean, items: object[] }, apps: { id: string, name: string }[] }} o
 */
export function newsPage({ site, lockup, news, apps }) {
  const t = T.news, items = news.example ? [] : sortNews(news.items);
  const name = (id) => apps.find((app) => app.id === id)?.name ?? id;
  const kinds = [...new Set(items.map((item) => item.app ?? "house"))];
  const months = [];
  for (const item of items) {
    const date = new Date(item.date), key = date.toISOString().slice(0, 7);
    if (months.at(-1)?.key !== key) months.push({ key, title: `${MONTHS[date.getUTCMonth()]} de ${date.getUTCFullYear()}`, items: [] });
    months.at(-1).items.push(item);
  }
  const day = (iso) => new Intl.DateTimeFormat("es", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(iso));
  const entry = (item) => `<li class="ok-item" data-ok-kind="${esc(item.app ?? "house")}"><div>
<p class="ok-meta">${item.app ? `<span class="ok-badge">${esc(name(item.app))}</span>` : `<span class="ok-badge is-accent">${esc(t.notice)}</span>`} <time datetime="${esc(item.date)}">${esc(day(item.date))}</time></p>
<h3 class="ok-item-title">${esc(item.title)}</h3>
${item.body ? `<div class="ok-prose">${renderMarkdown(item.body)}</div>` : ""}
</div></li>`;
  const month = ({ key, title, items: list }) => `<section class="ok-section" data-ok-filter-group aria-labelledby="ok-n-${key}">
<h2 class="ok-h2" id="ok-n-${key}">${esc(title[0].toUpperCase() + title.slice(1))}</h2>
<ol class="ok-list is-plain">
${list.map(entry).join("\n")}
</ol>
</section>`;
  const empty = `<div class="ok-state"><b>${esc(t.empty[0])}</b><p>${esc(t.empty[1])}</p></div>`;
  return frameDocument({ site, lockup, title: t.pageTitle, current: "noticias", back: "/noticias/", script: "/_frame/v1/page.js", main: `<header class="ok-ph">
<div class="ok-ph-main"><h1 class="ok-h1">${esc(t.title)}</h1><p class="ok-lede">${esc(t.lede)}</p></div>
${kinds.length > 1 ? filter(t.filter, [["all", t.all], ...kinds.map((kind) => [kind, kind === "house" ? t.house : name(kind)])]) : ""}
</header>
${kinds.length > 1 ? `<p class="ok-sr" role="status" data-ok-filter-status data-ok-one="${esc(t.shown[0])}" data-ok-many="${esc(t.shown[1])}"></p>` : ""}
${items.length ? months.map(month).join("\n") : empty}` });
}

const CLOSE = `<svg class="ok-ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>`;

/**
 * Guías: the videos of each tool, recorded by the team, and the written guides. Same data as today's page
 * (content/guides.json and /guias/videos.json); nothing of a video is downloaded until the person presses it.
 * @param {{ site: object, lockup: string, guides: { tools: Record<string, string>, guides: object[] } }} o
 */
export function guidesPage({ site, lockup, guides }) {
  const t = T.guides, [featured, ...rest] = guides.guides;
  const poster = (g, first) => (g.video
    ? `<button class="ok-video-poster" type="button" data-ok-play="${esc(g.id)}" aria-label="${esc(t.watch(g.title, clock(g.duration)))}"><img src="/guias/video/${esc(g.video)}.webp" alt="" width="1280" height="720"${first ? ' fetchpriority="high"' : ' loading="lazy"'}><span class="ok-video-len ok-num">${clock(g.duration)}</span></button>`
    : `<div class="ok-video-poster is-soon"><span class="ok-badge">${esc(t.soon(g.length))}</span></div>`);
  const chapters = (g) => (g.video && g.chapters?.length ? `<ol class="ok-chapters" aria-label="${esc(t.chapters)}">${g.chapters.map((c) => `<li><button type="button" data-ok-play="${esc(g.id)}" data-ok-at="${Number(c.at)}"><span class="ok-num">${clock(c.at)}</span>${esc(c.title)}</button></li>`).join("")}</ol>` : "");
  const card = (g, { level, first = false }) => `<article class="ok-video${first ? " is-featured" : ""}" id="v-${esc(g.id)}" data-ok-kind="${esc(g.tool)}" aria-labelledby="v-${esc(g.id)}-t">
${poster(g, first)}
<div class="ok-video-body">
${first ? `<p class="ok-label">${esc(guides.tools[g.tool] ?? g.tool)}</p>` : ""}
<h${level} class="ok-item-title" id="v-${esc(g.id)}-t">${esc(g.title)}</h${level}>
<p>${esc(g.text)}</p>
${g.old_interface ? `<p class="ok-meta">${esc(t.oldInterface[0])}<a class="ok-link" href="${INTERFACE_GUIDE}">${esc(T.interfaceGuide.title)}</a>${esc(t.oldInterface[1])}</p>` : ""}
${first ? chapters(g) : ""}
${g.script ? `<details class="ok-more"><summary>${esc(t.script)}</summary><ol class="ok-prose">${g.script.map((step) => `<li>${esc(step)}</li>`).join("")}</ol></details>` : ""}
${g.guide ? `<a class="ok-link" href="${esc(framed(g.guide))}">${esc(t.writtenGuide)}</a>` : ""}
</div>
</article>`;
  const groups = Object.entries(guides.tools).map(([tool, name]) => ({ tool, name, list: rest.filter((g) => g.tool === tool) })).filter(({ list }) => list.length);
  const group = ({ tool, name, list }) => `<section class="ok-section" data-ok-filter-group aria-labelledby="ok-g-${esc(tool)}">
<h3 class="ok-h2" id="ok-g-${esc(tool)}">${esc(name)} <span class="ok-meta">${esc(t.count(list.filter((g) => g.video).length, list.filter((g) => !g.video).length, Math.round(list.reduce((sum, g) => sum + (g.video ? g.duration : 0), 0) / 60)))}</span></h3>
<div class="ok-videos">
${list.map((g) => card(g, { level: 4 })).join("\n")}
</div>
</section>`;
  // «Tu primer día» and «La interfaz nueva» exist only in the new frame: first of the written guides here, not in today's list.
  const written = [["primer-dia", T.firstDay.title, T.firstDay.card, FIRST_DAY_GUIDE], ["interfaz", T.interfaceGuide.title, T.interfaceGuide.card, INTERFACE_GUIDE], ...WRITTEN_GUIDES].map(([, title, text, href]) => `<li class="ok-item"><div><a class="ok-item-title" href="${esc(framed(href))}">${esc(title)}</a><p>${esc(text)}</p></div></li>`).join("\n");
  return frameDocument({ site, lockup, title: t.pageTitle, current: "guias", back: "/guias/", script: "/_frame/v1/guides.js", main: `<header class="ok-ph">
<div class="ok-ph-main"><h1 class="ok-h1">${esc(t.title)}</h1><p class="ok-lede">${esc(t.lede)}</p></div>
${filter(t.filter, [["all", t.all], ...Object.entries(guides.tools).filter(([tool]) => guides.guides.some((g) => g.tool === tool))])}
</header>
<section class="ok-section" data-ok-filter-group aria-labelledby="ok-s-videos">
<h2 class="ok-h2" id="ok-s-videos">${esc(t.videos)}</h2>
${featured ? card(featured, { level: 3, first: true }) : ""}
</section>
${groups.map(group).join("\n")}
<p class="ok-meta">${esc(t.footnote)}</p>
<section class="ok-section" id="escritas" aria-labelledby="ok-s-written">
<h2 class="ok-h2" id="ok-s-written">${esc(t.written)} <span class="ok-meta">${esc(t.writtenLede)}</span></h2>
<ul class="ok-list is-plain">
${written}
</ul>
</section>
<dialog class="ok-dialog ok-player" aria-labelledby="ok-player-title" data-ok-player>
<div class="ok-dialog-h"><h2 class="ok-h2" id="ok-player-title"></h2><button class="ok-btn is-quiet is-icon" type="button" data-ok-player-close>${CLOSE}<span class="ok-sr">${esc(t.close)}</span></button></div>
<video controls playsinline preload="none"></video>
<ol class="ok-chapters" aria-label="${esc(t.chapters)}" data-ok-chapters></ol>
<p class="ok-meta" role="alert" data-ok-player-error hidden>${esc(t.failed)}</p>
</dialog>` });
}

// The entry of Guías that explains each application: its video once recorded, else its script.
export const GUIDE_OF = { plane: "plane", correo: "correo", mcp: "claude", clickup: "clickup", issues: "incidencias" };

/**
 * Aplicaciones: what each tool does, what it is used for and how to get in. Same data as today's page
 * (content/apps.json, plus Incidencias and Webs), in the same groups, named for what they hold now; the full
 * sheet of each one is today's.
 * @param {{ site: object, lockup: string, apps: object[], guides: { guides: object[] } }} o  apps: the catalogue and the extra ones.
 */
export function appsPage({ site, lockup, apps, guides }) {
  const t = T.apps, guideById = Object.fromEntries(guides.guides.map((g) => [g.id, g]));
  const list = (items, tag = "ul") => `<${tag} class="ok-prose">${items.map((item) => `<li>${esc(item)}</li>`).join("")}</${tag}>`;
  const card = (a) => {
    const href = resolveUrl(a.url, site), host = a.host ?? hostOf(href), guide = guideById[GUIDE_OF[a.id]];
    return `<article class="ok-card ok-app-card" id="app-${esc(a.id)}" aria-labelledby="app-${esc(a.id)}-t">
<header class="ok-app-head"><img src="/brand/apps/${esc(a.id)}.svg" alt="" width="40" height="40"><div><h3 class="ok-item-title" id="app-${esc(a.id)}-t">${esc(a.name)}</h3><p class="ok-meta">${esc(a.tagline)}</p>${host ? `<p class="ok-meta ok-num">${esc(host)}</p>` : ""}</div></header>
<p>${esc(a.what)}</p>
${list(a.uses)}
<div class="ok-app-more"><details class="ok-more"><summary>${esc(t.steps)}</summary>${list(a.steps, "ol")}</details>
<details class="ok-more"><summary>${esc(t.connects)}</summary>${list(a.connects)}</details></div>
<div class="ok-app-actions"><a class="ok-btn is-primary is-sm" href="${esc(framed(a.url) === a.url ? href : framed(a.url))}">${esc(a.action)}</a>${guide ? `<a class="ok-link" href="${PAGES.guias}#v-${esc(guide.id)}">${esc(guide.video ? t.video : t.script)}</a>` : ""}<a class="ok-link" href="${a.id === "issues" ? PAGES.incidencias : esc(framed(`/apps/${a.id}/`))}">${esc(a.id === "issues" ? t.yours : t.sheet)}</a></div>
</article>`;
  };
  const group = (g) => `<section class="ok-section" aria-labelledby="ok-a-${esc(g.id)}">
<h2 class="ok-h2" id="ok-a-${esc(g.id)}">${esc(t.groups[g.id]?.[0] ?? g.title)} <span class="ok-meta">${esc(t.groups[g.id]?.[1] ?? g.text)}</span></h2>
<div class="ok-grid">
${apps.filter((a) => a.group === g.id).map(card).join("\n")}
</div>
</section>`;
  return frameDocument({ site, lockup, title: t.pageTitle, current: "aplicaciones", back: "/aplicaciones/", script: "/_frame/v1/page.js", main: `<header class="ok-ph">
<div class="ok-ph-main"><h1 class="ok-h1">${esc(t.title)}</h1><p class="ok-lede">${esc(t.lede)}</p></div>
<a class="ok-link" href="${PAGES.conexiones}">${esc(t.map)}</a>
</header>
${GROUPS.filter((g) => apps.some((a) => a.group === g.id)).map(group).join("\n")}` });
}

/**
 * «Quién ve qué»: the sections each role of the team has in the installation's matrix, for reading. The same rule as
 * the menu (menu-model.js): Administración is for the roles that administer, whatever the row says. A client is not a
 * row, because they have a page of their own, and a section that is still to come is not a column.
 */
function whoSeesWhat(matrix, { plane = true } = {}) {
  const w = T.whoSees, team = matrix.roles.filter((role) => role.id !== "client");
  const sections = matrix.sections.filter((section) => section.id !== "home" && section.status !== "soon");
  if (!team.length || !sections.length) return "";
  const level = (role, id) => (id === "administration" ? (matrix.administrators?.includes(role.id) ? "full" : "none") : Object.hasOwn(w.levels, role.access?.[id]) ? role.access[id] : "none");
  const cell = (role, section) => {
    const found = level(role, section.id), part = found === "partial" ? role.partial?.[section.id] : "";
    return `<td role="cell" data-ok-label="${esc(sectionName(matrix, section))}">${found === "none" ? esc(w.levels.none) : `<span class="ok-badge${found === "full" ? " is-good" : " is-info"}">${esc(w.levels[found])}${part ? `: ${esc(part)}` : ""}</span>`}</td>`;
  };
  return `<section class="ok-section" aria-labelledby="ok-s-who" data-ok-who-sees>
<h2 class="ok-h2" id="ok-s-who">${esc(w.title)}</h2>
<p class="ok-meta">${esc(w.text)}${plane ? ` ${esc(w.plane)}` : ""}</p>
<details class="ok-more"><summary>${esc(w.open)}</summary>
<div class="ok-card"><div class="ok-table-wrap" tabindex="0" role="group" aria-labelledby="ok-s-who"><table class="ok-table is-rows" role="table" aria-labelledby="ok-s-who">
<thead role="rowgroup"><tr role="row"><th scope="col" role="columnheader">${esc(w.role)}</th>${sections.map((section) => `<th scope="col" role="columnheader">${esc(sectionName(matrix, section))}</th>`).join("")}</tr></thead>
<tbody role="rowgroup">${team.map((role) => `<tr role="row"><th scope="row" role="rowheader">${esc(role.label)}</th>${sections.map((section) => cell(role, section)).join("")}</tr>`).join("\n")}</tbody>
</table></div></div>
</details>
</section>`;
}

/**
 * Mi perfil inside the frame: how the person wants to see the portal. Theme and mode live here, not in the rail:
 * /_frame/v1/shell.js wires the two switches wherever they are, and pre.js keeps the choice in
 * this browser. What depends on the person or on their role comes hidden and /_frame/v1/profile.js shows it.
 * @param {{ site: object, lockup: string, matrix?: object, plugins?: object }} o
 *   `matrix`: the installation's roles.json, with the preferences of each application; `plugins`: what loadPlugins
 *   returns; `local`: a company without Plane; `guides`: whether the connection guides are built.
 */
export function profilePage({ site, lockup, matrix = { roles: [], sections: [] }, plugins = null, local = false, guides = true }) {
  const t = T.profile, f = T.frame, a = T.agent;
  // A client has a page of their own, with no menu (render-frame-guest.mjs): their role is not one to look at here.
  const team = matrix.roles.filter((role) => role.id !== "client");
  const preferences = matrix.sections.filter((section) => section.preferences)
    .map(({ id, preferences: { label, href } }) => `<li class="ok-item" data-ok-app-prefs="${esc(id)}" hidden><a class="ok-item-title" href="${esc(href)}">${esc(label)}</a></li>`).join("\n");
  const pluginsCard = ({ id }) => {
    const { install = [], pending = [] } = plugins?.manifest.roles[id] ?? {}, [before, link, after] = a.plugins.text;
    if (!install.length && !pending.length) return "";
    const list = (names) => `<ul class="ok-list is-plain">${names.map((name) => `<li class="ok-item"><b>${esc(name)}</b></li>`).join("")}</ul>`;
    return `<div class="ok-card ok-block" data-ok-plugins="${esc(id)}" hidden>
<h3 class="ok-label">${esc(a.plugins.title)}</h3>
${install.length ? `<p>${esc(before)}<a class="ok-link" href="${esc(installationUrl(plugins.source))}" target="_blank" rel="noopener">${esc(link)}</a>${esc(after)}</p>${id === "studio" ? `<p class="ok-hint">${esc(a.plugins.studio)}</p>` : ""}${list(install)}` : ""}
${pending.length ? `<h4 class="ok-label">${esc(a.plugins.pending)}</h4>${list(pending)}` : ""}
</div>`;
  };
  const field = (label, attr, values) => `<div class="ok-field"><span class="ok-field-label">${esc(label)}</span>${seg(label, attr, values)}</div>`;
  return frameDocument({ site, lockup, title: t.pageTitle, current: "perfil", back: "/#perfil", script: "/_frame/v1/profile.js", main: `<header class="ok-ph">
<div class="ok-ph-main"><h1 class="ok-h1">${esc(t.title)}</h1><p class="ok-lede">${esc(t.lede)}</p></div>
</header>
${local ? "" : `<div class="ok-section" data-ok-profile-plane hidden></div>
<section class="ok-section" data-ok-personal-tokens hidden></section>`}
<section class="ok-section" aria-labelledby="ok-s-role">
<h2 class="ok-h2" id="ok-s-role">${esc(T.role.title)}</h2>
<div class="ok-card ok-block" data-ok-role-form aria-busy="true"><span class="ok-skel"></span><br><span class="ok-skel"></span></div>
</section>
${local ? "" : `<section class="ok-section" aria-labelledby="ok-s-permissions" data-ok-permissions-section>
<h2 class="ok-h2" id="ok-s-permissions">${esc(T.permissions.title)}</h2>
<p class="ok-meta" data-ok-permissions-lede>${esc(T.permissions.lede)}</p>
<div class="ok-card ok-block" data-ok-permissions aria-busy="true"><span class="ok-skel"></span><br><span class="ok-skel"></span></div>
</section>`}
${whoSeesWhat(matrix, { plane: !local })}
<section class="ok-section" aria-labelledby="ok-s-look">
<h2 class="ok-h2" id="ok-s-look">${esc(t.look)}</h2>
<div class="ok-card ok-form">
<div class="ok-form-row">
${field(f.theme, "data-ok-theme-set", f.themes)}
${field(f.mode, "data-ok-mode-set", f.modes)}
</div>
<p class="ok-hint">${esc(t.lookHint)}</p>
</div>
</section>
${preferences && `<section class="ok-section" aria-labelledby="ok-s-app-prefs" data-ok-app-prefs-section hidden>
<h2 class="ok-h2" id="ok-s-app-prefs">${esc(t.apps)}</h2>
<ul class="ok-list is-plain">
${preferences}
</ul>
</section>`}
<section class="ok-section" id="mi-vista" aria-labelledby="ok-s-views" data-ok-views-section hidden>
<h2 class="ok-h2" id="ok-s-views">${esc(T.views.title)}</h2>
<p class="ok-meta">${esc(T.views.lede)}</p>
<div class="ok-block" data-ok-views aria-busy="true"></div>
</section>
${!guides ? "" : `<section class="ok-section" aria-labelledby="ok-s-agent">
<h2 class="ok-h2" id="ok-s-agent">${esc(a.title)}</h2>
<div class="ok-form">
<div class="ok-card ok-block">
<h3 class="ok-label">${esc(a.connect)}</h3>
<p>${esc(a.connectText)}</p>
<ul class="ok-list is-plain">
${a.guides.map(([href, title, text]) => `<li class="ok-item"><div><a class="ok-item-title" href="${esc(framed(href))}">${esc(title)}</a><p>${esc(text)}</p></div></li>`).join("\n")}
</ul>
</div>
${team.map(pluginsCard).join("")}
<div class="ok-card ok-block" data-ok-whatsapp hidden></div>
</div>
</section>`}
${team.length ? `<section class="ok-section" aria-labelledby="ok-s-view-as" data-ok-view-as-section hidden>
<h2 class="ok-h2" id="ok-s-view-as">${esc(t.viewAs.title)}</h2>
<p class="ok-meta">${esc(t.viewAs.text)}</p>
<div class="ok-card ok-form">
<div class="ok-form-row"><div class="ok-field"><label for="ok-view-as">${esc(t.viewAs.label)}</label><span class="ok-select"><select id="ok-view-as" data-ok-view-as><option value="">${esc(t.viewAs.self)}</option>${team.map((role) => `<option value="${esc(role.id)}">${esc(role.label)}</option>`).join("")}</select></span></div></div>
<p class="ok-alert" role="status" data-ok-view-as-notice hidden></p>
</div>
</section>` : ""}
<section class="ok-section" aria-labelledby="ok-s-prefs" data-ok-old hidden>
<h2 class="ok-h2" id="ok-s-prefs">${esc(t.prefs)}</h2>
<p class="ok-meta">${esc(t.prefsText)}</p>
<p><a class="ok-btn" href="/#perfil">${esc(t.prefsOpen)}</a></p>
</section>
<section class="ok-section" aria-labelledby="ok-s-second" data-ok-second-factor hidden>
<h2 class="ok-h2" id="ok-s-second">${esc(t.secondFactor.title)}</h2>
<p class="ok-meta">${esc(t.secondFactor.text)}</p>
<p><a class="ok-btn" href="${esc(INSTALLATION.secondFactor)}">${esc(t.secondFactor.open)}</a></p>
</section>
<section class="ok-section" aria-labelledby="ok-s-stored" data-ok-stored-section>
<h2 class="ok-h2" id="ok-s-stored">${esc(T.stored.title)}</h2>
<p class="ok-meta">${esc(T.stored.text)}</p>
<div class="ok-card ok-block" data-ok-stored aria-busy="true"><span class="ok-skel"></span><br><span class="ok-skel"></span></div>
</section>
<section class="ok-section" aria-labelledby="ok-s-session">
<h2 class="ok-h2" id="ok-s-session">${esc(t.session)}</h2>
<p><button class="ok-btn" type="button" data-ok-logout disabled>${esc(f.logout)}</button></p>
${sourceLink()}
</section>` });
}

/**
 * Resultados: compare two periods of a project. The form is built here; the projects of the person and the
 * report arrive through /_frame/v1/report.js, from the same request as today's page.
 */
export function resultsPage({ site, lockup }) {
  const t = T.results;
  const date = (name, label) => `<div class="ok-field"><label for="ok-r-${name}">${esc(label)}</label><input class="ok-input" id="ok-r-${name}" name="${name}" type="date" required></div>`;
  return frameDocument({ site, lockup, title: t.pageTitle, current: "results", back: "/#results", script: "/_frame/v1/report.js", main: `<header class="ok-ph">
<div class="ok-ph-main"><p class="ok-label">${esc(T.frame.groups.paid)}</p><h1 class="ok-h1">${esc(t.title)}</h1><p class="ok-lede">${esc(t.lede)}</p></div>
</header>
<form class="ok-card is-sunk ok-form" data-ok-report-form aria-describedby="ok-r-limit">
<div class="ok-form-row">
<div class="ok-field"><label for="ok-r-project">${esc(t.project)}</label><span class="ok-select"><select id="ok-r-project" name="project_id" required><option value="">${esc(t.choose)}</option></select></span></div>
<div class="ok-field"><span class="ok-field-label" id="ok-r-presets">${esc(t.presets)}</span><div class="ok-seg" role="group" aria-labelledby="ok-r-presets">${[7, 28, 90].map((days) => `<button type="button" data-ok-preset="${days}" aria-pressed="${days === 7}">${esc(t.days(days))}</button>`).join("")}</div></div>
<div class="ok-field"><label for="ok-r-series">${esc(t.series)}</label><span class="ok-select"><select id="ok-r-series" name="granularity">${Object.entries(t.granularity).map(([value, text]) => `<option value="${value}">${esc(text)}</option>`).join("")}</select></span></div>
</div>
<div class="ok-form-row">
<fieldset class="ok-fieldset"><legend>${esc(t.now)}</legend>${date("from", t.from)}${date("to", t.to)}</fieldset>
<fieldset class="ok-fieldset"><legend>${esc(t.previous)}</legend>${date("compare_from", t.from)}${date("compare_to", t.to)}</fieldset>
</div>
<div class="ok-form-row">
<button class="ok-btn is-primary" type="submit">${esc(t.go)}</button>
<button class="ok-btn is-sm" type="button" data-ok-previous>${esc(t.usePrevious)}</button>
<p class="ok-hint" role="status" data-ok-period-status></p>
</div>
<p class="ok-hint" id="ok-r-limit">${esc(t.limit)}</p>
</form>
<div class="ok-report" data-ok-report><div class="ok-state"><b>${esc(t.start[0])}</b><p>${esc(t.start[1])}</p></div></div>` });
}

/**
 * Planificador: the campaigns of the month by brand, model and dealer. The page is the frame of the board;
 * /_frame/v1/plan.js fills it from the same reading as today's page, and every piece opens in Plane.
 */
export function plannerPage({ site, lockup }) {
  const t = T.plan, { plane } = installation(site);
  return frameDocument({ site, lockup, title: t.pageTitle, current: "plan", back: "/#plan", script: "/_frame/v1/plan.js", panel: true, main: `<div data-ok-plan data-ok-plane="${esc(plane)}">
<header class="ok-ph">
<div class="ok-ph-main"><div class="ok-plan-heading"><h1 class="ok-h1">${esc(t.title)}</h1><nav class="ok-seg" aria-label="${esc(t.viewsLabel)}" data-ok-plan-views></nav></div><p class="ok-lede" data-ok-plan-lede>${esc(t.lede)}</p></div>
<div class="ok-filters" data-ok-plan-nav><div class="ok-seg" role="group" aria-label="${esc(t.month)}" data-ok-plan-months></div><button class="ok-btn is-sm" type="button" data-ok-plan-refresh>${esc(t.refresh)}</button></div>
</header>
<div class="ok-filters is-bar" role="group" aria-label="${esc(t.filters)}" data-ok-plan-filters>
<div class="ok-seg" role="group" aria-label="${esc(t.type)}" data-ok-plan-type></div>
<div class="ok-field is-inline"><label for="ok-plan-dealer">${esc(t.dealer)}</label><span class="ok-select"><select id="ok-plan-dealer" data-ok-plan-dealer><option value="all">${esc(t.allDealers)}</option></select></span></div>
<div class="ok-chips" role="group" aria-label="${esc(t.shows)}" data-ok-plan-shows></div>
</div>
<p class="ok-meta" data-ok-plan-people hidden>${esc(t.peopleUnavailable)}</p>
<p class="ok-meta">${esc(t.chain.scope)}</p>
<dl class="ok-metrics" data-ok-plan-kpis hidden></dl>
<p class="ok-meta" data-ok-plan-cycles hidden></p>
<div class="ok-chips" role="group" aria-label="${esc(t.brands)}" data-ok-plan-brands></div>
<div class="ok-chips" role="group" aria-label="${esc(t.models)}" data-ok-plan-models></div>
<p class="ok-meta" role="status" data-ok-plan-status></p>
<div class="ok-boards" data-ok-plan-board></div>
</div>` });
}

/**
 * Clientes (#948): one address for the list of the person's clients and, with ?cliente=<cl_…>, the page of one. The
 * page is only the place; /_frame/v1/clients.js reads the list and decides which of the two it is, and each block of
 * a client asks its owner. Nothing of the address is written here.
 */
export function clientsPage({ site, lockup }) {
  const t = T.clients, { plane } = installation(site);
  return frameDocument({ site, lockup, title: t.pageTitle, current: "clients", back: "/", script: "/_frame/v1/clients.js", panel: true, main: `<div data-ok-clients data-ok-plane="${esc(plane)}">
<header class="ok-ph">
<div class="ok-ph-main"><p class="ok-label" data-ok-clients-crumb hidden><a class="ok-link" href="${esc(PAGES.clients)}">${esc(t.back)}</a></p><h1 class="ok-h1" data-ok-clients-title>${esc(t.title)}</h1><p class="ok-lede" data-ok-clients-lede>${esc(t.lede)}</p></div>
</header>
<p class="ok-sr" role="status" data-ok-clients-status></p>
<div data-ok-clients-body aria-busy="true"><div class="ok-card is-sunk"><span class="ok-skel is-figure"></span><br><span class="ok-skel"></span></div></div>
</div>` });
}

/**
 * Bandeja (#1237, first cut): what is waiting for the person, from the sources Inicio already reads. The page is the
 * place: the two views (their links work without the script's help as addresses), the list of «Para mí» and the three
 * sections of «Todo», which /_frame/v1/tray.js fills. A section the person may not read is hidden by the script.
 */
export function trayPage({ site, lockup }) {
  const t = T.tray, { plane } = installation(site);
  const section = (id, anchor, extra = "") => `<section class="ok-section" id="${anchor}" aria-labelledby="ok-tray-${id}" data-ok-tray-section="${id}">
<div class="ok-h2"><h2 class="ok-h2" id="ok-tray-${id}">${esc(t.sections[id].title)} <span class="ok-meta" data-ok-tray-count></span></h2>${extra}</div>
<p class="ok-meta">${esc(t.sections[id].text)}</p>
<div class="ok-card ok-tray-body" data-ok-tray-body aria-busy="true"><span class="ok-skel"></span></div>
</section>`;
  return frameDocument({ site, lockup, title: t.pageTitle, current: "tray", back: "/", script: "/_frame/v1/tray.js", main: `<div data-ok-tray data-ok-plane="${esc(plane)}">
<header class="ok-ph">
<div class="ok-ph-main"><div class="ok-plan-heading"><h1 class="ok-h1">${esc(t.title)}</h1><nav class="ok-seg" aria-label="${esc(t.viewsLabel)}"><a href="${esc(PAGES.tray)}" data-ok-tray-view="mine">${esc(t.views.mine)}</a><a href="${esc(PAGES.tray)}?ver=todo" data-ok-tray-view="all">${esc(t.views.all)}</a></nav></div><p class="ok-lede">${esc(t.lede)}</p></div>
</header>
<p class="ok-sr" role="status" data-ok-tray-status></p>
<div class="ok-tray-mine" data-ok-tray-mine aria-busy="true"><div class="ok-card is-sunk"><span class="ok-skel is-figure"></span><br><span class="ok-skel"></span></div></div>
<div data-ok-tray-all hidden>
${section("reception", "ha-entrado")}
${section("pieces", "en-mis-piezas", `<a class="ok-link" href="${esc(plane || "#")}" data-ok-tray-plane hidden>${esc(t.sections.pieces.all)}</a>`)}
${section("notices", "avisos")}
</div>
</div>` });
}

/**
 * Herramientas, the gallery (#1240): the team tools the person may use and how to make one. The page is only the
 * place and the fixed steps of «Crea la tuya»; /_frame/v1/tools.js reads the list (the menu's own read) and shows the
 * steps to the team, never to a guest. The kit's address is the installation's (site.devkitUrl); without one the
 * steps stand without a link.
 * @param {{ site: object, lockup: string }} o
 */
export function toolsPage({ site, lockup }) {
  const t = T.gallery, kit = typeof site?.devkitUrl === "string" && /^https:\/\/[^\s"'<>]+$/.test(site.devkitUrl) ? site.devkitUrl : "";
  return frameDocument({ site, lockup, title: t.pageTitle, current: "tools", back: "/", script: "/_frame/v1/tools.js", panel: true, main: `<div data-ok-gallery>
<header class="ok-ph">
<div class="ok-ph-main"><p class="ok-label">${esc(t.area)}</p><h1 class="ok-h1">${esc(t.title)}</h1><p class="ok-lede">${esc(t.lede)}</p></div>
</header>
<p class="ok-sr" role="status" data-ok-gallery-status></p>
<div data-ok-gallery-body aria-busy="true"><div class="ok-card is-sunk"><span class="ok-skel is-figure"></span><br><span class="ok-skel"></span></div></div>
<section class="ok-section" aria-labelledby="ok-g-make" data-ok-gallery-make hidden>
<h2 class="ok-h2" id="ok-g-make">${esc(t.make.title)} <span class="ok-meta">${esc(t.make.note)}</span></h2>
<div class="ok-card ok-app-card">
<p>${esc(t.make.lede)}</p>
<ol class="ok-prose">
${t.make.steps.map(([title, text]) => `<li><strong>${esc(title)}.</strong> ${esc(text)}</li>`).join("\n")}
</ol>
${kit ? `<div class="ok-app-actions"><a class="ok-btn is-sm" href="${esc(kit)}" target="_blank" rel="noopener">${esc(t.make.kit)}</a></div>` : ""}
</div>
</section>
</div>` });
}

/**
 * Webs inside the frame: the page only brings the place; today's /webs.js fills it (list, versions, preview,
 * decisions, publish key and administration), through /_frame/v1/webs.js.
 * @param {{ site: object, lockup: string }} o
 */
export function websPage({ site, lockup }) {
  const t = T.webs;
  return frameDocument({ site, lockup, title: t.pageTitle, current: "webs", back: "/#webs", script: "/_frame/v1/webs.js", styles: ["/_frame/v1/webs.css"], main: `<header class="ok-ph">
<div class="ok-ph-main"><p class="ok-label">${esc(T.frame.groups.studio)}</p><h1 class="ok-h1">${esc(t.title)}</h1><p class="ok-lede">${esc(t.lede)}</p></div>
</header>
<div class="ok-webs" data-ok-webs aria-busy="true"></div>` });
}

// The pages of a department: section of the BFF → menu entry, address of today's page and its lists, in order.
// Estudio › Piezas is the flow of a piece (#1236): its columns in the order of the flow, and creative performance as
// a second view of the same page (?vista=rendimiento).
const DEPARTMENTS = { paid: { back: "/#paid", blocks: ["ready", "stats", "alerts", "offer_alerts"] }, studio: { back: "/#studio", blocks: ["todo", "doing", "review", "approved"] } };

/**
 * The page of a department (Paid Media, Estudio): the filters and one card per list. Paid Media is filled by
 * /_frame/v1/dept.js from GET /api/sections/paid, the same request as today's page. Estudio is filled by
 * /_frame/v1/pieces.js: the columns of the flow from GET /api/sections/studio and, for who may read Paid Media,
 * `ready_to_publish` of GET /api/sections/paid. The columns follow one another in the document, so the keyboard
 * and a narrow screen go through them in the order of the flow.
 * @param {{ site: object, lockup: string, section: "paid" | "studio" }} o
 */
export function departmentPage({ site, lockup, section }) {
  const t = T.dept, own = t[section], { back, blocks } = DEPARTMENTS[section], { plane } = installation(site), studio = section === "studio";
  const select = (name, label, options) => `<div class="ok-field is-inline"><label for="ok-d-${name}">${esc(label)}</label><span class="ok-select"><select id="ok-d-${name}" name="${name}">${options.map(([value, text]) => `<option value="${esc(value)}">${esc(text)}</option>`).join("")}</select></span></div>`;
  // A column of the flow says how many pieces it holds beside its heading; pieces.js writes it. The approved column
  // and the second view wait hidden until the script knows whether they are for this person and this address.
  // A column of the path draws where it stands in it (the steps before it done, its own on now); its heading says it in words.
  const STEPS = ["todo", "doing", "review", "approved"];
  const track = (key) => (STEPS.includes(key) ? `<span class="ok-track" aria-hidden="true">${STEPS.map((step, i) => `<span${i < STEPS.indexOf(key) ? ' class="is-done"' : step === key ? ' class="is-now"' : ""}></span>`).join("")}</span>\n` : "");
  const block = (key, [title, note], { count = false, hidden = false, next = t.next } = {}) => `<section class="ok-card ok-block" data-ok-block="${key}" aria-labelledby="ok-b-${key}"${hidden ? " hidden" : ""}>
${studio ? track(key) : ""}<h2 class="ok-h2" id="ok-b-${key}">${count ? `<span>${esc(title)}</span> <span class="ok-meta" data-ok-count></span>` : esc(title)}</h2>
<p class="ok-meta">${esc(note)}</p>
<div data-ok-block-content aria-busy="true"></div>
<button class="ok-btn is-sm" type="button" data-ok-next="${key}" hidden>${esc(next)}</button>
</section>`;
  const cards = studio
    ? [...blocks.map((key) => block(key, own.columns[key], { count: true, hidden: key === "approved", next: own.more })), block("performance", own.performance, { hidden: true })]
    : blocks.map((key) => block(key, own.blocks[key]));
  return frameDocument({ site, lockup, title: own.pageTitle, current: section, back, script: studio ? "/_frame/v1/pieces.js" : "/_frame/v1/dept.js", panel: true, main: `<header class="ok-ph">
<div class="ok-ph-main"><p class="ok-label">${esc(own.area)}</p><h1 class="ok-h1">${esc(own.title)}</h1><p class="ok-lede">${esc(own.lede)}</p></div>${studio ? `
<nav class="ok-app-actions" data-ok-pieces-views aria-label="${esc(own.views)}"><a class="ok-btn is-sm" href="?vista=rendimiento" data-ok-view="performance">${esc(own.performanceLink)}</a><a class="ok-btn is-sm" href="./" data-ok-view="flow" hidden>${esc(own.flowLink)}</a></nav>` : ""}
</header>
<form class="ok-filters is-bar" data-ok-dept-filters aria-label="${esc(t.filters)}">
${select("project_id", t.project, [["", t.allProjects]])}
${select("mine", t.pieces, [["0", t.team], ["1", t.mine]])}
${studio ? select("kind", t.kind, Object.entries(t.kinds)) : ""}
<fieldset class="ok-fieldset is-inline"><legend>${esc(t.dates)}</legend><input class="ok-input" name="from" type="date" aria-label="${esc(t.from)}"><span aria-hidden="true">–</span><input class="ok-input" name="to" type="date" aria-label="${esc(t.to)}"></fieldset>
<button class="ok-btn is-sm" type="submit">${esc(t.apply)}</button>
</form>
<p class="ok-hint" data-ok-dept-scope>${esc(studio ? own.scope : t.scope)}</p>
<div class="ok-grid${studio || blocks.length % 2 ? "" : " is-pairs"}" data-ok-dept="${section}" data-ok-plane="${esc(plane)}">
${cards.join("\n")}
</div>` });
}
