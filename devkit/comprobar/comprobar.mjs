// `./devkit comprobar <folder>`: what is looked at before proposing a tool, and again when it is reviewed.
//
//     manifiesto    oiksys-modulo.json follows oiksys-modulo.v1 and its capabilities are in the catalogue
//     oiksys        the oiksys/ folder is the kit's, untouched
//     lecturas      it only reads with leer()/useCapacidad() and only the manifest's capabilities; no other network
//     sin-cdn       nothing from another server: neither in the code, nor in the page, nor in the dependencies
//     dependencias  lockfile, exact versions, minimumReleaseAge ≥ 14 days and no install scripts
//     secretos      no secret in the repository
//     (complete)    pnpm install --frozen-lockfile, types, tests against the simulator, build, and the build without CDN
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, lstatSync, readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { teamRoles } from "../installation.mjs";
import { cargarCatalogo } from "../catalogo/catalogo.mjs";
import { diferenciasOiksys } from "../bin/preparar.mjs";

const DEVKIT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const NOMBRE = /^[a-z][a-z0-9-]{1,30}[a-z0-9]$/;
const RESERVADOS = new Set(["anuncios", "crm", "equipo", "tableros", "issues", "api", "internal", "m", "admin", "auth", "nexo", "_shell"]);
const SEMVER = /^(0|[1-9][0-9]{0,5})\.(0|[1-9][0-9]{0,5})\.(0|[1-9][0-9]{0,5})$/;
const EXACTA = /^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/;
const CAMPOS = ["schema", "nombre", "titulo", "descripcion", "tipo", "ruta", "version", "dueno", "capacidades", "permisos", "datos_propios", "publicacion"];
const MIN_RELEASE_AGE = 20160; // 14 days, in minutes
const CODIGO = /\.(m?[jt]sx?)$/;
const PRUEBA = /\.(spec|test)\.[mc]?[jt]sx?$/;
const IGNORAR = new Set(["node_modules", "dist", ".git", "oiksys"]);

function listar(dir, filtro = () => true, base = dir, ignorar = IGNORAR) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return ignorar.has(e.name) ? [] : listar(p, filtro, base, ignorar);
    return filtro(p) ? [path.relative(base, p)] : [];
  });
}
const leer = (dir, rel) => readFileSync(path.join(dir, rel), "utf8");
const linea = (texto, i) => texto.slice(0, i).split("\n").length;

/** Remove JS/TS comments without touching strings or templates (this does not need a parser). */
export function sinComentarios(t) {
  let out = "";
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (c === '"' || c === "'" || c === "`") {
      let j = i + 1;
      while (j < t.length && t[j] !== c) j += t[j] === "\\" ? 2 : 1;
      out += t.slice(i, j + 1);
      i = j;
    } else if (c === "/" && t[i + 1] === "/") {
      while (i < t.length && t[i] !== "\n") i++;
      out += "\n";
    } else if (c === "/" && t[i + 1] === "*") {
      const fin = t.indexOf("*/", i + 2);
      const trozo = t.slice(i, fin < 0 ? t.length : fin + 2);
      out += trozo.replace(/[^\n]/g, " ");
      i = fin < 0 ? t.length : fin + 1;
    } else out += c;
  }
  return out;
}

// 1 · Manifiesto ----------------------------------------------------------------------------------------------------

