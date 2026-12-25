// Tools of the team (B1) in /m/<name>/. Each tool is a piece that is registered (its published manifest), served (its
// static files), authenticated (the session of whoever is looking) and authorized (its publication level and the
// permission of the panel) by itself.
// There is no logic of any tool here: the BFF only reads a directory mounted read-only, with <root>/<name>/<version>/
// (the reviewed bundle, dist/, and its oiksys-modulo.json) and <root>/<name>/actual (a link to the active version; to
// go back is to point it at the previous one), and the operator publishes it without deploying the BFF again.
// The reads do not go through here: the shell's browser makes them with the session of whoever is looking
// (public/herramientas/rele.js), and the owning module checks the permission again.
import { RESERVED_NAMES as RESERVADOS, CLIENT_MODULES, ACTION_OWNERS } from "./modules.mjs";
import { lstat, readdir, readFile, readlink, realpath } from "node:fs/promises";
import { extname, join, sep } from "node:path";
import { bundleDigest, ToolRegistry } from "./tool-registry.mjs";
import { UUID as UUID_PATTERN } from "./roles.mjs";
import { APPS, ACTIONS, APP_ACTIONS } from "./permisos.mjs";

export const NOMBRE = /^[a-z][a-z0-9-]{1,30}[a-z0-9]$/;
export { RESERVADOS };
const VERSION = /^(0|[1-9][0-9]{0,5})\.(0|[1-9][0-9]{0,5})\.(0|[1-9][0-9]{0,5})$/;
const CAPACIDAD = /^[a-z][a-z0-9-]*\.[a-z][a-z0-9-]*$/, PERMISO = /^[a-z][a-z0-9-]*:[a-z][a-z0-9-]*$/, ROL = /^[a-z][a-z0-9_-]{0,40}$/;
const CAMPOS = ["schema", "nombre", "titulo", "descripcion", "tipo", "ruta", "version", "dueno", "capacidades", "permisos", "datos_propios", "publicacion"];
const texto = (v, max) => typeof v === "string" && v.trim().length > 0 && v.length <= max && !/[\u0000-\u001f\u007f]/.test(v);
const objeto = v => v !== null && typeof v === "object" && !Array.isArray(v);
const exactas = (v, claves, opcionales = []) => objeto(v) && Object.keys(v).every(k => claves.includes(k) || opcionales.includes(k)) && claves.every(k => Object.hasOwn(v, k));

