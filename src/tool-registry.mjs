import { createHash, randomUUID } from "node:crypto";
import { lstat, readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { UUID } from "./roles.mjs";

import { RESERVED_NAMES } from "./modules.mjs";

// A digest covers paths and file bytes, including the manifest. Symlinks and special files are never accepted.
export async function bundleDigest(dir) {
  const hash = createHash("sha256");
  async function visit(path, relative = "") {
    for (const name of (await readdir(path)).sort()) {
      const full = join(path, name), rel = relative ? `${relative}/${name}` : name;
      const stat = await lstat(full);
      if (stat.isDirectory()) await visit(full, rel);
      else if (stat.isFile()) {
        const bytes = await readFile(full);
        hash.update(JSON.stringify([rel, bytes.length])).update("\n").update(bytes);
      } else throw new Error("invalid_bundle_entry");
    }
  }
  await visit(dir);
  return hash.digest("hex");
}

// Immutable copies are often asked for a file at a time. Never trust a directory timestamp alone:
// changing a file in place does not touch it. Recheck all entries, including nanosecond change times,
// and read all the bytes again after any change. Publication itself always uses the uncached digest.
const verified = new Map();
export async function verifiedDigest(dir) {
  const stamp = createHash("sha256");
  async function visit(path) {
    const stat = await lstat(path, { bigint: true });
    if (!stat.isFile() && !stat.isDirectory()) throw new Error("invalid_bundle_entry");
    stamp.update(JSON.stringify(path)).update(`:${stat.dev}:${stat.ino}:${stat.size}:${stat.ctimeNs}:${stat.mtimeNs}\n`);
    if (stat.isDirectory()) for (const name of (await readdir(path)).sort()) await visit(join(path, name));
  }
  await visit(dir);
  const mark = stamp.digest("hex"), prior = verified.get(dir);
  if (prior?.mark === mark) return prior.digest;
  const digest = await bundleDigest(dir);
  if (verified.size >= 256) verified.delete(verified.keys().next().value);
  verified.set(dir, { mark, digest });
  return digest;
}

export class ToolRegistry {
  constructor(db) { this.db = db; }
  async lock(tx) { await tx.query("SELECT pg_advisory_xact_lock(hashtext('bff.tool_registry'))"); }
  async register({ id = null, name, title, version, digest }) {
    if ((id !== null && !UUID.test(id)) || !/^[a-z][a-z0-9-]{1,30}[a-z0-9]$/.test(name ?? "") || RESERVED_NAMES.has(name)
      || typeof title !== "string" || !title.trim() || title.length > 60 || !/^(0|[1-9][0-9]{0,5})(\.(0|[1-9][0-9]{0,5})){2}$/.test(version ?? "")
      || !/^[0-9a-f]{64}$/.test(digest ?? "")) throw new Error("invalid_tool_registration");
    return this.db.tx(async tx => {
      await this.lock(tx);
      const toolId = id ?? randomUUID();
      if (id) {
        // A withdrawn one gets its next version while nobody has it, and is only active again at the end (bringBack).
        const [tool] = await tx.query("SELECT id FROM tool_registry WHERE id=$1 AND name=$2 AND (state='active' OR withdrawn_at IS NOT NULL)", [toolId, name]);
        if (!tool) throw new Error("tool_identity_mismatch");
      } else await tx.run("INSERT INTO tool_registry (id,name,title,state) VALUES ($1,$2,$3,'active')", [toolId,name,title]);
      await tx.run("INSERT INTO tool_bundles (tool_id,name,version,digest) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING", [toolId,name,version,digest]);
      const [bundle] = await tx.query("SELECT digest FROM tool_bundles WHERE tool_id=$1 AND name=$2 AND version=$3", [toolId,name,version]);
      if (bundle?.digest !== digest) throw new Error("tool_bundle_collision");
      await tx.run("UPDATE tool_registry SET title=$2 WHERE id=$1", [toolId,title]);
      return toolId;
    });
  }
  async resolve(name, version, digest, handle = this.db) {
    const rows = await handle.query(`SELECT r.id FROM tool_registry r JOIN tool_bundles b ON b.tool_id=r.id
      WHERE r.state='active' AND r.name=$1 AND b.name=$1 AND b.version=$2 AND b.digest=$3`, [name,version,digest]);
    return rows.length === 1 ? rows[0].id : null;
  }
  /**
   * The rows that a tool keeps of its clients stay there when a version without them comes in between. So the list that says who
   * reads them is the same in every version it has had, under any name. One whose files are not the registered ones may have had
   * another, and that is a no.
   */
  async checkClientList(tx, dir, id, { nombre, version, datos_propios: rows }) {
    if (!rows?.clientes_de) return;
    const others = await tx.query("SELECT name, version, digest FROM tool_bundles WHERE tool_id=$1 AND NOT (name=$2 AND version=$3)", [id, nombre, version]);
    const lists = await Promise.allSettled(others.map(async one => {
      const folder = join(dir, one.name, one.version);
      if (await verifiedDigest(folder) !== one.digest) throw new Error("tool_bundle_collision");
      return JSON.parse(await readFile(join(folder, "oiksys-modulo.json"), "utf8")).datos_propios?.clientes_de;
    }));
    if (lists.some(one => one.value && one.value !== rows.clientes_de)) throw new Error("client_list_changed");
    const unreadable = lists.findIndex(one => one.status === "rejected");
    if (unreadable !== -1) throw new Error("earlier_version_unreadable: " + others[unreadable].version);
  }
  async retire(id) {
    return this.db.tx(async tx => { await this.lock(tx); return tx.run("UPDATE tool_registry SET state='retired' WHERE id=$1 AND state='active'", [id]); });
  }
  /**
   * The tool of each repository that is in use or withdrawn, with that name or of that repository, or all of them. One that
   * was withdrawn does not count if a previous version of the program published another in its place.
   */
  async standing(tx, { name = null, repository = null } = {}) {
    const rows = await tx.query(`SELECT id, name, repository::text AS repository, withdrawn_at::text AS withdrawn_at, withdrawn_by FROM tool_registry
      WHERE (state='active' OR withdrawn_at IS NOT NULL) AND ($1::text IS NULL OR name=$1 OR repository=$2) ORDER BY withdrawn_at DESC NULLS FIRST`, [name, repository]);
    return rows.filter((row, i) => row.withdrawn_at === null || !rows.slice(0, i).some((other) => other.name === row.name || other.repository === row.repository));
  }
  /** Takes it away from everybody. `retired` is what every version of the program reads as not published. Nothing is deleted. */
  async withdraw(tx, id, actor, at) {
    return tx.run("UPDATE tool_registry SET state='retired', withdrawn_at=$2, withdrawn_by=$3 WHERE id=$1 AND state='active'", [id, at, actor]);
  }
  async bringBack(tx, id) {
    return tx.run("UPDATE tool_registry SET state='active', withdrawn_at=NULL, withdrawn_by=NULL WHERE id=$1 AND state='retired' AND withdrawn_at IS NOT NULL", [id]);
  }
  async rename(id, oldName, newName) {
    if (!/^[a-z][a-z0-9-]{1,30}[a-z0-9]$/.test(newName ?? "") || RESERVED_NAMES.has(newName)) throw new Error("invalid_tool_name");
    return this.db.tx(async tx => { await this.lock(tx); return tx.run("UPDATE tool_registry SET name=$3 WHERE id=$1 AND name=$2 AND state='active'", [id,oldName,newName]); });
  }
  async linkLegacy(id, name) {
    return this.db.tx(async tx => {
      await tx.query("SELECT pg_advisory_xact_lock(hashtext('bff.ajustes'))");
      await this.lock(tx);
      const [tool] = await tx.query("SELECT id FROM tool_registry WHERE id=$1 AND name=$2 AND state='active'", [id,name]);
      if (!tool) throw new Error("tool_identity_mismatch");
      for (const [legacy, target, subject] of [["legacy_tool_role_grants", "permisos_herramientas_rol", "role"], ["legacy_tool_person_grants", "permisos_herramientas_persona", "user_id"]]) {
        const rows = await tx.query(`SELECT ${subject},permitido FROM ${legacy} WHERE herramienta=$1`, [name]);
        await tx.run(`INSERT INTO ${target} (${subject},herramienta,permitido,updated_by,updated_at) SELECT ${subject},$1,permitido,updated_by,updated_at FROM ${legacy} WHERE herramienta=$2`, [id,name]);
        for (const row of rows) await tx.run(`INSERT INTO permisos_audit (actor_id,scope,role,target_id,app,action,previous_clients,new_clients,changed_at)
          VALUES ($1,$2,$3,$4,$5,'usar',NULL,$6,$7)`, ["bff:tool-identity-migration", subject === "role" ? "rol" : "persona",
          subject === "role" ? row[subject] : null, subject === "user_id" ? row[subject] : null, `herramientas:${id}`,
          JSON.stringify(row.permitido), Date.now()]);
        await tx.run(`DELETE FROM ${legacy} WHERE herramienta=$1`, [name]);
      }
    });
  }
}
