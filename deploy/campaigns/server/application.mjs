// Campañas, a reviewed application of the standalone server («Package for the standalone server», docs/contracts/oiksys-modulo-v1.md).
// The portal says who asks and what they may do, on every request. Nothing of a request goes to the output.
import { createPublicKey, verify } from "node:crypto";
import { readFileSync } from "node:fs";
import { cleanJpeg } from "./jpeg.mjs";
import { Refused, plain } from "./pieces.mjs";

const TYPES = { html: "text/html; charset=utf-8", js: "text/javascript", mjs: "text/javascript", css: "text/css" };
const files = new Map([["/campanas/", "page.html"], ...["page.js", "gallery.js", "large.js", "page.css", "picture.js", "es.mjs", "frame-link.js"].map((name) => ["/campanas/" + name, name])]
  .map(([path, name]) => [path, { type: TYPES[name.split(".").at(-1)], body: readFileSync(new URL(name, import.meta.url)) }]));
// `blob:` is what this person has just chosen, and the pictures that this page has already asked for. Only its own script can make one.
const CSP = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; manifest-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";
// A picture is only a picture, also for whoever opens its address alone.
const PICTURE = { "content-type": "image/jpeg", "x-content-type-options": "nosniff", "content-security-policy": "default-src 'none'; sandbox", "cross-origin-resource-policy": "same-origin" };

/** What a picture may be, and the small one that goes in the list. The browser draws both within this (picture.js). */
export const MOST = { picture: { side: 8192, pixels: 8_000_000, bytes: 2 * 1024 * 1024 }, small: { side: 480, pixels: 160_000, bytes: 48 * 1024 } };
// The gateway waits a minute (`timeout_s`), and Inicio fifteen seconds, in which the portal is asked twice. An upload has what is
// left of the minute, so that whoever sends it is told, and is not left without knowing.
const TIMES = { portal: 7000, upload: 55_000, body: 10_000 };
// Each upload is held in memory until it has arrived whole, and there are 256 MiB.
const AT_ONCE = 12;
// Of them, how many one person may have: whoever begins them and stops does not keep the others out.
const EACH = 3;
// What has to stay free, besides twice what is kept here. The nightly copy needs twice what the whole installation takes and 1 GB more
// (check_space, deploy/server/nightly.py): this leaves room for the rest of it, and so Campañas stops before the copy does.
const FREE = 3 * 1024 ** 3;

const part = (text) => JSON.parse(Buffer.from(text, "base64url"));
// The only thing that the agent of a person asks here (docs/contracts/oiksys-agent-search-v1.md).
const SEARCH = "campaigns.search@1", ACTIVITY = "campaigns.activity@1", HOME = "campaigns.home@1", UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

/**
 * What answers each request.
 * @param {{ app: string, issuer: string, jwk: object, authorization: string, pieces: object, base?: string, free?: () => number, size?: () => number, times?: object }} o
 *   `jwk`, the portal's public key; `authorization`, the credential of this application; `pieces`, what it keeps; `base`, where the
 *   portal answers it; `free`, the bytes that are left on the disk; `size`, the ones that what it keeps takes
 */
