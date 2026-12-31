import { lstat, readFile, readlink, realpath } from "node:fs/promises";
import { join } from "node:path";
import { connect } from "./db.mjs";
import { loadDatabaseConfig } from "./config.mjs";
import { validateManifest } from "./tools.mjs";
import { bundleDigest, ToolRegistry } from "./tool-registry.mjs";

const [command, name, version, suppliedId, newName] = process.argv.slice(2);
const dir = process.env.OIKSYS_BFF_HERRAMIENTAS_DIR;
if (!dir || !/^[a-z][a-z0-9-]{1,30}[a-z0-9]$/.test(name ?? "") || !/^(0|[1-9][0-9]{0,5})(\.(0|[1-9][0-9]{0,5})){2}$/.test(version ?? "")) throw new Error("invalid_arguments");
const root = await realpath(dir), toolPath = join(root, name), path = join(toolPath, version);
if (!(await lstat(toolPath)).isDirectory() || await realpath(toolPath) !== toolPath ||
    !(await lstat(path)).isDirectory() || await realpath(path) !== path ||
    !(await lstat(join(path, "oiksys-modulo.json"))).isFile()) throw new Error("invalid_bundle_path");
const manifest = validateManifest(JSON.parse(await readFile(join(path, "oiksys-modulo.json"), "utf8")), { b2: process.env.OIKSYS_BFF_HERRAMIENTAS_B2 === "1" });
if (!manifest || manifest.nombre !== name || manifest.version !== version || manifest.publicacion.nivel === "personal") throw new Error("invalid_manifest");
const digest = await bundleDigest(path);
const db = connect(await loadDatabaseConfig());
try {
  const registry = new ToolRegistry(db);
  if (command === "register") console.log(await db.tx(async tx => {
    await registry.lock(tx);
    if (suppliedId) await registry.checkClientList(tx, root, suppliedId, manifest);
    return new ToolRegistry(tx).register({ id: suppliedId || null, name, title: manifest.titulo, version, digest });
  }));
  else if (command === "verify" && suppliedId && await registry.resolve(name, version, digest) === suppliedId) console.log("verified");
  else if (command === "rename" && suppliedId && await registry.resolve(name, version, digest) === suppliedId) {
    if (await registry.rename(suppliedId, name, newName) !== 1) throw new Error("rename_failed");
    console.log("renamed");
  } else if (command === "link-legacy" && suppliedId && await registry.resolve(name, version, digest) === suppliedId) {
    const active = join(toolPath, "actual");
    if (!(await lstat(active)).isSymbolicLink() || await readlink(active) !== version) throw new Error("legacy_bundle_not_active");
    await registry.linkLegacy(suppliedId, name); console.log("linked");
  } else if (command === "retire" && suppliedId && await registry.resolve(name, version, digest) === suppliedId) {
    if (await registry.retire(suppliedId) !== 1) throw new Error("retirement_failed");
    console.log("retired");
  }
  else throw new Error("tool_bundle_not_verified");
} finally { await db.close(); }
