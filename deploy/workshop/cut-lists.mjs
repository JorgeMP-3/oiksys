// The workshop stands in for the tool's own service (oiksys-caja.v1, “Its own API”). As for
// the rest of the demo, workRoutes checks the session and CSRF, and work lives in memory.
import { randomUUID } from "node:crypto";

const valid = row => Array.isArray(row) && row.length === 2 && row.every(value => typeof value === "string" && value.length <= 20);

export function cutLists() {
  const lists = new Map();
  const keep = (id, rows) => {
    clearTimeout(lists.get(id)?.expiry);
    const list = { revision: randomUUID(), rows };
    const expiry = setTimeout(() => lists.delete(id), 24 * 3600_000).unref();
    lists.set(id, { list, expiry });
    return list;
  };
  return {
    handles: path => path === "/api/m/cortes/list",
    restart() {
      for (const { expiry } of lists.values()) clearTimeout(expiry);
      lists.clear();
    },
    answer({ req, body, json, error, entries, user }) {
      if (!entries.has("tool:cortes")) return error(403, "forbidden");
      // A revision belongs to one list. A stale tab (including one left across an account
      // switch) cannot overwrite a different list. Keep unfinished rows exactly as typed.
      const current = lists.get(user.id)?.list;
      if (req.method === "GET") return json(200, current ?? keep(user.id, []));
      if (req.method !== "PUT") return error(405, "method_not_allowed");
      if (!Array.isArray(body?.rows) || body.rows.length > 100 || !body.rows.every(valid)) return error(422, "invalid_request");
      if (!current || body.revision !== current.revision) return error(409, "version_conflict");
      return json(200, { revision: keep(user.id, body.rows).revision });
    },
  };
}