export function campaigns({ app, issuer, jwk, authorization, pieces, base = "http://proxy:8081/internal/", free = () => Infinity, size = () => 0, times = TIMES }) {
  const key = createPublicKey({ format: "jwk", key: jwk });
  const arriving = [], searching = new Map();

  async function portal(path, headers = { authorization }) {
    const response = await fetch(base + path, { headers, signal: AbortSignal.timeout(times.portal) });
    // Of the credential of this application, it is a fault. Of the pass, it ran out on the way.
    if ([401, 403].includes(response.status)) throw new Refused(response.status, response.status === 403 ? "forbidden" : headers.authorization ? "authentication_required" : "expired");
    if (!response.ok) throw Error();
    return response.json();
  }
  function verified(token = "", type) {
    const [header, claims, signature, ...rest] = token.split(".");
    if (!signature || rest.length) throw new Refused(401, "authentication_required");
    let head, pass;
    try { head = part(header); pass = part(claims); } catch { throw new Refused(401, "authentication_required"); }
    const { alg, kid, typ } = head, now = Math.floor(Date.now() / 1000);
    if (alg !== "RS256" || kid !== jwk.kid || typ !== type || !verify("RSA-SHA256", Buffer.from(header + "." + claims), key, Buffer.from(signature, "base64url"))
      || pass.aud !== app || pass.iss !== issuer || pass.iat !== pass.nbf || pass.nbf > now || pass.exp - pass.iat > 15) throw new Refused(401, "authentication_required");
    // The portal gives the same one for some seconds, and it may arrive with three left (REUSE_MARGIN, src/identity/routes.mjs).
    if (now >= pass.exp) throw new Refused(401, "expired");
    return pass;
  }
  async function whoAsks(token, req) {
    const pass = verified(token, "oiksys.identity.v1+jwt");
    // A pass for the company record opens only this read, with the clients and dates supplied by the portal.
    const activity = pass.operation === ACTIVITY && req.url === "/api/campanas/v1/activity";
    const agent = pass.canal === "agent" && UUID.test(pass.connection_id) && req.method === "GET" && (activity || (pass.operation === SEARCH ? req.url.split("?")[0] === "/api/campanas/v1/buscar" : pass.operation === HOME && req.url === "/api/campanas/v1/inicio"));
    if (pass.member_type !== "team" || ["herramienta", "intento", "approval", "approved_part", ...(agent ? [] : ["canal"])].some((name) => pass[name] !== undefined)) throw new Refused(403, "forbidden");
    // The clients are the ones of now: the pass may have been made some seconds before the last one was registered.
    const [me, { clientes }] = await Promise.all([portal("identity/v1/me", { "X-Oiksys-Identity": token }), clientsFor(pass.sub, "leer")]);
    if (me.user?.id !== pass.sub || me.user.member_type !== "team" || me.authorization_version !== pass.authorization_version) throw new Refused(403, "forbidden");
    if (agent && activity) {
      if (!Array.isArray(me.clientes) || me.clientes.some(one => one.nivel !== "read" || !clientes.includes(one.id))
          || !Number.isSafeInteger(me.input?.start) || !Number.isSafeInteger(me.input.end)) throw new Refused(403, "forbidden");
      return { activity: me.input, clients: me.clientes };
    }
    // To an agent, only the clients for which the portal has let it ask.
    if (agent) return { person: pass.sub, reads: new Set(me.clientes.map(({ id }) => id).filter((id) => clientes.includes(id))), waiting: null };
    const reads = new Set(clientes);
    return { person: pass.sub, reads, waiting: reads.size ? null : await waitsFor(pass.sub) };
  }
  const clientsFor = (person, action) => portal("permisos/v1/clientes?" + new URLSearchParams([["persona", person], ["app", app], ["accion", action]]));
  /**
   * Seeing no client is not the same as having no permission: the portal only lists the active ones (docs/contracts/oiksys-work-v1.md).
   * `company`: there is none, for anybody. `person`: none of the ones this person was given. Without permission, nothing is said.
   */
  async function waitsFor(person) {
    const granted = (await portal("permisos/v1/personas/" + person)).permisos[app]?.leer;
    if (granted === "*") return "company";
    if (Array.isArray(granted) && granted.length) return "person";
    throw new Refused(403, "forbidden");
  }
  /** Where a person uploads and where they decide, only to draw what they can do: each change asks again for its own. */
  async function drawn(person) {
    const [edit, approve] = (await Promise.all(["editar", "aprobar"].map((action) => clientsFor(person, action)))).map(({ clientes }) => new Set(clientes));
    return { edit, approve };
  }
  /**
   * Where nobody else can approve, and whoever uploads does not. `nobody`: in none of the clients where this person uploads. `alone`: which ones, only of
   * those where a version of theirs waits (`mine`). In a company of two, the rest would say what the other one may do. If it is not known, nothing is said.
   */
  async function aloneIn(person, uploads, mine) {
    if (!uploads.length) return { nobody: false, alone: [] };
    const { otros } = await portal("permisos/v1/clientes?" + new URLSearchParams([["persona", person], ["app", app], ["accion", "aprobar"], ["con", "otros"]])).catch(() => ({}));
    const without = Array.isArray(otros) ? uploads.filter((id) => !otros.includes(id)) : [];
    return { nobody: without.length === uploads.length, alone: without.filter((id) => mine.has(id)) };
  }
  /** Asked just before writing, and seeing it too: what arrived may have taken a minute, and the permission may have gone meanwhile. */
  async function must(person, action, client) {
    // `comprobar` also says yes to a client that was archived meanwhile (docs/contracts/oiksys-permisos-v1.md). The list has the active ones.
    const [{ clientes }, { permitido }] = await Promise.all([clientsFor(person, "leer"), portal("permisos/v1/comprobar?" + new URLSearchParams([["persona", person], ["app", app], ["accion", action], ["cliente", client]]))]);
    if (!clientes.includes(client)) throw new Refused(404, "not_found");
    if (permitido !== true) throw new Refused(403, "forbidden");
  }
  /** It is in memory and nowhere else until it is whole: one that is cut leaves nothing. */
  function arrived(req, most, time) {
    const chunks = [];
    let size = 0, late;
    return new Promise((resolve, reject) => {
      if (Number(req.headers["content-length"]) > most) throw new Refused(413, "too_large");
      late = setTimeout(() => reject(new Refused(408, "too_slow")), time);
      req.on("data", (chunk) => { if ((size += chunk.length) > most) reject(new Refused(413, "too_large")); else chunks.push(chunk); });
      req.on("end", () => resolve(Buffer.concat(chunks, size))).on("error", reject).on("close", () => reject(new Refused(400, "cut")));
    }).finally(() => { clearTimeout(late); req.removeAllListeners("data"); });
  }
  async function bodyOf(req) {
    const text = await arrived(req, 16_384, times.body);
    try { const body = JSON.parse(text); if (body && typeof body === "object" && !Array.isArray(body)) return body; } catch { /* the same as a body of another shape */ }
    throw new Refused(422, "invalid_request");
  }

  /** The two pictures arrive one after the other, the small one first: `mini` says where it ends. */
  async function upload(req, ask, { person, reads }, began) {
    const client = ask.get("client"), small = Number(ask.get("mini"));
    if (!reads.has(client)) throw new Refused(404, "not_found");
    await must(person, "editar", client);
    if (free() < 2 * size() + FREE) throw new Refused(507, "no_room");
    if (!Number.isSafeInteger(small) || small < 1 || small > MOST.small.bytes) throw new Refused(422, "invalid_picture");
    if (arriving.length >= AT_ONCE || arriving.filter((one) => one === person).length >= EACH) throw new Refused(503, "busy");
    arriving.push(person);
    try {
      const both = await arrived(req, MOST.small.bytes + MOST.picture.bytes, times.upload - (Date.now() - began));
      return [201, pieces.keep({ id: ask.get("id"), client, small: cleanJpeg(both.subarray(0, small), MOST.small), picture: cleanJpeg(both.subarray(small), MOST.picture) }, person)];
    } finally { arriving.splice(arriving.indexOf(person), 1); }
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
  async function read(path, ask, { person, reads, waiting }) {
    /** What is not of their clients does not exist, whether it does or not. */
    const theirs = (client) => { if (!client || !reads.has(client)) throw new Refused(404, "not_found"); return client; };
    if (path === "cliente") return pieces.record(theirs(ask.get("client")));
    if (path === "imagen" || path === "miniatura") {
      const picture = ask.get("v");
      theirs(pieces.clientOf(picture));
      // Neither of them says that the person has opened it: Inicio draws both by itself.
      return path === "miniatura" ? pieces.small(picture) : pieces.picture(picture);
    }
    if (path === "miniaturas") {
      const asked = [...new Set((ask.get("v") ?? "").split(","))];
      if (asked.length > 60) throw new Refused(422, "invalid_request");
      return Object.fromEntries(asked.filter((id) => reads.has(pieces.clientOf(id))).map((id) => [id, Buffer.from(pieces.small(id)).toString("base64")]));
    }
    const words = path === "buscar" ? wordsOf(ask) : null, piece = path === "pieza" ? pieces.find(ask.get("item")) : null;
    if (path === "pieza") theirs(piece?.client);
    // Whoever may upload or decide and not see is not offered that client: it would be refused.
    const can = await drawn(person);
    if (path === "pieza") {
      const detail = pieces.detail(piece.id, person, can);
      pieces.opened(detail.picture, person);
      return detail;
    }
    if (path === "inicio") return pieces.home({ reads, can, person });
    if (words) return inTurn(person, () => pieces.found({ reads, can, person, words }));
    const uploads = [...can.edit].filter((id) => reads.has(id));
    return { ...pieces.list({ reads, can, person, client: ask.get("client"), approved: Number(ask.get("aprobadas") ?? 30) }), uploads, ...await aloneIn(person, uploads, pieces.waitingFrom(person)), waiting };
  }
  async function write(path, req, { person, reads }) {
    const body = await bodyOf(req), client = path === "pieza" ? body.client : pieces.clientOfPiece(body.id);
    if (!reads.has(client)) throw new Refused(404, "not_found");
    await must(person, ["decision", "inicio"].includes(path) ? "aprobar" : "editar", client);
    // The same decision, from Inicio (docs/contracts/oiksys-work-v1.md, «Answering a row of an application»): `revision` is the version that they saw.
    if (path === "inicio") { pieces.decide({ id: body.id, n: body.revision, key: body.key, decision: body.answer, text: body.words }, person); return [200, { done: true }]; }
    if (path === "retirada") return [200, pieces.withdraw(body, person)];
    return path === "pieza" ? [201, pieces.make(body, person)] : path === "version" ? [201, pieces.add(body, person)] : [200, pieces.decide(body, person)];
  }
  const READS = new Set(["lista", "pieza", "imagen", "miniatura", "miniaturas", "inicio", "cliente", "buscar"]), WRITES = new Set(["subida", "pieza", "version", "decision", "inicio", "retirada"]);

  return async (req, res) => {
    const json = (status, body, headers = {}) => res.writeHead(status, { "content-type": "application/json", ...headers }).end(JSON.stringify(body));
    const began = Date.now(), url = new URL(req.url, "http://application"), file = files.get(url.pathname);
    try {
      if (req.url === "/api/campanas/salud" && req.method === "GET") return json(200, { ok: true });
      if (req.url === "/internal/work-notices" && req.method === "GET") {
        const pass = verified(req.headers["x-oiksys-identity"], "oiksys.work-notices.v1+jwt");
        return json(200, pieces.waiting(pass.history === true), { "cache-control": "no-store" });
      }
      // Whoever opens the page without permission gets a page (docs/contracts/oiksys-work-v1.md).
      const opens = url.pathname === "/campanas/" && ["GET", "HEAD"].includes(req.method);
      const who = await whoAsks(req.headers["x-oiksys-identity"], req).catch((error) => { if (opens && error.status === 403) return null; throw error; });
      if (!who) return res.writeHead(302, { location: `/_shell/sin-acceso/${app}/` }).end();
      if (who.activity) {
        const { start, end } = who.activity;
        let partial = false;
        const items = who.clients.flatMap(({ id: client }) => {
          const page = pieces.record(client);
          if (page.more) partial = true;
          return page.work.map(({ id, title, person, state, since }) => ({ id, title, client, by: person.id, action: state, at: Date.parse(since) }));
        }).filter(({ at }) => at >= start && at < end).sort((a, b) => b.at - a.at);
        return json(200, { operation: ACTIVITY, items: items.slice(0, 100), more: items.length > 100, partial });
      }
      if (!url.pathname.startsWith("/api/")) {
        if (!file) return json(404, { error: { code: "not_found" } });
        if (!["GET", "HEAD"].includes(req.method)) return json(405, { error: { code: "method_not_allowed" } });
        return res.writeHead(200, { "content-type": file.type, "content-security-policy": CSP, "x-content-type-options": "nosniff" }).end(file.body);
      }
      const path = url.pathname.startsWith("/api/campanas/v1/") ? url.pathname.slice("/api/campanas/v1/".length) : "";
      if (!READS.has(path) && !WRITES.has(path)) throw new Refused(404, "not_found");
      if (!(req.method === "GET" ? READS : req.method === "POST" ? WRITES : new Set()).has(path)) throw new Refused(405, "method_not_allowed");
      if (req.method === "POST") return json(...(path === "subida" ? await upload(req, url.searchParams, who, began) : await write(path, req, who)));
      const answer = await read(path, url.searchParams, who);
      return ["imagen", "miniatura"].includes(path) ? res.writeHead(200, PICTURE).end(answer) : json(200, answer);
    } catch (error) {
      // What is still arriving is not waited for: the connection ends with the answer.
      const headers = req.complete ? {} : { connection: "close" };
      // Whoever opens the page does not read a code: it is asked for again, and the portal gives another pass, or the sign-in.
      if (error.code === "expired" && file && ["GET", "HEAD"].includes(req.method)) return res.writeHead(302, { location: url.pathname + url.search, "cache-control": "no-store" }).end();
      return error instanceof Refused ? json(error.status, { error: { code: error.code } }, headers) : json(503, { error: { code: "unavailable" } }, headers);
    }
  };
}
