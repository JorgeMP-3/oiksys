// Herramientas del equipo (B1) en /m/<nombre>/ (corte 3 del plan de módulos del equipo, oiksys/planes/2026-11-modulos-del-equipo).
// Cada herramienta es una pieza que se registra (su manifiesto publicado), se sirve (sus ficheros estáticos), se
// autentica (la sesión de quien mira) y se autoriza (su nivel de publicación y el permiso del panel) por sí misma.
// Aquí no hay lógica de ninguna herramienta: el BFF solo lee un directorio montado de solo lectura,
//
//   <raíz>/<nombre>/<versión>/   el bundle revisado (dist/) y su oiksys-modulo.json
//   <raíz>/<nombre>/actual       enlace a la versión activa; volver atrás es apuntarlo a la anterior
//
// y lo publica el operador sin redesplegar el BFF. Las lecturas no pasan por aquí: las hace el navegador del shell con
// la sesión de quien mira (public/herramientas/rele.js), y el módulo dueño vuelve a comprobar el permiso.
import { lstat, readdir, readFile, readlink, realpath } from "node:fs/promises";
import { extname, join, sep } from "node:path";
import { bundleDigest, ToolRegistry } from "./tool-registry.mjs";
import { UUID as UUID_PATTERN } from "./roles.mjs";
import { APPS, ACTIONS, APP_ACTIONS } from "./permisos.mjs";

export const NOMBRE = /^[a-z][a-z0-9-]{1,30}[a-z0-9]$/;
export const RESERVADOS = new Set(["anuncios", "crm", "equipo", "tableros", "issues", "api", "internal", "m", "admin", "auth", "nexo", "_shell"]);
const VERSION = /^(0|[1-9][0-9]{0,5})\.(0|[1-9][0-9]{0,5})\.(0|[1-9][0-9]{0,5})$/;
const CAPACIDAD = /^[a-z][a-z0-9-]*\.[a-z][a-z0-9-]*$/, PERMISO = /^[a-z][a-z0-9-]*:[a-z][a-z0-9-]*$/, ROL = /^[a-z][a-z0-9_-]{0,40}$/;
const CAMPOS = ["schema", "nombre", "titulo", "descripcion", "tipo", "ruta", "version", "dueno", "capacidades", "permisos", "datos_propios", "publicacion"];
const texto = (v, max) => typeof v === "string" && v.trim().length > 0 && v.length <= max && !/[\u0000-\u001f\u007f]/.test(v);
const objeto = v => v !== null && typeof v === "object" && !Array.isArray(v);
const exactas = (v, claves, opcionales = []) => objeto(v) && Object.keys(v).every(k => claves.includes(k) || opcionales.includes(k)) && claves.every(k => Object.hasOwn(v, k));

// oiksys-modulo.v1 tal como lo sirve el shell: solo B1 (herramienta-ligera), sin datos propios. Devuelve una copia
// limpia o null. Más estricto que el contrato donde el shell lo necesita: un `id` de capacidad no se repite.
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
      || (client && !["anuncios", "crm", "tableros"].includes(d.clientes_de))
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

// Los ficheros que se sirven de un bundle. Lo demás (mapas de fuentes, el manifiesto, ficheros sin extensión) da 404.
export const TIPOS = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif",
  ".ico": "image/x-icon", ".woff2": "font/woff2", ".json": "application/json; charset=utf-8", ".txt": "text/plain; charset=utf-8" };
export const SEGMENTO = /^[A-Za-z0-9_-][A-Za-z0-9._-]{0,127}$/;
const dentro = (raiz, ruta) => ruta.startsWith(raiz + sep);

export class RegistroHerramientas {
  constructor({ dir, db, b2 = false, now = Date.now, ttl = 30_000 }) { this.dir = dir; this.b2 = b2; this.registry = db ? new ToolRegistry(db) : null; this.now = now; this.ttl = ttl; this.cache = null; }

