// Validate a private copy of the exact bytes that will be registered. The
// administrator never installs packages or runs the tool's code here.
import { constants } from "node:fs";
import { lstat, mkdir, mkdtemp, open, readdir, readlink, rename, rm, writeFile } from "node:fs/promises";
import { extname, join } from "node:path";
import { comprobarBuild, comprobarManifiesto, comprobarSecretos } from "../../devkit/comprobar/comprobar.mjs";
import { documentoAdmisible, NOMBRE, SEGMENTO, TIPOS, validarManifiesto } from "../../src/herramientas.mjs";
import { bundleDigest } from "../../src/tool-registry.mjs";

const FILE = "oiksys-modulo.json";
const check = (ok, code) => { if (!ok) throw new Error(code); };
async function regularFile(path) {
  const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    check((await file.stat()).isFile(), "invalid_bundle_entry");
    return await file.readFile();
  } finally { await file.close(); }
}

async function copyBuild(source, target) {
  check((await lstat(source)).isDirectory(), "invalid_build_directory");
  await mkdir(target);
  for (const entry of await readdir(source, { withFileTypes: true })) {
    const name = entry.name, from = join(source, name), to = join(target, name);
    if (name === ".vite" && entry.isDirectory()) continue; // Vite build metadata is never served.
    check(SEGMENTO.test(name) && name !== FILE && name !== "node_modules", "invalid_bundle_name");
    if (entry.isDirectory()) { await copyBuild(from, to); continue; }
    const ext = extname(name).toLowerCase();
    check(entry.isFile() && Object.hasOwn(TIPOS, ext), "invalid_bundle_entry");
    const bytes = await regularFile(from);
    if (ext === ".html") check(name.endsWith(".html") && documentoAdmisible(bytes) !== null, "invalid_html");
    await writeFile(to, bytes, { flag: "wx" });
  }
}

export async function withBundle(root, source, b2, use) {
  const stage = await mkdtemp(join(root, ".incoming-"));
  try {
    const dist = join(stage, "dist");
    check((await lstat(source)).isDirectory(), "invalid_source");
    const raw = await regularFile(join(source, FILE));
    new TextDecoder("utf-8", { fatal: true }).decode(raw);
    await writeFile(join(stage, FILE), raw);
    const { errores, manifiesto } = comprobarManifiesto(stage);
    const manifest = validarManifiesto(manifiesto, { b2 });
    check(!errores.length && manifest, "invalid_manifest");
    check(manifest.publicacion.nivel !== "personal", "personal_tool");
    await copyBuild(join(source, "dist"), dist);
    for (const name of ["index.html", ...(manifest.bloques ?? []).map(b => b.documento)]) {
      check((await lstat(join(dist, name)).catch(() => null))?.isFile(), "missing_document");
    }
    check(!comprobarSecretos(stage).errores.length, "secret_in_bundle");
    check(!comprobarBuild(stage, manifest).errores.length, "invalid_build");
    await rename(join(stage, FILE), join(dist, FILE));
    return await use({ manifest, dist, digest: await bundleDigest(dist) });
  } finally { await rm(stage, { recursive: true, force: true }); }
}

// Check active links under the same registry lock as the switch. Any unreadable
// active manifest leaves the area assignment unknown, so refuse the change.
export async function checkArea(root, name, area) {
  if (!area) return;
  for (const other of await readdir(root)) {
    if (other === name || !NOMBRE.test(other)) continue;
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
