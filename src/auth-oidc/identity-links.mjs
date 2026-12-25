// Links of the own login (#153), read-only: node src/auth-oidc/identity-links.mjs ver [<id>], inside the BFF's container.
// Giving, withdrawing or deactivating goes through POST /api/admin/identities with an administrator's session: so the
// audit keeps the person who did it, verified by their session, and not a UUID that anybody could type (#217).
import { pathToFileURL } from "node:url";
import { IdentityMap } from "./identity-map.mjs";

export const USAGE = `uso: node src/auth-oidc/identity-links.mjs ver [<id>]
  personas, vínculos y Plane, en solo lectura. Para cambiarlos: POST /api/admin/identities con sesión de admin.`;

export async function run(argv, { db }) {
  const [order, ...args] = argv;
  if (order !== "ver" || args.length > 1) return { code: 2, out: USAGE };
  const rows = await new IdentityMap({ db }).list(args[0]);
  return { code: 0, out: rows.map(row => JSON.stringify(row)).join("\n") || "sin personas" };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const { loadDatabaseConfig } = await import("../config.mjs");
  const { connect } = await import("../db.mjs");
  const db = connect(await loadDatabaseConfig());
  try {
    const { code, out } = await run(process.argv.slice(2), { db });
    (code ? console.error : console.log)(out);
    process.exitCode = code;
  } finally { await db.close(); }
}
