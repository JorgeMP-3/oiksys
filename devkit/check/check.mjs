// `./devkit comprobar <folder>`: what is looked at before proposing a tool, and again when it is reviewed. Each step has
// an id here and a Spanish name on the screen (es.mjs, `steps`):
//
//     manifest       oiksys-modulo.json follows oiksys-modulo.v1 and its capabilities are in the catalogue
//     continuity     the name and the address are the ones of origin/main, when there is one
//     oiksys         the oiksys/ folder is the kit's, untouched
//     reads          it only reads with readCapability()/useCapability() and only the manifest's capabilities; no other network
//     server         (full module) migrations, tests and imports of its server
//     block-tests    each block has its test without permission
//     no-cdn         nothing from another server, neither in the code nor in the page
//     dependencies   lockfile, exact versions, minimumReleaseAge of 14 days or more and no install scripts
//     secrets        no secret in the folder
//     install…build  pnpm install --frozen-lockfile, types, tests against the simulator and build
//     build-no-cdn   the build asks no other server for anything
//     isolation      (full module) nobody reads or writes the notes of a client or a person that is not theirs
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, lstatSync, readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { installedModules, teamRoles } from "../installation.mjs";
import { loadCatalogue } from "../catalogue/catalogue.mjs";
import { oiksysDifferences } from "../bin/prepare.mjs";
import { readDocument } from "../modules/document.mjs";
import frame from "../frame/es.js";
import es from "./es.mjs";
import { stripComments, testCode, testsOf } from "./source.mjs";

const DEVKIT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const NAME = /^[a-z][a-z0-9-]{1,30}[a-z0-9]$/;
const TEMPLATE = JSON.parse(readFileSync(path.join(DEVKIT, "templates/light-tool/oiksys-modulo.json"), "utf8")); // its sample texts
const SEMVER = /^(0|[1-9][0-9]{0,5})\.(0|[1-9][0-9]{0,5})\.(0|[1-9][0-9]{0,5})$/;
const EXACT = /^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/;
const FIELDS = ["schema", "nombre", "titulo", "descripcion", "tipo", "ruta", "version", "dueno", "capacidades", "permisos", "datos_propios", "publicacion"];
const MIN_RELEASE_AGE = 20160; // 14 days, in minutes
const CODE = /\.(m?[jt]sx?)$/;
const TEST_FILE = /\.(spec|test)\.[mc]?[jt]sx?$/;
// The name a tool gives to the test of a block without permission (oiksys-modulo.v1): what comes between brackets and
// "without permission" are fixed.
const BLOCK_TEST = (id) => `[block:${id}] without permission`;
const IGNORED = new Set(["node_modules", "dist", ".git", "oiksys"]);

function listFiles(dir, filter = () => true, base = dir, ignored = IGNORED) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return ignored.has(e.name) ? [] : listFiles(p, filter, base, ignored);
    return filter(p) ? [path.relative(base, p)] : [];
  });
}
const read = (dir, rel) => readFileSync(path.join(dir, rel), "utf8");
const line = (text, i) => text.slice(0, i).split("\n").length;

// 1 · Manifest ----------------------------------------------------------------------------------------------------

