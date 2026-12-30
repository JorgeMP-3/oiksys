// Tools of the team (B1) in /m/<name>/. Each tool is a piece that is registered (its published manifest), served (its
// static files), authenticated (the session of whoever is looking) and authorized (its publication level and the
// permission of the panel) by itself.
// There is no logic of any tool here: the BFF only reads a directory mounted read-only, with <root>/<name>/<version>/
// (the reviewed bundle, dist/, and its oiksys-modulo.json) and <root>/<name>/actual (a link to the active version; to
// go back is to point it at the previous one), and the operator publishes it without deploying the BFF again.
// The reads do not go through here: the shell's browser makes them with the session of whoever is looking
// (public/herramientas/rele.js), and the owning module checks the permission again.
import { RESERVED_NAMES, CLIENT_MODULES, ACTION_OWNERS } from "./modules.mjs";
import { readDocument } from "../devkit/modules/document.mjs";
import es from "./es.mjs";
import { lstat, readdir, readFile, readlink, realpath } from "node:fs/promises";
import { extname, join, sep } from "node:path";
import { verifiedDigest, ToolRegistry } from "./tool-registry.mjs";
import { UUID as UUID_PATTERN } from "./roles.mjs";
import { APPS, ACTIONS, APP_ACTIONS } from "./permissions.mjs";

export const TOOL_NAME = /^[a-z][a-z0-9-]{1,30}[a-z0-9]$/;
export { RESERVED_NAMES };
const VERSION = /^(0|[1-9][0-9]{0,5})\.(0|[1-9][0-9]{0,5})\.(0|[1-9][0-9]{0,5})$/;
const CAPABILITY = /^[a-z][a-z0-9-]*\.[a-z][a-z0-9-]*$/, PERMISSION = /^[a-z][a-z0-9-]*:[a-z][a-z0-9-]*$/, ROLE = /^[a-z][a-z0-9_-]{0,40}$/;
const FIELDS = ["schema", "nombre", "titulo", "descripcion", "tipo", "ruta", "version", "dueno", "capacidades", "permisos", "datos_propios", "publicacion"];
const isText = (v, max) => typeof v === "string" && v.trim().length > 0 && v.length <= max && !/[\u0000-\u001f\u007f]/.test(v);
const isObject = v => v !== null && typeof v === "object" && !Array.isArray(v);
const exactKeys = (v, required, optional = []) => isObject(v) && Object.keys(v).every(k => required.includes(k) || optional.includes(k)) && required.every(k => Object.hasOwn(v, k));

