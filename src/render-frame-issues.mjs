// Incidencias (/next/incidencias/), only where the installation has the module `issues`. Everything that depends on
// the person is built by /_frame/v1/issues.js inside [data-ok-ix], with the API of that module.
import T from "../public/_frame/v1/es.js";
import { frameDocument } from "./render-frame.mjs";
import { esc } from "./render.mjs";

/**
 * @param {{ site: object, lockup: string }} o
 * @returns {string} the document of /next/incidencias/
 */
export function issuesPage({ site, lockup }) {
  const t = T.issues;
  return frameDocument({ site, lockup, title: t.pageTitle, current: "incidencias", script: "/_frame/v1/issues.js", main: `<header class="ok-ph">
<div class="ok-ph-main"><h1 class="ok-h1">${esc(t.title)}</h1><p class="ok-lede">${esc(t.lede)}</p></div>
</header>
<div data-ok-ix data-ok-projects="${esc(JSON.stringify(site.issueProjects ?? {}))}" aria-busy="true"><div class="ok-state" role="status"><p>${esc(t.checking)}</p><span class="ok-skel"></span></div></div>` });
}
