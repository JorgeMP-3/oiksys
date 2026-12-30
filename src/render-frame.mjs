// The documents of the frame: the entry page without a session and, with one, each page of the portal.
import T from "../public/_frame/v1/es.js";
import PAGES from "../public/_frame/v1/pages.js";
import { CANONICAL } from "./frame-pages.mjs";
import { appIcon } from "./icons.mjs";
import { GROUPS, hostOf, resolveUrl } from "./render.mjs";
import { workDocument } from "./render-layout.mjs";

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const THEMES = ["oiksys", "company"];
// The content (content/*.json, es.js) names pages by their usual address: the link goes straight to the page.
const USUAL = Object.fromEntries(Object.entries(CANONICAL).filter(([key]) => key !== "home").map(([key, address]) => [address, PAGES[key]]));
export const framed = (href) => USUAL[href] ?? href;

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
 * frame's class and the company's name. One that somebody sent as a picture is a picture here too, with the ground it needs.
 */
export function companyLogo({ site, logo = "" }) {
  const { name, logo: path } = installation(site), svg = String(logo).trim();
  const [, on] = /^<svg [^>]*data-on="(\w+)"/.exec(svg) ?? [];
  if (path && on) return `<img class="ok-company-logo" src="${path}" alt="${esc(name)}" data-on="${on}">`;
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
${script ? `<script type="module" src="${script}"></script>\n` : ""}</head>`;

export { head as documentHead };

// Whose door it is, over the sign-in: the company's logo or, without one, its name in a chip.
const doorplate = (name, logo) => logo || (name ? `<div class="ok-inst"><span class="ok-inst-mark" aria-hidden="true"></span><span>${esc(name)}</span></div>` : "");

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

/**
 * The frame around a page: the rail (with its scrim) and the top bar. The same markup serves the pages the build
 * renders (frameDocument) and the pages that link the shell, which receive it through /_frame/v1/frame.json (bridge.js).
 * @param {{ site: object, lockup: string }} o
 */
export function frameChrome({ site, lockup }) {
  const t = T.frame, { name, plane } = installation(site), home = esc(t.home(name));
  const skeleton = `<span class="ok-skel"></span><br><span class="ok-skel"></span><br><span class="ok-skel"></span>`;
  const rail = `<aside class="ok-rail" id="ok-rail" aria-label="${esc(t.rail)}">
<a class="ok-skip ok-btn is-primary is-sm" href="#ok-main" data-ok-skip>${esc(t.skip)}</a>
<a class="ok-brand" href="${PAGES.home}" aria-label="${home}">${lockup}</a>
<div data-ok-menu data-ok-plane="${esc(plane)}" role="navigation" aria-label="${esc(t.nav)}" aria-busy="true">${skeleton}</div>
<div class="ok-rail-foot">
<div data-ok-menu-foot></div>
<a class="ok-me" href="${PAGES.perfil}" title="${esc(t.profile)}" data-ok-me><span class="ok-avatar" aria-hidden="true" data-ok-initials></span><span><b data-ok-name></b><small data-ok-role></small></span></a>
</div>
</aside>
<button class="ok-scrim" type="button" hidden><span class="ok-sr">${esc(t.closeMenu)}</span></button>`;
  const top = `<div class="ok-top" role="banner">
${menuButton(t)}
<a class="ok-brand ok-top-brand" href="${PAGES.home}" aria-label="${home}">${lockup}</a>
${searchBox(T.search)}
<a class="ok-top-me" href="${PAGES.perfil}" title="${esc(t.profile)}" data-ok-top-me><span class="ok-avatar" aria-hidden="true" data-ok-top-initials></span><span class="ok-sr">${esc(t.profile)}</span></a>
</div>`;
  return { rail, top };
}

// What a module's page needs to put the frame around itself (oiksys-frame.v1, «A page of a module»).
export function frameManifest({ site, lockup }) {
  const { theme } = installation(site);
  return { version: 1, theme, issues: Boolean(site?.issuesEnabled), ...frameChrome({ site, lockup }) };
}

/**
 * A page of the frame's look with no rail and no script: the product's mark, what happened and the way back. For who
 * may have no session or no menu.
 * @param {{ site: object, lockup: string, title: string, heading: string, text: string[], home: string }} o
 */
export function outsidePage({ site, lockup, title, heading, text, home }) {
  const { theme, logo } = installation(site);
  return `${head({ title, theme, logo })}
<body class="ok">
<main class="ok-outside">
${lockup}
<h1 class="ok-outside-title">${esc(heading)}</h1>
${text.map((line) => `<p>${esc(line)}</p>`).join("\n")}
<a class="ok-btn is-primary" href="/">${esc(home)}</a>
</main>
</body>
</html>
`;
}

/** «Not found», what the BFF answers to a navigation that leads nowhere, with or without a session. */
export const notFoundPage = ({ site, lockup }) => outsidePage({ site, lockup, ...T.notFound });

/** «No access», what the BFF answers with a 403 to a navigation of a person whose permissions do not reach that page. */
export const accessDeniedPage = ({ site, lockup }) => outsidePage({ site, lockup, ...T.noAccess });

/**
 * A whole page of the shell inside the frame the server writes for each person (render-layout.mjs), with its content as
 * it was. `current` is the menu entry it belongs to; `main` is its content,
 * already escaped; `script` is its module script, which starts the frame (shell.js) and then its own content.
 */
export function frameDocument({ site, lockup, title, current, main, script, styles = [], panel = false }) {
  return workDocument({ site, lockup, current, title: title.split(" · ")[0], script, styles, fresh: false, main: `<main class="ok-sheet${panel ? " is-bare" : ""}" id="ok-main" tabindex="-1">\n${main}\n</main>` });
}

// The entry of Guías that explains each application: its video once recorded, else its script.
export const GUIDE_OF = { plane: "plane", correo: "correo", mcp: "claude", clickup: "clickup", issues: "incidencias" };

/**
 * Aplicaciones: what each tool does, what it is used for and how to get in (content/apps.json, plus
 * Incidencias and Webs). Each one has its own sheet (render-frame-sheets.mjs).
 * @param {{ site: object, lockup: string, apps: object[], guides: { guides: object[] } }} o  apps: the catalogue and the extra ones.
 */
export function appsPage({ site, lockup, apps, guides }) {
  const t = T.apps, guideById = Object.fromEntries(guides.guides.map((g) => [g.id, g]));
  const list = (items, tag = "ul") => `<${tag} class="ok-prose">${items.map((item) => `<li>${esc(item)}</li>`).join("")}</${tag}>`;
  const card = (a) => {
    const href = resolveUrl(a.url, site), host = a.host ?? hostOf(href), guide = guideById[GUIDE_OF[a.id]];
    return `<article class="ok-card ok-app-card" id="app-${esc(a.id)}" aria-labelledby="app-${esc(a.id)}-t">
<header class="ok-app-head">${appIcon(a.id)}<div><h3 class="ok-item-title" id="app-${esc(a.id)}-t">${esc(a.name)}</h3><p class="ok-meta">${esc(a.tagline)}</p>${host ? `<p class="ok-meta ok-num">${esc(host)}</p>` : ""}</div></header>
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
  return frameDocument({ site, lockup, title: t.pageTitle, current: "aplicaciones", script: "/_frame/v1/page.js", main: `<header class="ok-ph">
<div class="ok-ph-main"><h1 class="ok-h1">${esc(t.title)}</h1><p class="ok-lede">${esc(t.lede)}</p></div>
<a class="ok-link" href="${PAGES.conexiones}">${esc(t.map)}</a>
</header>
${GROUPS.filter((g) => apps.some((a) => a.group === g.id)).map(group).join("\n")}` });
}

