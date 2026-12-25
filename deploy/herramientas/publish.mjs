import { chmod, lstat, mkdir, realpath, rename, rmdir, symlink } from "node:fs/promises";
import { dirname, join } from "node:path";
import { NOMBRE, RegistroHerramientas } from "../../src/herramientas.mjs";
import { UUID } from "../../src/roles.mjs";
import { ToolRegistry, bundleDigest } from "../../src/tool-registry.mjs";
import { checkArea, withBundle } from "./bundle.mjs";

async function exists(file) {
  try { return await lstat(file); }
  catch (error) { if (error.code === "ENOENT") return null; throw error; }
}

// A rejected COMMIT may also mean that only its reply was lost. Never discard an
// unfinished publication in that case, or move an already retired tool back.
async function committed(db, id, state) {
  return db.tx(async tx => {
    await new ToolRegistry(tx).lock(tx);
    return (await tx.query("SELECT id FROM tool_registry WHERE id=$1 AND state=$2", [id, state])).length === 1;
  });
}

async function withdraw(db, dir, id) {
  let restore;
  try {
    return await db.tx(async tx => {
      const locked = new ToolRegistry(tx);
      await locked.lock(tx);
      const [active] = await tx.query("SELECT name FROM tool_registry WHERE id=$1 AND state='active'", [id]);
      if (!active || !NOMBRE.test(active.name)) throw new Error("tool_identity_mismatch");
      const folder = join(dir, active.name), archive = join(dir, ".retired-" + id);
      await locked.retire(id);
      const info = await exists(folder);
      if (info) {
        if (!info.isDirectory()) throw new Error("invalid_tool_directory");
        await rename(folder, archive);
        restore = () => rename(archive, folder);
      }
      return { id, name: active.name, state: "retired" };
    });
  } catch (error) {
    if (restore && !await committed(db, id, "retired").catch(() => false)) await restore();
    throw error;
  }
}

export async function publish({ db, root, b2 = false }, { command, id, source, digest: reviewed }) {
  const first = command === "publish";
  if ((!first && command !== "withdraw" && command !== "update") || (first ? id !== undefined : !UUID.test(id ?? ""))
    || (command === "withdraw" ? source !== undefined || reviewed !== undefined : typeof source !== "string" || !source))
    throw new Error("invalid_command");
  const dir = await realpath(root);
  if (command === "withdraw") return withdraw(db, dir, id);
  if (typeof reviewed !== "string" || !/^[a-f0-9]{64}$/.test(reviewed)) throw new Error("invalid_review_digest");

  return withBundle(dir, source, b2, async ({ manifest, dist, digest }) => {
    if (digest !== reviewed) throw new Error("review_digest_mismatch");
    const { nombre: name, version } = manifest, folder = join(dir, name);
    const registry = new ToolRegistry(db);
    const reader = new RegistroHerramientas({ db, dir, b2 });
    const checkCurrent = async tx => {
      if (first) {
        if (await exists(folder)) throw new Error("name_in_use");
      } else {
        const current = await reader.activa(name, tx);
        if (current?.manifiesto.id !== id || current.manifiesto.tipo !== manifest.tipo) throw new Error("tool_identity_mismatch");
      }
      await checkArea(dir, name, manifest.area);
    };

    // Commit the immutable registration before touching the live link. Every previous
    // version still resolves, even if the connection dies while waiting for COMMIT.
    const pending = uuid => join(dir, ".pending-" + uuid);
    let created;
    const toolId = await db.tx(async tx => {
      await registry.lock(tx);
      await checkCurrent(tx);
      if (first) {
        const [active] = await tx.query("SELECT id FROM tool_registry WHERE name=$1 AND state='active'", [name]);
        if (active) {
          // Only an unfinished first publication of these exact bytes may resume.
          // A missing installation folder alone must never recover somebody else's grants.
          if (!(await exists(pending(active.id)))?.isDirectory() || await registry.resolve(name, version, digest, tx) !== active.id)
            throw new Error("name_in_use");
          return active.id;
        }
      }
      const uuid = await new ToolRegistry(tx).register({ id: id ?? null, name, title: manifest.titulo, version, digest });
      if (first) {
        await mkdir(pending(uuid), { mode: 0o700 });
        created = uuid;
      }
      return uuid;
    }).catch(async error => {
      if (created && !await committed(db, created, "active").catch(() => true))
        await rmdir(pending(created));
      throw error;
    });

    // A competing withdrawal or publication can run between transactions. Recheck
    // under the same lock. This second transaction only reads, so the final rename
    // is the commit point even if the database subsequently fails to release the lock.
    let activated = false;
    try {
      await db.tx(async tx => {
        await registry.lock(tx);
        await checkCurrent(tx);
        if (await registry.resolve(name, version, digest, tx) !== toolId) throw new Error("tool_identity_mismatch");
        const destination = first ? pending(toolId) : folder;
        if (!(await exists(destination))?.isDirectory()) throw new Error("invalid_tool_directory");
        await chmod(destination, 0o755);
        const target = join(destination, version);
        const previous = await exists(target);
        if (previous && (!previous.isDirectory() || await bundleDigest(target) !== digest)) throw new Error("tool_bundle_collision");
        const next = join(dirname(dist), "next");
        await symlink(version, next);
        if (!previous) await rename(dist, target);
        await rename(next, join(destination, "actual"));
        if (first) await rename(destination, folder);
        activated = true;
      });
    } catch (error) {
      if (!activated) throw error;
    }
    return { id: toolId, name, version, digest, state: "published" };
  });
}
