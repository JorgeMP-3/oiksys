// Links of the own login, read-only: node src/auth-oidc/identity-links.mjs ver [<id>], inside the BFF's container.
// Giving, withdrawing or deactivating goes through POST /api/admin/identities with an administrator's session: so the
// audit keeps the person who did it, verified by their session, and not a UUID that anybody could type.
import { pathToFileURL } from "node:url";
import { IdentityMap } from "./identity-map.mjs";

export const USAGE = `usage: node src/auth-oidc/identity-links.mjs ver [<id>]
  people, links and Plane, read-only. To change them: POST /api/admin/identities with an administrator's session.`;

export async function run(argv, { db }) {
  const [order, ...args] = argv;
  if (order !== "ver" || args.length > 1) return { code: 2, out: USAGE };
  const rows = await new IdentityMap({ db }).list(args[0]);
  return { code: 0, out: rows.map(row => JSON.stringify(row)).join("\n") || "no people" };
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
