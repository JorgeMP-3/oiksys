// The frame that a page of a tool runs in (oiksys-caja.v1): what its document may load, what the page around it lets the
// frame load, and what the relay may ask for. The portal and the simulator of the kit both take it from here, so a page is
// tried under the same policy that it is published with. It has no dependencies, like the rest of the kit.
const CAPABILITY = /^[a-z][a-z0-9-]*\.[a-z][a-z0-9-]*$/;
const isObject = v => v !== null && typeof v === "object" && !Array.isArray(v);
export const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

// The catalogue that the box attends: only the reads of the team's part (oiksys-capacidades.v1 §6), with their path,
// their path parameters and the query ones they admit. It reads the snapshot of the catalogue packed by the BFF
// (catalogo/capacidades.json); with no snapshot or an invalid one, empty: the box attends nothing.
const UUID = "[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}";
const escapeRegex = s => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// The pattern of a path parameter, whole (anchored), or null if the catalogue does not state it. One that does not
// compile invalidates the snapshot.
function patternOf(schema) {
  if (schema === undefined) return null;
  if (!isObject(schema)) throw new Error();
  let pattern = null;
  if (typeof schema.pattern === "string") pattern = `^(?:${schema.pattern})$`;
  else if (schema.format === "uuid") pattern = `^${UUID}$`;
  else if (Array.isArray(schema.enum) && schema.enum.length && schema.enum.every(v => typeof v === "string"))
    pattern = `^(?:${schema.enum.map(escapeRegex).join("|")})$`;
  if (pattern !== null) new RegExp(pattern, "u");
  return pattern;
}

/** Nothing that a tool reads has data about people, except the names that the portal gives of its own team (oiksys-capacidades.v1, «Own reads»). */
export const namesAllowed = cap => cap.datos_personales === false
  || cap.datos_personales === true && ["bff.my-name", "bff.my-team"].includes(cap.id) && cap.dueno === "bff" && cap.acceso === "propio";
export function readBoxCatalogue(snapshot, { teamAction = () => true } = {}) {
  const capabilities = new Map(), paths = snapshot?.catalogo?.paths;
  if (snapshot?.catalogo?.info?.["x-oiksys-catalogo"] !== "oiksys-capacidades.v1" || !isObject(paths)) return capabilities;
  const components = snapshot.catalogo.components?.parameters;
  const resolveParameter = p => {
    if (!isObject(p) || !("$ref" in p)) return p;
    const name = typeof p.$ref === "string" ? /^#\/components\/parameters\/([A-Za-z0-9_.-]+)$/.exec(p.$ref)?.[1] : null;
    if (!name || !isObject(components) || !Object.hasOwn(components, name)) throw new Error();
    return components[name];
  };
  try {
    for (const [route, item] of Object.entries(paths)) {
      const method = item?.get ? "get" : "post", op = item?.[method], cap = op?.["x-oiksys-capacidad"];
      if (!isObject(item) || Object.keys(item).some(k => k !== method && k !== "parameters") || !cap) throw new Error();
      const action = cap.tipo === "accion";
      if (action && !teamAction(cap, op)) throw new Error();
      if (!/^\/api\/[a-z0-9-]+\/v[1-9][0-9]*(?:\/(?:[a-zA-Z0-9_-][a-zA-Z0-9_.-]*|\{[a-z_][a-z0-9_]*\}))+$/.test(route) || route.includes("..")
        || route.includes('/internal/') || route.includes('/servicio/') || route.includes('/ingesta/')
        || cap.visibilidad !== "equipo" || (action ? method !== "post" || cap.acceso !== "persona" : method !== "get" || cap.tipo !== "lectura" || !["persona", "propio"].includes(cap.acceso)) || cap.estabilidad !== "estable"
        || !namesAllowed(cap) || typeof cap.id !== "string" || !CAPABILITY.test(cap.id) || op.operationId !== cap.id
        || typeof cap.version !== "string" || !/^[1-9][0-9]{0,3}$/.test(cap.version) || route.split("/")[2] !== cap.dueno) throw new Error();
      // Those of the operation win over those of the path (OpenAPI); a $ref only to #/components/parameters/<name>.
      const declared = new Map();
      for (const p of [...(Array.isArray(item.parameters) ? item.parameters : []), ...(Array.isArray(op.parameters) ? op.parameters : [])].map(resolveParameter)) {
        if (!isObject(p) || typeof p.name !== "string" || !["path", "query"].includes(p.in)) throw new Error();
        declared.set(`${p.in}:${p.name}`, p);
      }
      const pathParams = [...route.matchAll(/\{([a-z_][a-z0-9_]*)\}/g)].map(m => m[1]);
      const query = [...declared.values()].filter(p => p.in === "query").map(p => p.name);
      if (query.some(q => !/^[a-z_][a-z0-9_]{0,63}$/.test(q)) || new Set([...pathParams, ...query]).size !== pathParams.length + query.length) throw new Error();
      // Each path parameter, with the pattern of its type in the catalogue if it declares one (pattern, format uuid or
      // enum). The relay also always requires an ASCII segment with no «.», «/», «\» or «%» at the start, and no
      // encodings.
      const patterns = {};
      for (const name of pathParams) {
        const pattern = patternOf(declared.get(`path:${name}`)?.schema);
        if (pattern !== null) patterns[name] = pattern;
      }
      const id = `${cap.id}@${cap.version}`;
      if (capabilities.has(id)) throw new Error();
      capabilities.set(id, { ruta: route, pathParams, query: [...query].sort(), patrones: patterns, ...(action ? { tipo: "accion", titulo: op.summary, dueno: cap.dueno } : {}) });
    }
  } catch { return new Map(); }
  return capabilities;
}