  // La versión activa de una herramienta. Sin enlaces salvo `actual`: <raíz>/<nombre> y la versión tienen que ser
  // carpetas de verdad (lstat), y `actual`, un enlace cuyo destino es solo el nombre de una versión hermana, igual a la
  // `version` de su manifiesto. Ya resuelto, todo tiene que quedar dentro de <raíz real>/<nombre>/<versión>/. Lo demás:
  // no publicada (null). publicadas() y lo que se sirve salen de aquí, así que no pueden diferir.
  async activa(nombre, handle = undefined) {
    if (typeof nombre !== "string" || !NOMBRE.test(nombre) || RESERVADOS.has(nombre)) return null;
    const raiz = await realpath(this.dir);
    let dir, destino;
    try {
      dir = join(raiz, nombre);
      if (!(await lstat(dir)).isDirectory() || await realpath(dir) !== dir) return null;
      if (!(await lstat(join(dir, "actual"))).isSymbolicLink()) return null;
      destino = await readlink(join(dir, "actual"));
      if (!VERSION.test(destino) || !(await lstat(join(dir, destino))).isDirectory() || await realpath(join(dir, destino)) !== join(dir, destino)) return null;
    } catch (error) {
      if (["ENOENT", "ENOTDIR", "ELOOP"].includes(error?.code)) return null;
      throw error;
    }
    const version = join(dir, destino);
    let manifiesto;
    try {
      const fichero = join(version, "oiksys-modulo.json");
      if (!(await lstat(fichero)).isFile()) return null;
      manifiesto = validarManifiesto(JSON.parse(await readFile(fichero, "utf8")), { b2: this.b2 });
    } catch (error) {
      if (error instanceof SyntaxError || ["ENOENT", "ENOTDIR", "ELOOP"].includes(error?.code)) return null;
      throw error;
    }
    if (!manifiesto || manifiesto.nombre !== nombre || manifiesto.version !== destino) return null;
    if (!this.registry) return null;
    const id = await this.registry.resolve(nombre, destino, await bundleDigest(version), handle);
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

  // Un fichero de la versión activa, por su ruta dentro del bundle (sin la barra inicial). null si no existe o no se sirve.
  async fichero(nombre, relativa) {
    const partes = relativa.split("/");
    if (!partes.length || partes.some(p => !SEGMENTO.test(p)) || !Object.hasOwn(TIPOS, extname(relativa).toLowerCase())
      || relativa === "oiksys-modulo.json") return null;
    const activa = await this.activa(nombre);
    if (!activa || activa.manifiesto.publicacion.nivel === "personal") return null;
    try {
      // Ningún enlace dentro del bundle: la ruta real tiene que ser exactamente la pedida, y un fichero.
      const pedida = join(activa.dir, ...partes), ruta = await realpath(pedida);
      if (ruta !== pedida || !dentro(activa.dir, ruta) || !(await lstat(ruta)).isFile()) return null;
      return { datos: await readFile(ruta), tipo: TIPOS[extname(ruta).toLowerCase()], manifiesto: activa.manifiesto };
    } catch { return null; }
  }
}

// ¿Puede esta persona usar la herramienta? Su nivel de publicación y, además, el permiso del panel
// (`herramientas:<nombre>:usar`, PermisosStore.puedeUsarHerramienta). Deniega por defecto; un fallo al leer el permiso
// lanza (quien llama responde 503), nunca se toma por un sí ni por un no.
export async function puedeUsar(persona, manifiesto, permiso) {
  if (!persona || persona.is_guest || persona.role === "client" || typeof persona.id !== "string" || !UUID_PATTERN.test(manifiesto?.id ?? "")) return false;
  const { nivel, roles } = manifiesto.publicacion;
  if (nivel === "personal" || (nivel === "grupo" && !roles.includes(persona.role))) return false;
  if (typeof permiso !== "function") return false;
  const permitido = await permiso(persona.id, manifiesto.id);
  if (typeof permitido !== "boolean") throw new Error("permiso_herramienta_invalido");
  return permitido;
}

// El catálogo que atiende la caja: solo las lecturas de la parte del equipo (oiksys-capacidades.v1 §6), con su ruta, sus
// parámetros de ruta y los de consulta que admite. Lee la foto del catálogo que empaqueta el BFF (catalogo/capacidades.json,
// oiksys-app#708); sin foto o con una foto inválida, vacío: la caja no atiende nada.
const UUID = "[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}";
const escapar = s => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// El patrón de un parámetro de ruta, entero (anclado), o null si el catálogo no lo concreta. Uno que no compila invalida la foto.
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
    && ['anuncios', 'crm', 'tableros', 'equipo', 'issues', 'reception', 'agentes'].includes(cap.dueno)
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
      // Los de la operación mandan sobre los de la ruta (OpenAPI); un $ref solo a #/components/parameters/<nombre>.
      const declarados = new Map();
      for (const p of [...(Array.isArray(item.parameters) ? item.parameters : []), ...(Array.isArray(op.parameters) ? op.parameters : [])].map(parametro)) {
        if (!objeto(p) || typeof p.name !== "string" || !["path", "query"].includes(p.in)) throw new Error();
        declarados.set(`${p.in}:${p.name}`, p);
      }
      const enRuta = [...ruta.matchAll(/\{([a-z_][a-z0-9_]*)\}/g)].map(m => m[1]);
      const query = [...declarados.values()].filter(p => p.in === "query").map(p => p.name);
      if (query.some(q => !/^[a-z_][a-z0-9_]{0,63}$/.test(q)) || new Set([...enRuta, ...query]).size !== enRuta.length + query.length) throw new Error();
      // Cada parámetro de ruta, con el patrón de su tipo en el catálogo si lo declara (pattern, format uuid o enum). El relé
      // exige además, siempre, un segmento ASCII sin «.», «/», «\» ni «%» al principio ni codificaciones.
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

// Lo que el relé del navegador necesita de una herramienta: sus capacidades declaradas que están en el catálogo de la caja.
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

// CSP del documento de una herramienta y de cada fichero suyo. `sandbox allow-scripts` hace opaco su origen también si
// se abre fuera del marco: sin cookies ni sesión. Sin red (`connect-src 'none'`), sin formularios ni base, y lo que carga
// solo de su propia carpeta y de las hojas y scripts públicos del shell.
// Las fuentes del marco nuevo (/_frame/v1/fonts/, ficheros estáticos y versionados) se admiten para que una herramienta
// pinte con su letra cuando la caja le dice el aspecto (oiksys-caja.v1, «The look of the frame»); nada más de /_frame/.
// The only files of the shell the BFF opens to another origin (Access-Control-Allow-Origin: *), for the frame of a
// tool, whose origin is opaque and whose fonts are always fetched with CORS: the .woff2 files that are direct
// children of /brand/ and of /_frame/v1/fonts/. It is tested on the path the server serves, after decoding and
// normalising it, never on the request target as written: «/_frame/v1/fonts/..%2Fpre.js» is «/_frame/v1/pre.js».
export const OPEN_FONT = /^\/(?:brand|_frame\/v1\/fonts)\/[^/]+\.woff2$/;
// La guarda de RTC y marcos hijos (public/herramientas/guarda.js): primer script de cada documento de una herramienta.
export const GUARDA = "/herramientas/guarda.js";
export function cspHerramienta(origen, nombre) {
  const suya = `${origen}/m/${nombre}/`, shell = `${origen}/_shell/v1/`;
  return ["default-src 'none'", `script-src ${origen}${GUARDA} ${suya} ${shell}`, `style-src ${suya} ${shell} ${origen}/styles.css ${origen}/nexo-ui.css`,
    `img-src ${suya} data:`, `font-src ${suya} ${origen}/brand/ ${origen}/_frame/v1/fonts/ data:`, `media-src ${suya}`, "connect-src 'none'", "frame-src 'none'",
    "worker-src 'none'", "manifest-src 'none'", "object-src 'none'", "form-action 'none'", "base-uri 'none'",
    `frame-ancestors ${origen}`, "sandbox allow-scripts"].join("; ") + "; report-uri /api/bff/v1/csp-informes";
}
// CSP de todo lo que no es el documento de la herramienta (código, estilos, imágenes…): abierto suelto, un SVG o lo que
// sea no corre nada ni navega. Como recurso de su documento se usa igual: esta CSP no le afecta.
export const CSP_FICHERO = "default-src 'none'; sandbox; report-uri /api/bff/v1/csp-informes";
// El documento de la herramienta con la guarda como primer script: detrás del doctype (o al principio), antes que
// cualquier otro <script> del documento, aunque vaya antes de <head>.
// Una raíz de sombra declarativa (<template shadowrootmode>, o el viejo shadowroot) en el HTML estático crea su
// contenido sin que lo vea el MutationObserver de la guarda: un iframe srcdoc ahí dentro tendría WebRTC entero. Así que
// no se sirve ni se empaqueta ningún .html que diga «shadowroot» en cualquier forma (mayúsculas, «/» o espacios entre
// atributos dan igual: la palabra no se puede partir). Y solo UTF-8 limpio, sin NUL: otra codificación (un BOM de
// UTF-16 manda sobre la cabecera) la escondería. Devuelve el texto o null.
export function documentoAdmisible(datos) {
  let texto;
  try { texto = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(datos); } catch { return null; }
  return texto.includes("\0") || /shadowroot/i.test(texto) ? null : texto;
}
export function conGuarda(html) {
  const etiqueta = `<script src="${GUARDA}"></script>`;
  const doctype = /^\uFEFF?\s*<!doctype[^>]*>/i.exec(html);
  return doctype ? html.slice(0, doctype[0].length) + etiqueta + html.slice(doctype[0].length) : etiqueta + html;
}
// CSP de la página del shell que la enmarca: la del shell con un único cambio, el marco solo puede cargar (y navegar
// dentro de) la carpeta de esa herramienta. Así el marco no puede irse a otro sitio con datos en la URL.
export function cspPagina(cspShell, origen, nombre) {
  const marco = `frame-src ${origen}/m/${nombre}/`, partes = cspShell.split(";").map(d => d.trim()).filter(d => d && !/^child-src\b/.test(d));
  const i = partes.findIndex(d => /^frame-src\b/.test(d));
  if (i < 0) partes.push(marco); else partes[i] = marco;
  return partes.join("; ");
}

const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
// La página del shell para una herramienta: la barra de siempre (oiksys-shell.v1, por shell.js) y el marco. Nada de diseño:
// el marco ocupa el contenido. El src lo pone caja.js después de escuchar su primer `load`.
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