export function comprobarManifiesto(dir, catalogo = cargarCatalogo()) {
  const errores = [];
  let m;
  try {
    m = JSON.parse(leer(dir, "oiksys-modulo.json"));
  } catch (e) {
    return { errores: [`oiksys-modulo.json: ${existsSync(path.join(dir, "oiksys-modulo.json")) ? "no es JSON válido" : "no existe"}`], manifiesto: null };
  }
  if (!m || typeof m !== "object" || Array.isArray(m)) return { errores: ["el manifiesto tiene que ser un objeto"], manifiesto: null };
  const es = (v, t) => typeof v === t;
  const exactas = (v, claves) => v && typeof v === "object" && !Array.isArray(v) && Object.keys(v).length === claves.length && claves.every((k) => Object.hasOwn(v, k));
  for (const k of Object.keys(m)) {
    if (["id", "uuid", "identidad"].includes(k)) errores.push(`${k}: la identidad la asigna el registro; no la escribas`);
    else if (!CAMPOS.includes(k) && !["servidor", "area", "bloques"].includes(k)) errores.push(`campo desconocido «${k}»`);
  }
  for (const k of CAMPOS) if (!(k in m)) errores.push(`falta «${k}»`);
  if (Object.hasOwn(m, "area") && (!exactas(m.area, ["id", "titulo"]) || typeof m.area.id !== "string" || !NOMBRE.test(m.area.id) || typeof m.area.titulo !== "string" || !m.area.titulo.trim() || m.area.titulo.length > 40 || /oiksys|nexo|[\u0000-\u001f\u007f]/i.test(m.area.titulo) || (m.area.id === "estudio" && m.area.titulo !== "Estudio") || (m.area.id === "paid" && m.area.titulo !== "Paid Media"))) errores.push("area: id o título inválido");
  if (Object.hasOwn(m, "bloques")) {
    if (!Array.isArray(m.bloques) || m.bloques.length > 4) errores.push("bloques: lista de hasta cuatro bloques");
    else {
      const ids = new Set(), docs = new Set();
      for (const b of m.bloques) {
        if (!exactas(b, ["id", "titulo", "lugar", "documento", "alto"]) || typeof b.id !== "string" || !/^[a-z][a-z0-9-]{0,30}[a-z0-9]$/.test(b.id) || typeof b.titulo !== "string" || !b.titulo.trim() || b.titulo.length > 60 || /[\u0000-\u001f\u007f]/.test(b.titulo) || !["inicio", "cliente"].includes(b.lugar) || !["s", "m", "l"].includes(b.alto) || typeof b.documento !== "string" || !b.documento.endsWith(".html") || b.documento === "index.html" || b.documento.split("/").some(x => !/^[A-Za-z0-9_-][A-Za-z0-9._-]{0,127}$/.test(x) || x === "." || x === "..") || ids.has(b.id) || docs.has(b.documento)) errores.push("bloques: campos inválidos, id o documento repetido");
        ids.add(b?.id); docs.add(b?.documento);
      }
    }
  }
  if (m.schema !== "oiksys-modulo.v1") errores.push("schema tiene que ser oiksys-modulo.v1");
  if (typeof m.nombre !== "string" || !NOMBRE.test(m.nombre) || RESERVADOS.has(m.nombre)) errores.push(`nombre «${m.nombre}»: minúsculas y guiones, de 3 a 32, y no reservado`);
  if (!es(m.titulo, "string") || !m.titulo.trim() || m.titulo.length > 60) errores.push("titulo: de 1 a 60 caracteres");
  if (/oiksys|nexo/i.test(m.titulo ?? "")) errores.push("titulo: sin el nombre del producto escrito a mano");
  if (!es(m.descripcion, "string") || !m.descripcion.trim() || m.descripcion.length > 280) errores.push("descripcion: de 1 a 280 caracteres");
  if (!["herramienta-ligera", "modulo-completo"].includes(m.tipo)) errores.push("tipo: herramienta-ligera o modulo-completo");
  if (m.tipo === "herramienta-ligera" && Object.hasOwn(m, "servidor")) errores.push("servidor: solo en un módulo completo");
  if (m.tipo === "modulo-completo") {
    const d = m.datos_propios;
    const fields = ["base", "que", "datos_personales", "retencion_dias", "alcance", ...(d?.alcance === "cliente" ? ["clientes_de"] : [])];
    if (!exactas(d, fields) || d.base !== "postgres" || typeof d.que !== "string" || !d.que.trim() || d.que.length > 280 || typeof d.datos_personales !== "boolean" || !Number.isInteger(d.retencion_dias) || d.retencion_dias < 1 || d.retencion_dias > 3650 || !["persona", "herramienta", "cliente"].includes(d.alcance) || (d.alcance === "cliente" && !["anuncios", "crm", "tableros"].includes(d.clientes_de))) errores.push("datos_propios: campos, alcance o retención inválidos");
    if (!exactas(m.servidor, ["memoria_mb"]) || !Number.isInteger(m.servidor.memoria_mb) || m.servidor.memoria_mb < 64 || m.servidor.memoria_mb > 512) errores.push("servidor.memoria_mb: entero entre 64 y 512");
  }
  if (m.ruta !== `/m/${m.nombre}/`) errores.push(`ruta tiene que ser /m/${m.nombre}/`);
  if (typeof m.version !== "string" || !SEMVER.test(m.version)) errores.push("version: MAYOR.MENOR.PARCHE");
  if (!m.dueno || !es(m.dueno.nombre, "string") || !m.dueno.nombre.trim() || !es(m.dueno.correo, "string") || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(m.dueno.correo))
    errores.push("dueno: {nombre, correo} de la persona que responde de la herramienta");
  if (!exactas(m.dueno, ["nombre", "correo"]) || m.dueno.nombre?.length > 120 || m.dueno.correo?.length > 254) errores.push("dueno: solo nombre y correo, de hasta 120 y 254 caracteres");
  if ([m.titulo, m.descripcion, m.dueno?.nombre, m.dueno?.correo].some((v) => typeof v === "string" && /[\u0000-\u001f\u007f]/.test(v))) errores.push("los textos del manifiesto no admiten caracteres de control");
  if (m.tipo === "herramienta-ligera" && m.datos_propios !== null) errores.push("datos_propios: null en una herramienta ligera");
  const niveles = ["personal", "grupo", "general"];
  if (!m.publicacion || !niveles.includes(m.publicacion.nivel)) errores.push("publicacion.nivel: personal, grupo o general");
  else if (m.publicacion.nivel === "grupo" && !(Array.isArray(m.publicacion.roles) && m.publicacion.roles.length)) errores.push("publicacion.roles: con nivel grupo, la lista de roles");

  if (niveles.includes(m.publicacion?.nivel)) {
    const grupo = m.publicacion.nivel === "grupo";
    if (!exactas(m.publicacion, grupo ? ["nivel", "roles"] : ["nivel"])) errores.push("publicacion: campos inesperados o ausentes");
    if (grupo && Array.isArray(m.publicacion.roles)) {
      try {
        const roles = teamRoles();
        if (m.publicacion.roles.some((r) => !roles.includes(r))) errores.push(`publicacion.roles: roles válidos: ${roles.join(", ")}`);
      } catch { errores.push("publicacion.roles: no se pudo leer roles.json de la instalación"); }
    }
    if (m.publicacion.nivel !== "personal") {
      if (m.nombre === "mi-herramienta") errores.push("nombre: sustituye el nombre de ejemplo antes de publicar");
      if (m.titulo === "Mi herramienta") errores.push("titulo: sustituye el título de ejemplo antes de publicar");
      if (m.descripcion === "Escribe aquí para qué sirve, en una frase.") errores.push("descripcion: sustituye la descripción de ejemplo antes de publicar");
      if (typeof m.dueno?.correo === "string" && /\.invalid$/i.test(m.dueno.correo)) errores.push("dueno.correo: sustituye el correo .invalid antes de publicar");
    }
  }
  if (Array.isArray(m.capacidades) && m.capacidades.length > 50) errores.push("capacidades: máximo 50");
  if (!Array.isArray(m.permisos) || m.permisos.length > 50) errores.push("permisos: una lista de hasta 50");
  const permisos = new Set();
  const vistas = new Set();
  for (const c of Array.isArray(m.capacidades) ? m.capacidades : (errores.push("capacidades: una lista"), [])) {
    if (!exactas(c, ["id", "version"]) || typeof c.id !== "string" || !/^[a-z][a-z0-9-]*\.[a-z][a-z0-9-]*$/.test(c.id) || typeof c.version !== "string" || !/^[1-9][0-9]{0,3}$/.test(c.version)) errores.push("capacidad: solo id y version válidos");
    const cap = catalogo.capacidades.find((x) => x.id === c?.id && x.version === c?.version);
    const other = catalogo.capacidades.find((x) => x.id === c?.id);
    if (!cap && other) errores.push(`capacidad ${c.id}: el catálogo no tiene la versión ${c.version}`);
    else if (!cap && ["clientes.listar", "anuncios.totales", "anuncios.muro", "crm.resultados"].includes(c?.id)) errores.push(`capacidad «${c.id}» aún no publicada para el equipo: solo funciona en el simulador`);
    else if (!cap) errores.push(`capacidad «${c?.id}» no está en el catálogo (./devkit catalogo)`);
    else {
      cap.permisos.forEach((p) => permisos.add(p));
      if (cap.estabilidad !== "estable" && m.publicacion?.nivel !== "personal") errores.push(`capacidad ${c.id}: en prueba, solo para uso personal`);
    }
    if (vistas.has(c?.id)) errores.push(`capacidad ${c?.id} repetida`);
    vistas.add(c?.id);
  }
  const pedidos = Array.isArray(m.permisos) ? m.permisos : [];
  if (pedidos.some((p) => typeof p !== "string" || !/^[a-z][a-z0-9-]*:[a-z][a-z0-9-]*$/.test(p)) || new Set(pedidos).size !== pedidos.length) errores.push("permisos: formato inválido o repetidos");
  const esperados = [...permisos].sort();
  if (JSON.stringify(pedidos) !== JSON.stringify(esperados))
    errores.push(`permisos tiene que ser exactamente ${JSON.stringify(esperados)} (la unión de los de sus capacidades, ordenada)`);
  return { errores, manifiesto: m };
}