/**
 * Resultados: compare two periods of a project. The form is built here; the projects of the person and the
 * report arrive through /_frame/v1/report.js, from GET /api/sections/results.
 */
export function resultsPage({ site, lockup }) {
  const t = T.results;
  const date = (name, label) => `<div class="ok-field"><label for="ok-r-${name}">${esc(label)}</label><input class="ok-input" id="ok-r-${name}" name="${name}" type="date" required></div>`;
  return frameDocument({ site, lockup, title: t.pageTitle, current: "results", script: "/_frame/v1/report.js", main: `<header class="ok-ph">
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
 * Planificador: the campaigns of the month by brand, product and client. The page is the frame of the board;
 * /_frame/v1/plan.js fills it from GET /api/sections/planner, and every piece opens in Plane.
 */
export function plannerPage({ site, lockup }) {
  const t = T.plan, { plane } = installation(site);
  return frameDocument({ site, lockup, title: t.pageTitle, current: "plan", script: "/_frame/v1/plan.js", panel: true, main: `<div data-ok-plan data-ok-plane="${esc(plane)}">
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
 * Bandeja (first cut): what is waiting for the person, from the sources Inicio already reads. The page is the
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
  return frameDocument({ site, lockup, title: t.pageTitle, current: "tray", script: "/_frame/v1/tray.js", main: `<div data-ok-tray data-ok-plane="${esc(plane)}">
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
 * Herramientas, the gallery: the team tools the person may use and how to make one. The page is only the
 * place and the fixed steps of «Crea la tuya»; /_frame/v1/tools.js reads the list (the menu's own read) and shows the
 * steps to the team, never to a guest. The kit's address is the installation's (site.devkitUrl); without one the
 * steps stand without a link.
 * @param {{ site: object, lockup: string }} o
 */
export function toolsPage({ site, lockup }) {
  const t = T.gallery, kit = typeof site?.devkitUrl === "string" && /^https:\/\/[^\s"'<>]+$/.test(site.devkitUrl) ? site.devkitUrl : "";
  return frameDocument({ site, lockup, title: t.pageTitle, current: "tools", script: "/_frame/v1/tools.js", panel: true, main: `<div data-ok-gallery>
<header class="ok-ph">
<div class="ok-ph-main"><p class="ok-label">${esc(t.area)}</p><h1 class="ok-h1">${esc(t.title)}</h1><p class="ok-lede">${esc(t.lede)}</p></div>
</header>
<p class="ok-sr" role="status" data-ok-gallery-status></p>
<div class="ok-section" data-ok-gallery-body aria-busy="true"><div class="ok-card is-sunk"><span class="ok-skel is-figure"></span><br><span class="ok-skel"></span></div></div>
<section class="ok-section" data-ok-handed hidden></section>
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

// The pages of a department: section of the BFF → its lists, in order.
// Estudio › Piezas is the flow of a piece: its columns in the order of the flow, and creative performance as
// a second view of the same page (?vista=rendimiento).
const DEPARTMENTS = { paid: { blocks: ["ready", "stats", "alerts", "offer_alerts"] }, studio: { blocks: ["todo", "doing", "review", "approved"] } };

/**
 * The page of a department (Paid Media, Estudio): the filters and one card per list. Paid Media is filled by
 * /_frame/v1/dept.js from GET /api/sections/paid. Estudio is filled by
 * /_frame/v1/pieces.js: the columns of the flow from GET /api/sections/studio and, for who may read Paid Media,
 * `ready_to_publish` of GET /api/sections/paid. The columns follow one another in the document, so the keyboard
 * and a narrow screen go through them in the order of the flow.
 * @param {{ site: object, lockup: string, section: "paid" | "studio" }} o
 */
export function departmentPage({ site, lockup, section }) {
  const t = T.dept, own = t[section], { blocks } = DEPARTMENTS[section], { plane } = installation(site), studio = section === "studio";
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
  return frameDocument({ site, lockup, title: own.pageTitle, current: section, script: studio ? "/_frame/v1/pieces.js" : "/_frame/v1/dept.js", panel: true, main: `<header class="ok-ph">
<div class="ok-ph-main"><p class="ok-label">${esc(own.area)}</p><h1 class="ok-h1">${esc(own.title)}</h1><p class="ok-lede">${esc(own.lede)}</p></div>${studio ? `
<nav class="ok-app-actions" data-ok-pieces-views aria-label="${esc(own.views)}"><a class="ok-btn is-sm" href="?vista=rendimiento" data-ok-view="performance">${esc(own.performanceLink)}</a><a class="ok-btn is-sm" href="?vista=equipo" data-ok-view="team">${esc(T.inicio.org.title)}</a><a class="ok-btn is-sm" href="./" data-ok-view="flow" hidden>${esc(own.flowLink)}</a></nav>` : ""}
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
</div>${studio ? `
<section class="ok-section" aria-labelledby="ok-s-org" data-ok-org-section hidden>
<h2 class="ok-h2" id="ok-s-org">${esc(T.inicio.org.title)} <span class="ok-meta">${esc(T.inicio.org.text)}</span></h2>
<div class="ok-card ok-org" data-ok-org aria-busy="true"></div>
</section>` : ""}` });
}
