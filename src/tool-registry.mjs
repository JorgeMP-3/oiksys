import { createHash, randomUUID } from "node:crypto";
import { lstat, readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { UUID } from "./roles.mjs";

const RESERVED_NAMES = new Set(["anuncios", "crm", "equipo", "tableros", "issues", "api", "internal", "m", "admin", "auth", "nexo", "_shell"]);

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
        const [tool] = await tx.query("SELECT id FROM tool_registry WHERE id=$1 AND name=$2 AND state='active'", [toolId, name]);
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
  async retire(id) {
    return this.db.tx(async tx => { await this.lock(tx); return tx.run("UPDATE tool_registry SET state='retired' WHERE id=$1 AND state='active'", [id]); });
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