export function checkManifest(dir, catalogue = loadCatalogue()) {
  const errors = [];
  let m;
  try {
    m = JSON.parse(read(dir, "oiksys-modulo.json"));
  } catch (e) {
    return { errors: [`oiksys-modulo.json: ${existsSync(path.join(dir, "oiksys-modulo.json")) ? es.notJson : es.missing}`], manifest: null };
  }
  if (!m || typeof m !== "object" || Array.isArray(m)) return { errors: [es.notAnObject], manifest: null };
  let modules;
  try { modules = installedModules(); }
  catch { return { errors: [es.rolesUnreadable], manifest: null }; }
  const is = (v, t) => typeof v === t;
  const exact = (v, keys) => v && typeof v === "object" && !Array.isArray(v) && Object.keys(v).length === keys.length && keys.every((k) => Object.hasOwn(v, k));
  for (const k of Object.keys(m)) {
    if (["id", "uuid", "identidad"].includes(k)) errors.push(es.identityByRegistry(k));
    else if (!FIELDS.includes(k) && !["servidor", "area", "bloques"].includes(k)) errors.push(es.unknownField(k));
  }
  for (const k of FIELDS) if (!(k in m)) errors.push(es.missingField(k));
  if (Object.hasOwn(m, "area") && (!exact(m.area, ["id", "titulo"]) || typeof m.area.id !== "string" || !NAME.test(m.area.id) || typeof m.area.titulo !== "string" || !m.area.titulo.trim() || m.area.titulo.length > 40 || /oiksys|nexo|[\u0000-\u001f\u007f]/i.test(m.area.titulo) || (m.area.id === "estudio" && m.area.titulo !== "Estudio") || (m.area.id === "paid" && m.area.titulo !== "Paid Media"))) errors.push(es.area);
  if (Object.hasOwn(m, "bloques")) {
    if (!Array.isArray(m.bloques) || m.bloques.length > 4) errors.push(es.blockList);
    else {
      const ids = new Set(), docs = new Set();
      for (const b of m.bloques) {
        if (!exact(b, ["id", "titulo", "lugar", "documento", "alto"]) || typeof b.id !== "string" || !/^[a-z][a-z0-9-]{0,30}[a-z0-9]$/.test(b.id) || typeof b.titulo !== "string" || !b.titulo.trim() || b.titulo.length > 60 || /[\u0000-\u001f\u007f]/.test(b.titulo) || !["inicio", "cliente"].includes(b.lugar) || !["s", "m", "l"].includes(b.alto) || typeof b.documento !== "string" || !b.documento.endsWith(".html") || b.documento === "index.html" || b.documento.split("/").some(x => !/^[A-Za-z0-9_-][A-Za-z0-9._-]{0,127}$/.test(x) || x === "." || x === "..") || ids.has(b.id) || docs.has(b.documento)) errors.push(es.blockFields);
        ids.add(b?.id); docs.add(b?.documento);
      }
    }
  }
  if (m.schema !== "oiksys-modulo.v1") errors.push(es.schema);
  if (typeof m.nombre !== "string" || !NAME.test(m.nombre) || modules.reserved.has(m.nombre)) errors.push(es.name(m.nombre));
  if (!is(m.titulo, "string") || !m.titulo.trim() || m.titulo.length > 60) errors.push(es.title);
  if (/oiksys|nexo/i.test(m.titulo ?? "")) errors.push(es.titleProduct);
  if (!is(m.descripcion, "string") || !m.descripcion.trim() || m.descripcion.length > 280) errors.push(es.description);
  if (!["herramienta-ligera", "modulo-completo"].includes(m.tipo)) errors.push(es.type);
  if (m.tipo === "herramienta-ligera" && Object.hasOwn(m, "servidor")) errors.push(es.serverOnlyFull);
  if (m.tipo === "modulo-completo") {
    const d = m.datos_propios;
    const fields = ["base", "que", "datos_personales", "retencion_dias", "alcance", ...(d?.alcance === "cliente" ? ["clientes_de"] : [])];
    if (!exact(d, fields) || d.base !== "postgres" || typeof d.que !== "string" || !d.que.trim() || d.que.length > 280 || typeof d.datos_personales !== "boolean" || !Number.isInteger(d.retencion_dias) || d.retencion_dias < 1 || d.retencion_dias > 3650 || !["persona", "herramienta", "cliente"].includes(d.alcance) || (d.alcance === "cliente" && !modules.clients.includes(d.clientes_de))) errors.push(es.ownData);
    if (!exact(m.servidor, ["memoria_mb"]) || !Number.isInteger(m.servidor.memoria_mb) || m.servidor.memoria_mb < 64 || m.servidor.memoria_mb > 512) errors.push(es.serverMemory);
  }
  if (m.ruta !== `/m/${m.nombre}/`) errors.push(es.route(m.nombre));
  if (typeof m.version !== "string" || !SEMVER.test(m.version)) errors.push(es.version);
  if (!m.dueno || !is(m.dueno.nombre, "string") || !m.dueno.nombre.trim() || !is(m.dueno.correo, "string") || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(m.dueno.correo))
    errors.push(es.owner);
  if (!exact(m.dueno, ["nombre", "correo"]) || m.dueno.nombre?.length > 120 || m.dueno.correo?.length > 254) errors.push(es.ownerFields);
  if ([m.titulo, m.descripcion, m.dueno?.nombre, m.dueno?.correo].some((v) => typeof v === "string" && /[\u0000-\u001f\u007f]/.test(v))) errors.push(es.controlCharacters);
  if (m.tipo === "herramienta-ligera" && m.datos_propios !== null) errors.push(es.ownDataNull);
  const levels = ["personal", "grupo", "general"];
  if (!m.publicacion || !levels.includes(m.publicacion.nivel)) errors.push(es.level);
  else if (m.publicacion.nivel === "grupo" && !(Array.isArray(m.publicacion.roles) && m.publicacion.roles.length)) errors.push(es.rolesNeeded);

  if (levels.includes(m.publicacion?.nivel)) {
    const group = m.publicacion.nivel === "grupo";
    if (!exact(m.publicacion, group ? ["nivel", "roles"] : ["nivel"])) errors.push(es.publicationFields);
    if (group && Array.isArray(m.publicacion.roles)) {
      try {
        const roles = teamRoles();
        if (m.publicacion.roles.some((r) => !roles.includes(r))) errors.push(es.rolesValid(roles.join(", ")));
      } catch { errors.push(es.rolesUnreadable); }
    }
    if (m.publicacion.nivel !== "personal") {
      if (m.nombre === TEMPLATE.nombre) errors.push(es.sampleName);
      if (m.titulo === TEMPLATE.titulo) errors.push(es.sampleTitle);
      if (m.descripcion === TEMPLATE.descripcion) errors.push(es.sampleDescription);
      if (typeof m.dueno?.correo === "string" && /\.invalid$/i.test(m.dueno.correo)) errors.push(es.sampleEmail);
    }
  }
  if (Array.isArray(m.capacidades) && m.capacidades.length > 50) errors.push(es.capabilitiesMax);
  if (!Array.isArray(m.permisos) || m.permisos.length > 50) errors.push(es.permissionsList);
  const permissions = new Set();
  const seen = new Set();
  for (const c of Array.isArray(m.capacidades) ? m.capacidades : (errors.push(es.capabilitiesList), [])) {
    if (!exact(c, ["id", "version"]) || typeof c.id !== "string" || !/^[a-z][a-z0-9-]*\.[a-z][a-z0-9-]*$/.test(c.id) || typeof c.version !== "string" || !/^[1-9][0-9]{0,3}$/.test(c.version)) errors.push(es.capabilityFields);
    const cap = catalogue.capabilities.find((x) => x.id === c?.id && x.version === c?.version);
    const other = catalogue.capabilities.find((x) => x.id === c?.id);
    if (!cap && other) errors.push(es.capabilityVersion(c.id, c.version));
    else if (!cap && ["clientes.listar", "anuncios.muro"].includes(c?.id)) errors.push(es.capabilityUnpublished(c.id));
    else if (!cap) errors.push(es.capabilityUnknown(c?.id));
    else {
      cap.permisos.forEach((p) => permissions.add(p));
      if (cap.estabilidad !== "estable" && m.publicacion?.nivel !== "personal") errors.push(es.capabilityTrial(c.id));
    }
    if (seen.has(c?.id)) errors.push(es.capabilityRepeated(c?.id));
    seen.add(c?.id);
  }
  const requested = Array.isArray(m.permisos) ? m.permisos : [];
  if (requested.some((p) => typeof p !== "string" || !/^[a-z][a-z0-9-]*:[a-z][a-z0-9-]*$/.test(p)) || new Set(requested).size !== requested.length) errors.push(es.permissionsFormat);
  const expected = [...permissions].sort();
  if (JSON.stringify(requested) !== JSON.stringify(expected))
    errors.push(es.permissionsExact(JSON.stringify(expected)));
  return { errors, manifest: m };
}