// oiksys-modulo.v1 as the shell serves it: only B1 (herramienta-ligera), with no data of its own. Returns a clean copy
// or null. Stricter than the contract where the shell needs it: a capability `id` is not repeated.
export function validarManifiesto(m, { b2 = false } = {}) {
  const full = b2 && m?.tipo === "modulo-completo";
  if (!exactas(m, CAMPOS, full ? ["servidor", "area", "bloques"] : ["area", "bloques"]) || m.schema !== "oiksys-modulo.v1" || typeof m.nombre !== "string" || !NOMBRE.test(m.nombre)
    || RESERVADOS.has(m.nombre) || !texto(m.titulo, 60) || !texto(m.descripcion, 280) || (!full && m.tipo !== "herramienta-ligera")
    || m.ruta !== `/m/${m.nombre}/` || typeof m.version !== "string" || !VERSION.test(m.version)
    || !exactas(m.dueno, ["nombre", "correo"]) || !texto(m.dueno.nombre, 120) || !texto(m.dueno.correo, 254)
    || (!full && m.datos_propios !== null) || !Array.isArray(m.capacidades) || m.capacidades.length > 50
    || !Array.isArray(m.permisos) || m.permisos.length > 50) return null;
  if (full) {
    const d = m.datos_propios, client = d?.alcance === "cliente";
    if (!exactas(d, ["base", "que", "datos_personales", "retencion_dias", "alcance", ...(client ? ["clientes_de"] : [])])
      || d.base !== "postgres" || typeof d.que !== "string" || d.que.length < 1 || d.que.length > 280 || typeof d.datos_personales !== "boolean"
      || !Number.isInteger(d.retencion_dias) || d.retencion_dias < 1 || d.retencion_dias > 3650
      || !["persona", "herramienta", "cliente"].includes(d.alcance)
      || (client && !CLIENT_MODULES.includes(d.clientes_de))
      || !exactas(m.servidor, ["memoria_mb"]) || !Number.isInteger(m.servidor.memoria_mb)
      || m.servidor.memoria_mb < 64 || m.servidor.memoria_mb > 512) return null;
  }
  if (Object.hasOwn(m, "area") && (!exactas(m.area, ["id", "titulo"]) || typeof m.area.id !== "string" || !NOMBRE.test(m.area.id)
    || !texto(m.area.titulo, 40) || /oiksys|nexo/i.test(m.area.titulo)
    || (m.area.id === "estudio" && m.area.titulo !== "Estudio") || (m.area.id === "paid" && m.area.titulo !== "Paid Media"))) return null;
  if (Object.hasOwn(m, "bloques")) {
    if (!Array.isArray(m.bloques) || m.bloques.length > 4) return null;
    const blockIds = new Set(), documents = new Set();
    for (const b of m.bloques) {
      if (!exactas(b, ["id", "titulo", "lugar", "documento", "alto"]) || typeof b.id !== "string" || !/^[a-z][a-z0-9-]{0,30}[a-z0-9]$/.test(b.id)
        || !texto(b.titulo, 60) || !["inicio", "cliente"].includes(b.lugar) || !["s", "m", "l"].includes(b.alto)
        || typeof b.documento !== "string" || !b.documento.endsWith(".html") || b.documento === "index.html"
        || b.documento.split("/").some(s => !/^[A-Za-z0-9_-][A-Za-z0-9._-]{0,127}$/.test(s) || s === "." || s === "..")
        || blockIds.has(b.id) || documents.has(b.documento)) return null;
      blockIds.add(b.id); documents.add(b.documento);
    }
  }
  const ids = new Set();
  for (const c of m.capacidades) {
    if (!exactas(c, ["id", "version"]) || typeof c.id !== "string" || !CAPACIDAD.test(c.id) || typeof c.version !== "string"
      || !/^[1-9][0-9]{0,3}$/.test(c.version) || ids.has(c.id)) return null;
    ids.add(c.id);
  }
  if (m.permisos.some(p => typeof p !== "string" || !PERMISO.test(p)) || new Set(m.permisos).size !== m.permisos.length) return null;
  const p = m.publicacion;
  if (!objeto(p) || !["personal", "grupo", "general"].includes(p.nivel)) return null;
  if (p.nivel === "grupo" ? !exactas(p, ["nivel", "roles"]) || !Array.isArray(p.roles) || !p.roles.length
    || p.roles.some(r => typeof r !== "string" || !ROL.test(r)) : !exactas(p, ["nivel"])) return null;
  return { nombre: m.nombre, titulo: m.titulo, descripcion: m.descripcion, version: m.version, ruta: m.ruta,
    capacidades: m.capacidades.map(c => ({ id: c.id, version: c.version })), permisos: [...m.permisos],
    publicacion: p.nivel === "grupo" ? { nivel: "grupo", roles: [...p.roles] } : { nivel: p.nivel },
    ...(m.area ? { area: { ...m.area } } : {}), ...(m.bloques ? { bloques: m.bloques.map(b => ({ ...b })) } : {}),
    ...(full ? { tipo: m.tipo, datos_propios: { ...m.datos_propios }, servidor: { ...m.servidor } } : {}) };
}

// The files of a bundle that are served. The rest (source maps, the manifest, files with no extension) give 404.
export const TIPOS = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif",
  ".ico": "image/x-icon", ".woff2": "font/woff2", ".json": "application/json; charset=utf-8", ".txt": "text/plain; charset=utf-8" };
export const SEGMENTO = /^[A-Za-z0-9_-][A-Za-z0-9._-]{0,127}$/;
const dentro = (raiz, ruta) => ruta.startsWith(raiz + sep);