// oiksys-modulo.v1 as the shell serves it: only B1 (herramienta-ligera), with no data of its own. Returns a clean copy
// or null. Stricter than the contract where the shell needs it: a capability `id` is not repeated.
export function validateManifest(m, { b2 = false } = {}) {
  const full = b2 && m?.tipo === "modulo-completo";
  if (!exactKeys(m, FIELDS, full ? ["servidor", "area", "bloques"] : ["area", "bloques"]) || m.schema !== "oiksys-modulo.v1" || typeof m.nombre !== "string" || !TOOL_NAME.test(m.nombre)
    || RESERVED_NAMES.has(m.nombre) || !isText(m.titulo, 60) || !isText(m.descripcion, 280) || (!full && m.tipo !== "herramienta-ligera")
    || m.ruta !== `/m/${m.nombre}/` || typeof m.version !== "string" || !VERSION.test(m.version)
    || !exactKeys(m.dueno, ["nombre", "correo"]) || !isText(m.dueno.nombre, 120) || !isText(m.dueno.correo, 254)
    || (!full && m.datos_propios !== null) || !Array.isArray(m.capacidades) || m.capacidades.length > 50
    || !Array.isArray(m.permisos) || m.permisos.length > 50) return null;
  if (full) {
    const d = m.datos_propios, client = d?.alcance === "cliente";
    if (!exactKeys(d, ["base", "que", "datos_personales", "retencion_dias", "alcance", ...(client ? ["clientes_de"] : [])])
      || d.base !== "postgres" || typeof d.que !== "string" || d.que.length < 1 || d.que.length > 280 || typeof d.datos_personales !== "boolean"
      || !Number.isInteger(d.retencion_dias) || d.retencion_dias < 1 || d.retencion_dias > 3650
      || !["persona", "herramienta", "cliente"].includes(d.alcance)
      || (client && !CLIENT_MODULES.includes(d.clientes_de))
      || !exactKeys(m.servidor, ["memoria_mb"]) || !Number.isInteger(m.servidor.memoria_mb)
      || m.servidor.memoria_mb < 64 || m.servidor.memoria_mb > 512) return null;
  }
  if (Object.hasOwn(m, "area") && (!exactKeys(m.area, ["id", "titulo"]) || typeof m.area.id !== "string" || !TOOL_NAME.test(m.area.id)
    || !isText(m.area.titulo, 40) || /oiksys|nexo/i.test(m.area.titulo)
    || (m.area.id === "estudio" && m.area.titulo !== "Estudio") || (m.area.id === "paid" && m.area.titulo !== "Paid Media"))) return null;
  if (Object.hasOwn(m, "bloques")) {
    if (!Array.isArray(m.bloques) || m.bloques.length > 4) return null;
    const blockIds = new Set(), documents = new Set();
    for (const b of m.bloques) {
      if (!exactKeys(b, ["id", "titulo", "lugar", "documento", "alto"]) || typeof b.id !== "string" || !/^[a-z][a-z0-9-]{0,30}[a-z0-9]$/.test(b.id)
        || !isText(b.titulo, 60) || !["inicio", "cliente"].includes(b.lugar) || !["s", "m", "l"].includes(b.alto)
        || typeof b.documento !== "string" || !b.documento.endsWith(".html") || b.documento === "index.html"
        || b.documento.split("/").some(s => !/^[A-Za-z0-9_-][A-Za-z0-9._-]{0,127}$/.test(s) || s === "." || s === "..")
        || blockIds.has(b.id) || documents.has(b.documento)) return null;
      blockIds.add(b.id); documents.add(b.documento);
    }
  }
  const ids = new Set();
  for (const c of m.capacidades) {
    if (!exactKeys(c, ["id", "version"]) || typeof c.id !== "string" || !CAPABILITY.test(c.id) || typeof c.version !== "string"
      || !/^[1-9][0-9]{0,3}$/.test(c.version) || ids.has(c.id)) return null;
    ids.add(c.id);
  }
  if (m.permisos.some(p => typeof p !== "string" || !PERMISSION.test(p)) || new Set(m.permisos).size !== m.permisos.length) return null;
  const p = m.publicacion;
  if (!isObject(p) || !["personal", "grupo", "general"].includes(p.nivel)) return null;
  if (p.nivel === "grupo" ? !exactKeys(p, ["nivel", "roles"]) || !Array.isArray(p.roles) || !p.roles.length
    || p.roles.some(r => typeof r !== "string" || !ROLE.test(r)) : !exactKeys(p, ["nivel"])) return null;
  return { nombre: m.nombre, titulo: m.titulo, descripcion: m.descripcion, version: m.version, ruta: m.ruta,
    capacidades: m.capacidades.map(c => ({ id: c.id, version: c.version })), permisos: [...m.permisos],
    publicacion: p.nivel === "grupo" ? { nivel: "grupo", roles: [...p.roles] } : { nivel: p.nivel },
    ...(m.area ? { area: { ...m.area } } : {}), ...(m.bloques ? { bloques: m.bloques.map(b => ({ ...b })) } : {}),
    ...(full ? { tipo: m.tipo, datos_propios: { ...m.datos_propios }, servidor: { ...m.servidor } } : {}) };
}

