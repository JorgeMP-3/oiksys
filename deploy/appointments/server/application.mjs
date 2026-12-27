// Citas, a reviewed application of the standalone server («Package for the standalone server», docs/contracts/oiksys-modulo-v1.md).
// The portal says who asks and what they may do, on every request. Nothing of a request goes to the output.
import { createPublicKey, verify } from "node:crypto";
import { readFileSync } from "node:fs";
import { Refused } from "./book.mjs";

const TYPES = { html: "text/html; charset=utf-8", js: "text/javascript", mjs: "text/javascript", css: "text/css" };
const files = new Map([["/citas/", "page.html"], ["/citas/page.js", "page.js"], ["/citas/page.css", "page.css"], ["/citas/es.mjs", "es.mjs"], ["/citas/frame-link.js", "frame-link.js"]]
  .map(([path, name]) => [path, { type: TYPES[name.split(".").at(-1)], body: readFileSync(new URL(name, import.meta.url)) }]));
const CSP = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; manifest-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";

// The gateway waits five seconds for an answer (`timeout_s`). The questions to the portal of one request share what there is
// before that: on a busy machine one of them can take more than two, and what is not answered was not saved.
const LIMIT = 4500;

const part = (text) => JSON.parse(Buffer.from(text, "base64url"));

/**
 * What answers each request.
 * @param {{ app: string, issuer: string, jwk: object, authorization: string, visits: object, base?: string }} o
 *   `jwk`, the portal's public key; `authorization`, the credential of this application; `visits`, its book; `base`, where the portal answers it
 */
