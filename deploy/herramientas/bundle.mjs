// Validate a private copy of the exact bytes that will be registered. The
// administrator never installs packages or runs the tool's code here.
import { constants } from "node:fs";
import { chmod, lstat, mkdir, mkdtemp, open, readdir, readlink, rename, rm, writeFile } from "node:fs/promises";
import { extname, join } from "node:path";
import { parse } from "parse5";
import { checkBuild, checkManifest, checkSecrets } from "../../devkit/check/check.mjs";
import { admissibleDocument, TOOL_NAME, SEGMENT, MIME_TYPES, validateManifest } from "../../src/tools.mjs";
import { bundleDigest } from "../../src/tool-registry.mjs";

const FILE = "oiksys-modulo.json";
const check = (ok, code) => { if (!ok) throw new Error(code); };
// Only a relative path from the validated build may accompany an error code.
export function isBuildDiagnostic(message) {
  const match = /^(?:missing_asset|invalid_build): (.+)$/.exec(message);
  return !!match && match[1].split("/").every(part => SEGMENT.test(part));
}

async function regularFile(path) {
  const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    check((await file.stat()).isFile(), "invalid_bundle_entry");
    return await file.readFile();
  } finally { await file.close(); }
}

// Resolve each reference against the file containing it. The frame supplies its own assets.
function resources(path, route, files) {
  const origin = "https://portal.invalid";
  const base = new URL(route + path, origin);
  return value => {
    const url = URL.parse(value, base);
    check(url, "invalid_build: " + path);
    if (url.protocol === "data:") return;
    check(url.origin === origin, "invalid_build: " + path);
    if (/^\/(?:_shell\/v1\/|_frame\/v1\/|brand\/|(?:styles\.css|nexo-ui\.css|manifest\.webmanifest)$)/.test(url.pathname)) return;
    check(url.pathname.startsWith(route) && files.has(url.pathname.slice(route.length)), "missing_asset: " + path);
  };
}

// Ordinary navigation is not a fetch.
function checkDocument(html, resource) {
  const nodes = [parse(html)];
  while (nodes.length) {
    const node = nodes.pop();
    for (const child of node.childNodes ?? []) nodes.push(child);
    if (node.content) nodes.push(node.content);
    for (const { name, value } of node.attrs ?? []) {
      if (name === "src" || name === "poster" || (name === "data" && node.tagName === "object")
        || (name === "href" && ["link", "image", "use", "script"].includes(node.tagName))) resource(value);
      if (name === "srcset" || name === "imagesrcset") {
        // A data URL can contain commas. A descriptor, when present, ends at the next comma.
        for (const match of value.matchAll(/(?:^|,)\s*(data:\S+|[^,\s]+)[^,]*/gi)) resource(match[1]);
      }
    }
  }
}

// Parse the built JavaScript without loading it. Checking every script once covers
// nested imports, cycles and lazy chunks without following a graph recursively.
async function checkScript(bytes, path, resource) {
  const { default: ts } = await import("typescript");
  const invalid = "invalid_build: " + path;
  const source = ts.createSourceFile(path, bytes.toString("utf8"), ts.ScriptTarget.Latest, false, ts.ScriptKind.JS);
  check(!source.parseDiagnostics.length, invalid);
  // A minifier can emit thousands of calls in one deeply nested comma expression.
  const pending = [source];
  while (pending.length) {
    const node = pending.pop();
    let specifier;
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) specifier = node.moduleSpecifier;
    if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) specifier = node.arguments[0];
    if (specifier && ts.isStringLiteralLike(specifier)) {
      check(/^(?:\.\.?\/|\/|[a-z][a-z0-9+.-]*:)/i.test(specifier.text), invalid);
      resource(specifier.text);
    }
    ts.forEachChild(node, child => { pending.push(child); });
  }
}