export class RegistroHerramientas {
  constructor({ dir, db, b2 = false, now = Date.now, ttl = 30_000 }) { this.dir = dir; this.b2 = b2; this.registry = db ? new ToolRegistry(db) : null; this.now = now; this.ttl = ttl; this.cache = null; }

  // The active version of a tool. No links except `actual`: <root>/<name> and the version have to be real folders
  // (lstat), and `actual`, a link whose target is only the name of a sibling version, equal to the `version` of its
  // manifest. Once resolved, everything has to stay inside <real root>/<name>/<version>/. Anything else: not published
  // (null). publicadas() and what is served come from here, so they cannot differ.
  async activa(nombre, handle = undefined) {
    if (typeof nombre !== "string" || !NOMBRE.test(nombre) || RESERVADOS.has(nombre)) return null;
    const raiz = await realpath(this.dir);
    let version, destino, manifiesto, digest;
    try {
      const dir = join(raiz, nombre);
      if (!(await lstat(dir)).isDirectory() || await realpath(dir) !== dir) return null;
      if (!(await lstat(join(dir, "actual"))).isSymbolicLink()) return null;
      destino = await readlink(join(dir, "actual"));
      version = join(dir, destino);
      if (!VERSION.test(destino) || !(await lstat(version)).isDirectory() || await realpath(version) !== version) return null;
      const fichero = join(version, "oiksys-modulo.json");
      if (!(await lstat(fichero)).isFile()) return null;
      manifiesto = validarManifiesto(JSON.parse(await readFile(fichero, "utf8")), { b2: this.b2 });
      if (!manifiesto || manifiesto.nombre !== nombre || manifiesto.version !== destino || !this.registry) return null;
      digest = await bundleDigest(version);
    } catch (error) {
      // Isolate damage to one publication. Root and database failures still propagate.
      if (error instanceof SyntaxError || error.message === "invalid_bundle_entry"
        || ["ENOENT", "ENOTDIR", "ELOOP", "EACCES", "EPERM", "EISDIR"].includes(error?.code)) return null;
      throw error;
    }
    const id = await this.registry.resolve(nombre, destino, digest, handle);
    if (!id) return null;
    return { manifiesto: { ...manifiesto, id }, dir: version };
  }

  // Published tools are ordered by name. Every read rechecks the bundle link so retirement takes effect immediately.
  // An unreadable tools directory throws instead of appearing empty.
  async publicadas(handle = undefined) {
    // Recheck the registry on every request: retirement and bundle changes must take effect immediately.
    const nombres = (await readdir(this.dir, { withFileTypes: true })).filter(e => e.isDirectory() && NOMBRE.test(e.name) && !RESERVADOS.has(e.name)).map(e => e.name).sort();
    const lista = (await Promise.all(nombres.map(n => this.activa(n, handle)))).filter(Boolean).map(a => a.manifiesto);
    this.cache = { hasta: this.now() + this.ttl, lista };
    return lista;
  }

  // A file of the active version, by its path inside the bundle (without the first slash). null if it does not exist or
  // is not served.
  async fichero(nombre, relativa) {
    const partes = relativa.split("/");
    if (!partes.length || partes.some(p => !SEGMENTO.test(p)) || !Object.hasOwn(TIPOS, extname(relativa).toLowerCase())
      || relativa === "oiksys-modulo.json") return null;
    const activa = await this.activa(nombre);
    if (!activa || activa.manifiesto.publicacion.nivel === "personal") return null;
    try {
      // No link inside the bundle: the real path has to be exactly the one asked for, and a file.
      const pedida = join(activa.dir, ...partes), ruta = await realpath(pedida);
      if (ruta !== pedida || !dentro(activa.dir, ruta) || !(await lstat(ruta)).isFile()) return null;
      return { datos: await readFile(ruta), tipo: TIPOS[extname(ruta).toLowerCase()], manifiesto: activa.manifiesto };
    } catch { return null; }
  }
}

