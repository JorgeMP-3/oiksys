// The two small pages a module's absence or a missing permission leads to (oiksys-shell.v1, «Módulo caído» and
// «Sin acceso»; oiksys-frame.v1, «The stand-in pages»). One document each, for both looks: the v1 content is in
// the markup as always, and a person who is using the new frame gets the frame's rail from the bridge and, in the
// place of that content, a sheet of the frame with one sentence and the way out.
import T from "../public/_frame/v1/es.js";
import PAGES from "../public/_frame/v1/pages.js";
import { layout } from "./render.mjs";
import { forbiddenBody, unavailableBody } from "./rail.mjs";

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const t = T.standIn;

/**
 * «No disponible» in the frame's own components. The v1 /paginas.css hides it, so without the frame's stylesheet
 * it does not exist; `bridge.all.css` shows it and hides the v1 notice beside it (`.ok-standin`).
 */
function unavailableSheet(section, site) {
  const [before, link, after] = t.unavailable.issues;
  return `<section class="ok-sheet" aria-labelledby="ok-standin-title">
<div class="ok-state">
<h1 class="ok-outside-title" id="ok-standin-title">${esc(t.unavailable.heading.replace("{name}", section.label))}</h1>
${t.unavailable.text.map((line) => `<p>${esc(line)}</p>`).join("\n")}${site?.issuesEnabled ? `\n<p>${esc(before)}<a class="ok-link" href="${PAGES.incidencias}">${esc(link)}</a>${esc(after)}</p>` : ""}
<div class="ok-standin-actions"><a class="ok-btn is-primary" href="${esc(section.href)}">${esc(t.unavailable.retry)}</a><a class="ok-btn" href="${PAGES.home}">${esc(t.home)}</a></div>
</div>
</section>`;
}

/**
 * What the proxy serves when a module does not answer. Shaped like a module page of the v1 shell: the host of the
 * rail with no rail in the markup, so /_shell/v1/shell.js paints the v1 rail or hands the page to the bridge.
 */
export function unavailablePage({ section, site }) {
  return `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex">
<title>${esc(section.label)} no disponible · {company} {MARCA}</title>
<link rel="icon" href="/brand/favicon.svg" type="image/svg+xml">
<link rel="icon" href="/brand/favicon-32.png" sizes="32x32">
<link rel="stylesheet" href="/styles.css">
<link rel="stylesheet" href="/nexo-ui.css">
<link rel="stylesheet" href="/_shell/v1/shell.css">
<link rel="stylesheet" href="/paginas.css">
<script src="/_shell/v1/pre.js"></script>
<script type="module" src="/_shell/v1/shell.js"></script>
</head>
<body class="nx ox" data-oiksys-module="${esc(section.id)}">
<div class="ox-app" data-oiksys-shell>
<div class="ox-main">
<main class="ok ok-standin">
${unavailableSheet(section, site)}
${unavailableBody(section, site)}
</main>
</div>
</div>
</body>
</html>
`;
}

/**
 * «Sin acceso»: today's document (guests see it too, with the public header) plus one script, which does nothing
 * without the mark of the new frame (public/_frame/v1/denied.js).
 */
export function forbiddenPage({ section, logo, site }) {
  return layout({ title: `${section.label} · Sin acceso · {company} {MARCA}`, body: forbiddenBody(section), logo, site, team: false,
    head: '<script type="module" src="/_frame/v1/denied.js"></script>\n' });
}
