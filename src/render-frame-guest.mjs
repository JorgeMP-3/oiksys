// The page of a guest inside the new frame (docs/contracts/oiksys-frame-v1.md, «The page of a guest»): the client of
// a project who signs in with their own account. It is the only page the BFF serves to that person, at whatever address
// they ask for, so it carries no rail, no search and no link to a page of the team. What depends on the person arrives
// through /_frame/v1/guest.js. No inline styles or scripts (CSP), and no text outside public/_frame/v1/es.js.
import T from "../public/_frame/v1/es.js";
import { documentHead, installation } from "./render-frame.mjs";
import { sourceLink } from "./source-link.mjs";

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/** @param {{ site: object, lockup: string, guides: { guides: object[] } }} o */
export function guestPage({ site, lockup, guides }) {
  const t = T.guestPage, { theme, plane, logo } = installation(site);
  // Until the session is read. In a company without Plane there is no project to speak of.
  const first = plane ? { page: t.pageTitle, title: t.title, lede: t.lede, status: t.loading } : { page: `${t.alone.title} · {marca}`, title: t.alone.title, lede: "", status: "" };
  // Only the guide that explains how to read a project, where there is Plane: the ones about managing the work are for the team.
  const shown = plane ? guides.guides.filter((guide) => guide.id === "plane" && guide.tool === "plane") : [];
  const card = (guide) => `<article class="ok-card ok-block"><h3 class="ok-item-title">${esc(guide.title)}</h3><p>${esc(guide.text)}</p>
<ol class="ok-prose">${(guide.script ?? []).map((step) => `<li>${esc(step)}</li>`).join("")}</ol></article>`;
  return `${documentHead({ title: first.page, theme, logo, styles: ["/_frame/v1/guest.css"], script: "/_frame/v1/guest.js" })}
<body class="ok">
<div class="ok-guest" data-ok-guest data-ok-plane="${esc(plane)}">
<header class="ok-top"><span class="ok-brand">${lockup}</span><button class="ok-btn is-sm" type="button" data-ok-guest-logout disabled>${esc(T.frame.logout)}</button></header>
<main class="ok-sheet" id="ok-main" tabindex="-1">
<header class="ok-ph"><div class="ok-ph-main"><h1 class="ok-h1" data-ok-guest-title>${esc(first.title)}</h1><p class="ok-lede" data-ok-guest-lede>${esc(first.lede)}</p></div></header>
<p class="ok-meta" role="status" data-ok-guest-status>${esc(first.status)}</p>
<section class="ok-section" data-ok-guest-connect hidden></section>
<section class="ok-section" aria-labelledby="ok-guest-projects" data-ok-guest-part="projects" hidden>
<h2 class="ok-h2" id="ok-guest-projects">${esc(t.projects)}</h2>
<div class="ok-grid" data-ok-guest-projects></div>
</section>
${shown.length ? `<section class="ok-section" id="guias" aria-labelledby="ok-guest-guides" data-ok-guest-part="guides" hidden>
<h2 class="ok-h2" id="ok-guest-guides">${esc(t.guides)}</h2>
<div class="ok-grid">${shown.map(card).join("\n")}</div>
</section>` : ""}
${sourceLink()}
</main>
</div>
</body>
</html>
`;
}