// May this person use the tool? Its publication level and, besides, the permission of the panel
// (`herramientas:<name>:usar`, PermisosStore.puedeUsarHerramienta). It denies by default; a failure to read the
// permission throws (whoever calls answers 503), and is never taken for a yes or a no.
export async function puedeUsar(persona, manifiesto, permiso) {
  if (!persona || persona.is_guest || persona.role === "client" || typeof persona.id !== "string" || !UUID_PATTERN.test(manifiesto?.id ?? "")) return false;
  const { nivel, roles } = manifiesto.publicacion;
  if (nivel === "personal" || (nivel === "grupo" && !roles.includes(persona.role))) return false;
  if (typeof permiso !== "function") return false;
  const permitido = await permiso(persona.id, manifiesto.id);
  if (typeof permitido !== "boolean") throw new Error("permiso_herramienta_invalido");
  return permitido;
}

// The catalogue that the box attends: only the reads of the team's part (oiksys-capacidades.v1 §6), with their path,
// their path parameters and the query ones they admit. It reads the snapshot of the catalogue packed by the BFF
// (catalogo/capacidades.json, oiksys-app#708); with no snapshot or an invalid one, empty: the box attends nothing.
const UUID = "[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}";
const escapar = s => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// The pattern of a path parameter, whole (anchored), or null if the catalogue does not state it. One that does not
// compile invalidates the snapshot.
function patronDe(schema) {
  if (schema === undefined) return null;
  if (!objeto(schema)) throw new Error();
  let patron = null;
  if (typeof schema.pattern === "string") patron = `^(?:${schema.pattern})$`;
  else if (schema.format === "uuid") patron = `^${UUID}$`;
  else if (Array.isArray(schema.enum) && schema.enum.length && schema.enum.every(v => typeof v === "string"))
    patron = `^(?:${schema.enum.map(escapar).join("|")})$`;
  if (patron !== null) new RegExp(patron, "u");
  return patron;
}

export function accionDeEquipo(cap, op) {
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
    && objeto(action) && action.vista_previa === true && action.confirmacion === 'confirm_token'
    && action.idempotencia === 'Idempotency-Key' && Object.hasOwn(action, 'deshacer')
    && typeof action.auditoria === 'string' && action.auditoria.trim().length > 0
    && Object.hasOwn(action, 'efecto_externo') && [null, 'meta', 'plane', 'correo'].includes(action.efecto_externo)
    && texto(op?.summary, 120);
}