function checkContinuity(dir, manifest, rename) {
  const git = (...args) => spawnSync("git", ["-c", "core.fsmonitor=false", "-c", "protocol.allow=never", ...args], { cwd: dir, encoding: "utf8", env: { ...process.env, GIT_NO_LAZY_FETCH: "1" } });
  // Git itself says where the folder is inside its repository: comparing paths fails when one goes through a link, like
  // the temporary folder of a Mac.
  const prefix = git("rev-parse", "--show-prefix");
  if (prefix.status !== 0 || git("rev-parse", "--verify", "origin/main").status !== 0)
    return { errors: [], note: es.noGit };
  const rel = prefix.stdout.replace(/\r?\n$/, "") + "oiksys-modulo.json";
  const entry = git("ls-tree", "--full-tree", "-r", "--name-only", "origin/main", "--", rel);
  if (entry.status !== 0) return { errors: [es.cannotListMain] };
  if (!entry.stdout.trim()) return { errors: [], note: es.noManifestInMain };
  const previous = git("show", `origin/main:${rel}`);
  if (previous.status !== 0) return { errors: [es.cannotReadMain] };
  let base;
  try { base = JSON.parse(previous.stdout); } catch { return { errors: [es.mainNotJson] }; }
  if (!base || typeof base !== "object" || typeof base.nombre !== "string" || typeof base.ruta !== "string") return { errors: [es.mainInvalid] };
  if (!manifest || (base.nombre === manifest.nombre && base.ruta === manifest.ruta)) return { errors: [] };
  const message = es.renameLoses;
  return rename ? { errors: [], warnings: [message] } : { errors: [es.renamed(message)] };
}

// 3 · Reads ------------------------------------------------------------------------------------------------------

