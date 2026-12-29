// Pages that have no project source. Reuse the frame, its navigation and the real session.
import { frameDocument } from "./render-frame.mjs";
import { esc } from "./render.mjs";
import T from "../public/_frame/v1/es.js";
import PAGES from "../public/_frame/v1/pages.js";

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