export function catalogoDeCaja(foto) {
  const capacidades = new Map(), paths = foto?.catalogo?.paths;
  if (foto?.catalogo?.info?.["x-oiksys-catalogo"] !== "oiksys-capacidades.v1" || !objeto(paths)) return capacidades;
  const componentes = foto.catalogo.components?.parameters;
  const parametro = p => {
    if (!objeto(p) || !("$ref" in p)) return p;
    const nombre = typeof p.$ref === "string" ? /^#\/components\/parameters\/([A-Za-z0-9_.-]+)$/.exec(p.$ref)?.[1] : null;
    if (!nombre || !objeto(componentes) || !Object.hasOwn(componentes, nombre)) throw new Error();
    return componentes[nombre];
  };
  try {
    for (const [ruta, item] of Object.entries(paths)) {
      const method = item?.get ? "get" : "post", op = item?.[method], cap = op?.["x-oiksys-capacidad"];
      if (!objeto(item) || Object.keys(item).some(k => k !== method && k !== "parameters") || !cap) throw new Error();
      const action = cap.tipo === "accion";
      if (action && !accionDeEquipo(cap, op)) throw new Error();
      if (!/^\/api\/[a-z0-9-]+\/v[1-9][0-9]*(?:\/(?:[a-zA-Z0-9_-][a-zA-Z0-9_.-]*|\{[a-z_][a-z0-9_]*\}))+$/.test(ruta) || ruta.includes("..")
        || ruta.includes('/internal/') || ruta.includes('/servicio/') || ruta.includes('/ingesta/')
        || cap.visibilidad !== "equipo" || (action ? method !== "post" || cap.acceso !== "persona" : method !== "get" || cap.tipo !== "lectura" || !["persona", "propio"].includes(cap.acceso)) || cap.estabilidad !== "estable"
        || cap.datos_personales !== false || typeof cap.id !== "string" || !CAPACIDAD.test(cap.id) || op.operationId !== cap.id
        || typeof cap.version !== "string" || !/^[1-9][0-9]{0,3}$/.test(cap.version) || ruta.split("/")[2] !== cap.dueno) throw new Error();
      // Those of the operation win over those of the path (OpenAPI); a $ref only to #/components/parameters/<name>.
      const declarados = new Map();
      for (const p of [...(Array.isArray(item.parameters) ? item.parameters : []), ...(Array.isArray(op.parameters) ? op.parameters : [])].map(parametro)) {
        if (!objeto(p) || typeof p.name !== "string" || !["path", "query"].includes(p.in)) throw new Error();
        declarados.set(`${p.in}:${p.name}`, p);
      }
      const enRuta = [...ruta.matchAll(/\{([a-z_][a-z0-9_]*)\}/g)].map(m => m[1]);
      const query = [...declarados.values()].filter(p => p.in === "query").map(p => p.name);
      if (query.some(q => !/^[a-z_][a-z0-9_]{0,63}$/.test(q)) || new Set([...enRuta, ...query]).size !== enRuta.length + query.length) throw new Error();
      // Each path parameter, with the pattern of its type in the catalogue if it declares one (pattern, format uuid or
      // enum). The relay also always requires an ASCII segment with no «.», «/», «\» or «%» at the start, and no
      // encodings.
      const patrones = {};
      for (const nombre of enRuta) {
        const patron = patronDe(declarados.get(`path:${nombre}`)?.schema);
        if (patron !== null) patrones[nombre] = patron;
      }
      const clave = `${cap.id}@${cap.version}`;
      if (capacidades.has(clave)) throw new Error();
      capacidades.set(clave, { ruta, enRuta, query: [...query].sort(), patrones, ...(action ? { tipo: "accion", titulo: op.summary, dueno: cap.dueno } : {}) });
    }
  } catch { return new Map(); }
  return capacidades;
}

