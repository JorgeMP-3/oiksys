// Operator tasks in the installed portal image. Only the manifest is read here.
import { generateKeyPairSync, createPublicKey } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { APPLICATIONS, CONFIGURED } from "../../src/installation-roles.mjs";
import { ROUTES } from "../../src/modules.mjs";

const [operation, id] = process.argv.slice(2);
if (operation === "routes") {
  // An older installer would compose this release without the approved DNS answer.
  if (APPLICATIONS.some(app => app.privateOutside) && process.env.OIKSYS_PRIVATE_OUTSIDE !== "1") {
    throw Error("This installer cannot configure private HTTPS destinations. Use the installer of the running release.");
  }
  console.log(JSON.stringify(ROUTES));
} else if (operation === "key") {
  const path = "/identity/signing";
  if (id === "new") {
    const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 3072 });
    writeFileSync(path, privateKey.export({ type: "pkcs8", format: "pem" }), { mode: 0o400, flag: "wx" });
  }
  const key = createPublicKey(readFileSync(path));
  console.log(JSON.stringify({ ...key.export({ format: "jwk" }), kid: "installation", alg: "RS256", use: "sig" }));
} else if (operation === "revoke" && CONFIGURED.includes(id)) {
  // The host policy still names an application whose manifest was damaged.
  // Portal and proxy have stopped. Include obsolete actions, invalid rows and disabled agents.
  const { connect } = await import("../../src/db.mjs");
  const { loadConfig } = await import("../../src/config.mjs");
  const db = connect((await loadConfig()).database);
  try {
    await db.tx(async tx => {
      await tx.query("SELECT pg_advisory_xact_lock(hashtext('bff.ajustes'))");
      for (const [table, scope, subject] of [
        ["permisos_rol", "rol", "role"], ["permisos_persona", "persona", "user_id"], ["agent_grants", "agente", "agent_id"],
      ]) {
        await tx.run(`WITH removed AS (DELETE FROM ${table} WHERE app=$1 RETURNING *)
          INSERT INTO permisos_audit (actor_id,scope,${scope === "rol" ? "role" : "target_id"},app,action,previous_clients,changed_at)
          SELECT 'host',$2,${subject},app,action,clients,$3 FROM removed`, [id, scope, Date.now()]);
      }
    });
  } finally { await db.close(); }
} else {
  throw new Error("Unknown application or operation");
}
