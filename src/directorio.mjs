// oiksys.directorio.v1 (oiksys-app#446, contrato en docs/contracts/oiksys-directorio-v1.md): a quién le llega el
// correo de un módulo. Las personas del equipo a las que oiksys.permisos.v1 da una acción sobre al menos un cliente,
// con su alcance efectivo y el correo verificado de su vínculo nativo. Solo por el listener interno, a un servicio
// con credencial y alcance `directorio: "read"`.
//
// Además, `nombres` (#466): solo el nombre visible de esas personas, sin correo ni alcance, para que un módulo diga
// quién escribió algo (los comentarios de Anuncios guardan solo el ID de OikSys del autor).
//
// Datos personales: el correo solo sale en el cuerpo de un 200 de `destinatarios` a ese servicio. Este módulo no
// escribe en ningún registro, y un error responde solo con su código: nunca con la dirección ni con el mensaje de la
// base.
import { createHash } from "node:crypto";
import { APPS, ACTIONS, authenticatedService } from "./permisos.mjs";

export const DIRECTORIO_SCHEMA = "oiksys.directorio.v1";
const PREFIX = "/internal/directorio/v1/", PATH = PREFIX + "destinatarios", NOMBRES = PREFIX + "nombres";
const fail = (status, code) => { throw Object.assign(new Error(code), { status, code, expected: true }); };

// El correo del vínculo nativo de cada persona activa: solo el del emisor del login propio, nunca de otro vínculo.
// La clave es el ID de OikSys (oiksys_users.id), el mismo que lleva la sesión OIDC y el `sub` de identity.v1.
async function emails(tx, issuer) {
  if (!issuer) return new Map();
  const rows = await tx.query(`SELECT u.id, i.email FROM oiksys_users u JOIN oiksys_identities i ON i.user_id = u.id
    WHERE u.status = 'active' AND i.issuer = $1 AND i.email IS NOT NULL`, [issuer]);
  return new Map(rows.map(row => [row.id, row.email]));
}

// La lista, de una sola foto (la de permisos.v1). `store` es el PermisosStore: la resolución por persona es la misma
// que da /internal/permisos/v1/personas, así que una excepción por persona cambia `clientes` aquí también.
export async function destinatarios(store, tx, appId, action, issuer) {
  const team = await tx.query(await store.roles.membership?.current(tx) === '1' ? "SELECT user_id, name FROM identities ORDER BY user_id" : "SELECT user_id, name FROM identities WHERE NOT is_guest ORDER BY user_id");
  const correo = await emails(tx, issuer), personas = [], sinCorreo = [];
  for (const row of team) {
    const found = await store.person(row.user_id, tx);
    // null: dada de baja o desconocida; «client»: invitado. Ninguno sale.
    if (found?.member_type !== "team") continue;
    const clientes = found.permisos[appId]?.[action];
    if (clientes === undefined) continue;
    const id = row.user_id.toLowerCase(), email = correo.get(row.user_id) ?? null;
    if (!email) { sinCorreo.push(id); continue; }
    const name = typeof row.name === "string" && row.name && !row.name.includes("@") ? row.name : null;
    personas.push({ user_id: id, display_name: name, email, clientes });
  }
  return { schema_version: DIRECTORIO_SCHEMA, app: appId, accion: action, personas, sin_correo: sinCorreo };
}

// Los nombres de las personas del equipo a las que permisos.v1 da alguna acción de esa app, sobre al menos un cliente:
// las mismas que podrían salir en `destinatarios` con alguna acción, sin correo ni alcance. Sin login propio también
// salen (el nombre no depende del correo). El nombre va recortado; quien no tiene uno que mostrar (vacío, solo espacios
// o con `@`, que sería un correo) no sale, y el módulo lo trata como sin nombre (NO APTO de #509 a e530372).
export async function nombres(store, tx, appId) {
  const team = await tx.query(await store.roles.membership?.current(tx) === '1' ? "SELECT user_id, name FROM identities ORDER BY user_id" : "SELECT user_id, name FROM identities WHERE NOT is_guest ORDER BY user_id");
  const personas = [];
  for (const row of team) {
    const found = await store.person(row.user_id, tx);
    if (found?.member_type !== "team" || !Object.keys(found.permisos[appId] ?? {}).length) continue;
    const name = typeof row.name === "string" ? row.name.trim() : "";
    if (!name || name.includes("@")) continue;
    personas.push({ user_id: row.user_id.toLowerCase(), display_name: name });
  }
  return { schema_version: DIRECTORIO_SCHEMA, app: appId, personas };
}

// services: el Map de parseServices, o null (API apagada: 404). isProxy(req): la conexión viene del peer «proxy».
// issuer(): el emisor del login propio configurado, o null (sin login propio, nadie tiene correo).
export function createDirectorioService({ store, services, isProxy, issuer = () => null }) {
  return async function handleDirectorio(req, res) {
    const url = req.url ?? "", path = url.split("?")[0];
    if (path !== PREFIX.slice(0, -1) && !path.startsWith(PREFIX)) return false;
    try {
      if (!services || !isProxy) fail(404, "not_found");
      let proxy;
      try { proxy = await isProxy(req, "proxy"); } catch (error) { fail(error.status === 503 ? 503 : 404, error.status === 503 ? "unavailable" : "not_found"); }
      if (proxy !== true) fail(404, "not_found");
      if (req.method !== "GET") fail(405, "method_not_allowed");
      const service = authenticatedService(services, req.headers.authorization);
      if (!service) fail(401, "invalid_service");
      if (service.directorio !== true) fail(403, "scope_forbidden");
      if (path !== PATH && path !== NOMBRES) fail(404, "not_found");
      const allowedKeys = path === PATH ? ["app", "accion"] : ["app"];
      const params = new URLSearchParams(url.slice(path.length + 1)), keys = [...params.keys()];
      if (keys.some(k => !allowedKeys.includes(k)) || new Set(keys).size !== keys.length || keys.length !== allowedKeys.length) fail(400, "invalid_request");
      const appId = params.get("app"), action = params.get("accion"), target = APPS.find(a => a.id === appId);
      if (!target?.por_cliente || (path === PATH && !ACTIONS.includes(action))) fail(400, "invalid_request");
      if (!service.apps.includes(appId)) fail(403, "app_forbidden");
      const body = await store.snapshot(tx => path === PATH ? destinatarios(store, tx, appId, action, issuer()) : nombres(store, tx, appId));
      const text = JSON.stringify(body), etag = `"${createHash("sha256").update(text).digest("base64url")}"`;
      const headers = { "cache-control": "private, no-cache", etag };
      if (req.headers["if-none-match"] === etag) res.writeHead(304, headers).end();
      else res.writeHead(200, { ...headers, "content-type": "application/json; charset=utf-8" }).end(text);
    } catch (error) {
      // Lo que no es un error previsto (la base, un fallo de la resolución) es 503: nunca una lista vieja ni vacía.
      const status = error?.expected === true ? error.status : 503;
      if (!res.headersSent) res.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "private, no-store" })
        .end(JSON.stringify({ error: { code: status === 503 ? "unavailable" : error.code } }));
      else res.destroy();
    }
    return true;
  };
}
