import { chmod, lstat, mkdir, readdir, readlink, realpath, rename, rm, rmdir, symlink } from "node:fs/promises";
import { dirname, join } from "node:path";
import { TOOL_NAME, PublishedTools } from "../../src/tools.mjs";
import { UUID } from "../../src/roles.mjs";
import { ToolRegistry, bundleDigest } from "../../src/tool-registry.mjs";
import { checkArea, stageBundle } from "./bundle.mjs";

async function exists(file) {
  try { return await lstat(file); }
  catch (error) { if (error.code === "ENOENT") return null; throw error; }
}

// A pending directory is evidence that a first publication may resume with the
// same grants. Only remove an empty one after ruling out a committed registration.
async function removeOrphan(tx, dir, id) {
  if ((await tx.query("SELECT id FROM tool_registry WHERE id=$1 AND state='active'", [id])).length) return;
  try { await rmdir(join(dir, ".pending-" + id)); }
  catch (error) { if (!["ENOENT", "ENOTEMPTY", "EEXIST"].includes(error.code)) throw error; }
}

// Staging copies are disposable between transactions. Both copying and switching
// hold the registry lock, so cleanup never races a writer using its copy.
async function cleanStaging(tx, dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    if (/^\.incoming-[a-zA-Z0-9]{6}$/.test(entry.name)) {
      await rm(join(dir, entry.name), { recursive: true, force: true });
    } else if (entry.name.startsWith(".pending-")) {
      const id = entry.name.slice(".pending-".length);
      if (UUID.test(id)) await removeOrphan(tx, dir, id);
    }
  }
}

async function withdraw(db, dir, id) {
  // Retire first. A rollback leaves the live folder alone. A lost commit reply
  // leaves the folder closed and the same command can finish archiving it.
  const registry = new ToolRegistry(db);
  const archive = (retry = true) => db.tx(async tx => {
    await registry.lock(tx);
    const [tool] = await tx.query(`SELECT r.name,
      EXISTS (SELECT 1 FROM tool_registry live WHERE live.name=r.name AND live.state='active') AS reused
      FROM tool_registry r WHERE r.id=$1 AND r.state='retired'`, [id]);
    if (!tool || !TOOL_NAME.test(tool.name)) throw new Error("tool_identity_mismatch");
    const folder = join(dir, tool.name), target = join(dir, ".retired-" + id);
    const result = { id, name: tool.name, state: "retired" };
    const archived = await exists(target);
    if (archived?.isDirectory()) return result;
    if (archived || tool.reused) throw new Error("tool_identity_mismatch");
    const info = await exists(folder);
    if (info) {
      if (!info.isDirectory()) throw new Error("invalid_tool_directory");
      if (retry) {
        // A retired name alone is not evidence that a leftover directory belongs to this UUID.
        const version = await readlink(join(folder, "actual")).catch(() => null);
        if (!/^\d{1,6}\.\d{1,6}\.\d{1,6}$/.test(version) || !(await exists(join(folder, version)))?.isDirectory())
          throw new Error("tool_identity_mismatch");
        const [bundle] = await tx.query("SELECT digest FROM tool_bundles WHERE tool_id=$1 AND name=$2 AND version=$3",
          [id, tool.name, version]);
        if (!bundle || bundle.digest !== await bundleDigest(join(folder, version))) throw new Error("tool_identity_mismatch");
      }
      await rename(folder, target);
    }
    return result;
  });
  const changed = await registry.retire(id).catch(async error => {
    await archive().catch(() => {});
    throw error;
  });
  return archive(changed === 0);
}

/**
 * `hooks` is for whoever publishes from the portal, in the same transaction that registers the version, so that all of it
 * counts or none: `before(tx)` takes the locks that go first, and `within(tx, { id, first, name, version })` checks who
 * asks, ties the tool to its repository and gives the permission.
 */