async function copyBuild(source, target, files, documents, prefix = "") {
  check((await lstat(source)).isDirectory(), "invalid_build_directory");
  await mkdir(target);
  await chmod(target, 0o755);
  for (const entry of await readdir(source, { withFileTypes: true })) {
    const name = entry.name, from = join(source, name), to = join(target, name);
    if (name === ".vite" && entry.isDirectory()) continue; // Vite build metadata is never served.
    check(SEGMENT.test(name) && name !== FILE && name !== "node_modules", "invalid_bundle_name");
    const path = prefix + name;
    if (entry.isDirectory()) { await copyBuild(from, to, files, documents, path + "/"); continue; }
    const ext = extname(name).toLowerCase();
    check(entry.isFile() && Object.hasOwn(MIME_TYPES, ext), "invalid_bundle_entry");
    const bytes = await regularFile(from);
    if (ext === ".html") {
      const html = admissibleDocument(bytes);
      check(name.endsWith(".html") && html !== null, "invalid_html");
      documents.set(path, html);
    }
    await writeFile(to, bytes, { flag: "wx" });
    await chmod(to, 0o644);
    files.add(path);
  }
}

export async function stageBundle(root, source, b2) {
  const stage = await mkdtemp(join(root, ".incoming-"));
  // Cleanup cannot undo a successful activation or replace its result.
  const cleanup = () => rm(stage, { recursive: true, force: true }).catch(() => console.error("staging_cleanup_failed"));
  try {
    await chmod(stage, 0o700);
    const dist = join(stage, "dist");
    check((await lstat(source)).isDirectory(), "invalid_source");
    const raw = await regularFile(join(source, FILE));
    new TextDecoder("utf-8", { fatal: true }).decode(raw);
    await writeFile(join(stage, FILE), raw);
    await chmod(join(stage, FILE), 0o644);
    const { errors, manifest: sourceManifest } = checkManifest(stage);
    const manifest = validateManifest(sourceManifest, { b2 });
    check(!errors.length && manifest, "invalid_manifest");
    check(manifest.publicacion.nivel !== "personal", "personal_tool");
    const files = new Set(), documents = new Map();
    await copyBuild(join(source, "dist"), dist, files, documents);
    for (const name of ["index.html", ...(manifest.bloques ?? []).map(b => b.documento)]) {
      check(documents.has(name), "missing_document");
    }
    for (const [path, html] of documents) checkDocument(html, resources(path, manifest.ruta, files));
    for (const path of files) if (extname(path).toLowerCase() === ".js")
      await checkScript(await regularFile(join(dist, path)), path, resources(path, manifest.ruta, files));
    check(!checkSecrets(stage).errors.length, "secret_in_bundle");
    const build = checkBuild(stage, manifest);
    check(!build.errors.length, build.firstInvalidFile ? "invalid_build: " + build.firstInvalidFile : "invalid_build");
    await rename(join(stage, FILE), join(dist, FILE));
    return { manifest, dist, digest: await bundleDigest(dist), cleanup };
  } catch (error) {
    await cleanup();
    throw error;
  }
}

// Check active links under the same registry lock as the switch. Any unreadable
// active manifest leaves the area assignment unknown, so refuse the change.
export async function checkArea(root, name, area) {
  if (!area) return;
  for (const other of await readdir(root)) {
    if (other === name || !TOOL_NAME.test(other)) continue;
    const directory = join(root, other);
    check((await lstat(directory)).isDirectory(), "invalid_tool_directory");
    let version;
    try { version = await readlink(join(directory, "actual")); }
    catch (error) { if (error.code === "ENOENT") continue; throw error; }
    check(/^\d{1,6}\.\d{1,6}\.\d{1,6}$/.test(version) && (await lstat(join(directory, version))).isDirectory(), "invalid_active_version");
    const active = JSON.parse(await regularFile(join(directory, version, FILE)));
    check(active.area?.id !== area.id || active.area.titulo === area.titulo, "area_title_conflict");
  }
}
