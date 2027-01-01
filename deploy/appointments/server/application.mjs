// Citas, a reviewed application of the standalone server («Package for the standalone server», docs/contracts/oiksys-modulo-v1.md).
// The portal says who asks and what they may do, on every request. Nothing of a request goes to the output.
import { createPublicKey, verify } from "node:crypto";
import { readFileSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";
import { Refused, plain } from "./book.mjs";
import t from "./es.mjs";

const TYPES = { html: "text/html; charset=utf-8", js: "text/javascript", mjs: "text/javascript", css: "text/css" };
const files = new Map([["/citas/", "page.html"], ["/citas/page.js", "page.js"], ["/citas/page.css", "page.css"], ["/citas/es.mjs", "es.mjs"], ["/citas/frame-link.js", "frame-link.js"]]
  .map(([path, name]) => [path, { type: TYPES[name.split(".").at(-1)], body: readFileSync(new URL(name, import.meta.url)) }]));
const CSP = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; manifest-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";

// The gateway waits five seconds for an answer (`timeout_s`). The questions to the portal of one request share what there is
// before that: on a busy machine one of them can take more than two, and what is not answered was not saved.
const LIMIT = 4500;
const NEXT = "appointments.next@1", MOVE = "appointments.move@1", MAKE = "appointments.make@1", SEARCH = "appointments.search@1", ACTIVITY = "appointments.activity@1", HOME = "appointments.home@1";
// What an agent prepares here and its person says yes to.
const CHANGES = [MOVE, MAKE];
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

const part = (text) => JSON.parse(Buffer.from(text, "base64url"));

/**
 * What answers each request.
 * @param {{ app: string, issuer: string, jwk: object, authorization: string, visits: object, base?: string }} o
 *   `jwk`, the portal's public key; `authorization`, the credential of this application; `visits`, its book; `base`, where the portal answers it
 */
export function appointments({ app, issuer, jwk, authorization, visits, base = "http://proxy:8081/internal/" }) {
  const key = createPublicKey({ format: "jwk", key: jwk }), searching = new Map();

  async function portal(path, headers, signal) {
    const response = await fetch(base + path, { headers, signal });
    // Of the credential of this application, it is a fault. Of the pass, it ran out on the way.
    if ([401, 403].includes(response.status)) throw new Refused(response.status, response.status === 403 ? "forbidden" : headers.authorization ? "authentication_required" : "expired");
    if (!response.ok) throw Error();
    return response.json();
  }
  async function whoAsks(token = "", signal, req) {
    const [header, claims, signature, ...rest] = token.split(".");
    if (!signature || rest.length) throw new Refused(401, "authentication_required");
    const { alg, kid, typ } = part(header), pass = part(claims), now = Math.floor(Date.now() / 1000);
    if (alg !== "RS256" || kid !== jwk.kid || typ !== "oiksys.identity.v1+jwt" || !verify("RSA-SHA256", Buffer.from(header + "." + claims), key, Buffer.from(signature, "base64url"))
      || pass.aud !== app || pass.iss !== issuer || pass.iat !== pass.nbf || pass.nbf > now || pass.exp - pass.iat > 15) throw new Refused(401, "authentication_required");
    // The portal gives the same one for some seconds, and it may arrive with three left (REUSE_MARGIN, src/identity/routes.mjs).
    if (now >= pass.exp) throw new Refused(401, "expired");
    const connected = app === "appointments" && UUID.test(pass.connection_id) && pass.herramienta === undefined && pass.intento === undefined;
    const agent = connected && pass.canal === "agent" && pass.approval === undefined && pass.approved_part === undefined;
    const approved = connected && pass.canal === "approved" && CHANGES.includes(pass.operation) && UUID.test(pass.approval) && UUID.test(pass.approved_part);
    if (pass.member_type !== "team") throw new Refused(403, "forbidden");
    // A check only reads the receipt of the signed part. Its person may no longer have the client or the agent.
    if (approved && req.method === "GET" && req.url === "/api/citas/v1/hecha?id=" + pass.approved_part)
      return { check: pass.approved_part, person: pass.sub };
    const next = agent && pass.operation === NEXT && req.method === "GET" && req.url === "/api/citas/v1/proxima";
    const search = agent && pass.operation === SEARCH && req.method === "GET" && req.url.split("?")[0] === "/api/citas/v1/buscar";
    const activity = agent && pass.operation === ACTIVITY && req.method === "GET" && req.url === "/api/citas/v1/activity";
    const home = agent && pass.operation === HOME && req.method === "GET" && req.url === "/api/citas/v1/inicio";
    const prepare = agent && CHANGES.includes(pass.operation) && req.method === "POST" && req.url === "/api/citas/v1/propuesta";
    const execute = approved && req.method === "POST" && req.url === "/api/citas/v1/aprobada";
    if (pass.canal !== undefined && !next && !search && !activity && !home && !prepare && !execute) throw new Refused(403, "forbidden");
    // Read the whole request before asking again about the consent, company switch and permissions.
    const body = prepare || execute ? await bodyOf(req) : null;
    // The clients are the ones of now: the pass may have been made some seconds before the last one was registered.
    const identify = () => portal("identity/v1/me", { "X-Oiksys-Identity": token }, signal);
    const [{ clientes }, edit, identity] = await Promise.all([clientsFor(pass.sub, "leer", signal),
      body && clientsFor(pass.sub, "editar", signal), execute ? null : identify()]);
    // Only /me rechecks the whole approval. Nothing else may be in flight between that check and the change.
    const me = execute ? await identify() : identity;
    if (me.user?.id !== pass.sub || me.user.member_type !== "team" || me.authorization_version !== pass.authorization_version) throw new Refused(403, "forbidden");
    if (activity) {
      if (!Array.isArray(me.clientes) || me.clientes.some(one => one.nivel !== "read" || !clientes.includes(one.id))
          || !Number.isSafeInteger(me.input?.start) || !Number.isSafeInteger(me.input.end)) throw new Refused(403, "forbidden");
      return { activity: me.input, clients: me.clientes };
    }
    // The search of the portal and Inicio, for an agent (docs/contracts/oiksys-agent-search-v1.md, oiksys-agent-home-v1.md): only the clients for which the portal has let it ask.
    if (search || home) return { person: pass.sub, reads: new Set(me.clientes.map(({ id }) => id).filter((id) => clientes.includes(id))), waiting: null };
    if (next && me.input !== undefined) {
      // A missing client would make a complete list untrue. The portal checks the same set again before delivery.
      if (!Array.isArray(clientes) || !Array.isArray(me.clientes) || !me.input || typeof me.input !== "object" || Array.isArray(me.input))
        throw new Refused(403, "forbidden");
      const visible = new Set(clientes);
      if (me.clientes.some(one => one?.nivel !== "read" || !visible.has(one.id))) throw new Refused(403, "forbidden");
      const clients = me.clientes.map(one => one.id);
      // Only a private page asks for one next slot per client. Its input cannot also select a range.
      if (isDeepStrictEqual(me.input, { by_client: true }) && clients.length) return { nextFor: clients };
      return { clients, range: me.input };
    }
    if (agent || approved) {
      const client = me.clientes?.[0];
      if (!Array.isArray(me.clientes) || me.clientes.length !== 1 || client?.nivel !== "read"
        || !Array.isArray(clientes) || !clientes.includes(client.id)) throw new Refused(403, "forbidden");
      if (next) return { next: client.id };
      if (!Array.isArray(edit?.clientes) || !edit.clientes.includes(client.id)) throw new Refused(403, "forbidden");
      if (prepare) {
        if (body.input?.client !== client.id) throw new Refused(403, "forbidden");
        return { prepare: body.input, operation: pass.operation, reads: new Set(clientes) };
      }
      const approval = me.approval;
      if (approval?.id !== pass.approval || approval.part !== pass.approved_part || approval.operation !== pass.operation || approval.client !== client.id
        || !Array.isArray(approval.seal) || approval.seal.length !== 1 || !approval.seal[0]?.change
        || body.id !== approval.part || !isDeepStrictEqual(body.do, approval.seal[0].change)) throw new Refused(403, "forbidden");
      return { approval, person: pass.sub };
    }
    const reads = new Set(clientes);
    return { person: pass.sub, reads, waiting: reads.size ? null : await waitsFor(pass.sub, signal) };
  }
  const clientsFor = (person, action, signal) => portal("permisos/v1/clientes?" + new URLSearchParams([["persona", person], ["app", app], ["accion", action]]), { authorization }, signal);
  /**
   * Seeing no client is not the same as having no permission: the portal only lists the active ones (docs/contracts/oiksys-work-v1.md).
   * `company`: there is none, for anybody. `person`: none of the ones this person was given. Without permission, nothing is said.
   */
  async function waitsFor(person, signal) {
    const granted = (await portal("permisos/v1/personas/" + person, { authorization }, signal)).permisos[app]?.leer;
    if (granted === "*") return "company";
    if (Array.isArray(granted) && granted.length) return "person";
    throw new Refused(403, "forbidden");
  }
  /** Which clients a person may change, only to draw the buttons: each change asks again for its own. */
  async function drawn(person, signal) {
    const [edit, arrive] = (await Promise.all(["editar", "llegada"].map((action) => clientsFor(person, action, signal)))).map(({ clientes }) => new Set(clientes));
    return { edit, arrive };
  }
  async function must(person, action, client, signal) {
    // `comprobar` also says yes to a client that was archived meanwhile (docs/contracts/oiksys-permisos-v1.md). The list has the active ones.
    const [{ clientes }, { permitido }] = await Promise.all([clientsFor(person, "leer", signal), portal("permisos/v1/comprobar?" + new URLSearchParams([["persona", person], ["app", app], ["accion", action], ["cliente", client]]), { authorization }, signal)]);
    if (!clientes.includes(client)) throw new Refused(404, "not_found");
    if (permitido !== true) throw new Refused(403, "forbidden");
  }
  /** One search at a time for each person, from any page or agent of theirs. The next one waits as long as the last one took: everybody else is answered meanwhile. */
  async function inTurn(person, look) {
    const before = searching.get(person), { promise: turn, resolve: over } = Promise.withResolvers();
    searching.set(person, turn);
    await before;
    const began = performance.now();
    try { return look(); } finally { setTimeout(() => { over(); if (searching.get(person) === turn) searching.delete(person); }, performance.now() - began); }
  }
  /** What is looked for: each word with the clients that are called so, which only the portal knows (docs/contracts/oiksys-work-v1.md, «What an application finds»). */
  function wordsOf(ask) {
    const words = ask.getAll("word").map((one) => { const [word, ...clients] = one.split(" "); return { word: plain(word), clients: new Set(clients) }; });
    if (!words.length || words.length > 50 || words.some(({ word, clients }) => !word || word.length > 100 || clients.size > 100)) throw new Refused(422, "invalid_request");
    return words;
  }
  async function bodyOf(req) {
    const chunks = [];
    let size = 0;
    for await (const chunk of req) { if ((size += chunk.length) > 8192) throw new Refused(413, "too_large"); chunks.push(chunk); }
    try { const body = JSON.parse(Buffer.concat(chunks)); if (body && typeof body === "object" && !Array.isArray(body)) return body; } catch { /* the same as a body of another shape */ }
    throw new Refused(422, "invalid_request");
  }

  async function answer(req, url, { person, reads, waiting }, signal) {
    const path = url.pathname.slice("/api/citas/v1/".length), reading = req.method === "GET", ask = url.searchParams;
    if (!["lista", "inicio", "cliente", "buscar", "anular", "mover"].includes(path) || !url.pathname.startsWith("/api/citas/v1/")) throw new Refused(404, "not_found");
    if (reading) {
      if (path === "cliente") {
        if (!reads.has(ask.get("client"))) throw new Refused(404, "not_found");
        return [200, visits.record(ask.get("client"))];
      }
      if (path === "buscar") {
        const words = wordsOf(ask);
        return [200, await inTurn(person, () => { signal.throwIfAborted(); return visits.found({ reads, words }); })];
      }
      // Whoever may note the appointments of a client and not see them is not offered that client: saving would be refused.
      const can = await drawn(person, signal);
      if (path === "inicio") return [200, visits.home({ reads, can })];
      if (path !== "lista") throw new Refused(405, "method_not_allowed");
      const item = ask.has("item") ? visits.find(ask.get("item")) ?? visits.cancelledOne(ask.get("item")) : ask.has("client") ? visits.ofClient(ask.get("client")) : null, seen = item && reads.has(item.client) ? item : null;
      return [200, { ...visits.list({ from: seen?.date ?? ask.get("desde") ?? visits.today(), days: Number(ask.get("dias") ?? 7), reads, can, person }), item: seen?.id ?? null, editable: [...can.edit].filter((id) => reads.has(id)), waiting }];
    }
    if (req.method !== "POST" || ["cliente", "buscar"].includes(path)) throw new Refused(405, "method_not_allowed");
    const body = await bodyOf(req);
    if (path === "lista") {
      if (!reads.has(body.client)) throw new Refused(404, "not_found");
      await must(person, "editar", body.client, signal);
      return [201, visits.make(body, person)];
    }
    const visit = visits.find(body.id);
    if (!visit || !reads.has(visit.client)) throw new Refused(404, "not_found");
    await must(person, path === "inicio" ? "llegada" : "editar", visit.client, signal);
    return [200, path === "inicio" ? visits.arrive(body, person) : path === "mover" ? visits.move(body, person) : visits.cancel(body, person)];
  }

  return async (req, res) => {
    const json = (status, body) => res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body));
    const url = new URL(req.url, "http://application"), file = files.get(url.pathname), signal = AbortSignal.timeout(LIMIT);
    try {
      if (req.url === "/api/citas/salud" && req.method === "GET") return json(200, { ok: true });
      // Whoever opens the page without permission gets a page (docs/contracts/oiksys-work-v1.md).
      const opens = url.pathname === "/citas/" && ["GET", "HEAD"].includes(req.method);
      const who = await whoAsks(req.headers["x-oiksys-identity"], signal, req).catch((error) => { if (opens && error.status === 403) return null; throw error; });
      if (!who) return res.writeHead(302, { location: `/_shell/sin-acceso/${app}/` }).end();
      if (who.activity) {
        const { start, end } = who.activity;
        const items = who.clients.flatMap(({ id: client }) => {
          const rows = visits.record(client).work.filter(one => one.last);
          return rows.map(({ id, title, due, last }) => ({ id, title, client, due, by: last.person.id, action: last.did, at: Date.parse(last.at) }));
        }).filter(({ at }) => at >= start && at < end).sort((a, b) => b.at - a.at);
        return json(200, { operation: ACTIVITY, items: items.slice(0, 100), more: items.length > 100, partial: false });
      }
      if (who.check) return json(200, { items: visits.receipt(who.check, who.person) ? ["done"] : [] });
      if (who.prepare) {
        const made = who.operation === MAKE, seal = made ? visits.prepareMake(who.prepare, who.reads) : visits.prepareMove(who.prepare), { change } = seal, found = seal.busy && visits.sees(change, who.reads);
        // Only the person sees the reason and any clash. Never copy another appointment's details.
        const item = made ? { title: change.reason, ...(seal.busy && { notes: [(found ? t.clash : t.clashUnseen)(change.time)] }) } : { title: seal.busy ? (found ? t.overlap : t.overlapUnseen)(seal.from.reason, change.time) : seal.from.reason };
        return json(200, { operation: who.operation, subject: made ? t.on(change, visits.today()) : t.reschedule(seal.from, change), parts: [{
          client: { id: who.prepare.client }, do: change, text: null, without: [],
          items: [{ ...item, who: [], due: null, labels: [], seal }],
        }] });
      }
      if (who.approval) {
        const { part, client, seal, operation } = who.approval;
        visits[operation === MAKE ? "approvedMake" : "approvedMove"](part, who.person, client, seal[0]);
        return json(200, { done: true, items: ["done"] });
      }
      if (who.nextFor) return json(200, { operation: NEXT, status: "complete", items: visits.nextFor(who.nextFor) });
      if (who.range) return json(200, { operation: NEXT, ...visits.times(who.clients, who.range) });
      if (who.next) {
        const next = visits.next(who.next);
        return json(200, { operation: NEXT, status: "complete", items: next ? [{ ...next, client: { id: who.next } }] : [] });
      }
      if (!url.pathname.startsWith("/api/")) {
        if (!file) return json(404, { error: { code: "not_found" } });
        if (!["GET", "HEAD"].includes(req.method)) return json(405, { error: { code: "method_not_allowed" } });
        return res.writeHead(200, { "content-type": file.type, "content-security-policy": CSP, "x-content-type-options": "nosniff" }).end(file.body);
      }
      return json(...await answer(req, url, who, signal));
    } catch (error) {
      // Whoever opens the page does not read a code: it is asked for again, and the portal gives another pass, or the sign-in.
      if (error.code === "expired" && file && ["GET", "HEAD"].includes(req.method)) return res.writeHead(302, { location: url.pathname + url.search, "cache-control": "no-store" }).end();
      return error instanceof Refused ? json(error.status, { error: { code: error.code } }) : json(503, { error: { code: "unavailable" } });
    }
  };
}
