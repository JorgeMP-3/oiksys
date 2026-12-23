// Vínculos del login propio (#153), en solo lectura: node src/auth-oidc/vinculos.mjs ver [<id>], dentro del
// contenedor del BFF. Dar, retirar o desactivar va por POST /api/admin/identities con sesión de admin: así la
// auditoría guarda a la persona que lo hizo, verificada por su sesión, y no un UUID que se pueda teclear (#217).
import { pathToFileURL } from "node:url";
import { IdentityMap } from "./identity-map.mjs";

export const USO = `uso: node src/auth-oidc/vinculos.mjs ver [<id>]
  personas, vínculos y Plane, en solo lectura. Para cambiarlos: POST /api/admin/identities con sesión de admin.`;

export async function run(argv, { db }) {
  const [order, ...args] = argv;
  if (order !== "ver" || args.length > 1) return { code: 2, out: USO };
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