const NETWORK = [
  [/\bfetch\s*\(/, "fetch()"], [/\bXMLHttpRequest\b/, "XMLHttpRequest"], [/\bWebSocket\b/, "WebSocket"],
  [/\bEventSource\b/, "EventSource"], [/\bsendBeacon\b/, "sendBeacon"], [/\bimportScripts\b/, "importScripts"],
  [/\bnew\s+(Shared)?Worker\s*\(/, "Worker"], [/\bserviceWorker\b/, "serviceWorker"], [/\bdocument\s*\.\s*cookie\b/, "document.cookie"],
  [/\bpostMessage\s*\(/, "postMessage"],
];
// What the frame of a tool does not let through or does in another way, by the notice that says it (oiksys-caja.v1, «What
// stops, and what it says»). Whoever writes the page hears it here, before anybody opens it.
const STOPS = [
  [/\bwindow\s*\.\s*open\s*\(/, "window"], [/\btarget\s*=\s*\{?\s*["'`]_blank/, "link"], [/<a\b[^>]*\sdownload\b|\.\s*download\s*=/, "download"],
  [/\b(?:localStorage|sessionStorage|indexedDB)\b/, "storage"], [/(?<![\w$.]|function\s)(?:window\s*\.\s*)?(?:alert|confirm|prompt)\s*\(/, "dialog"],
  [/<(?:iframe|object|embed)\b/, "embed"], [/\bclipboard\s*\.\s*read/, "paste"],
];
const INTERNAL_PATH = /["'`][^"'`]*\/(api|internal|_shell|_sim)\/[^"'`]*["'`]/;

export function checkReads(dir, manifest) {
  const errors = [];
  const warnings = [];
  const declared = new Set((Array.isArray(manifest?.capacidades) ? manifest.capacidades : []).map((c) => c?.id));
  const used = new Set();
  let usesActions = false;
  for (const rel of listFiles(path.join(dir, "src"), (f) => CODE.test(f) && !TEST_FILE.test(f)).map((r) => path.join("src", r))) {
    const t = stripComments(read(dir, rel));
    for (const [re, what] of NETWORK) {
      const m = t.match(re);
      if (m) errors.push(es.network(rel, line(t, m.index), what));
    }
    for (const [re, what] of STOPS) {
      const m = t.match(re);
      if (m) warnings.push(es.stops(rel, line(t, m.index), frame.notices[what]));
    }
    const r = t.match(INTERNAL_PATH);
    if (r) errors.push(es.handWrittenPath(rel, line(t, r.index)));
    for (const m of t.matchAll(/\b(readCapability|useCapability|capabilityPath|proposeAction)\s*(<[^>]*>)?\s*\(\s*([^,)\s]*)/g)) {
      if (m[1] === 'proposeAction') usesActions = true;
      const lit = m[3].match(/^["'`]([a-z0-9.-]+)["'`]$/);
      if (!lit) {
        errors.push(es.idNotLiteral(rel, line(t, m.index), m[1]));
        continue;
      }
      used.add(lit[1]);
      if (!declared.has(lit[1])) errors.push(es.undeclared(rel, line(t, m.index), lit[1]));
    }
  }
  if (usesActions) {
    const tests = listFiles(path.join(dir, 'src'), f => TEST_FILE.test(f)).map(f => testCode(read(dir, path.join('src', f)))).join('\n');
    if (!/(?:expect|assert)[\s\S]{0,500}cancelada_por_persona/.test(tests)) errors.push(es.testCancelled);
    if (!/(?:expect|assert)[\s\S]{0,500}vista_previa_desactualizada/.test(tests)) errors.push(es.testStale);
  }
  if (manifest?.tipo !== "modulo-completo") {
    for (const rel of listFiles(path.join(dir, "src"), (f) => CODE.test(f) && !TEST_FILE.test(f))) {
      if (/\b(?:callOwnApi|useOwnApi)\b/.test(stripComments(read(dir, path.join("src", rel))))) errors.push(es.ownApiOnlyFull(rel));
    }
  }
  for (const id of declared) if (!used.has(id)) warnings.push(es.unusedCapability(id));
  return { errors, warnings };
}

// B2: migrations and the server's direct imports are reviewed again before publication.
export function checkServer(dir) {
  const errors = [];
  const migrationDir = path.join(dir, "migrations");
  const files = existsSync(migrationDir) ? readdirSync(migrationDir).sort() : [];
  if (!files.length) errors.push(es.noMigrations);
  for (const [i, file] of files.entries()) {
    if (!new RegExp(`^${String(i + 1).padStart(4, "0")}_[a-z0-9_]+\\.sql$`).test(file)) { errors.push(es.migrationNumber(file)); continue; }
    const sql = readFileSync(path.join(migrationDir, file), "utf8")
      .replace(/'(?:[^']|'')*'|--[^\n]*|\/\*[\s\S]*?\*\//g, (m) => m[0] === "'" ? m : " "); // «--» inside a text is not a comment
    if (/\b(?:DROP|RENAME|TRUNCATE)\b|\bALTER\b[\s\S]*?\bTYPE\b/i.test(sql)) errors.push(es.migrationAdditive(file));
  }
  const sources = listFiles(path.join(dir, "server"), (f) => CODE.test(f));
  if (!sources.some((f) => !TEST_FILE.test(f))) errors.push(es.noServerCode);
  const testFiles = sources.filter((f) => TEST_FILE.test(f)).map((f) => read(dir, path.join("server", f)));
  const names = testFiles.flatMap(testsOf).map((t) => t.fullName);
  if (![/isolation/i, /retention/i].every((word) => names.some((name) => word.test(name)))) errors.push(es.noServerTests);
  if (/\b(?:test|it|describe)\s*\.\s*(?:skip|todo)|\b(?:t|context)\s*\.\s*skip\s*\(/.test(testFiles.map(testCode).join("\n"))) errors.push(es.skippedServerTests);
  for (const file of sources.filter((f) => !TEST_FILE.test(f))) {
    const source = stripComments(read(dir, path.join("server", file)));
    if (/\b(?:fetch|require)\s*\(|\bimport\s*\(/.test(source)) errors.push(es.serverForbiddenCall(file));
    for (const match of source.matchAll(/\b(?:from\s*|import\s*)["']([^"']+)["']/g)) {
      const name = match[1];
      const relative = name.startsWith(".") && name !== "../oiksys/server/index.mjs";
      const destination = path.resolve(dir, "server", path.dirname(file), name);
      const insideServer = destination.startsWith(path.resolve(dir, "server") + path.sep);
      const safeBuiltin = /^(?:node:)?(?:crypto|url|fs(?:\/promises)?)$/.test(name);
      if ((relative && !insideServer) || (!name.startsWith(".") && !safeBuiltin && name !== "postgres" && name !== "oiksys/server")) errors.push(es.serverForbiddenImport(file, name));
    }
  }
  return { errors };
}

// 4 · No CDN ----------------------------------------------------------------------------------------------------------

const EXTERNAL_URL = /\b(?:https?:)?\/\/(?!www\.w3\.org\/)[a-z0-9.-]+\.[a-z]{2,}[^\s"'`)]*/i;

export function checkNoCdn(dir) {
  const errors = [];
  const files = [
    ...(existsSync(path.join(dir, "index.html")) ? ["index.html"] : []),
    ...listFiles(path.join(dir, "src"), (f) => /\.(m?[jt]sx?|css|html|svg)$/.test(f) && !TEST_FILE.test(f)).map((r) => path.join("src", r)),
  ];
  for (const rel of files) {
    const t = CODE.test(rel) ? stripComments(read(dir, rel)) : read(dir, rel);
    const m = t.match(EXTERNAL_URL);
    if (m) errors.push(es.otherServer(rel, line(t, m.index), m[0].slice(0, 60)));
    if (/\.html$/.test(rel)) errors.push(...page(dir, rel));
  }
  if (existsSync(path.join(dir, "index.html"))) {
    const html = read(dir, "index.html");
    errors.push(...csp(html, "index.html", { development: true }));
  }
  return { errors };
}

/** What the portal would not serve: the same check, so that it is known here and not after publishing. */
function page(dir, rel, name = rel) {
  const bytes = readFileSync(path.join(dir, rel)), { problem, index, word } = readDocument(bytes);
  return problem ? [es.page[problem](name, line(bytes.toString("utf8"), index), word)] : [];
}

/** What the shell's CSP does not allow in a page: inline scripts and styles. */
function csp(original, rel, { development = false } = {}) {
  const errors = [];
  const html = original.replace(/<!--[\s\S]*?-->/g, (c) => c.replace(/[^\n]/g, " "));
  for (const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    if (!/\bsrc\s*=/.test(m[1]) && m[2].trim()) errors.push(es.inlineScript(rel, line(html, m.index)));
    const src = m[1].match(/\bsrc\s*=\s*["']([^"']+)["']/)?.[1];
    if (src && /^(https?:)?\/\//i.test(src)) errors.push(es.scriptOtherServer(rel, line(html, m.index), src));
  }
  for (const m of html.matchAll(/<link\b[^>]*\bhref\s*=\s*["']([^"']+)["']/gi))
    if (/^(https?:)?\/\//i.test(m[1])) errors.push(es.linkOtherServer(rel, line(html, m.index), m[1]));
  for (const m of html.matchAll(/<style\b/gi)) errors.push(es.inlineStyle(rel, line(html, m.index)));
  for (const m of html.matchAll(/\sstyle\s*=\s*["']/gi)) errors.push(es.styleAttribute(rel, line(html, m.index)));
  if (!development && /\son[a-z]+\s*=/i.test(html)) errors.push(es.onAttributes(rel));
  return errors;
}

/** The build: no page, stylesheet or script asks another server for anything, and nothing is inline. */
export function checkBuild(dir, manifest = {}) {
  const errors = [];
  let firstInvalidFile;
  const dist = path.join(dir, "dist");
  if (!existsSync(path.join(dist, "index.html"))) return { errors: [es.noBuild] };
  // Source exclusions do not apply to the bytes a browser will receive.
  const files = listFiles(dist, f => /\.(html|m?js|css)$/i.test(f), dist, new Set());
  for (const rel of files) {
    const t = readFileSync(path.join(dist, rel), "utf8");
    if (/\.html$/i.test(rel)) {
      errors.push(...csp(t, `dist/${rel}`), ...page(dist, rel, `dist/${rel}`));
    }
    if (/\.css$/i.test(rel)) {
      const m = t.match(/(@import\s+(url\()?["']?|url\(\s*["']?)(https?:)?\/\/[^)"'\s]+/i);
      if (m) errors.push(es.buildAsksOther(rel, m[0].slice(0, 60)));
    }
    if (/\.m?js$/i.test(rel)) {
      const m = t.match(/\b(import\s*(?:\(\s*)?|from\s*)["'](https?:)?\/\/[^"']+["']/i);
      if (m) errors.push(es.buildImportsOther(rel, m[0].slice(0, 60)));
    }
    if (errors.length) firstInvalidFile ??= rel;
  }
  const blocks = Array.isArray(manifest.bloques) ? manifest.bloques : [];
  for (const b of blocks) {
    if (typeof b?.documento !== "string" || b.documento.split("/").some(x => !/^[A-Za-z0-9_-][A-Za-z0-9._-]{0,127}$/.test(x) || x === "." || x === "..")) continue;
    const document = path.join(dist, b.documento);
    if (!existsSync(document) || !lstatSync(document).isFile()) errors.push(es.blockDocumentMissing(b.id, b.documento));
    for (const rel of files) {
      if (rel === b.documento) continue;
      const text = read(dist, rel);
      const refs = [...text.matchAll(/["'`]([^"'`\s<>]+)["'`]/g)].map(m => m[1]);
      const linksBlock = text.includes(b.documento) || refs.some(ref => {
        try {
          const url = new URL(ref, `https://tool.invalid/${rel}`);
          const pathname = decodeURIComponent(url.pathname);
          return url.origin === "https://tool.invalid" && (pathname === `/${b.documento}` || (manifest.ruta && pathname === `${manifest.ruta}${b.documento}`));
        } catch { return false; }
      });
      if (linksBlock) {
        firstInvalidFile ??= rel;
        errors.push(es.blockLinked(b.id, rel));
      }
    }
  }
  return { errors, firstInvalidFile };
}

// 5 · Dependencies --------------------------------------------------------------------------------------------------

export function checkDependencies(dir) {
  const errors = [];
  let pkg;
  try {
    pkg = JSON.parse(read(dir, "package.json"));
  } catch {
    return { errors: [es.packageJson] };
  }
  if (!existsSync(path.join(dir, "pnpm-lock.yaml"))) errors.push(es.noLockfile);
  if (existsSync(path.join(dir, "package-lock.json")) || existsSync(path.join(dir, "yarn.lock"))) errors.push(es.onlyPnpm);
  if (!/^pnpm@\d+\.\d+\.\d+\+sha512\.[0-9a-f]{128}$/.test(pkg.packageManager ?? "")) errors.push(es.packageManager);
  for (const section of ["dependencies", "devDependencies", "optionalDependencies"]) {
    for (const [n, v] of Object.entries(pkg[section] ?? {}))
      if (!EXACT.test(v)) errors.push(es.exactVersion(section, n, v));
  }
  for (const s of ["preinstall", "install", "postinstall", "prepare", "prepublish"]) if (pkg.scripts?.[s]) errors.push(es.installScript(s));
  const ws = existsSync(path.join(dir, "pnpm-workspace.yaml")) ? read(dir, "pnpm-workspace.yaml").replace(/(^|\s)#[^\n]*/g, "$1") : "";
  const age = Number(ws.match(/^minimumReleaseAge:\s*(\d+)\s*$/m)?.[1]);
  if (!(age >= MIN_RELEASE_AGE)) errors.push(es.releaseAge(MIN_RELEASE_AGE));
  if (/^\s*dangerouslyAllowAllBuilds:\s*true/m.test(ws) || /^\s*onlyBuiltDependencies:/m.test(ws)) errors.push(es.noBuildScripts);
  if (/^allowBuilds:[ \t]*(?!\{\s*\}\s*$)\S/m.test(ws)) errors.push(es.allowBuildsInline);
  const builds = ws.match(/^allowBuilds:\s*\n((?:[ \t]+.*\n?)*)/m)?.[1] ?? "";
  for (const m of builds.matchAll(/^\s+([^:\s]+):\s*(\S+)/gm)) if (m[2] !== "false") errors.push(es.allowBuilds(m[1]));
  // The same versions @oiksys/ui asks for: a single React, and what was tried with the design system.
  const ui = path.join(dir, "oiksys", "ui", "package.json");
  if (existsSync(ui)) {
    for (const [n, v] of Object.entries(JSON.parse(readFileSync(ui, "utf8")).peerDependencies ?? {}))
      if (pkg.dependencies?.[n] !== v) errors.push(es.uiVersion(n, v));
  }
  return { errors };
}

// 6 · Secrets ------------------------------------------------------------------------------------------------------

const SECRETS = [
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, es.secretPrivateKey],
  [/\b(ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{30,}/, es.secretGithub],
  [/\bgithub_pat_[A-Za-z0-9_]{30,}/, es.secretGithub],
  [/\bsk-ant-[A-Za-z0-9_-]{20,}/, es.secretAnthropic],
  [/\bsk-(proj-)?[A-Za-z0-9]{20,}/, es.secretOpenai],
  [/\bAKIA[0-9A-Z]{16}\b/, es.secretAws],
  [/\bxox[abprs]-[A-Za-z0-9-]{10,}/, es.secretSlack],
  [/\bplane_api_[A-Za-z0-9]{10,}/, es.secretPlane],
  [/\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/, es.secretJwt],
  [/\bBearer\s+[A-Za-z0-9._~+/-]{20,}/, es.secretBearer],
  [/(password|passwd|contraseña|secret|api[_-]?key|token)\s*[:=]\s*["'][^"'\s]{8,}["']/i, es.secretWritten],
];
const SECRET_FILES = /(^|[\\/])(\.env(\..+)?|.+\.pem|.+\.key|id_(rsa|ed25519|ecdsa)[^\\/]*|.+\.p12|.+\.pfx)$/i;

// The collector checks earlier commits directly from their bytes, including files with NULs and large builds.
export function secretErrors(rel, buf) {
  const errors = [];
  if (buf.includes(Buffer.from("oks_pat_"))) errors.push(es.personalToken(rel));
  if (SECRET_FILES.test(rel) && !/\.env\.example$/i.test(rel)) errors.push(es.secretFile(rel));
  const t = buf.toString("utf8");
  if (/(^|[\\/])\.npmrc$/i.test(rel) && /_authToken/i.test(t)) errors.push(es.npmToken(rel));
  for (const [re, what] of SECRETS) {
    const m = t.match(re);
    if (m) errors.push(es.looksLike(rel, line(t, m.index), what));
  }
  return errors;
}

export function checkSecrets(dir) {
  const errors = [];
  for (const rel of listFiles(dir, () => true, dir, new Set([".git", "node_modules"]))) {
    const file = path.join(dir, rel);
    if (!lstatSync(file).isFile()) { errors.push(es.specialFile(rel)); continue; }
    errors.push(...secretErrors(rel, readFileSync(file)));
  }
  return { errors };
}

// All together --------------------------------------------------------------------------------------------------------

// These are the programs of the tool and of its packages. The sign-in to GitHub, if the kit was given one, is not for them.
const SIGN_IN = new Set(["GH_TOKEN", "GITHUB_TOKEN", "GH_ENTERPRISE_TOKEN", "GITHUB_ENTERPRISE_TOKEN"]);
const withoutSignIn = () => Object.fromEntries(Object.entries(process.env).filter(([name]) => !SIGN_IN.has(name.toUpperCase())));
function run(dir, command, args) {
  const r = spawnSync(command, args, { cwd: dir, encoding: "utf8", ...(process.platform === "win32" ? { shell: true } : {}), env: { ...withoutSignIn(), OIKSYS_DEVKIT: DEVKIT, CI: "1", FORCE_COLOR: "0", NO_COLOR: "1" } });
  const output = `${r.stdout ?? ""}${r.stderr ?? ""}`.replace(/\x1b\[[0-9;]*m/g, "").trim();
  return { ok: r.status === 0, output: r.error ? String(r.error) : output };
}

/** The title of an area is shared: a warning when the published one is another. */
export function areaWarnings(area, snapshot) {
  const title = snapshot[area?.id];
  return title && title !== area.titulo ? [es.areaTitle(area.id, title)] : [];
}

/**
 * @param {string} dir the tool's folder
 * @param {{quick?: boolean, rename?: boolean, report?: (line: string) => void}} options
 * @returns {Promise<{ok: boolean, results: Array<{name: string, errors: string[], warnings?: string[], note?: string}>}>}
 */
export async function check(dir, { quick = false, rename = false, report = () => {} } = {}) {
  dir = path.resolve(dir);
  const results = [];
  const step = (name, r) => {
    results.push({ name, ...r });
    report(`${r.errors.length ? "✘" : "✔"} ${es.steps[name]}${r.errors.length ? "" : r.note ? ` · ${r.note}` : ""}`);
    for (const e of r.errors) report(`    ${e}`);
    for (const a of r.warnings ?? []) report(es.warning(a));
  };
  report(es.checking(dir));
  const { errors, manifest } = checkManifest(dir);
  const publishedAreas = JSON.parse(read(DEVKIT, "catalogue/published-areas.json"));
  const area = manifest?.area;
  step("manifest", { errors, warnings: areaWarnings(area, publishedAreas) });
  step("continuity", checkContinuity(dir, manifest, rename));
  const differences = oiksysDifferences(dir);
  step("oiksys", { errors: differences.length ? [...differences.slice(0, 20), ...(differences.length > 20 ? [es.more(differences.length - 20)] : []), es.notByHand] : [] });
  step("reads", checkReads(dir, manifest));
  if (manifest?.tipo === "modulo-completo") {
    const server = checkServer(dir);
    server.warnings = [es.partialIsolation];
    step("server", server);
  }
  if (Array.isArray(manifest?.bloques) && manifest.bloques.length) {
    const names = listFiles(dir, f => TEST_FILE.test(f)).flatMap(f => testsOf(read(dir, f))).map(t => t.name);
    const missing = manifest.bloques.filter(b => typeof b?.id === "string" && !names.some(name => name.includes(BLOCK_TEST(b.id))));
    step("block-tests", { errors: missing.map(b => es.blockTestMissing(b.id, BLOCK_TEST(b.id))) });
  }
  step("no-cdn", checkNoCdn(dir));
  step("dependencies", checkDependencies(dir));
  step("secrets", checkSecrets(dir));

  if (!quick) {
    const pnpmVersion = spawnSync("pnpm", ["--version"], { cwd: dir, encoding: "utf8", env: withoutSignIn() });
    const noPnpm = pnpmVersion.status !== 0;
    let version;
    try { version = JSON.parse(read(dir, "package.json")).packageManager?.match(/^pnpm@(\d+\.\d+\.\d+)/)?.[1]; } catch {}
    const batch = [
      ["install", "pnpm", ["install", "--frozen-lockfile", "--ignore-scripts"]],
      ["types", "pnpm", ["run", "typecheck"]],
      ["tests", "pnpm", ["run", "test"]],
      ...(manifest?.tipo === "modulo-completo" ? [["server-tests", "node", ["--test", ...listFiles(path.join(dir, "server"), (f) => TEST_FILE.test(f)).map((f) => path.join("server", f))]]] : []),
      ["build", "pnpm", ["run", "build"]],
    ];
    for (const [name, command, args] of batch) {
      const r = noPnpm && command === "pnpm" && version
        ? run(dir, "npx", ["-y", `pnpm@${version}`, ...args])
        : run(dir, command, args);
      const summary = name === "tests" ? r.output.match(/Tests\s+[^\n]+/)?.[0]?.replace(/\s+/g, " ") : undefined;
      const omitted = (name === "server-tests" && /(?:ℹ|#)\s*(?:skipped|todo)\s+[1-9]/i.test(r.output)) ||
        (name === "tests" && manifest?.bloques?.length && /Tests[^\n]*(?:skipped|todo)/i.test(r.output));
      step(name, { errors: r.ok && !omitted ? [] : [omitted ? es.skippedTests : r.output.split("\n").slice(-25).join("\n    ")], note: summary });
      if (!r.ok || omitted) break;
    }
    if (results.at(-1).name === "build" && !results.at(-1).errors.length) {
      step("build-no-cdn", checkBuild(dir, manifest));
      if (manifest?.tipo === "modulo-completo" && !results.at(-1).errors.length) {
        const fingerprint = () => {
          const hash = createHash("sha256");
          for (const file of listFiles(dir, () => true, dir, new Set(["node_modules", ".git"])).sort()) {
            hash.update(file).update("\0").update(readFileSync(path.join(dir, file))).update("\0");
          }
          return hash.digest("hex");
        };
        try {
          const before = fingerprint();
          const r = run(dir, "node", [path.join(DEVKIT, "check/isolation.mjs"), dir, manifest.nombre]);
          const after = fingerprint();
          const errors = [];
          if (!r.ok || !r.output.split("\n").includes("isolation complete")) errors.push(r.output || es.isolationIncomplete);
          if (before !== after) errors.push(es.filesChanged);
          step("isolation", { errors });
        } catch (error) { step("isolation", { errors: [es.fingerprintFailed(error.message)] }); }
      }
    }
  }
  const ok = results.every((r) => !r.errors.length);
  report(ok ? es.passed(quick) : es.failed);
  return { ok, results };
}
