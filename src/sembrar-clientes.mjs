// Alta inicial del registro de clientes (oiksys.client-registry.v1, #261) desde los clientes de Anuncios.
// Uso, dentro de la ranura del BFF: node src/sembrar-clientes.mjs [--aplicar] < clientes.json
// clientes.json = [{"plane_project_id": "<UUID>", "name": "…"}], sacado de la base anuncios con una consulta de
// solo lectura (docs/runbooks/registro-clientes.md). Sin --aplicar es un ensayo: lo hace todo y lo deshace.
import { text } from "node:stream/consumers";
import { connect } from "./db.mjs";
import { loadDatabaseConfig } from "./config.mjs";
import { ClientRegistry } from "./clientes.mjs";

const args = process.argv.slice(2);
if (args.some(arg => arg !== "--aplicar")) { console.error("uso: node src/sembrar-clientes.mjs [--aplicar] < clientes.json"); process.exit(2); }
const apply = args.includes("--aplicar");
const db = connect(await loadDatabaseConfig());
try {
  const report = await new ClientRegistry(db, Date.now, process.env.OIKSYS_BFF_EVENTOS_SALIDA === "1").seed(JSON.parse(await text(process.stdin)), { apply });
  for (const row of report) console.log([row.action, row.plane_project_id, row.id, JSON.stringify(row.name)].join("\t"));
  console.log(apply ? "aplicado" : "ensayo: no se ha guardado nada (repetir con --aplicar)");
} catch (error) {
  console.error("error:", error.code ?? error.message); process.exitCode = 1;
} finally { await db.close(); }
