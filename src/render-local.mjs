// Pages that have no project source. Reuse the frame, its navigation and the real session.
import { frameDocument } from "./render-frame.mjs";
import { esc } from "./render.mjs";
import T from "../public/_frame/v1/es.js";
import PAGES from "../public/_frame/v1/pages.js";
import { APP_OF } from "../public/_frame/v1/menu-model.js";

export function localHomePage(options) {
  return frameDocument({ ...options, title: T.frame.title, current: "home", back: "", panel: true,
    script: "/_frame/v1/local-home.js", main: `
<header class="ok-ph"><div class="ok-ph-main">
<p class="ok-label" data-local-date></p>
<h1 class="ok-h1" data-local-greeting>${esc(T.local.start)}</h1>
</div></header>
<div data-ok-role-notice hidden></div>
<section class="ok-section" data-ok-quick-section hidden>
<h2 class="ok-h2" id="ok-s-quick">${esc(T.inicio.quick.title)}</h2>
<nav class="ok-app-actions" data-ok-quick aria-labelledby="ok-s-quick"></nav>
</section>
<section class="ok-section">
<div class="ok-h2"><h2 class="ok-h2">${esc(T.inicio.clients)}</h2>
<a class="ok-link" href="${PAGES.clients}">${esc(T.local.allClients)}</a></div>
<div class="ok-card" data-local-clients aria-busy="true"><span class="ok-skel"></span></div>
</section>` });
}

export function localGuestPage(options) {
  return frameDocument({ ...options, title: T.local.guest, current: "guest", back: "", panel: true, team: false,
    script: "/_frame/v1/local-guest.js", main: `
<header class="ok-ph"><div class="ok-ph-main"><p class="ok-label">${esc(T.local.guest)}</p>
<h1 class="ok-h1" data-local-greeting></h1></div></header>
<div class="ok-card ok-block"><p data-local-message></p>
<p><button class="ok-btn" type="button" data-ok-logout>${esc(T.frame.logout)}</button></p></div>` });
}

export function localAdminPage({ matrix, ...options }) {
  const apps = ["clientes", ...matrix.sections.filter(s => s.status === "module").map(s => APP_OF[s.id]).filter(Boolean)];
  if (options.site.mcpUrl) apps.push("mcp");
  return frameDocument({ ...options, title: T.local.admin, current: "administration", back: "",
    styles: ["/equipo/panel.css", "/equipo/admin.css"], script: "/_frame/v1/local-admin.js", main: `
<div class="adm" data-panel data-local data-apps="${esc(apps.join(" "))}">
<header class="ok-ph"><div class="ok-ph-main"><h1 class="ok-h1">${esc(T.local.admin)}</h1>
<p class="ok-lede">${esc(T.local.adminHelp)}</p></div></header>
<div class="ok-tabs adm-tabs" data-adm-tabs role="tablist" aria-label="${esc(T.local.adminTabs)}"></div>
<section class="ok-card adm-block" data-accounts></section>
<section class="ok-card adm-block" data-clients></section>
<section class="ok-card adm-block" data-panel-blocks></section>
<section class="ok-card adm-block" data-access></section>
<section class="ok-card adm-block adm-perm" data-permisos></section>
<section class="ok-card adm-block" data-audit></section>
</div>` });
}
