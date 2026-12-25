import { lstat, mkdir, realpath, rename, rm, symlink } from "node:fs/promises";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { NOMBRE, RegistroHerramientas } from "../../src/herramientas.mjs";
import { UUID } from "../../src/roles.mjs";
import { ToolRegistry, bundleDigest } from "../../src/tool-registry.mjs";
import { checkArea, withBundle } from "./bundle.mjs";

async function exists(file) {
  try { return await lstat(file); }
  catch (error) { if (error.code === "ENOENT") return null; throw error; }
}

async function switchLink(directory, version) {
  const temporary = join(directory, ".next-" + randomUUID());
  await symlink(version, temporary);
  try { await rename(temporary, join(directory, "actual")); }
  finally { await rm(temporary, { force: true }); }
}

export async function publish({ db, root, b2 = false }, { command, id, source }) {
  const first = command === "publish", withdraw = command === "withdraw";
  if ((!first && !withdraw && command !== "update") || (first ? id !== undefined : !UUID.test(id ?? ""))
    || (withdraw ? source !== undefined : typeof source !== "string" || !source)) throw new Error("invalid_command");
  const dir = await realpath(root);
  const registry = new ToolRegistry(db);
  const change = async bundle => db.tx(async tx => {
    await registry.lock(tx);
    const [active] = first ? [] : await tx.query("SELECT name FROM tool_registry WHERE id=$1 AND state='active'", [id]);
    const name = first ? bundle.manifest.nombre : active?.name;
    if (!name || !NOMBRE.test(name) || (!withdraw && name !== bundle.manifest.nombre)) throw new Error("tool_identity_mismatch");
    const folder = join(dir, name);
    const info = await exists(folder);
    if (info && !info.isDirectory()) throw new Error("invalid_tool_directory");
    const locked = new ToolRegistry(tx);
    if (withdraw) {
      // Archive the name as well as retiring the UUID. Even a reissue of the
      // same version must start without the previous publication's grants or data.
      await locked.retire(id);
      if (info) await rename(folder, join(dir, ".retired-" + id));
      return { id, name, state: "retired" };
    }
    const { manifest, digest, dist } = bundle;
    const version = manifest.version;
    if (first) {
      if (info || (await tx.query("SELECT id FROM tool_registry WHERE name=$1 AND state='active'", [name])).length)
        throw new Error("name_in_use");
    } else {
      const current = await new RegistroHerramientas({ db, dir, b2 }).activa(name, tx);
      if (current?.manifiesto.id !== id || current.manifiesto.tipo !== manifest.tipo) throw new Error("tool_identity_mismatch");
    }
    await checkArea(dir, name, manifest.area);
    const toolId = await locked.register({ id: id ?? null, name, title: manifest.titulo, version, digest });
    const target = join(folder, version);
    if (first) await mkdir(folder);
    try {
      const previous = await exists(target);
      if (previous) {
        if (!previous.isDirectory() || await bundleDigest(target) !== digest) throw new Error("tool_bundle_collision");
      } else await rename(dist, target);
      await switchLink(folder, version);
    } catch (error) {
      if (first) await rm(folder, { force: true, recursive: true });
      throw error;
    }
    return { id: toolId, name, version, state: "published" };
  });
  return withdraw ? change() : withBundle(dir, source, b2, change);
}