function comprobarContinuidad(dir, manifiesto, renombrar) {
  const git = (...args) => spawnSync("git", ["-c", "core.fsmonitor=false", "-c", "protocol.allow=never", ...args], { cwd: dir, encoding: "utf8", env: { ...process.env, GIT_NO_LAZY_FETCH: "1" } });
  // Git itself says where the folder is inside its repository: comparing paths fails when one goes through a link, like
  // the temporary folder of a Mac.
  const prefijo = git("rev-parse", "--show-prefix");
  if (prefijo.status !== 0 || git("rev-parse", "--verify", "origin/main").status !== 0)
    return { errores: [], nota: "sin git u origin/main: no se compara la identidad" };
  const rel = prefijo.stdout.replace(/\r?\n$/, "") + "oiksys-modulo.json";
  const entrada = git("ls-tree", "--full-tree", "-r", "--name-only", "origin/main", "--", rel);
  if (entrada.status !== 0) return { errores: ["no se puede consultar el árbol de origin/main"] };
  if (!entrada.stdout.trim()) return { errores: [], nota: "sin manifiesto en origin/main: no se compara la identidad" };
  const anterior = git("show", `origin/main:${rel}`);
  if (anterior.status !== 0) return { errores: ["no se puede leer el manifiesto de origin/main"] };
  let base;
  try { base = JSON.parse(anterior.stdout); } catch { return { errores: ["el manifiesto de origin/main no es JSON válido"] }; }
  if (!base || typeof base !== "object" || typeof base.nombre !== "string" || typeof base.ruta !== "string") return { errores: ["el manifiesto de origin/main no tiene nombre y ruta válidos"] };
  if (!manifiesto || (base.nombre === manifiesto.nombre && base.ruta === manifiesto.ruta)) return { errores: [] };
  const mensaje = "renombrar no conserva la herramienta; pide la operación revisada";
  return renombrar ? { errores: [], avisos: [mensaje] } : { errores: [`nombre o ruta cambian respecto a origin/main: ${mensaje} (--renombrar para revisar)`] };
}

