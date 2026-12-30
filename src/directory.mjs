// oiksys.directorio.v1 (contract in docs/contracts/oiksys-directorio-v1.md): who receives the mail of a
// module. The people of the team to whom oiksys.permisos.v1 gives an action on at least one client, with their
// effective scope and the verified address of their native link. Only through the internal listener, to a service with
// a credential and the scope `directorio: "read"`. Also `nombres`: only the visible name of those people, with
// no address or scope, so that a module can say who wrote something (the comments of Anuncios keep only the author's
// OikSys ID). Personal data: the address only comes out in the body of a 200 of `destinatarios` to that service. This
// module writes to no log, and an error answers only with its code: never with the address or the message of the
// database.
import { createHash } from "node:crypto";
import { holdsAddress } from "./characters.mjs";
import { APPS, actionsFor, authenticatedService } from "./permissions.mjs";

export const DIRECTORY_SCHEMA = "oiksys.directorio.v1";
const PREFIX = "/internal/directorio/v1/", PATH = PREFIX + "destinatarios", NAMES_PATH = PREFIX + "nombres";
const fail = (status, code) => { throw Object.assign(new Error(code), { status, code, expected: true }); };

// The address of each active person's native link: only that of the issuer of the own login, never of another link. The
// key is the OikSys ID (oiksys_users.id), the same one in the OIDC session and in the `sub` of identity.v1.
async function emails(tx, issuer) {
  if (!issuer) return new Map();
  const rows = await tx.query(`SELECT u.id, i.email FROM oiksys_users u JOIN oiksys_identities i ON i.user_id = u.id
    WHERE u.status = 'active' AND i.issuer = $1 AND i.email IS NOT NULL`, [issuer]);
  return new Map(rows.map(row => [row.id, row.email]));
}

// The list, from a single snapshot (that of permisos.v1). `store` is the PermissionsStore: the resolution by person is the
// one that /internal/permisos/v1/personas gives, so an exception of a person changes `clientes` here too.
export async function recipients(store, tx, appId, action, issuer) {
  const team = await tx.query(await store.roles.membership?.current(tx) === '1' ? "SELECT user_id, name FROM identities ORDER BY user_id" : "SELECT user_id, name FROM identities WHERE NOT is_guest ORDER BY user_id");
  const addresses = await emails(tx, issuer), people = [], withoutAddress = [];
  for (const row of team) {
    const found = await store.person(row.user_id, tx);
    // null: removed or unknown; «client»: a guest. Neither comes out.
    if (found?.member_type !== "team") continue;
    const clients = found.permisos[appId]?.[action];
    if (clients === undefined) continue;
    const id = row.user_id.toLowerCase(), email = addresses.get(row.user_id) ?? null;
    if (!email) { withoutAddress.push(id); continue; }
    const name = typeof row.name === "string" && row.name && !holdsAddress(row.name) ? row.name : null;
    people.push({ user_id: id, display_name: name, email, clientes: clients });
  }
  return { schema_version: DIRECTORY_SCHEMA, app: appId, accion: action, personas: people, sin_correo: withoutAddress };
}

// The names of the people of the team to whom permisos.v1 gives some action of that app on at least one client: the
// same who could come out in `destinatarios` with some action, with no address or scope. They come out without the own
// login too (the name does not depend on the address). The name is trimmed; whoever has none to show (empty, only
// spaces or with `@`, which would be an address) does not come out, and the module treats them as having no name.
//
export async function names(store, tx, appId) {
  const team = await tx.query(await store.roles.membership?.current(tx) === '1' ? "SELECT user_id, name FROM identities ORDER BY user_id" : "SELECT user_id, name FROM identities WHERE NOT is_guest ORDER BY user_id");
  const people = [];
  for (const row of team) {
    const found = await store.person(row.user_id, tx);
    if (found?.member_type !== "team" || !Object.keys(found.permisos[appId] ?? {}).length) continue;
    const name = typeof row.name === "string" ? row.name.trim() : "";
    if (!name || holdsAddress(name)) continue;
    people.push({ user_id: row.user_id.toLowerCase(), display_name: name });
  }
  return { schema_version: DIRECTORY_SCHEMA, app: appId, personas: people };
}

// services: the Map of parseServices, or null (API off: 404). isProxy(req): the connection comes from the peer «proxy».
// issuer(): the issuer of the own login configured, or null (without the own login, nobody has an address).
export function createDirectoryService({ store, services, isProxy, issuer = () => null }) {
  return async function handleDirectory(req, res) {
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
      if (path !== PATH && path !== NAMES_PATH) fail(404, "not_found");
      const allowedKeys = path === PATH ? ["app", "accion"] : ["app"];
      const params = new URLSearchParams(url.slice(path.length + 1)), keys = [...params.keys()];
      if (keys.some(k => !allowedKeys.includes(k)) || new Set(keys).size !== keys.length || keys.length !== allowedKeys.length) fail(400, "invalid_request");
      const appId = params.get("app"), action = params.get("accion"), target = APPS.find(a => a.id === appId);
      if (!target?.por_cliente || (path === PATH && !actionsFor(appId).includes(action))) fail(400, "invalid_request");
      if (!service.apps.includes(appId)) fail(403, "app_forbidden");
      const body = await store.snapshot(tx => path === PATH ? recipients(store, tx, appId, action, issuer()) : names(store, tx, appId));
      const text = JSON.stringify(body), etag = `"${createHash("sha256").update(text).digest("base64url")}"`;
      const headers = { "cache-control": "private, no-cache", etag };
      if (req.headers["if-none-match"] === etag) res.writeHead(304, headers).end();
      else res.writeHead(200, { ...headers, "content-type": "application/json; charset=utf-8" }).end(text);
    } catch (error) {
      // Whatever is not an expected error (the database, a failure of the resolution) is 503: never an old or an empty
      // list.
      const status = error?.expected === true ? error.status : 503;
      if (!res.headersSent) res.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "private, no-store" })
        .end(JSON.stringify({ error: { code: status === 503 ? "unavailable" : error.code } }));
      else res.destroy();
    }
    return true;
  };
}
