// Citas, a reviewed application of the standalone server («Package for the standalone server», docs/contracts/oiksys-modulo-v1.md).
// The portal says who asks and what they may do, on every request. Nothing of a request goes to the output.
import { createServer } from "node:http";
import { createPublicKey, verify } from "node:crypto";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { book, localDay, Refused } from "./book.mjs";

const app = process.env.OIKSYS_APPLICATION, issuer = process.env.OIKSYS_ORIGIN, RETENTION = 730;
const jwk = JSON.parse(readFileSync("/run/identity.jwk")), key = createPublicKey({ format: "jwk", key: jwk });
const authorization = "Bearer " + readFileSync("/run/secrets/service", "utf8");
const visits = book(new DatabaseSync("/data/appointments.db"), { retention: RETENTION });
visits.forget();
setInterval(visits.forget, 12 * 3600_000).unref();

const TYPES = { html: "text/html; charset=utf-8", js: "text/javascript", mjs: "text/javascript", css: "text/css" };
const files = new Map([["/citas/", "page.html"], ["/citas/page.js", "page.js"], ["/citas/page.css", "page.css"], ["/citas/es.mjs", "es.mjs"], ["/citas/frame-link.js", "frame-link.js"]]
  .map(([path, name]) => [path, { type: TYPES[name.split(".").at(-1)], body: readFileSync(new URL(name, import.meta.url)) }]));
const CSP = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; manifest-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";

async function portal(path, headers) {
  const response = await fetch("http://proxy:8081/internal/" + path, { headers, signal: AbortSignal.timeout(2000) });
  if ([401, 403].includes(response.status)) throw new Refused(response.status, response.status === 401 ? "authentication_required" : "forbidden");
  if (!response.ok) throw Error();
  return response.json();
}
const part = (text) => JSON.parse(Buffer.from(text, "base64url"));
async function whoAsks(token = "") {
  const [header, claims, signature, ...rest] = token.split(".");
  if (!signature || rest.length) throw new Refused(401, "authentication_required");
  const { alg, kid, typ } = part(header), pass = part(claims), now = Math.floor(Date.now() / 1000);
  if (alg !== "RS256" || kid !== jwk.kid || typ !== "oiksys.identity.v1+jwt" || !verify("RSA-SHA256", Buffer.from(header + "." + claims), key, Buffer.from(signature, "base64url"))
    || pass.aud !== app || pass.iss !== issuer || pass.iat !== pass.nbf || pass.nbf > now || now >= pass.exp || pass.exp - pass.iat > 15) throw new Refused(401, "authentication_required");
  if (pass.member_type !== "team") throw new Refused(403, "forbidden");
  const me = await portal("identity/v1/me", { "X-Oiksys-Identity": token });
  if (me.user?.id !== pass.sub || me.user.member_type !== "team" || me.authorization_version !== pass.authorization_version || !Array.isArray(me.clientes)) throw new Refused(403, "forbidden");
  return { person: pass.sub, reads: new Set(me.clientes.map(({ id }) => id)) };
}
/** Which clients a person may change, only to draw the buttons: each change asks again for its own. */
async function drawn(person) {
  const lists = await Promise.all(["editar", "llegada"].map((action) => portal("permisos/v1/clientes?" + new URLSearchParams([["persona", person], ["app", app], ["accion", action]]), { authorization })));
  const [edit, arrive] = lists.map(({ clientes }) => new Set(clientes));
  return { edit, arrive };
}
async function must(person, action, client) {
  if ((await portal("permisos/v1/comprobar?" + new URLSearchParams([["persona", person], ["app", app], ["accion", action], ["cliente", client]]), { authorization })).permitido !== true) throw new Refused(403, "forbidden");
}
async function bodyOf(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) { if ((size += chunk.length) > 8192) throw new Refused(413, "too_large"); chunks.push(chunk); }
  try { const body = JSON.parse(Buffer.concat(chunks)); if (body && typeof body === "object" && !Array.isArray(body)) return body; } catch { /* the same as a body of another shape */ }
  throw new Refused(422, "invalid_request");
}

async function answer(req, url, { person, reads }) {
  const path = url.pathname.slice("/api/citas/v1/".length), reading = req.method === "GET", ask = url.searchParams;
  if (!["lista", "inicio", "cliente", "anular"].includes(path) || !url.pathname.startsWith("/api/citas/v1/")) throw new Refused(404, "not_found");
  if (!reads.size) throw new Refused(403, "forbidden");
  if (reading) {
    if (path === "cliente") {
      if (!reads.has(ask.get("client"))) throw new Refused(404, "not_found");
      return [200, visits.record(ask.get("client"))];
    }
    const can = await drawn(person);
    if (path === "inicio") return [200, visits.home({ reads, can })];
    if (path !== "lista") throw new Refused(405, "method_not_allowed");
    const item = ask.has("item") ? visits.find(ask.get("item")) : null, seen = item && reads.has(item.client) ? item : null;
    return [200, { ...visits.list({ from: seen?.date ?? ask.get("desde") ?? localDay(), days: Number(ask.get("dias") ?? 7), reads, can, person }), item: seen?.id ?? null, editable: [...can.edit] }];
  }
  if (req.method !== "POST" || path === "cliente") throw new Refused(405, "method_not_allowed");
  const body = await bodyOf(req);
  if (path === "lista") {
    if (!reads.has(body.client)) throw new Refused(404, "not_found");
    await must(person, "editar", body.client);
    return [201, visits.make(body, person)];
  }
  const visit = visits.find(body.id);
  if (!visit || !reads.has(visit.client)) throw new Refused(404, "not_found");
  await must(person, path === "inicio" ? "llegada" : "editar", visit.client);
  return [200, path === "inicio" ? visits.arrive(body, person) : visits.cancel(body)];
}

createServer(async (req, res) => {
  const json = (status, body) => res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body));
  const url = new URL(req.url, "http://application"), file = files.get(url.pathname);
  try {
    if (req.url === "/api/citas/salud" && req.method === "GET") return json(200, { ok: true });
    const who = await whoAsks(req.headers["x-oiksys-identity"]);
    if (!url.pathname.startsWith("/api/")) {
      if (!file) return json(404, { error: { code: "not_found" } });
      if (!["GET", "HEAD"].includes(req.method)) return json(405, { error: { code: "method_not_allowed" } });
      // Whoever opens the page without permission gets a page (docs/contracts/oiksys-work-v1.md).
      if (url.pathname === "/citas/" && !who.reads.size) return res.writeHead(302, { location: `/_shell/sin-acceso/${app}/` }).end();
      return res.writeHead(200, { "content-type": file.type, "content-security-policy": CSP, "x-content-type-options": "nosniff" }).end(file.body);
    }
    return json(...await answer(req, url, who));
  } catch (error) {
    return error instanceof Refused ? json(error.status, { error: { code: error.code } }) : json(503, { error: { code: "unavailable" } });
  }
}).listen(8080, "0.0.0.0");