export function appointments({ app, issuer, jwk, authorization, visits, base = "http://proxy:8081/internal/" }) {
  const key = createPublicKey({ format: "jwk", key: jwk });

  async function portal(path, headers, signal) {
    const response = await fetch(base + path, { headers, signal });
    if ([401, 403].includes(response.status)) throw new Refused(response.status, response.status === 401 ? "authentication_required" : "forbidden");
    if (!response.ok) throw Error();
    return response.json();
  }
  async function whoAsks(token = "", signal) {
    const [header, claims, signature, ...rest] = token.split(".");
    if (!signature || rest.length) throw new Refused(401, "authentication_required");
    const { alg, kid, typ } = part(header), pass = part(claims), now = Math.floor(Date.now() / 1000);
    if (alg !== "RS256" || kid !== jwk.kid || typ !== "oiksys.identity.v1+jwt" || !verify("RSA-SHA256", Buffer.from(header + "." + claims), key, Buffer.from(signature, "base64url"))
      || pass.aud !== app || pass.iss !== issuer || pass.iat !== pass.nbf || pass.nbf > now || now >= pass.exp || pass.exp - pass.iat > 15) throw new Refused(401, "authentication_required");
    if (pass.member_type !== "team") throw new Refused(403, "forbidden");
    // The clients are the ones of now: the pass may have been made some seconds before the last one was registered.
    const [me, { clientes }] = await Promise.all([portal("identity/v1/me", { "X-Oiksys-Identity": token }, signal), clientsFor(pass.sub, "leer", signal)]);
    if (me.user?.id !== pass.sub || me.user.member_type !== "team" || me.authorization_version !== pass.authorization_version) throw new Refused(403, "forbidden");
    // Seeing no client is not the same as having no permission: the portal only lists the active ones (docs/contracts/oiksys-work-v1.md).
    // `company`: there is none, for anybody. `person`: none of the ones this person was given. Without permission, nothing is said.
    const reads = new Set(clientes), granted = reads.size ? null : await grantedTo(pass.sub, signal);
    if (!reads.size && !granted.leer) throw new Refused(403, "forbidden");
    return { person: pass.sub, reads, granted, waiting: reads.size ? null : granted.leer === "*" ? "company" : "person" };
  }
  const clientsFor = (person, action, signal) => portal("permisos/v1/clientes?" + new URLSearchParams([["persona", person], ["app", app], ["accion", action]]), { authorization }, signal);
  /** What this person was given here, by action: `"*"` or a list of clients, archived or not. */
  const grantedTo = async (person, signal) => (await portal("permisos/v1/personas/" + person, { authorization }, signal)).permisos[app] ?? {};
  /**
   * The archived clients with an appointment still to come that this person may see, and what they may do with it. The portal does
   * not list them and still says yes for each one: without this their appointments would leave the week and nobody would know.
   */
  async function archivedOf({ person, reads, granted }, signal) {
    const others = visits.expected().filter((id) => !reads.has(id)), may = others.length ? granted ?? await grantedTo(person, signal) : {};
    const [sees, edit, arrive] = ["leer", "editar", "llegada"].map((action) => new Set(others.filter((id) => may[action] === "*" || (Array.isArray(may[action]) && may[action].includes(id)))));
    return { sees, edit, arrive };
  }
  /** Which clients a person may change, only to draw the buttons: each change asks again for its own. */
  async function drawn(person, signal) {
    const [edit, arrive] = (await Promise.all(["editar", "llegada"].map((action) => clientsFor(person, action, signal)))).map(({ clientes }) => new Set(clientes));
    return { edit, arrive };
  }
  async function must(person, action, client, signal) {
    if ((await portal("permisos/v1/comprobar?" + new URLSearchParams([["persona", person], ["app", app], ["accion", action], ["cliente", client]]), { authorization }, signal)).permitido !== true) throw new Refused(403, "forbidden");
  }
  async function bodyOf(req) {
    const chunks = [];
    let size = 0;
    for await (const chunk of req) { if ((size += chunk.length) > 8192) throw new Refused(413, "too_large"); chunks.push(chunk); }
    try { const body = JSON.parse(Buffer.concat(chunks)); if (body && typeof body === "object" && !Array.isArray(body)) return body; } catch { /* the same as a body of another shape */ }
    throw new Refused(422, "invalid_request");
  }

  async function answer(req, url, who, signal) {
    const { person, reads, waiting } = who;
    const path = url.pathname.slice("/api/citas/v1/".length), reading = req.method === "GET", ask = url.searchParams;
    if (!["lista", "inicio", "cliente", "anular", "mover"].includes(path) || !url.pathname.startsWith("/api/citas/v1/")) throw new Refused(404, "not_found");
    if (reading) {
      if (path === "cliente") {
        if (!reads.has(ask.get("client"))) throw new Refused(404, "not_found");
        return [200, visits.record(ask.get("client"))];
      }
      // Whoever may note the appointments of a client and not see them is not offered that client: saving would be refused.
      const can = await drawn(person, signal);
      if (path === "inicio") return [200, visits.home({ reads, can })];
      if (path !== "lista") throw new Refused(405, "method_not_allowed");
      const archived = await archivedOf(who, signal), editable = [...can.edit].filter((id) => reads.has(id));
      for (const action of ["edit", "arrive"]) for (const id of archived[action]) can[action].add(id);
      const item = ask.has("item") ? visits.find(ask.get("item")) : ask.has("client") ? visits.ofClient(ask.get("client")) : null, seen = item && (reads.has(item.client) || archived.sees.has(item.client)) ? item : null;
      return [200, { ...visits.list({ from: seen?.date ?? ask.get("desde") ?? visits.today(), days: Number(ask.get("dias") ?? 7), reads, archived: archived.sees, can, person }), item: seen?.id ?? null, editable, waiting: archived.sees.size ? null : waiting }];
    }
    if (req.method !== "POST" || path === "cliente") throw new Refused(405, "method_not_allowed");
    const body = await bodyOf(req);
    if (path === "lista") {
      if (!reads.has(body.client)) throw new Refused(404, "not_found");
      await must(person, "editar", body.client, signal);
      return [201, visits.make(body, person)];
    }
    const visit = visits.find(body.id);
    if (!visit || !(reads.has(visit.client) || (await archivedOf(who, signal)).sees.has(visit.client))) throw new Refused(404, "not_found");
    await must(person, path === "inicio" ? "llegada" : "editar", visit.client, signal);
    return [200, path === "inicio" ? visits.arrive(body, person) : path === "mover" ? visits.move(body) : visits.cancel(body)];
  }

  return async (req, res) => {
    const json = (status, body) => res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body));
    const url = new URL(req.url, "http://application"), file = files.get(url.pathname), signal = AbortSignal.timeout(LIMIT);
    try {
      if (req.url === "/api/citas/salud" && req.method === "GET") return json(200, { ok: true });
      // Whoever opens the page without permission gets a page (docs/contracts/oiksys-work-v1.md).
      const opens = url.pathname === "/citas/" && ["GET", "HEAD"].includes(req.method);
      const who = await whoAsks(req.headers["x-oiksys-identity"], signal).catch((error) => { if (opens && error.status === 403) return null; throw error; });
      if (!who) return res.writeHead(302, { location: `/_shell/sin-acceso/${app}/` }).end();
      if (!url.pathname.startsWith("/api/")) {
        if (!file) return json(404, { error: { code: "not_found" } });
        if (!["GET", "HEAD"].includes(req.method)) return json(405, { error: { code: "method_not_allowed" } });
        return res.writeHead(200, { "content-type": file.type, "content-security-policy": CSP, "x-content-type-options": "nosniff" }).end(file.body);
      }
      return json(...await answer(req, url, who, signal));
    } catch (error) {
      return error instanceof Refused ? json(error.status, { error: { code: error.code } }) : json(503, { error: { code: "unavailable" } });
    }
  };
}
