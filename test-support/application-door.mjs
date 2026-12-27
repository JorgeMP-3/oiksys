// What the proxy of the standalone server does with an installed application (deploy/server/Caddyfile, «application», and
// Gatewayfile), for the tests of a page and the local examples, which have no proxy. The two are compared in
// tests/application-barrier.test.mjs; the real one is tried by deploy/server/test/applications.mjs.
import { DENIED_PAGE, DOWN_PAGE, doorPolicy, throughDoor } from "../src/applications.mjs";

// The only things of an answer that the browser gets from the application. All the others are the proxy's.
export const KEPT = ["accept-ranges", "content-disposition", "content-encoding", "content-language", "content-length", "content-range", "content-type", "etag", "last-modified", "retry-after"];
// The only things of a request that reach the application, besides its pass: its gateway names them (Gatewayfile).
export const PASSED = ["content-type", "accept"];
/** Whether an application may send its page there: an address of its own, written as an address is. */
export const staysInside = (path, to) => new RegExp(`^(?:/api)?/${path}(?:[/?#][!-\\[\\]-~]*)?$`).test(to) && !/\.\.|%2e/i.test(to);
/** What every answer through a door says, also when it is an error. */
export const always = (at) => ({ "content-security-policy": doorPolicy(at), "access-control-allow-origin": "null", "cache-control": "private, no-store",
  "x-content-type-options": "nosniff", "referrer-policy": "no-referrer", "connection-allowlist": "(response-origin)", "x-dns-prefetch-control": "off" });
const PREFLIGHT = { "access-control-allow-methods": "GET, HEAD, POST, PUT, PATCH, DELETE", "access-control-allow-headers": "*", "access-control-max-age": "600" };
const LIST = { "content-type": "application/json; charset=utf-8", "content-security-policy": "default-src 'none'; sandbox", "cache-control": "private, no-store", "x-content-type-options": "nosniff" };

/**
 * @param {{ id: string, path: string, health: string, lists?: string[] }} app  its row of ROUTES (src/modules.mjs)
 * @param {{ portal: string, application: string }} at  where each one answers
 * @returns {(req, res, o: { origin: string, cookie?: string }) => Promise<boolean>}  false when it is not of this application
 */
export function applicationDoor({ id, path, health, lists = [] }, { portal, application }) {
  const own = new RegExp(`^(?:/api)?/${path}(?:[/?]|$)`);
  return async (req, res, { origin, cookie = "" }) => {
    const [written] = req.url.split("?", 1), behind = throughDoor(req.url), asked = behind?.uri ?? req.url;
    const list = !behind && req.method === "GET" && lists.includes(written), alive = !behind && req.method === "GET" && req.url === health;
    if (!behind ? !list && !alive : !own.test(asked)) return false;
    const at = behind ? `/_app/${behind.door}` : "", set = behind ? always(`${origin}${at}/`) : LIST;
    const send = (status, headers = {}, body) => { res.writeHead(status, { ...headers, ...set }).end(body); return true; };
    if (behind && req.method === "OPTIONS") return send(204, PREFLIGHT);
    let pass = null;
    if (!alive) {
      const headers = Object.fromEntries(["origin", "accept", "x-csrf-token", "sec-fetch-site", "sec-fetch-mode", "sec-fetch-dest"].flatMap((name) => (req.headers[name] ? [[name, req.headers[name]]] : [])));
      const answer = await fetch(portal + "/internal/auth/v1/verify", { redirect: "manual", headers: { ...headers, cookie, "x-oiksys-module": id, "x-forwarded-method": req.method, "x-forwarded-uri": req.url } });
      if (answer.status !== 204) {
        const kept = Object.fromEntries(["content-type", "location"].flatMap((name) => (answer.headers.get(name) ? [[name, answer.headers.get(name)]] : [])));
        return send(answer.status, kept, Buffer.from(await answer.arrayBuffer()));
      }
      pass = answer.headers.get("x-oiksys-identity");
    }
    const writes = !["GET", "HEAD"].includes(req.method), chunks = [];
    if (writes) for await (const chunk of req) chunks.push(chunk);
    const answer = await fetch(application + asked, { method: req.method, redirect: "manual", ...(writes ? { body: Buffer.concat(chunks) } : {}),
      headers: { "accept-encoding": "identity", ...Object.fromEntries(PASSED.flatMap((name) => (req.headers[name] ? [[name, req.headers[name]]] : []))), ...(pass ? { "x-oiksys-identity": pass } : {}) } }).catch(() => null);
    if (alive) { res.writeHead(answer?.status ?? 503, { "cache-control": "private, no-store" }).end(); return true; }
    const framed = req.headers["sec-fetch-dest"] === "iframe", page = { "content-type": "text/html; charset=utf-8" };
    if (!answer || [502, 503, 504].includes(answer.status)) return framed ? send(503, page, DOWN_PAGE) : send(503);
    if (answer.status === 403 && framed) return send(403, page, DENIED_PAGE);
    const kept = Object.fromEntries(KEPT.flatMap((name) => (answer.headers.get(name) && name !== "content-encoding" && name !== "content-length" ? [[name, answer.headers.get(name)]] : [])));
    const to = answer.headers.get("location"), inside = to && staysInside(path, to);
    return send(answer.status, { ...kept, ...(inside ? { location: at + to } : {}) }, [204, 304].includes(answer.status) ? undefined : Buffer.from(await answer.arrayBuffer()));
  };
}