// The files of a bundle that are served. The rest (source maps, the manifest, files with no extension) give 404.
export const MIME_TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif",
  ".ico": "image/x-icon", ".woff2": "font/woff2", ".json": "application/json; charset=utf-8", ".txt": "text/plain; charset=utf-8" };
export const SEGMENT = /^[A-Za-z0-9_-][A-Za-z0-9._-]{0,127}$/;
const isInside = (root, route) => route.startsWith(root + sep);

export class PublishedTools {
  constructor({ dir, db, b2 = false, now = Date.now, ttl = 30_000 }) { this.dir = dir; this.b2 = b2; this.registry = db ? new ToolRegistry(db) : null; this.now = now; this.ttl = ttl; this.cache = null; }

  // The active version of a tool. No links except `actual`: <root>/<name> and the version have to be real folders
  // (lstat), and `actual`, a link whose target is only the name of a sibling version, equal to the `version` of its
  // manifest. Once resolved, everything has to stay inside <real root>/<name>/<version>/. Anything else: not published
  // (null). publicadas() and what is served come from here, so they cannot differ.
  async active(name, handle = undefined) {
    const found = await this.kept(name);
    const id = found && await this.registry.resolve(name, found.manifest.version, found.digest, handle);
    return id ? { manifest: { ...found.manifest, id }, dir: found.dir } : null;
  }

  // The same, whatever the registry says of it: what is in the folder of a tool, also one that has been withdrawn. It is
  // not published for being here, so only who is going to publish it again asks this (handed-in.mjs).
  async kept(name) {
    if (typeof name !== "string" || !TOOL_NAME.test(name) || RESERVED_NAMES.has(name)) return null;
    const root = await realpath(this.dir);
    let version, target, manifest, digest;
    try {
      const dir = join(root, name);
      if (!(await lstat(dir)).isDirectory() || await realpath(dir) !== dir) return null;
      if (!(await lstat(join(dir, "actual"))).isSymbolicLink()) return null;
      target = await readlink(join(dir, "actual"));
      version = join(dir, target);
      if (!VERSION.test(target) || !(await lstat(version)).isDirectory() || await realpath(version) !== version) return null;
      const file = join(version, "oiksys-modulo.json");
      if (!(await lstat(file)).isFile()) return null;
      manifest = validateManifest(JSON.parse(await readFile(file, "utf8")), { b2: this.b2 });
      if (!manifest || manifest.nombre !== name || manifest.version !== target || !this.registry) return null;
      digest = await verifiedDigest(version);
    } catch (error) {
      // Isolate damage to one publication. Root and database failures still propagate.
      if (error instanceof SyntaxError || error.message === "invalid_bundle_entry"
        || ["ENOENT", "ENOTDIR", "ELOOP", "EACCES", "EPERM", "EISDIR"].includes(error?.code)) return null;
      throw error;
    }
    return { manifest, digest, dir: version };
  }

  // Published tools are ordered by name. Every read rechecks the bundle link so retirement takes effect immediately.
  // An unreadable tools directory throws instead of appearing empty.
  async published(handle = undefined) {
    // Recheck the registry on every request: retirement and bundle changes must take effect immediately.
    const names = (await readdir(this.dir, { withFileTypes: true })).filter(e => e.isDirectory() && TOOL_NAME.test(e.name) && !RESERVED_NAMES.has(e.name)).map(e => e.name).sort();
    const list = (await Promise.all(names.map(n => this.active(n, handle)))).filter(Boolean).map(a => a.manifest);
    this.cache = { hasta: this.now() + this.ttl, lista: list };
    return list;
  }