export async function publish({ db, root, b2 = false }, { command, id, source, digest: reviewed }, hooks = {}) {
  const first = command === "publish";
  if ((!first && command !== "withdraw" && command !== "update") || (first ? id !== undefined : !UUID.test(id ?? ""))
    || (command === "withdraw" ? source !== undefined || reviewed !== undefined : typeof source !== "string" || !source))
    throw new Error("invalid_command");
  const dir = await realpath(root);
  if (command === "withdraw") return withdraw(db, dir, id.toLowerCase());
  if (typeof reviewed !== "string" || !/^[a-f0-9]{64}$/.test(reviewed)) throw new Error("invalid_review_digest");

  const registry = new ToolRegistry(db);
  const reader = new PublishedTools({ db, dir, b2 });
  const pending = uuid => join(dir, ".pending-" + uuid);
  let bundle, created;
  async function stage() {
    bundle = await stageBundle(dir, source, b2);
    if (bundle.digest !== reviewed) throw new Error("review_digest_mismatch");
  }
  async function checkCurrent(tx, manifest) {
    const name = manifest.nombre;
    if (first) {
      if (await exists(join(dir, name))) throw new Error("name_in_use");
    } else {
      const current = await reader.active(name, tx);
      if (current?.manifest.id !== id || current.manifest.tipo !== manifest.tipo) throw new Error("tool_identity_mismatch");
      // Its rows of each client are already there: with another list, people who did not see them would. The version in use may
      // have none, and an earlier one may have left them.
      if (current.manifest.datos_propios?.clientes_de !== manifest.datos_propios?.clientes_de) await registry.checkClientList(tx, dir, id, manifest);
    }
    await checkArea(dir, name, manifest.area);
  }
  try {
    // Commit the immutable registration before touching the live link. Every previous
    // version still resolves, even if the connection dies while waiting for COMMIT.
    const toolId = await db.tx(async tx => {
      await hooks.before?.(tx);
      await registry.lock(tx);
      await cleanStaging(tx, dir);
      await stage();
      const { manifest, digest } = bundle, { nombre: name, version } = manifest;
      await checkCurrent(tx, manifest);
      if (first) {
        const [active] = await tx.query("SELECT id FROM tool_registry WHERE name=$1 AND state='active'", [name]);
        if (active) {
          // Only an unfinished first publication of these exact bytes may resume.
          // A missing installation folder alone must never recover somebody else's grants.
          if (!(await exists(pending(active.id)))?.isDirectory() || await registry.resolve(name, version, digest, tx) !== active.id)
            throw new Error("name_in_use");
          await hooks.within?.(tx, { id: active.id, first: false, name, version });
          return active.id;
        }
      }
      const uuid = await new ToolRegistry(tx).register({ id: id ?? null, name, title: manifest.titulo, version, digest });
      if (first) {
        await mkdir(pending(uuid), { mode: 0o700 });
        created = uuid;
      }
      await hooks.within?.(tx, { id: uuid, first, name, version });
      return uuid;
    }).catch(async error => {
      if (created) await db.tx(async tx => {
        await registry.lock(tx);
        await removeOrphan(tx, dir, created);
      }).catch(() => {}); // The next command can retry cleanup after an outage.
      throw error;
    });

    // A competing withdrawal or publication can run between transactions. Recheck
    // under the same lock. This second transaction only reads, so the final rename
    // is the commit point even if the database subsequently fails to release the lock.
    const { manifest, digest } = bundle, { nombre: name, version } = manifest, folder = join(dir, name);
    let activated = false;
    try {
      await db.tx(async tx => {
        await registry.lock(tx);
        await checkCurrent(tx, manifest);
        if (await registry.resolve(name, version, digest, tx) !== toolId) throw new Error("tool_identity_mismatch");
        // A competing cleanup can stop halfway through deleting dist. Recheck
        // every byte under the lock and only rebuild from the reviewed source.
        if (!(await exists(bundle.dist))?.isDirectory() || await bundleDigest(bundle.dist) !== reviewed) {
          await bundle.cleanup();
          await stage();
        }
        const { dist } = bundle;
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
  } finally { await bundle?.cleanup(); }
}
