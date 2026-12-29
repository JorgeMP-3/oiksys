// Run once, offline, after migrations. The operator verifies the subject with the issuer first.
// Do not pass an account reference on the command line or log it on failure.
import { text } from "node:stream/consumers";
import { pathToFileURL } from "node:url";
import { loadConfig } from "../config.mjs";
import { connect } from "../db.mjs";
import { SERVICES } from "../installation.mjs";
import { MATRIX } from "../installation-roles.mjs";
import { PermissionsStore } from "../permissions.mjs";
import { IdentityMap } from "./identity-map.mjs";

// Only the empty directory can accept its first owner. Their account and ordinary personal grants
// commit together, so a retry never has to guess which permissions the owner has since withdrawn.
export async function installOwner(db, issuer, subject, id) {
  const permissions = new PermissionsStore(db, MATRIX, null);
  const grants = [["clientes", "leer"], ["context", "leer"], ["context", "editar"], ["context", "confirmar"]]
    .map(([app, action]) => ({ kind: "persona", subject: id, app, action, clients: "*" }));
  await db.tx(async tx => {
    await permissions.lock(tx);
    await new IdentityMap({ db: tx }).firstOwner(issuer, subject, id);
    await permissions.write(tx, "bff:install", grants, {}, {}, []);
  });
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  if (SERVICES.plane) throw new Error("First owner setup requires a fresh installation without Plane");
  const config = await loadConfig();
  if (config.ownerIds.length !== 1) throw new Error("Configure exactly one initial owner");
  const subject = (await text(process.stdin)).replace(/\r?\n$/, "");
  if (!subject || subject !== subject.trim()) throw new Error("Provide one verified subject on standard input");
  const db = connect(config.database);
  try {
    await installOwner(db, config.oidc.client.issuer, subject, config.ownerIds[0]);
    console.log("Created the first owner. Sign in with a second factor.");
  } catch {
    console.error("First owner setup failed. Check migrations, the empty directory and the verified subject.");
    process.exitCode = 1;
  } finally { await db.close(); }
}
