// A read from the portal, without anybody's session. Old installations and an application
// that does not answer leave question mail working.
import { answerOf, exact } from "./app-read-schema.mjs";
import { CLIENT_ID } from "./clients.mjs";
import { INSTALLED } from "./modules.mjs";
import { UUID } from "./roles.mjs";

const fields = ["id", "client", "n", "made_by", "made_at", "opened"];
const validId = id => typeof id === "string" && UUID.test(id) && id === id.toLowerCase();
export function posterSource(signer, fetchImpl) {
  const app = INSTALLED.get("campaigns")?.manifest;
  const [major, minor] = app?.version.split(".").map(Number) ?? [];
  if (major !== 1 || !(minor >= 3) || app.interfaz?.inicio !== "/api/campanas/v1/inicio" || !signer?.allowsMember?.("campaigns", "team")) return;
  return async (history = false) => {
    const response = await fetchImpl("http://gateway-campaigns:8080/internal/work-notices", {
      headers: { "X-Oiksys-Identity": signer.posterNotices(history) }, redirect: "error", signal: AbortSignal.timeout(3000),
    });
    const rows = await answerOf(response);
    if (!Array.isArray(rows) || rows.length > 2000) return [];
    return rows.filter(row => exact(row, fields) && validId(row.id) && validId(row.made_by) && typeof row.client === "string" && CLIENT_ID.test(row.client)
      && Number.isSafeInteger(row.n) && row.n > 0 && Number.isSafeInteger(row.made_at) && Array.isArray(row.opened) && row.opened.every(validId));
  };
}

export async function waitingPosters(tx, person, permissions, rows) {
  if (!rows.length) return [];
  const [reads, approves] = await permissions.reaches(person, [["campaigns", "leer"], ["campaigns", "aprobar"]], tx);
  return rows.filter(row => reads.has(row.client) && approves.has(row.client) && row.made_by !== person && !row.opened.includes(person))
    .map(row => ({ item: "app:campaigns:" + row.id, turn: "version:" + row.n, at: row.made_at, href: "/campanas/?item=" + row.id }));
}