// What the browser's relay needs from a tool: its declared capabilities that are in the catalogue of the box.
export function configDeCaja(manifiesto, catalogo, { accionesHabilitadas = false } = {}) {
  const capacidades = {}, acciones = {};
  for (const { id, version } of manifiesto.capacidades) {
    const cap = catalogo.get(`${id}@${version}`);
    if (cap && (cap.tipo !== "accion" || accionesHabilitadas)) (cap.tipo === "accion" ? acciones : capacidades)[id] = { version, ruta: cap.ruta, query: cap.query, patrones: cap.patrones, ...(cap.tipo === "accion" ? { titulo: cap.titulo } : {}) };
  }
  return { v: 1, id: manifiesto.id, nombre: manifiesto.nombre, version: manifiesto.version, capacidades,
    ...(accionesHabilitadas ? { acciones, titulo: manifiesto.titulo } : {}),
    ...(manifiesto.tipo === "modulo-completo" ? { propia: true } : {}) };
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
export const GUARDA = "/herramientas/guarda.js";
export function cspHerramienta(origen, nombre) {
  const suya = `${origen}/m/${nombre}/`, shell = `${origen}/_shell/v1/`;
  return ["default-src 'none'", `script-src ${origen}${GUARDA} ${suya} ${shell}`, `style-src ${suya} ${shell} ${origen}/styles.css ${origen}/nexo-ui.css`,
    `img-src ${suya} data:`, `font-src ${suya} ${origen}/brand/ ${origen}/_frame/v1/fonts/ data:`, `media-src ${suya}`, "connect-src 'none'", "frame-src 'none'",
    "worker-src 'none'", "manifest-src 'none'", "object-src 'none'", "form-action 'none'", "base-uri 'none'",
    `frame-ancestors ${origen}`, "sandbox allow-scripts"].join("; ") + "; report-uri /api/bff/v1/csp-informes";
}
// CSP of everything that is not the document of the tool (code, styles, images…): opened alone, an SVG or anything else
// runs nothing and does not navigate. As a resource of its document it is used just the same: this CSP does not affect
// it.
export const CSP_FICHERO = "default-src 'none'; sandbox; report-uri /api/bff/v1/csp-informes";
// The document of the tool with the guard as its first script: after the doctype (or at the start), before any other
// <script> of the document, even if it goes before <head>. A declarative shadow root (<template shadowrootmode>, or the
// old shadowroot) in static HTML creates its content without the guard's MutationObserver seeing it: an iframe srcdoc
// in there would have the whole of WebRTC. So no .html that says «shadowroot» in any form is served or packed
// (capitals, «/» or spaces between attributes make no difference: the word cannot be split). And only clean UTF-8, with
// no NUL: another encoding (a UTF-16 BOM wins over the header) would hide it. Returns the text or null.
//
// Nor one that names a lookup hint (dns-prefetch, preconnect), also written with character references: the browser
// follows it while it reads the document, before the guard can remove it.
export function documentoAdmisible(datos) {
  let texto;
  try { texto = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(datos); } catch { return null; }
  return texto.includes("\0") || /shadowroot/i.test(texto) || namesLookup(texto) ? null : texto;
}
const namesLookup = html => /dns-prefetch|preconnect/i.test(html.replace(/&#(?:x([0-9a-f]+)|([0-9]+));?/gi, (all, hex, decimal) => {
  const code = hex ? parseInt(hex, 16) : parseInt(decimal, 10);
  return code < 128 ? String.fromCharCode(code) : all;
}));
// What the policy above does not reach: name lookups and connections opened in advance. Browsers with
// Connection-Allowlist (Chromium 152 and later) refuse every one that is not to this house, whatever script asks for
// it; `X-DNS-Prefetch-Control` stops those a browser makes by itself for the links of a page. In the others there is
// the guard.
export const NO_LOOKUPS = { "Connection-Allowlist": "(response-origin)", "X-DNS-Prefetch-Control": "off" };
export function conGuarda(html) {
  const etiqueta = `<script src="${GUARDA}"></script>`;
  const doctype = /^\uFEFF?\s*<!doctype[^>]*>/i.exec(html);
  return doctype ? html.slice(0, doctype[0].length) + etiqueta + html.slice(doctype[0].length) : etiqueta + html;
}
// CSP of the page of the shell that frames it: that of the shell with a single change, the frame can only load (and
// navigate inside) the folder of that tool. So the frame cannot go to another place with data in the URL.
export function cspPagina(cspShell, origen, nombre) {
  const marco = `frame-src ${origen}/m/${nombre}/`, partes = cspShell.split(";").map(d => d.trim()).filter(d => d && !/^child-src\b/.test(d));
  const i = partes.findIndex(d => /^frame-src\b/.test(d));
  if (i < 0) partes.push(marco); else partes[i] = marco;
  return partes.join("; ");
}

const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
// The page of the shell for a tool: the usual bar (oiksys-shell.v1, through shell.js) and the frame. No design: the
// frame takes the content. caja.js sets the src after listening for its first `load`.
export function paginaHerramienta(manifiesto, config) {
  const datos = JSON.stringify(config).replace(/</g, "\\u003c").replace(/>/g, "\\u003e").replace(/&/g, "\\u0026");
  return `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(manifiesto.titulo)}</title>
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
<body class="nx ox" data-oiksys-herramienta="${esc(manifiesto.nombre)}">
<div class="ox-app" data-oiksys-shell>
<div class="ox-main">
<main class="caja-herramienta">
<iframe data-caja data-src="${esc(manifiesto.ruta)}index.html" sandbox="allow-scripts" referrerpolicy="no-referrer" title="${esc(manifiesto.titulo)}"></iframe>
<p data-caja-cerrada hidden>Esta herramienta se ha cerrado. Vuelve a abrirla desde el menú.</p>
<script type="application/json" data-caja-config>${datos}</script>
</main>
</div>
</div>
</body>
</html>
`;
}