// 3 · Lecturas ------------------------------------------------------------------------------------------------------

const RED = [
  [/\bfetch\s*\(/, "fetch()"], [/\bXMLHttpRequest\b/, "XMLHttpRequest"], [/\bWebSocket\b/, "WebSocket"],
  [/\bEventSource\b/, "EventSource"], [/\bsendBeacon\b/, "sendBeacon"], [/\bimportScripts\b/, "importScripts"],
  [/\bnew\s+(Shared)?Worker\s*\(/, "Worker"], [/\bserviceWorker\b/, "serviceWorker"], [/\bdocument\s*\.\s*cookie\b/, "document.cookie"],
  [/\bpostMessage\s*\(/, "postMessage"],
];
const RUTA_INTERNA = /["'`][^"'`]*\/(api|internal|_shell|_sim)\/[^"'`]*["'`]/;

export function comprobarLecturas(dir, manifiesto) {
  const errores = [];
  const avisos = [];
  const declaradas = new Set((Array.isArray(manifiesto?.capacidades) ? manifiesto.capacidades : []).map((c) => c?.id));
  const usadas = new Set();
  let usaAcciones = false;
  for (const rel of listar(path.join(dir, "src"), (f) => CODIGO.test(f) && !PRUEBA.test(f)).map((r) => path.join("src", r))) {
    const t = sinComentarios(leer(dir, rel));
    for (const [re, que] of RED) {
      const m = t.match(re);
      if (m) errores.push(`${rel}:${linea(t, m.index)} usa ${que}: lee de OikSys con leer("<id>") o useCapacidad("<id>")`);
    }
    const r = t.match(RUTA_INTERNA);
    if (r) errores.push(`${rel}:${linea(t, r.index)} escribe una ruta de OikSys a mano: usa el id de la capacidad`);
    for (const m of t.matchAll(/\b(leer|useCapacidad|rutaDe|ejecutar)\s*(<[^>]*>)?\s*\(\s*([^,)\s]*)/g)) {
      if (m[1] === 'ejecutar') usaAcciones = true;
      const lit = m[3].match(/^["'`]([a-z0-9.-]+)["'`]$/);
      if (!lit) {
        errores.push(`${rel}:${linea(t, m.index)} ${m[1]}() con un id que no es literal: escribe el id de la capacidad tal cual`);
        continue;
      }
      usadas.add(lit[1]);
      if (!declaradas.has(lit[1])) errores.push(`${rel}:${linea(t, m.index)} lee «${lit[1]}», que no está en las capacidades del manifiesto`);
    }
  }
  if (usaAcciones) {
    const pruebas = listar(path.join(dir, 'src'), f => PRUEBA.test(f)).map(f => sinComentarios(leer(dir, path.join('src', f)))).join('\n');
    if (!/(?:expect|assert)[\s\S]{0,500}cancelada_por_persona/.test(pruebas)) errores.push('las pruebas de acciones deben comprobar cancelada_por_persona');
    if (!/(?:expect|assert)[\s\S]{0,500}vista_previa_desactualizada/.test(pruebas)) errores.push('las pruebas de acciones deben comprobar vista_previa_desactualizada');
  }
  if (manifiesto?.tipo !== "modulo-completo") {
    for (const rel of listar(path.join(dir, "src"), (f) => CODIGO.test(f) && !PRUEBA.test(f))) {
      if (/\b(?:llamar|usePropia)\b/.test(sinComentarios(leer(dir, path.join("src", rel))))) errores.push(`src/${rel}: llamar y usePropia solo están disponibles en un módulo completo`);
    }
  }
  for (const id of declaradas) if (!usadas.has(id)) avisos.push(`el manifiesto pide ${id} y el código no lo lee: quítalo si no hace falta`);
  return { errores, avisos };
}

// B2: migrations and the server's direct imports are reviewed again before publication.
export function comprobarServidor(dir) {
  const errores = [];
  const migrationDir = path.join(dir, "migraciones");
  const files = existsSync(migrationDir) ? readdirSync(migrationDir).sort() : [];
  if (!files.length) errores.push("faltan migraciones");
  for (const [i, file] of files.entries()) {
    if (!new RegExp(`^${String(i + 1).padStart(4, "0")}_[a-z0-9_]+\\.sql$`).test(file)) { errores.push(`migración ${file}: numeración sin huecos`); continue; }
    const sql = readFileSync(path.join(migrationDir, file), "utf8").replace(/--[^\n]*|\/\*[\s\S]*?\*\//g, " ");
    if (/\b(?:DROP|RENAME|TRUNCATE)\b|\bALTER\b[\s\S]*?\bTYPE\b/i.test(sql)) errores.push(`migración ${file}: solo cambios aditivos`);
  }
  const sources = listar(path.join(dir, "servidor"), (f) => CODIGO.test(f));
  if (!sources.some((f) => !PRUEBA.test(f))) errores.push("falta código del servidor");
  const tests = sources.filter((f) => PRUEBA.test(f)).map((f) => leer(dir, path.join("servidor", f))).join("\n");
  if (!/isolation/i.test(tests) || !/retention/i.test(tests)) errores.push("faltan pruebas de aislamiento y retención del servidor");
  if (/\b(?:test|it|describe)\s*\.\s*(?:skip|todo)|\b(?:t|context)\s*\.\s*skip\s*\(/.test(sinComentarios(tests))) errores.push("servidor: no se permiten pruebas omitidas");
  for (const file of sources.filter((f) => !PRUEBA.test(f))) {
    const source = sinComentarios(leer(dir, path.join("servidor", file)));
    if (/\b(?:fetch|require)\s*\(|\bimport\s*\(/.test(source)) errores.push(`servidor/${file}: no se permiten fetch, require ni import dinámico`);
    for (const match of source.matchAll(/\b(?:from\s*|import\s*)["']([^"']+)["']/g)) {
      const name = match[1];
      const relative = name.startsWith(".") && name !== "../oiksys/servidor/index.mjs";
      const destination = path.resolve(dir, "servidor", path.dirname(file), name);
      const insideServer = destination.startsWith(path.resolve(dir, "servidor") + path.sep);
      const safeBuiltin = /^(?:node:)?(?:crypto|url|fs(?:\/promises)?)$/.test(name);
      if ((relative && !insideServer) || (!name.startsWith(".") && !safeBuiltin && name !== "postgres" && name !== "oiksys/servidor")) errores.push(`servidor/${file}: importación no permitida ${name}`);
    }
  }
  return { errores };
}

// 4 · No CDN ----------------------------------------------------------------------------------------------------------

const URL_EXTERNA = /\b(?:https?:)?\/\/(?!www\.w3\.org\/)[a-z0-9.-]+\.[a-z]{2,}[^\s"'`)]*/i;

export function comprobarSinCdn(dir) {
  const errores = [];
  const ficheros = [
    ...(existsSync(path.join(dir, "index.html")) ? ["index.html"] : []),
    ...listar(path.join(dir, "src"), (f) => /\.(m?[jt]sx?|css|html|svg)$/.test(f) && !PRUEBA.test(f)).map((r) => path.join("src", r)),
  ];
  for (const rel of ficheros) {
    const t = CODIGO.test(rel) ? sinComentarios(leer(dir, rel)) : leer(dir, rel);
    const m = t.match(URL_EXTERNA);
    if (m) errores.push(`${rel}:${linea(t, m.index)} apunta a otro servidor (${m[0].slice(0, 60)}): todo sale del build`);
  }
  if (existsSync(path.join(dir, "index.html"))) {
    const html = leer(dir, "index.html");
    errores.push(...csp(html, "index.html", { desarrollo: true }));
  }
  return { errores };
}

/** What the shell's CSP does not allow in a page: inline scripts and styles. */
function csp(original, rel, { desarrollo = false } = {}) {
  const errores = [];
  const html = original.replace(/<!--[\s\S]*?-->/g, (c) => c.replace(/[^\n]/g, " "));
  for (const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    if (!/\bsrc\s*=/.test(m[1]) && m[2].trim()) errores.push(`${rel}:${linea(html, m.index)} <script> en línea: la CSP no lo deja`);
    const src = m[1].match(/\bsrc\s*=\s*["']([^"']+)["']/)?.[1];
    if (src && /^(https?:)?\/\//i.test(src)) errores.push(`${rel}:${linea(html, m.index)} script de otro servidor: ${src}`);
  }
  for (const m of html.matchAll(/<link\b[^>]*\bhref\s*=\s*["']([^"']+)["']/gi))
    if (/^(https?:)?\/\//i.test(m[1])) errores.push(`${rel}:${linea(html, m.index)} <link> a otro servidor: ${m[1]}`);
  for (const m of html.matchAll(/<style\b/gi)) errores.push(`${rel}:${linea(html, m.index)} <style> en línea: la CSP no lo deja`);
  for (const m of html.matchAll(/\sstyle\s*=\s*["']/gi)) errores.push(`${rel}:${linea(html, m.index)} style="" en línea: la CSP no lo deja`);
  if (!desarrollo && /\son[a-z]+\s*=/i.test(html)) errores.push(`${rel}: atributos on…= en línea: la CSP no los deja`);
  return errores;
}

/** The build: no page, stylesheet or script asks another server for anything, and nothing is inline. */
export function comprobarBuild(dir, manifiesto = {}) {
  const errores = [];
  const dist = path.join(dir, "dist");
  if (!existsSync(path.join(dist, "index.html"))) return { errores: ["no hay dist/index.html: pnpm build"] };
  for (const rel of listar(dist, () => true, dist)) {
    const t = readFileSync(path.join(dist, rel), "utf8");
    if (rel.endsWith(".html")) errores.push(...csp(t, `dist/${rel}`));
    if (rel.endsWith(".css")) {
      const m = t.match(/(@import\s+(url\()?["']?|url\(\s*["']?)(https?:)?\/\/[^)"'\s]+/i);
      if (m) errores.push(`dist/${rel}: pide algo a otro servidor (${m[0].slice(0, 60)})`);
    }
    if (/\.m?js$/.test(rel)) {
      const m = t.match(/\b(import\s*\(\s*|from\s*)["'](https?:)?\/\/[^"']+["']/);
      if (m) errores.push(`dist/${rel}: importa código de otro servidor (${m[0].slice(0, 60)})`);
    }
  }
  const blocks = Array.isArray(manifiesto.bloques) ? manifiesto.bloques : [];
  const files = listar(dist, f => /\.(html|js|css)$/i.test(f), dist);
  for (const b of blocks) {
    if (typeof b?.documento !== "string" || b.documento.split("/").some(x => !/^[A-Za-z0-9_-][A-Za-z0-9._-]{0,127}$/.test(x) || x === "." || x === "..")) continue;
    const document = path.join(dist, b.documento);
    if (!existsSync(document) || !lstatSync(document).isFile()) errores.push(`bloque ${b.id}: no existe dist/${b.documento} como fichero`);
    for (const rel of files) {
      if (rel === b.documento) continue;
      const text = leer(dist, rel);
      const refs = [...text.matchAll(/["'`]([^"'`\s<>]+)["'`]/g)].map(m => m[1]);
      const linksBlock = text.includes(b.documento) || refs.some(ref => {
        try {
          const url = new URL(ref, `https://tool.invalid/${rel}`);
          const pathname = decodeURIComponent(url.pathname);
          return url.origin === "https://tool.invalid" && (pathname === `/${b.documento}` || (manifiesto.ruta && pathname === `${manifiesto.ruta}${b.documento}`));
        } catch { return false; }
      });
      if (linksBlock) errores.push(`bloque ${b.id}: ${rel} enlaza su documento`);
    }
  }
  return { errores };
}

// 5 · Dependencias --------------------------------------------------------------------------------------------------

export function comprobarDependencias(dir) {
  const errores = [];
  let pkg;
  try {
    pkg = JSON.parse(leer(dir, "package.json"));
  } catch {
    return { errores: ["package.json no existe o no es JSON"] };
  }
  if (!existsSync(path.join(dir, "pnpm-lock.yaml"))) errores.push("falta pnpm-lock.yaml: las dependencias van con lockfile (pnpm install)");
  if (existsSync(path.join(dir, "package-lock.json")) || existsSync(path.join(dir, "yarn.lock"))) errores.push("solo pnpm: sobra package-lock.json o yarn.lock");
  if (!/^pnpm@\d+\.\d+\.\d+\+sha512\.[0-9a-f]{128}$/.test(pkg.packageManager ?? "")) errores.push("packageManager: pnpm con versión y hash fijos");
  for (const seccion of ["dependencies", "devDependencies", "optionalDependencies"]) {
    for (const [n, v] of Object.entries(pkg[seccion] ?? {}))
      if (!EXACTA.test(v)) errores.push(`${seccion}.${n} = «${v}»: versión exacta del registro (sin ^, ~, rangos, git, file: ni link:)`);
  }
  for (const s of ["preinstall", "install", "postinstall", "prepare", "prepublish"]) if (pkg.scripts?.[s]) errores.push(`scripts.${s}: sin scripts de instalación`);
  const ws = existsSync(path.join(dir, "pnpm-workspace.yaml")) ? leer(dir, "pnpm-workspace.yaml") : "";
  const edad = Number(ws.match(/^minimumReleaseAge:\s*(\d+)\s*$/m)?.[1]);
  if (!(edad >= MIN_RELEASE_AGE)) errores.push(`pnpm-workspace.yaml: minimumReleaseAge de al menos ${MIN_RELEASE_AGE} (14 días)`);
  if (/^\s*dangerouslyAllowAllBuilds:\s*true/m.test(ws) || /^\s*onlyBuiltDependencies:/m.test(ws)) errores.push("pnpm-workspace.yaml: ningún paquete ejecuta scripts de instalación");
  const builds = ws.match(/^allowBuilds:\s*\n((?:[ \t]+.*\n?)*)/m)?.[1] ?? "";
  for (const m of builds.matchAll(/^\s+([^:\s]+):\s*(\S+)/gm)) if (m[2] !== "false") errores.push(`pnpm-workspace.yaml: allowBuilds.${m[1]} tiene que ser false`);
  // The same versions @oiksys/ui asks for: a single React, and what was tried with the design system.
  const ui = path.join(dir, "oiksys", "ui", "package.json");
  if (existsSync(ui)) {
    for (const [n, v] of Object.entries(JSON.parse(readFileSync(ui, "utf8")).peerDependencies ?? {}))
      if (pkg.dependencies?.[n] !== v) errores.push(`dependencies.${n} tiene que ser ${v}, la de @oiksys/ui`);
  }
  return { errores };
}

// 6 · Secretos ------------------------------------------------------------------------------------------------------

const SECRETOS = [
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, "una clave privada"],
  [/\b(ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{30,}/, "un token de GitHub"],
  [/\bgithub_pat_[A-Za-z0-9_]{30,}/, "un token de GitHub"],
  [/\bsk-ant-[A-Za-z0-9_-]{20,}/, "una clave de Anthropic"],
  [/\bsk-(proj-)?[A-Za-z0-9]{20,}/, "una clave de OpenAI"],
  [/\bAKIA[0-9A-Z]{16}\b/, "una clave de AWS"],
  [/\bxox[abprs]-[A-Za-z0-9-]{10,}/, "un token de Slack"],
  [/\bplane_api_[A-Za-z0-9]{10,}/, "una clave de Plane"],
  [/\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/, "un JWT"],
  [/\bBearer\s+[A-Za-z0-9._~+/-]{20,}/, "una credencial Bearer"],
  [/(password|passwd|contraseña|secret|api[_-]?key|token)\s*[:=]\s*["'][^"'\s]{8,}["']/i, "una contraseña o clave escrita"],
];
const FICHEROS_SECRETOS = /(^|[\\/])(\.env(\..+)?|.+\.pem|.+\.key|id_(rsa|ed25519|ecdsa)[^\\/]*|.+\.p12|.+\.pfx)$/;

export function comprobarSecretos(dir) {
  const errores = [];
  for (const rel of listar(dir, () => true, dir, new Set(['.git', 'node_modules']))) {
    if (!lstatSync(path.join(dir, rel)).isFile()) { errores.push(`${rel}: no se admiten enlaces ni ficheros especiales`); continue; }
    const buf = readFileSync(path.join(dir, rel));
    if (buf.includes(Buffer.from('oks_pat_'))) errores.push(`${rel}: contiene un token personal`);
    if (rel === "pnpm-lock.yaml") continue;
    if (FICHEROS_SECRETOS.test(rel) && !/\.env\.example$/.test(rel)) {
      errores.push(`${rel}: no se sube un fichero de secretos`);
      continue;
    }
    if (buf.length > 2_000_000 || buf.includes(0)) continue; // binaries and large files
    const t = buf.toString("utf8");
    if (/(^|[\\/])\.npmrc$/.test(rel) && /_authToken/.test(t)) errores.push(`${rel}: lleva un token de npm`);
    for (const [re, que] of SECRETOS) {
      const m = t.match(re);
      if (m) errores.push(`${rel}:${linea(t, m.index)} parece ${que}`);
    }
  }
  return { errores };
}

// Todo junto --------------------------------------------------------------------------------------------------------

function ejecutar(dir, orden, args) {
  const r = spawnSync(orden, args, { cwd: dir, encoding: "utf8", ...(process.platform === "win32" ? { shell: true } : {}), env: { ...process.env, OIKSYS_DEVKIT: DEVKIT, CI: "1", FORCE_COLOR: "0", NO_COLOR: "1" } });
  const salida = `${r.stdout ?? ""}${r.stderr ?? ""}`.replace(/\x1b\[[0-9;]*m/g, "").trim();
  return { ok: r.status === 0, salida: r.error ? String(r.error) : salida };
}

/**
 * @param {string} dir the tool's folder
 * @param {{rapido?: boolean, renombrar?: boolean, informar?: (l: string) => void}} opciones
 * @returns {Promise<{ok: boolean, resultados: Array<{nombre: string, errores: string[], avisos?: string[]}>}>}
 */
export function areaWarnings(area, snapshot) {
  const title = snapshot[area?.id];
  return title && title !== area.titulo ? [`área ${area.id}: la foto publicada dice «${title}»`] : [];
}

export async function comprobar(dir, { rapido = false, renombrar = false, informar = () => {} } = {}) {
  dir = path.resolve(dir);
  const resultados = [];
  const paso = (nombre, r) => {
    resultados.push({ nombre, ...r });
    informar(`${r.errores.length ? "✘" : "✔"} ${nombre}${r.errores.length ? "" : r.nota ? ` · ${r.nota}` : ""}`);
    for (const e of r.errores) informar(`    ${e}`);
    for (const a of r.avisos ?? []) informar(`    aviso: ${a}`);
  };
  informar(`Comprobando ${dir}`);
  const { errores, manifiesto } = comprobarManifiesto(dir);
  const publishedAreas = JSON.parse(leer(DEVKIT, "catalogo/published-areas.json"));
  const area = manifiesto?.area;
  paso("manifiesto", { errores, avisos: areaWarnings(area, publishedAreas) });
  paso("continuidad", comprobarContinuidad(dir, manifiesto, renombrar));
  const dif = diferenciasOiksys(dir);
  paso("oiksys", { errores: dif.length ? [...dif.slice(0, 20), ...(dif.length > 20 ? [`… y ${dif.length - 20} más`] : []), "no se edita a mano: ./devkit preparar <carpeta>"] : [] });
  paso("lecturas", comprobarLecturas(dir, manifiesto));
  if (manifiesto?.tipo === "modulo-completo") {
    const server = comprobarServidor(dir);
    server.avisos = ["cobertura parcial: el aislamiento solo prueba GET y POST /notas con el cuerpo de la plantilla; revisa y prueba las demás rutas y cuerpos que usan clientes"];
    paso("servidor", server);
  }
  if (Array.isArray(manifiesto?.bloques) && manifiesto.bloques.length) {
    const tests = listar(dir, f => PRUEBA.test(f)).map(f => sinComentarios(leer(dir, f))).join("\n");
    const names = [...tests.matchAll(/\b(?:it|test)\s*\(\s*(["'])([^\n]*?)\1/g)].map(m => m[2]);
    const missing = manifiesto.bloques.filter(b => typeof b?.id === "string" && !names.some(name => name.includes(`[bloque:${b.id}] sin permiso`)));
    paso("bloques-sin-permiso", { errores: missing.map(b => `bloque ${b.id}: falta un test llamado [bloque:${b.id}] sin permiso`) });
  }
  paso("sin-cdn", comprobarSinCdn(dir));
  paso("dependencias", comprobarDependencias(dir));
  paso("secretos", comprobarSecretos(dir));

  if (!rapido) {
    const pnpmVersion = spawnSync("pnpm", ["--version"], { cwd: dir, encoding: "utf8" });
    const useLocalPnpm = pnpmVersion.status !== 0;
    let version;
    try { version = JSON.parse(leer(dir, "package.json")).packageManager?.match(/^pnpm@(\d+\.\d+\.\d+)/)?.[1]; } catch {}
    const tanda = [
      ["instalar", "pnpm", ["install", "--frozen-lockfile", "--ignore-scripts"]],
      ["tipos", "pnpm", ["run", "typecheck"]],
      ["pruebas", "pnpm", ["run", "test"]],
      ...(manifiesto?.tipo === "modulo-completo" ? [["pruebas-servidor", "node", ["--test", ...listar(path.join(dir, "servidor"), (f) => PRUEBA.test(f)).map((f) => path.join("servidor", f))]]] : []),
      ["build", "pnpm", ["run", "build"]],
    ];
    for (const [nombre, orden, args] of tanda) {
      const r = useLocalPnpm && orden === "pnpm" && version
        ? ejecutar(dir, "npx", ["-y", `pnpm@${version}`, ...args])
        : ejecutar(dir, orden, args);
      const resumen = nombre === "pruebas" ? r.salida.match(/Tests\s+[^\n]+/)?.[0]?.replace(/\s+/g, " ") : undefined;
      const omitted = (nombre === "pruebas-servidor" && /(?:ℹ|#)\s*(?:skipped|todo)\s+[1-9]/i.test(r.salida)) ||
        (nombre === "pruebas" && manifiesto?.bloques?.length && /Tests[^\n]*(?:skipped|todo)/i.test(r.salida));
      paso(nombre, { errores: r.ok && !omitted ? [] : [omitted ? "hay pruebas omitidas" : r.salida.split("\n").slice(-25).join("\n    ")], nota: resumen });
      if (!r.ok || omitted) break;
    }
    if (resultados.at(-1).nombre === "build" && !resultados.at(-1).errores.length) {
      paso("build-sin-cdn", comprobarBuild(dir, manifiesto));
      if (manifiesto?.tipo === "modulo-completo" && !resultados.at(-1).errores.length) {
        const fingerprint = () => {
          const hash = createHash("sha256");
          for (const file of listar(dir, () => true, dir, new Set(["node_modules", ".git"])).sort()) {
            hash.update(file).update("\0").update(readFileSync(path.join(dir, file))).update("\0");
          }
          return hash.digest("hex");
        };
        try {
          const before = fingerprint();
          const r = ejecutar(dir, "node", [path.join(DEVKIT, "comprobar/aislamiento.mjs"), dir, manifiesto.nombre]);
          const after = fingerprint();
          const errors = [];
          if (!r.ok || !r.salida.split("\n").includes("aislamiento completado")) errors.push(r.salida || "no se completó la prueba de aislamiento");
          if (before !== after) errors.push("los ficheros cambiaron durante la prueba de aislamiento; vuelve a comprobar");
          paso("aislamiento-clientes", { errores: errors });
        } catch (error) { paso("aislamiento-clientes", { errores: [`no se pudo comprobar la huella: ${error.message}`] }); }
      }
    }
  }
  const ok = resultados.every((r) => !r.errores.length);
  informar(ok ? `\nTodo en verde${rapido ? " (rápido: faltan instalar, tipos, pruebas y build)" : ""}.` : "\nHay cosas que arreglar.");
  return { ok, resultados };
}