  // A file of the active version, by its path inside the bundle (without the first slash). null if it does not exist or
  // is not served.
  async file(name, relative) {
    const parts = relative.split("/");
    if (!parts.length || parts.some(p => !SEGMENT.test(p)) || !Object.hasOwn(MIME_TYPES, extname(relative).toLowerCase())
      || relative === "oiksys-modulo.json") return null;
    const active = await this.active(name);
    if (!active || active.manifest.publicacion.nivel === "personal") return null;
    try {
      // No link inside the bundle: the real path has to be exactly the one asked for, and a file.
      const requested = join(active.dir, ...parts), route = await realpath(requested);
      if (route !== requested || !isInside(active.dir, route) || !(await lstat(route)).isFile()) return null;
      return { data: await readFile(route), type: MIME_TYPES[extname(route).toLowerCase()], manifest: active.manifest };
    } catch { return null; }
  }
}

// May this person use the tool? Its publication level and, besides, the permission of the panel
// (`herramientas:<name>:usar`, PermissionsStore.mayUseTool). It denies by default; a failure to read the
// permission throws (whoever calls answers 503), and is never taken for a yes or a no.
export async function mayUse(person, manifest, permission) {
  if (!person || person.is_guest || person.role === "client" || typeof person.id !== "string" || !UUID_PATTERN.test(manifest?.id ?? "")) return false;
  const { nivel: level, roles } = manifest.publicacion;
  if (level === "personal" || (level === "grupo" && !roles.includes(person.role))) return false;
  if (typeof permission !== "function") return false;
  const allowed = await permission(person.id, manifest.id);
  if (typeof allowed !== "boolean") throw new Error("permiso_herramienta_invalido");
  return allowed;
}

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

export function isTeamAction(cap, op) {
  const action = cap?.accion;
  return cap?.tipo === 'accion' && cap.acceso === 'persona' && cap.visibilidad === 'equipo'
    && ACTION_OWNERS.includes(cap.dueno)
    && cap.estabilidad === 'estable' && cap.datos_personales === false && Array.isArray(cap.permisos) && cap.permisos.length > 0
    && typeof cap.por_cliente === 'boolean' && typeof cap.contrato === 'string' && cap.contrato.length > 0
    && typeof cap.documento === 'string' && /^https:\/\//.test(cap.documento)
    && Array.isArray(cap.consumidores) && cap.consumidores.every(value => typeof value === 'string')
    && !/\/internal\//i.test(cap.documento) && !/\/internal\//i.test(op?.summary ?? '')
    && cap.permisos.every(permission => {
      if (typeof permission !== 'string') return false;
      const [app, action, extra] = permission.split(':');
      return extra === undefined && APPS.some(item => item.id === app) && (APP_ACTIONS[app] ?? ACTIONS).includes(action);
    })
    && isObject(action) && action.vista_previa === true && action.confirmacion === 'confirm_token'
    && action.idempotencia === 'Idempotency-Key' && Object.hasOwn(action, 'deshacer')
    && typeof action.auditoria === 'string' && action.auditoria.trim().length > 0
    && Object.hasOwn(action, 'efecto_externo') && [null, 'meta', 'plane', 'correo'].includes(action.efecto_externo)
    && isText(op?.summary, 120);
}