// What the browser's relay needs from a tool: its declared capabilities that are in the catalogue of the box.
export function boxConfig(manifest, catalogue, { actionsEnabled = false } = {}) {
  const capabilities = {}, actions = {};
  for (const { id, version } of manifest.capacidades) {
    const cap = catalogue.get(`${id}@${version}`);
    if (cap && (cap.tipo !== "accion" || actionsEnabled)) (cap.tipo === "accion" ? actions : capabilities)[id] = { version, ruta: cap.ruta, query: cap.query, patrones: cap.patrones, ...(cap.tipo === "accion" ? { titulo: cap.titulo } : {}) };
  }
  return { v: 1, id: manifest.id, nombre: manifest.nombre, version: manifest.version, capacidades: capabilities,
    ...(actionsEnabled ? { acciones: actions, titulo: manifest.titulo } : {}),
    ...(manifest.tipo === "modulo-completo" ? { propia: true } : {}) };
}

// CSP of the document of a tool and of each of its files. `sandbox` makes its origin opaque also if it is opened outside the
// frame: no cookies or session. No network (`connect-src 'none'`) and no base, and what it loads only from its own folder and
// from the public sheets and scripts of the shell. `allow-forms` is there for the `submit` event, that Chromium and Firefox
// do not even give without it; where a form would go is closed by `form-action 'none'` and by the page around.
//
// The fonts of the new frame (/_frame/v1/fonts/, static and versioned files) are admitted so that a tool paints with its type
// when the box tells it the look (oiksys-caja.v1, «The look of the frame»); nothing else of /_frame/. The only files of the
// shell the BFF opens to another origin (Access-Control-Allow-Origin: *), for the frame of a tool, whose origin is opaque and
// whose fonts are always fetched with CORS: the .woff2 files that are direct children of /brand/ and of /_frame/v1/fonts/. It
// is tested on the path the server serves, after decoding and normalising it, never on the request target as written:
// «/_frame/v1/fonts/..%2Fpre.js» is «/_frame/v1/pre.js».
export const OPEN_FONT = /^\/(?:brand|_frame\/v1\/fonts)\/[^/]+\.woff2$/;
// The first two scripts of each document of a tool: the guard of RTC and child frames (public/herramientas/guarda.js), and what
// works in another way in the frame or is said aloud (inside.js).
export const GUARD = "/herramientas/guarda.js", INSIDE = "/herramientas/inside.js";
export const SANDBOX = "allow-scripts allow-forms";
// Where the browser tells what these policies refuse. `?m` says that it is of a tool: the portal keeps the rule, and never the address,
// which can have in it what whoever opened the page reads (src/csp-reports.mjs).
const REPORTS = "; report-uri /api/bff/v1/csp-informes?m";
const policy = (origin, name, { scripts, styles = "", sandbox }) => {
  const own = `${origin}/m/${name}/`, shell = `${origin}/_shell/v1/`;
  return ["default-src 'none'", `script-src ${scripts}`, `style-src ${own} ${shell} ${origin}/styles.css ${origin}/nexo-ui.css${styles}`,
    `img-src ${own} data:`, `font-src ${own} ${origin}/brand/ ${origin}/_frame/v1/fonts/ data:`, `media-src ${own}`, "connect-src 'none'", "frame-src 'none'",
    "worker-src 'none'", "manifest-src 'none'", "object-src 'none'", "form-action 'none'", "base-uri 'none'",
    // A draft's blocked loads must not turn into calls to a shared reporting endpoint.
    `frame-ancestors ${origin}`, `sandbox ${sandbox}`].join("; ") + (name.startsWith("~draft-") ? "" : REPORTS);
};
export const toolCsp = (origin, name) => policy(origin, name, { scripts: `${origin}${GUARD} ${origin}${INSIDE} ${origin}/m/${name}/ ${origin}/_shell/v1/`, sandbox: SANDBOX });
// The two files of a private draft are carried inside the authenticated frame document. No public
// asset URL and no permission for any other inline script, style, event or network request.
export const DRAFT_CHECK = "/_frame/v1/check-draft.js";
export const draftCsp = (origin, name, scriptHash, styleHash) => policy(origin, name, {
  scripts: `${origin}${GUARD} ${origin}${INSIDE} ${origin}/_shell/v1/pre.js ${origin}${DRAFT_CHECK} 'sha256-${scriptHash}'`,
  styles: ` 'sha256-${styleHash}'`, sandbox: SANDBOX,
});
// The sheet a page is printed on (public/herramientas/print.js): it may open the print dialog, and so no script of the tool
// runs there, only the guard and paper.js. It takes the styles the page wrote on its elements, which cannot load more than
// the page itself.
export const PAPER = "~paper.html", PAPER_SCRIPT = "/herramientas/paper.js";
export const paperCsp = (origin, name) => policy(origin, name, { scripts: `${origin}${GUARD} ${origin}${PAPER_SCRIPT}`, styles: " 'unsafe-inline'", sandbox: "allow-scripts allow-modals" });
export const paperPage = `<!doctype html><html lang="es"><head><meta charset="utf-8"><title></title><script src="${GUARD}"></script><script src="${PAPER_SCRIPT}"></script></head><body></body></html>\n`;
// Once the portal's own files have loaded, a draft may no longer ask for more
// copies of shared styles, scripts or fonts. Its pictures stay in its folder.
export const draftSheets = '<link rel="stylesheet" href="/styles.css"><link rel="stylesheet" href="/_shell/v1/shell.css">';
export const draftPolicy = hash => `<meta http-equiv="Content-Security-Policy" content="script-src ${hash ? `'sha256-${hash}'` : "'none'"}; style-src ${hash ? "'none'" : "'unsafe-inline'"}; font-src data:">`;
export const draftPaper = paperPage.replace("</head>", draftSheets + draftPolicy() + "</head>");
// CSP of everything that is not the document of the tool (code, styles, images…): opened alone, an SVG or anything else
// runs nothing and does not navigate. As a resource of its document it is used just the same: this CSP does not affect
// it.
export const FILE_CSP = "default-src 'none'; sandbox" + REPORTS;
// What the policy above does not reach: name lookups and connections opened in advance. With Connection-Allowlist the
// browser refuses every one that is not to this house, whatever asks for it: measured in Chrome 158, while Chromium 151
// ignores it. `X-DNS-Prefetch-Control` stops those a browser makes by itself for the links of a page. Where the first is
// ignored there is the guard, which only closes the links.
export const NO_LOOKUPS = { "Connection-Allowlist": "(response-origin)", "X-DNS-Prefetch-Control": "off" };
// The document of the tool with our two scripts first: after the doctype (or at the start), before any other <script> of the
// document, even if it goes before <head>.
export function withGuard(html) {
  const tags = `<script src="${GUARD}"></script><script src="${INSIDE}"></script>`;
  const doctype = /^\uFEFF?\s*<!doctype[^>]*>/i.exec(html);
  return doctype ? html.slice(0, doctype[0].length) + tags + html.slice(doctype[0].length) : tags + html;
}
// CSP of the page of the shell that frames it: that of the shell with a single change, the frame can only load (and
// navigate inside) the folder of that tool. So the frame cannot go to another place with data in the URL.
export function toolPageCsp(cspShell, origin, name) {
  const frame = `frame-src ${origin}/m/${name}/`, parts = cspShell.split(";").map(d => d.trim()).filter(d => d && !/^child-src\b/.test(d));
  const i = parts.findIndex(d => /^frame-src\b/.test(d));
  if (i < 0) parts.push(frame); else parts[i] = frame;
  return parts.join("; ");
}

// The box: the frame takes the content. caja.js sets the src after listening for its first `load`, and says why it closed.
export const boxOf = (manifest, config) => `<iframe data-caja data-src="${esc(manifest.ruta)}index.html" sandbox="${SANDBOX}" referrerpolicy="no-referrer" title="${esc(manifest.titulo)}"></iframe>
<p data-caja-cerrada role="alert" hidden></p>
<script type="application/json" data-caja-config>${JSON.stringify(config).replace(/</g, "\\u003c").replace(/>/g, "\\u003e").replace(/&/g, "\\u0026")}</script>`;
