// The page of a tool in the simulator, as the portal makes it: a page around with the frame, and in it the document of the
// tool with the policy, the guard and the scripts of the portal (../modules/box.mjs, ../frame/). The simulator serves a build
// with this, and `pnpm dev` the page while it is written (../base/vite.mjs).
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadCatalogue } from "../catalogue/catalogue.mjs";
import { boxConfig, boxOf, esc, FILE_CSP, GUARD, INSIDE, NO_LOOKUPS, PAPER, paperCsp, paperPage, readBoxCatalogue, SANDBOX, toolCsp, toolPageCsp, withGuard } from "../modules/box.mjs";
import { readDocument } from "../modules/document.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url)), FRAME = path.join(HERE, "..", "frame");
const HTML = "text/html; charset=utf-8", SCRIPT = "text/javascript; charset=utf-8";
export { PAPER, SANDBOX };
/** What the document of a tool runs before anything else, in this order. */
export const FIRST_SCRIPTS = [GUARD, INSIDE];
/** The registry of the portal gives each tool its id. Here there is one for all. */
export const TOOL_ID = "00000000-0000-4000-8000-000000000001";

/** Where the page around asks whether it may go on, before each request. */
export const accessOf = ({ nombre, version }) => `/_sim/box/${nombre}/${version}`;
export const ACCESS = /^\/_sim\/box\/([a-z][a-z0-9-]{1,30}[a-z0-9])\/([0-9]+\.[0-9]+\.[0-9]+)(?:\/acciones\/(vista-previa|confirmar))?$/;

// What the box may ask for. The capabilities that only the simulator has do not say everything that the catalogue of the
// team requires, because they never get there.
const published = readBoxCatalogue({ catalogo: loadCatalogue().document });
function simulatorOnly() {
  const { document } = loadCatalogue(path.join(HERE, "unpublished-capabilities.openapi.json"));
  for (const item of Object.values(document.paths)) for (const op of Object.values(item)) op["x-oiksys-capacidad"] = { visibilidad: "equipo", acceso: "persona", tipo: "lectura", ...op["x-oiksys-capacidad"] };
  return readBoxCatalogue({ catalogo: document });
}
export function configOf(manifest, { unpublished = false } = {}) {
  const catalogue = unpublished ? new Map([...simulatorOnly(), ...published]) : published;
  return { ...boxConfig({ ...manifest, id: TOOL_ID }, catalogue, { actionsEnabled: true }), acceso: accessOf(manifest) };
}

/** The page around: the bar of the simulator and the frame. `before`: what goes above the frame. */
export function pageAround(manifest, { origin, unpublished, before = "" }) {
  const body = `<!doctype html>
<html lang="es" data-ok-frame="next" data-ok-theme="oiksys">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(manifest.titulo)}</title>
<link rel="stylesheet" href="/styles.css">
<link rel="stylesheet" href="/_shell/v1/shell.css">
<link rel="stylesheet" href="/herramientas/caja.css">
<script src="/_shell/v1/pre.js"></script>
<script type="module" src="/_shell/v1/shell.js"></script>
<script type="module" src="/herramientas/caja.js"></script>
<script type="module" src="/_sim/page.js"></script>
</head>
<body class="nx ox">
<div class="ox-app" data-oiksys-shell>
<div class="ox-main">
${before}<main class="caja-herramienta">
${boxOf(manifest, configOf(manifest, { unpublished }))}
</main>
</div>
</div>
</body>
</html>
`;
  const csp = toolPageCsp("default-src 'self'; img-src 'self' data:; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'", origin, manifest.nombre);
  return { body, headers: { "Content-Type": HTML, "Cache-Control": "no-store", "Content-Security-Policy": csp } };
}

/** The headers of the document of the tool, the same as in the portal. `development`: what Vite needs to show each change. */
export function documentHeaders(manifest, { origin, development = null }) {
  let csp = toolCsp(origin, manifest.nombre);
  if (development) csp = csp.replace("connect-src 'none'", `connect-src ${origin.replace(/^http/, "ws")}`).replace(/(script-src|style-src) /g, `$1 'nonce-${development.nonce}' `);
  return { "Content-Type": HTML, "Cache-Control": "no-cache", "Content-Security-Policy": csp, "X-Content-Type-Options": "nosniff", ...NO_LOOKUPS };
}
export const fileHeaders = { "Content-Security-Policy": FILE_CSP, "X-Content-Type-Options": "nosniff", "Access-Control-Allow-Origin": "*" };
/** The text of a document of a tool with our scripts, or null if the portal would not serve it. */
export const documentOf = (bytes) => { const { text } = readDocument(bytes); return text === undefined ? null : withGuard(text); };
export const paperOf = (manifest, origin) => ({ body: paperPage, headers: { ...documentHeaders(manifest, { origin }), "Content-Security-Policy": paperCsp(origin, manifest.nombre) } });
/** A document of a tool is only served to its frame, and nothing else is served to a frame. */
export const toFrame = (req) => req.headers["sec-fetch-dest"] === "iframe" && req.headers["sec-fetch-site"] === "same-origin";

/** What is the portal's in those pages, by its path: `{body, type}`, or null. */
export function portalFile(p) {
  if (p === "/_frame/v1/session.js") return { type: SCRIPT, body: "// In the portal it looks after the end of the session. Here, a request is a request.\nexport const ask = (...a) => fetch(...a);\n" };
  if (p === "/_sim/page.js") return { type: SCRIPT, body: readFileSync(path.join(HERE, "page.js")) };
  const name = /^\/herramientas\/([a-z]+\.(?:js|css))$/.exec(p)?.[1];
  if (!name) return null;
  try { return { type: name.endsWith(".css") ? "text/css; charset=utf-8" : SCRIPT, body: readFileSync(path.join(FRAME, name)) }; } catch { return null; }
}