export function readBoxCatalogue(snapshot) {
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
      if (action && !isTeamAction(cap, op)) throw new Error();
      if (!/^\/api\/[a-z0-9-]+\/v[1-9][0-9]*(?:\/(?:[a-zA-Z0-9_-][a-zA-Z0-9_.-]*|\{[a-z_][a-z0-9_]*\}))+$/.test(route) || route.includes("..")
        || route.includes('/internal/') || route.includes('/servicio/') || route.includes('/ingesta/')
        || cap.visibilidad !== "equipo" || (action ? method !== "post" || cap.acceso !== "persona" : method !== "get" || cap.tipo !== "lectura" || !["persona", "propio"].includes(cap.acceso)) || cap.estabilidad !== "estable"
        || cap.datos_personales !== false || typeof cap.id !== "string" || !CAPABILITY.test(cap.id) || op.operationId !== cap.id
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

// CSP of the document of a tool and of each of its files. `sandbox allow-scripts` makes its origin opaque also if it is
// opened outside the frame: no cookies or session. No network (`connect-src 'none'`), no forms or base, and what it
// loads only from its own folder and from the public sheets and scripts of the shell. The fonts of the new frame
// (/_frame/v1/fonts/, static and versioned files) are admitted so that a tool paints with its type when the box tells
// it the look (oiksys-caja.v1, «The look of the frame»); nothing else of /_frame/. The only files of the shell the BFF
// opens to another origin (Access-Control-Allow-Origin: *), for the frame of a tool, whose origin is opaque and whose
// fonts are always fetched with CORS: the .woff2 files that are direct children of /brand/ and of /_frame/v1/fonts/. It
// is tested on the path the server serves, after decoding and normalising it, never on the request target as written:
// «/_frame/v1/fonts/..%2Fpre.js» is «/_frame/v1/pre.js».
export const OPEN_FONT = /^\/(?:brand|_frame\/v1\/fonts)\/[^/]+\.woff2$/;
// The guard of RTC and child frames (public/herramientas/guarda.js): the first script of each document of a tool.
export const GUARD = "/herramientas/guarda.js";
export function toolCsp(origin, name) {
  const own = `${origin}/m/${name}/`, shell = `${origin}/_shell/v1/`;
  return ["default-src 'none'", `script-src ${origin}${GUARD} ${own} ${shell}`, `style-src ${own} ${shell} ${origin}/styles.css ${origin}/nexo-ui.css`,
    `img-src ${own} data:`, `font-src ${own} ${origin}/brand/ ${origin}/_frame/v1/fonts/ data:`, `media-src ${own}`, "connect-src 'none'", "frame-src 'none'",
    "worker-src 'none'", "manifest-src 'none'", "object-src 'none'", "form-action 'none'", "base-uri 'none'",
    `frame-ancestors ${origin}`, "sandbox allow-scripts"].join("; ") + "; report-uri /api/bff/v1/csp-informes";
}
// CSP of everything that is not the document of the tool (code, styles, images…): opened alone, an SVG or anything else
// runs nothing and does not navigate. As a resource of its document it is used just the same: this CSP does not affect
// it.
export const FILE_CSP = "default-src 'none'; sandbox; report-uri /api/bff/v1/csp-informes";
// The document of the tool with the guard as its first script: after the doctype (or at the start), before any other
// <script> of the document, even if it goes before <head>. A declarative shadow root (<template shadowrootmode>, or the
// old shadowroot) in static HTML creates its content without the guard's MutationObserver seeing it: an iframe srcdoc
// in there would have the whole of WebRTC. So no .html that says «shadowroot» in any form is served or packed
// (capitals, «/» or spaces between attributes make no difference: the word cannot be split). And only clean UTF-8, with
// no NUL: another encoding (a UTF-16 BOM wins over the header) would hide it. Returns the text or null.
//
// Nor one with a link that asks for a name in advance: the browser follows it while it reads the document, before the
// guard can remove it. What counts is in the kit, which has to say the same on the computer of whoever makes the tool.
export const admissibleDocument = bytes => readDocument(bytes).text ?? null;
// What the policy above does not reach: name lookups and connections opened in advance. With Connection-Allowlist the
// browser refuses every one that is not to this house, whatever asks for it: measured in Chrome 158, while Chromium 151
// ignores it. `X-DNS-Prefetch-Control` stops those a browser makes by itself for the links of a page. Where the first is
// ignored there is the guard, which only closes the links.
export const NO_LOOKUPS = { "Connection-Allowlist": "(response-origin)", "X-DNS-Prefetch-Control": "off" };
export function withGuard(html) {
  const tag = `<script src="${GUARD}"></script>`;
  const doctype = /^\uFEFF?\s*<!doctype[^>]*>/i.exec(html);
  return doctype ? html.slice(0, doctype[0].length) + tag + html.slice(doctype[0].length) : tag + html;
}
// CSP of the page of the shell that frames it: that of the shell with a single change, the frame can only load (and
// navigate inside) the folder of that tool. So the frame cannot go to another place with data in the URL.
export function toolPageCsp(cspShell, origin, name) {
  const frame = `frame-src ${origin}/m/${name}/`, parts = cspShell.split(";").map(d => d.trim()).filter(d => d && !/^child-src\b/.test(d));
  const i = parts.findIndex(d => /^frame-src\b/.test(d));
  if (i < 0) parts.push(frame); else parts[i] = frame;
  return parts.join("; ");
}

const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
// The box: the frame takes the content. caja.js sets the src after listening for its first `load`.
const boxOf = (manifest, config) => `<iframe data-caja data-src="${esc(manifest.ruta)}index.html" sandbox="allow-scripts" referrerpolicy="no-referrer" title="${esc(manifest.titulo)}"></iframe>
<p data-caja-cerrada hidden>Esta herramienta se ha cerrado. Vuelve a abrirla desde el menú.</p>
<script type="application/json" data-caja-config>${JSON.stringify(config).replace(/</g, "\\u003c").replace(/>/g, "\\u003e").replace(/&/g, "\\u0026")}</script>`;
/** The page the build left for tools (toolPage, src/render-layout.mjs), with this one. The menu is written afterwards. */
export const toolInFrame = (html, manifest, config, before = "") => html.replaceAll("[[title]]", () => esc(manifest.titulo)).replace("[[tool]]", () => esc(manifest.nombre)).replace("<!--ok:box-->", () => before + boxOf(manifest, config));
/** What goes above the box while a version is being tried (handed-in.mjs): which one it is, as whom, and the way back. `people`: the
 * invented ones (invented.mjs). `as`: the one of them who is looking, or null. `missing`: what it reads and has no invented answer. */
export function trialNotice({ version, address, turn = null, people, as = null, missing = [] }) {
  const link = (one) => `<a href="${esc(address)}${one || turn ? "?" : ""}${[one && `como=${one.alias}`, turn && "desde=inicio"].filter(Boolean).join("&amp;")}"${one === as ? ' aria-current="page"' : ""}>${esc(one ? one.name : es.trial.you)}</a>`;
  return `<div class="caja-prueba"><p><b>${esc(es.trial.title(version))}</b> ${esc(as ? es.trial.invented(as.name) : es.trial.text)}${as && missing.length ? ` <b>${esc(es.trial.missing(missing))}</b>` : ""}</p>
<nav class="ok-seg" aria-label="${esc(es.trial.as)}">${[...people, null].map(link).join("")}</nav>
<a class="ok-btn is-sm" href="${turn ? `/next/?abre=${encodeURIComponent("handed:" + turn)}` : "/next/herramientas/"}">${esc(turn ? es.trial.toTurn : es.trial.back)}</a></div>
`;
}
// The page of the shell for a tool: the usual bar (oiksys-shell.v1, through shell.js) and the box. No design.
export function toolPage(manifest, config) {
  return `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(manifest.titulo)}</title>
<link rel="stylesheet" href="/styles.css">
<link rel="stylesheet" href="/nexo-ui.css">
<link rel="stylesheet" href="/_shell/v1/shell.css">
<link rel="stylesheet" href="/herramientas/caja.css">
<link rel="manifest" href="/manifest.webmanifest">
<script src="/_shell/v1/pre.js"></script>
<script src="/_shell/v1/marca.js"></script>
<script type="module" src="/_shell/v1/shell.js"></script>
<script type="module" src="/herramientas/caja.js"></script>
</head>
<body class="nx ox" data-oiksys-herramienta="${esc(manifest.nombre)}">
<div class="ox-app" data-oiksys-shell>
<div class="ox-main">
<main class="caja-herramienta">
${boxOf(manifest, config)}
</main>
</div>
</div>
</body>
</html>
`;
}
