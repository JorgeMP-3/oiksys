// OikSys frame v1 · what the Ads block of Inicio says, decided from the answers alone. No DOM here, so
// test/ can run it. The sums are the ones of today's Inicio (/inicio-anuncios.js, oiksys-ads.v1).
import { resumenPaid, money, count, delta } from "../../inicio-anuncios.js";
export { money, count, delta };

// The list of clients did not arrive. Only a 403 means «no access»; a 401 from Anuncios is the module's
// answer, not proof that the portal session ended, so it is a failure to retry like any other.
export const adsFailure = (error) => ({ kind: error?.status === 403 ? "denied" : "down" });

// The batch read (GET /clients/totals, oiksys-ads.clients-totals.v1) as the answers of one read per client, so
// both ways feed adsBlock alike: `totals` is that client's answer, `error` is a client that failed (named, as a
// loose read that failed) and a client the answer omits is one the person may not see: it is not there. An
// answer that is not the contract's is a failed read, never an empty one.
const BATCH_STATUS = { not_found: 404, unavailable: 503 };
export function batchAnswers(open, body) {
  if (body?.schema !== "oiksys-ads.clients-totals.v1" || !Array.isArray(body.clients)) throw Object.assign(new Error("ads_batch_invalid"), { status: 502 });
  const byId = new Map(body.clients.map((entry) => [entry?.client_id, entry]));
  const seen = open.filter((client) => byId.has(client.id));
  // Nobody left: every client was denied, which is what one 403 per client says today.
  if (open.length && !seen.length) throw Object.assign(new Error("ads_denied"), { status: 403 });
  return { open: seen, settled: seen.map((client) => {
    const { totals, error } = byId.get(client.id);
    return totals && !error ? { status: "fulfilled", value: totals }
      : { status: "rejected", reason: Object.assign(new Error("ads_client_failed"), { status: BATCH_STATUS[error?.code] ?? 503 }) };
  }) };
}
// Only an Anuncios image older than the batch read answers 404 or 405 to it; anything else is a real failure.
export const batchMissing = (error) => error?.status === 404 || error?.status === 405;

/**
 * @param {{ id: string, name: string }[]} open    the clients asked for
 * @param {PromiseSettledResult<object>[]} settled one answer per client, in the same order
 * `failed` names the clients without an answer and `otherGroups` counts the groups in another currency or
 * way of counting: neither is in the figures, and the block must say so (`partial`).
 */
export function adsBlock(open, settled) {
  const totals = new Map(), failed = [];
  settled.forEach((answer, i) => (answer.status === "fulfilled" ? totals.set(open[i].id, answer.value) : failed.push({ name: open[i].name, status: answer.reason?.status })));
  if (!totals.size) return { kind: failed.length && failed.every((f) => f.status === 403) ? "denied" : "down" };
  const summary = resumenPaid(open, totals), names = failed.map((f) => f.name);
  if (!summary) return { kind: "empty", failed: names };
  return { kind: "ready", summary, failed: names, otherGroups: summary.otherGroups, asked: open.length, partial: names.length > 0 || summary.otherGroups > 0 };
}
