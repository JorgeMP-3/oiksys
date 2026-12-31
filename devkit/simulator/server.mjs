#!/usr/bin/env node
// A pretend OikSys, locally. It plays the three parts a tool touches in OikSys:
//
// 1. The shell: /_shell/v1/* and /styles.css, with the design system's tokens and a minimal bar.
// 2. The proxy: on /api/<module>/… it takes the session (here, the test person of the cookie) and passes the module a
//   signed identity in the shape of oiksys.identity.v1 (RS256, 15 s, aud = the module).
// 3. The modules: they check that identity like the real ones and answer the catalogue's capabilities with synthetic
//   data and the same errors.
//
// It also serves each tool's build on /m/<name>/, in the frame that it has in OikSys (page.mjs), and /_sim/ to change person
// or simulate an outage.
//
//     node simulator/server.mjs [--puerto 4810] [a tool's folder …]
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { createServer, request } from "node:http";
import { fork } from "node:child_process";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { loadCatalogue, routePattern } from "../catalogue/catalogue.mjs";
import { BUILT_INS, CLIENT_LIST } from "../modules/catalogue.mjs";
import { barOf } from "./bar.mjs";
import { COMPANY } from "./company.mjs";
import { CLIENTS } from "./data.mjs";
import { installedModules } from "../installation.mjs";
import { ApiError, can, HANDLERS as ADS } from "./ads.mjs";
import { HANDLERS as OWN, idOf, shownApps } from "./own.mjs";
import { ISS, createSigner } from "./identity.mjs";
import { commentOwner } from "./comment-action.mjs";
import { ACCESS, documentHeaders, documentOf, fileHeaders, pageAround, PAPER, paperOf, portalFile, SANDBOX, toFrame, TOOL_ID } from "./page.mjs";
import es from "./es.mjs";
import says from "../frame/es.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DEVKIT = path.resolve(HERE, "..");
const PEOPLE = COMPANY;
const TEAM = PEOPLE.people.filter((one) => one.member_type === "team");

// What tells the bar that something is half written, from inside the frame: of its folders, one that the frame may load.
const WRITING = "/_shell/v1/writing.js";

/** Which kinds of person each module admits (like the core's policy) and who answers its capabilities. */
const MODULES = {
  anuncios: { admits: ["team"], handlers: ADS },
  bff: { admits: ["team"], handlers: OWN },
};
// The apps and actions of oiksys.permisos.v1, as the BFF lists them in bff.my-permissions.
const permissionApps = () => shownApps([...BUILT_INS, ...installedModules().apps]);

const TYPES = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8", ".json": "application/json; charset=utf-8", ".svg": "image/svg+xml",
  ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".woff2": "font/woff2", ".ico": "image/x-icon",
  ".txt": "text/plain; charset=utf-8", ".webmanifest": "application/manifest+json",
};

const readCookies = (header = "") =>
  Object.fromEntries(header.split(";").map((p) => p.trim().split("=")).filter(([k]) => k).map(([k, ...v]) => [k, decodeURIComponent(v.join("="))]));

function personOf(req, fallback) {
  const alias = req.headers["x-oiksys-sim-persona"] ?? readCookies(req.headers.cookie).oiksys_sim_persona ?? fallback; // the header, from a tab with the bar
  const p = PEOPLE.people.find((x) => x.alias === alias);
  return p ? { ...p, authorization_version: `sim-${p.alias}-1` } : null; // "nadie" (nobody) or unknown: no session
}
const faultOf = (req) => readCookies(req.headers.cookie).oiksys_sim_fallo ?? null;

function send(res, status, body, headers = {}) {
  const json = typeof body === "string" ? body : JSON.stringify(body);
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "private, no-store", ...headers });
  res.end(json);
}
const errorJson = (res, status, code) => send(res, status, { error: { code } });
/** The object of a request, or null if it is too long or is not one. */
async function jsonOf(req, most) {
  let data = "";
  for await (const part of req) { data += part; if (Buffer.byteLength(data) > most) return null; }
  try { const value = JSON.parse(data); return value && typeof value === "object" ? value : null; } catch { return null; }
}

function serveFile(res, file, headers = {}) {
  if (!existsSync(file) || !statSync(file).isFile()) return errorJson(res, 404, "not_found");
  res.writeHead(200, { "Content-Type": TYPES[path.extname(file)] ?? "application/octet-stream", "Cache-Control": "no-cache", ...headers });
  res.end(readFileSync(file));
}

function controlPage(back, person, fault, tools) {
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const v = encodeURIComponent(back);
  const people = PEOPLE.people
    .map((p) => `<li><a href="/_sim/persona?alias=${p.alias}&amp;volver=${v}">${esc(p.name)}</a>${person?.alias === p.alias ? es.now : ""}<br><small>${esc(p.explanation)}</small></li>`)
    .join("");
  const faults = Object.entries(es.fault)
    .map(([type, label]) => `<li><a href="/_sim/fallo?tipo=${type}&amp;volver=${v}">${esc(label)}</a>${(fault ?? "ninguno") === type ? es.now : ""}</li>`)
    .join("");
  const links = tools.map(({ manifest: m }) => `<li><a href="/m/${esc(m.nombre)}/">/m/${esc(m.nombre)}/</a> · ${esc(m.titulo)}</li>`).join("") || `<li>${es.noTools}</li>`;
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>${es.title}</title>
<link rel="stylesheet" href="/styles.css"></head><body style="padding:24px;max-width:760px">
<h1>${es.title}</h1><p>${es.synthetic}</p>
<h2>${es.testPerson}</h2><ul>${people}<li><a href="/_sim/persona?alias=nadie&amp;volver=${v}">${es.noSession}</a> (401)</li></ul>
<h2>${es.faults}</h2><ul>${faults}</ul>
<h2>${es.tools}</h2><ul>${links}</ul>
<h2>${es.toLookAt}</h2><ul><li><a href="/_sim/identidad?modulo=anuncios">${es.identity}</a></li>
<li><a href="/_sim/jwks.json">${es.publicKey}</a></li><li><a href="/_sim/catalogo">${es.catalogue}</a></li></ul>
<p><a href="${esc(back)}">${es.back}</a></p></body></html>`;
}

/**
 * Start the simulator. `tools` are folders with oiksys-modulo.json; their dist/ is served on /m/<name>/ and the server
 * of a full module runs with a Postgres in memory.
 *
 * With `bar`, a build is a page to try as each person of the company: a thin bar on top, and its reads work. `mount` puts
 * a tool, or a new version of one, without stopping. `dataDir` is where a full module keeps its data. Without it, in memory.
 * @returns {Promise<{url: string, server: object, mount: Function, unmount: Function, mounted: () => object[], close: () => Promise<void>, signer: object, state: () => Promise<object>}>}
 */
export async function start({ port = 4810, host = "127.0.0.1", tools = [], defaultPerson = PEOPLE.default, silent = false, now, cataloguePath, actionClock, isolateServers = false, bar = false } = {}) {
  const signer = createSigner();
  const assertions = new Map();
  const { document, capabilities } = loadCatalogue(cataloguePath);
  const unpublished = loadCatalogue(path.join(HERE, "unpublished-capabilities.openapi.json")).capabilities.filter((c) => !capabilities.some((v) => v.id === c.id));
  const routes = [...capabilities, ...unpublished].map((c) => ({ ...c, pattern: routePattern(c.ruta), modulo: c.ruta.split("/")[2] }));
  const readTool = (dir, more) => ({ ...more, dir: path.resolve(dir), manifest: JSON.parse(readFileSync(path.join(dir, "oiksys-modulo.json"), "utf8")) });
  const mounted = tools.map((dir) => readTool(dir));
  const listed = PEOPLE.people.filter((p) => p.listed && p.member_type === "team");
  const tokens = readFileSync(path.join(DEVKIT, "ui", "tokens-shell.css"), "utf8") + readFileSync(path.join(HERE, "shell", bar ? "bar.css" : "rail.css"), "utf8");
  const log = (...a) => silent || console.log(...a);
  const actionPreviews = new Map(); let actionRevision = 0;
  const ownerComment = commentOwner({ clients: CLIENTS, can: can, now: actionClock });

  const server = createServer(async (req, res) => {
    try {
      await handle(req, res);
    } catch (e) {
      log("error", e);
      if (!res.headersSent) errorJson(res, 500, "simulator");
    }
  });

  async function callCommentOwner(person, params, input, key, fault) {
    const address = server.address();
    const bind = address.address === '::' ? '::1' : address.address === '0.0.0.0' ? '127.0.0.1' : address.address;
    const host = bind.includes(':') ? `[${bind}]` : bind;
    const endpoint = `http://${host}:${address.port}/api/anuncios/v1/clients/${encodeURIComponent(params.client_id)}/ads/${encodeURIComponent(params.ad_id)}/comments/accion`;
    const headers = { 'content-type': 'application/json', 'x-oiksys-identity': signer.sign(person, 'anuncios', { canal: 'herramienta', herramienta: TOOL_ID, ...(key ? { intento: key } : {}) }),
      ...(key ? { 'Idempotency-Key': key } : {}), ...(fault ? { cookie: `oiksys_sim_fallo=${fault}` } : {}) };
    const response = await fetch(endpoint, { method: 'POST', headers, body: JSON.stringify(input) });
    return { status: response.status, body: await response.json() };
  }

  /** An action, as its tests ask for it (`/_sim/acciones`) or as the page around does, which says the step in the path. */
  async function simulateAction(req, res, step) {
    const person = personOf(req, defaultPerson);
    if (!person || person.member_type !== 'team') return errorJson(res, 403, 'forbidden');
    let body = await jsonOf(req, 65536);
    if (!body) return errorJson(res, 400, 'invalid_request');
    if (step) body = { ...body, modo: step };
    if (body.modo === 'vista_previa' && body.capacidad === 'simulador.marcar') {
      const id = crypto.randomUUID();
      actionPreviews.set(id, { person: person.alias, revision: actionRevision, token: crypto.randomUUID(), key: null, receipt: null });
      if (body.cuerpo?.desactualizar === true) actionRevision++;
      return send(res, 200, { confirmacion: id, titulo: es.mark.title, resumen: es.mark.summary, detalles: [] });
    }
    if (body.modo === 'vista_previa' && body.capacidad === 'anuncios.comentar') {
      const params = body.params;
      if (!params || Object.keys(params).sort().join(',') !== 'ad_id,client_id' || typeof params.client_id !== 'string' || typeof params.ad_id !== 'string') return errorJson(res, 400, 'invalid_body');
      const result = await callCommentOwner(person, params, { modo: 'vista_previa', cuerpo: body.cuerpo });
      if (result.status !== 200) return send(res, result.status, result.body);
      const id = crypto.randomUUID(), { confirm_token, ...preview } = result.body;
      actionPreviews.set(id, { person: person.alias, kind: 'comment', params, token: confirm_token, content: body.cuerpo, key: crypto.randomUUID() });
      return send(res, 200, { confirmacion: id, titulo: es.comment.title, resumen: preview.resumen, detalles: preview.detalles });
    }
    if (body.modo === 'confirmar' || body.modo === 'consultar') {
      const entry = actionPreviews.get(body.confirmacion);
      if (!entry || entry.person !== person.alias) return errorJson(res, 403, 'forbidden');
      if (entry.kind === 'comment') {
        const mode = body.modo === 'confirmar' ? 'aplicar' : 'consultar';
        const input = { modo: mode, confirm_token: entry.token, ...(mode === 'aplicar' ? { cuerpo: entry.content } : {}) };
        const result = await callCommentOwner(person, entry.params, input, entry.key, faultOf(req));
        return send(res, result.status, result.body);
      }
      if (body.modo !== 'confirmar') return errorJson(res, 400, 'invalid_request');
      if (entry.receipt) return send(res, 200, entry.receipt);
      if (entry.revision !== actionRevision) return errorJson(res, 409, 'vista_previa_desactualizada');
      entry.key = crypto.randomUUID(); actionRevision++;
      entry.receipt = { schema_version: 'oiksys.recibo-accion.v1', recibo: crypto.randomUUID(), resumen: es.mark.done, deshacer: false };
      return send(res, 200, entry.receipt);
    }
    return errorJson(res, 400, 'invalid_request');
  }

  async function handle(req, res) {
    const url = new URL(req.url, `http://${req.headers.host ?? "localhost"}`);
    const p = url.pathname;

    if (["/_sim/blocks.js", "/_sim/block-relay.mjs", "/_sim/es.mjs"].includes(p)) return serveFile(res, path.join(HERE, path.basename(p)));
    const blockRoute = p.match(/^\/__bloques\/(?:(?<tool>[a-z][a-z0-9-]{1,30}[a-z0-9])\/)?(?<place>inicio|cliente)\/(?<id>[a-z][a-z0-9-]{0,30}[a-z0-9])$/);
    if (blockRoute) {
      if (!blockRoute.groups.tool && mounted.length !== 1) {
        res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
        return res.end(es.whichTool);
      }
      const matches = mounted.filter(tool => !blockRoute.groups.tool || tool.manifest.nombre === blockRoute.groups.tool).flatMap(tool => (tool.manifest.bloques ?? []).filter(b => b.lugar === blockRoute.groups.place && b.id === blockRoute.groups.id).map(block => ({ tool, block })));
      if (matches.length !== 1) return errorJson(res, 404, "not_found");
      const { tool, block } = matches[0];
      const clients = CLIENTS.map(c => ({ id: idOf(c), name: c.name }));
      const client = url.searchParams.get("cliente") ?? clients[0]?.id;
      if (block.lugar === "cliente" && !clients.some(c => c.id === client)) return errorJson(res, 400, "invalid_client");
      const available = capabilities.filter(c => tool.manifest.capacidades.some(m => m.id === c.id && m.version === c.version));
      const config = { sandbox: SANDBOX, tool: tool.manifest, block, client: block.lugar === "cliente" ? client : null, clients, capabilities: available };
      if (url.searchParams.has("config")) return send(res, 200, config);
      res.writeHead(200, { "Content-Type": TYPES[".html"], "Cache-Control": "no-store" });
      return res.end(`<!doctype html><html lang="es"><head><meta charset="utf-8"><title>${es.blocksTitle}</title><link rel="stylesheet" href="/styles.css"><link rel="stylesheet" href="/_shell/v1/shell.css"><link rel="stylesheet" href="/herramientas/caja.css"></head><body><main><h1>${es.blocksTitle}</h1><p>${es.synthetic}</p><a href="/_sim/?volver=${encodeURIComponent(p + url.search)}">${es.change}</a><div id="block"></div></main><script type="module" src="/_sim/blocks.js"></script></body></html>`);
    }
    // The shell and the page around a tool -----------------------------------------------------------------------------
    const ours = portalFile(p);
    if (ours) { res.writeHead(200, { "Content-Type": ours.type, "Cache-Control": "no-cache" }); return res.end(ours.body); }
    if (p === "/auth/session") {
      const me = personOf(req, defaultPerson);
      return me ? send(res, 200, { user: { id: me.id }, csrf_token: "simulator" }) : errorJson(res, 401, "unauthenticated");
    }
    const access = ACCESS.exec(p);
    if (access) {
      // Like the portal: a tool is for the team, and it asks this again before each request.
      const me = personOf(req, defaultPerson), [, name, version, action] = access;
      if (!me) return errorJson(res, 401, "unauthenticated");
      if (me.member_type !== "team") return errorJson(res, 404, "not_found");
      if (!action) return req.method === "GET" ? send(res, 200, { id: TOOL_ID, nombre: name, version }) : errorJson(res, 405, "method_not_allowed");
      if (req.method !== "POST") return errorJson(res, 405, "method_not_allowed");
      return simulateAction(req, res, action === "confirmar" ? "confirmar" : "vista_previa");
    }
    if (p === "/_sim/notice" && req.method === "POST") {
      const { what, detail } = await jsonOf(req, 4096) ?? {};
      if (Object.hasOwn(says.notices, what ?? "") && typeof detail === "string") console.warn(es.stopped(says.forTheAuthor(says.notices[what], detail.replace(/[^\x20-\x7e\u00a0-\u024f]/g, ""))));
      return res.writeHead(204).end();
    }
    // The bar of a page that somebody is trying -----------------------------------------------------------------------
    if (p === "/_sim/bar.js") return serveFile(res, path.join(HERE, "shell", "bar.js"));
    if (bar && p === "/_shell/v1/shell.js") return serveText(res, "// The bar is already in the page (bar.mjs).\n", ".js");
    if (bar && p === WRITING) return serveFile(res, path.join(HERE, "shell", "writing.js"));
    const version = p.match(/^\/_sim\/version\/([a-z0-9-]+)$/);
    if (version) {
      const tool = mounted.find((item) => item.manifest.nombre === version[1]);
      return tool ? send(res, 200, { version: tool.version ?? "" }) : errorJson(res, 404, "not_found");
    }
    if (p === "/_shell/v1/shell.css") return serveText(res, tokens, ".css");
    if (["/_shell/v1/pre.js", "/_shell/v1/marca.js", "/_shell/v1/shell.js"].includes(p)) return serveFile(res, path.join(HERE, "shell", path.basename(p)));
    if (p === "/styles.css") return serveFile(res, path.join(HERE, "shell", "base.css"));
    if (p === "/nexo-ui.css") return serveText(res, "/* empty: only tools made before 2026-12-26 link it */\n", ".css");
    if (p === "/manifest.webmanifest") return serveText(res, JSON.stringify({ name: es.title, start_url: "/" }), ".webmanifest");

    // Control of the simulator ----------------------------------------------------------------------------------------
    if (p === "/" ) return redirect(res, "/_sim/");
    if (p === "/_sim/" || p === "/_sim") {
      res.writeHead(200, { "Content-Type": TYPES[".html"], "Cache-Control": "no-store" });
      return res.end(controlPage(url.searchParams.get("volver") ?? "/_sim/", personOf(req, defaultPerson), faultOf(req), mounted));
    }
    if (p === "/_sim/persona" || p === "/_sim/fallo") {
      const [cookie, value] = p === "/_sim/persona" ? ["oiksys_sim_persona", url.searchParams.get("alias")] : ["oiksys_sim_fallo", url.searchParams.get("tipo")];
      if (!/^[a-z]+$/.test(value ?? "")) return errorJson(res, 400, "invalid_request");
      const remove = cookie === "oiksys_sim_fallo" && value === "ninguno";
      res.setHeader("Set-Cookie", `${cookie}=${remove ? "" : value}; Path=/; SameSite=Lax${remove ? "; Max-Age=0" : ""}`);
      return redirect(res, safeReturn(url.searchParams.get("volver")));
    }
    if (p === "/_sim/yo") {
      const me = personOf(req, defaultPerson);
      return send(res, 200, {
        person: me && { alias: me.alias, name: me.name, role: me.role }, fault: faultOf(req),
        tools: mounted.map(({ manifest: m }) => ({ title: m.titulo, path: m.ruta, area: m.area?.titulo ?? es.tools, blocks: m.bloques ?? [] })),
      });
    }
    if (p === "/_sim/jwks.json") return send(res, 200, signer.jwks);
    if (p === '/_sim/acciones' && req.method === 'POST') return simulateAction(req, res);
    if (p === "/_sim/catalogo") return send(res, 200, document);
    if (p === "/_sim/identidad") {
      const me = personOf(req, defaultPerson);
      if (!me) return errorJson(res, 401, "unauthenticated");
      const jwt = signer.sign(me, url.searchParams.get("modulo") ?? "anuncios");
      const [header, claims] = jwt.split(".").slice(0, 2).map((x) => JSON.parse(Buffer.from(x, "base64url").toString("utf8")));
      return send(res, 200, { note: es.identityNote, header, claims });
    }

    if (p === "/internal/identity/v1/me") {
      if (!req.headers["x-oiksys-identity"]) return errorJson(res, 404, "not_found");
      const verified = signer.verify(req.headers["x-oiksys-identity"], `herramienta:${TOOL_ID}`);
      if (!verified.ok || verified.claims.member_type !== "team") return errorJson(res, 401, "unauthenticated");
      const person = PEOPLE.people.find((item) => item.id === verified.claims.sub);
      if (!person) return errorJson(res, 503, "identity_unavailable");
      const snapshot = assertions.get(verified.claims.jti);
      if (!snapshot) return errorJson(res, 503, "identity_unavailable");
      const clients = snapshot?.manifest.datos_propios?.alcance === "cliente" ? CLIENTS.filter((c) => (snapshot.manifest.datos_propios.clientes_de === CLIENT_LIST || person.clients.includes(c.alias)) && can(person, snapshot.manifest.datos_propios.clientes_de, "leer", c)).map((c) => ({ id: idOf(c), nivel: "read" })).sort((a, b) => a.id.localeCompare(b.id)) : [];
      return send(res, 200, { schema_version: "oiksys.identity.v1", user: { id: person.id, member_type: person.member_type }, clients: [], clientes: clients, capabilities: {}, authorization_version: verified.claims.authorization_version, valid_until: new Date(verified.claims.exp * 1000).toISOString() });
    }
    const own = p.match(/^\/api\/m\/([a-z0-9-]+)\//);
    if (own) {
      const served = () => mounted.find((item) => item.manifest.nombre === own[1]);
      while (served()?.changing) await served().changing; // a new version is taking over the data: the request waits for it
      const tool = served()?.local && served();
      if (!tool) return errorJson(res, 404, "not_found");
      const person = personOf(req, defaultPerson);
      if (!person) return errorJson(res, 401, "unauthenticated");
      if (person.member_type !== "team") return errorJson(res, 403, "forbidden");
      if (["identidad", "servidor"].includes(faultOf(req))) return errorJson(res, 503, "unavailable");
      const assertion = signer.sign(person, `herramienta:${TOOL_ID}`);
      const claims = JSON.parse(Buffer.from(assertion.split(".")[1], "base64url").toString("utf8"));
      assertions.set(claims.jti, tool);
      const expiry = setTimeout(() => assertions.delete(claims.jti), 15000);
      expiry.unref();
      const upstream = request({ host: "127.0.0.1", port: tool.local.port, path: req.url, method: req.method, headers: { "x-oiksys-identity": assertion, ...Object.fromEntries(["content-type", "content-length", "transfer-encoding"].filter((one) => req.headers[one]).map((one) => [one, req.headers[one]])) } }, (reply) => { res.writeHead(reply.statusCode, reply.headers); reply.pipe(res); });
      upstream.on("error", () => { if (!res.headersSent) errorJson(res, 503, "unavailable"); else res.destroy(); });
      req.pipe(upstream);
      return;
    }

    // Tools ---------------------------------------------------------------------------------------------------
    const m = p.match(/^\/m\/([a-z0-9-]+)(\/.*)?$/);
    if (m) {
      const h = mounted.find((x) => x.manifest.nombre === m[1]);
      if (!h) return errorJson(res, 404, "not_found");
      if (!m[2]) return redirect(res, `/m/${h.manifest.nombre}/`);
      const dist = path.join(h.dir, "dist");
      const requested = path.resolve(dist, `.${decodeURIComponent(m[2])}`);
      if (requested !== dist && !requested.startsWith(dist + path.sep)) return errorJson(res, 404, "not_found");
      const origin = `${bar && req.headers["x-forwarded-proto"] === "https" ? "https" : "http"}://${req.headers.host}`, document = m[2].slice(1), isDocument = /\.html$/i.test(document);
      if (!document) {
        let person = null;
        if (bar) {
          person = listed.find((one) => one.alias === url.searchParams.get("persona"));
          if (!person) {
            const last = personOf(req, defaultPerson)?.alias;
            url.searchParams.set("persona", listed.some((one) => one.alias === last) ? last : defaultPerson);
            return redirect(res, p + url.search);
          }
        }
        const { body, headers } = pageAround(h.manifest, { origin, before: person ? barOf({ person, people: listed, tool: h.manifest.nombre, version: h.version ?? "" }) : "" });
        res.writeHead(200, { ...headers, ...(person ? { "Set-Cookie": `oiksys_sim_persona=${person.alias}; Path=/; SameSite=Lax` } : {}) });
        return res.end(body);
      }
      // As in the portal: a document only to its frame, with the policy and the scripts of the frame, and to a frame, nothing else.
      if (isDocument ? !toFrame(req) : /^i?frame$/.test(req.headers["sec-fetch-dest"] ?? "")) return errorJson(res, 404, "not_found");
      if (document === PAPER) { const { body, headers } = paperOf(h.manifest, origin); res.writeHead(200, headers); return res.end(body); }
      if (!isDocument) return serveFile(res, requested, fileHeaders);
      const text = existsSync(requested) ? documentOf(readFileSync(requested)) : null;
      if (text === null) return errorJson(res, 404, "not_found");
      res.writeHead(200, documentHeaders(h.manifest, { origin }));
      return res.end(bar ? text.replace("</script>", `</script><script src="${WRITING}"></script>`) : text);
    }

    // The owner route accepts only a simulated signed broker identity, never a tool session.
    const commentRoute = p.match(/^\/api\/anuncios\/v1\/clients\/([^/]+)\/ads\/([^/]+)\/comments\/accion$/);
    if (commentRoute && req.method === 'POST') {
      const verified = signer.verify(req.headers['x-oiksys-identity'], 'anuncios');
      if (!verified.ok) return errorJson(res, 401, 'unauthenticated');
      if (verified.claims.canal !== 'herramienta' || verified.claims.herramienta !== TOOL_ID) return errorJson(res, 403, 'forbidden');
      const person = PEOPLE.people.find(item => item.id === verified.claims.sub && item.member_type === 'team');
      if (!person) return errorJson(res, 403, 'forbidden');
      let data = ''; for await (const part of req) { data += part; if (Buffer.byteLength(data) > 65536) return errorJson(res, 413, 'invalid_request'); }
      let input; try { input = JSON.parse(data); } catch { return errorJson(res, 400, 'invalid_request'); }
      if (!input || !['vista_previa', 'aplicar', 'consultar'].includes(input.modo)) return errorJson(res, 400, 'invalid_request');
      if (input.modo !== 'vista_previa' && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(verified.claims.intento ?? '')) return errorJson(res, 403, 'forbidden');
      const result = ownerComment(person, decodeURIComponent(commentRoute[1]), decodeURIComponent(commentRoute[2]), input, req.headers['idempotency-key'], faultOf(req));
      return send(res, result.status, result.body);
    }

    // The proxy and the modules ---------------------------------------------------------------------------------------
    const api = p.match(/^\/api\/([a-z0-9-]+)\//);
    if (api) return moduleApi(req, res, url, api[1]);
    return errorJson(res, 404, "not_found");
  }

  function moduleApi(req, res, url, moduleName) {
    const mod = MODULES[moduleName];
    if (!mod) return errorJson(res, 404, "not_found");
    const person = personOf(req, defaultPerson);
    const fault = faultOf(req);
    // Proxy: without a session there is no identity; a kind of person the module does not admit stops before reaching
    // it.
    if (!person) return finish(401, "unauthenticated");
    if (!mod.admits.includes(person.member_type)) return finish(403, "forbidden");
    const header = signer.sign(person, moduleName);

    // Module: checks the identity, asks for the person's snapshot and answers.
    const v = signer.verify(header, moduleName);
    if (!v.ok) return finish(401, "unauthenticated");
    if (fault === "identidad") return finish(503, "identity_unavailable");
    if (req.method !== "GET" && req.method !== "HEAD") return finish(405, "method_not_allowed");
    const route = routes.find((r) => r.modulo === moduleName && r.pattern.test(url.pathname));
    if (!route) return finish(404, "not_found");
    const args = url.pathname.match(route.pattern).slice(1).map(decodeURIComponent);
    try {
      const body = mod.handlers[route.id]({ person, claims: v.claims, search: url.searchParams, args, fault, now: now?.(), people: TEAM.filter((one) => one.listed || !person.listed), tools: mounted.map((one) => one.manifest), apps: permissionApps() });
      return finish(200, body);
    } catch (e) {
      if (e instanceof ApiError) return finish(e.status, e.code);
      throw e;
    }

    function finish(status, body) {
      log(`${req.method} ${url.pathname}${url.search} · ${person?.alias ?? "no session"} → ${status}`);
      return typeof body === "string" ? errorJson(res, status, body) : send(res, status, body);
    }
  }

  function serveText(res, text, ext) {
    res.writeHead(200, { "Content-Type": TYPES[ext], "Cache-Control": "no-cache" });
    res.end(text);
  }
  function redirect(res, a) {
    res.writeHead(302, { Location: a });
    res.end();
  }
  const safeReturn = (v) => (typeof v === "string" && /^\/(?!\/)/.test(v) ? v : "/_sim/");

  await new Promise((resolve, reject) => server.once("error", reject).listen(port, host, resolve));
  const url = `http://${host}:${server.address().port}`;
  const full = (tool) => tool.manifest.tipo === "modulo-completo";
  const stop = async (tool) => { if (tool?.local) { await tool.local.close(); await tool.local.db.close(); } };

  /**
   * Where the database of a tool starts: its own folder or, in memory, nothing. Making an empty one takes several seconds:
   * OIKSYS_SIM_DATABASE names one already made, and each start gets a copy that goes away with it.
   */
  function databaseOf(tool) {
    if (tool.dataDir || !process.env.OIKSYS_SIM_DATABASE) return { dataDir: tool.dataDir, forget: () => {} };
    const dir = mkdtempSync(path.join(tmpdir(), "oiksys-database-")), dataDir = path.join(dir, "data");
    cpSync(process.env.OIKSYS_SIM_DATABASE, dataDir, { recursive: true });
    return { dataDir, forget: () => rmSync(dir, { recursive: true, force: true }) };
  }

  /** The server of a full module, with its database: in this process, or in one of its own with `isolateServers`. */
  async function startServer(tool) {
    const identity = { jwk: signer.jwks.keys[0], issuer: ISS, toolId: TOOL_ID }, meUrl = `${url}/internal/identity/v1/me`;
    const { dataDir, forget } = databaseOf(tool);
    if (isolateServers) {
      const child = fork(path.join(DEVKIT, 'check/isolation-module.mjs'), [], { stdio: ['ignore', 'ignore', 'ignore', 'ipc'] });
      const port = await new Promise((resolve, reject) => {
        const timeout = setTimeout(() => { child.kill(); reject(new Error(es.moduleLate)); }, 60000);
        child.once('error', (error) => { clearTimeout(timeout); reject(error); });
        child.once('exit', () => { clearTimeout(timeout); reject(new Error(es.moduleEnded)); });
        child.once('message', (message) => { clearTimeout(timeout); message.failed ? reject(new Error(es.moduleEnded, { cause: message.failed })) : resolve(message.port); });
        child.send({ dir: tool.dir, manifest: tool.manifest, identity, meUrl, dataDir });
      });
      const ask = (question, late) => new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error(late)), 10000);
        child.once('message', (message) => { clearTimeout(timer); message.error ? reject(new Error(message.error)) : resolve(message); });
        child.send(question);
      });
      return {
        port, process: child,
        state: async () => (await ask('state', es.moduleStateLate)).state,
        copyTo: (file) => ask({ copyTo: file }, es.moduleStateLate),
        db: { close: async () => {} },
        close: async () => {
          if (child.exitCode !== null || child.signalCode !== null) return;
          const timer = setTimeout(() => child.kill(), 5000);
          child.send('close', () => {});
          await new Promise((resolve) => child.once('exit', resolve));
          clearTimeout(timer);
          forget();
        },
      };
    }
    const require = createRequire(path.join(tool.dir, "package.json"));
    const { PGlite } = await import(pathToFileURL(require.resolve("@electric-sql/pglite")).href);
    const pg = new PGlite(dataDir);
    const adapt = (client) => ({ query: async (sql, params = []) => client.query(sql, params) });
    const db = { ...adapt(pg), transaction: (fn) => pg.transaction((tx) => fn(adapt(tx))), close: async () => { await pg.close(); forget(); } };
    const { start } = await import(pathToFileURL(path.join(tool.dir, "server", "index.ts")).href);
    return { ...await start({ db, manifest: tool.manifest, identity, meUrl }), db };
  }

  /**
   * Put a tool, or a new version of one that is there, in one go. Its data has one owner at a time: the version before
   * lets go of it, `keepData` may copy it, and what is asked meanwhile waits. If the new one does not start, `restoreData`
   * runs, the one before goes on and this throws.
   */
  async function mount(dir, { keepData, restoreData, ...more } = {}) {
    const next = readTool(dir, more), i = mounted.findIndex((item) => item.manifest.nombre === next.manifest.nombre), before = mounted[i];
    if (!full(next) && !before?.local) { if (before) mounted[i] = next; else mounted.push(next); return next; }
    let done;
    if (before) before.changing = new Promise((resolve) => { done = resolve; });
    try {
      await stop(before);
      await keepData?.();
      if (full(next)) next.local = await startServer(next);
      if (before) mounted[i] = next; else mounted.push(next);
      return next;
    } catch (error) {
      await restoreData?.();
      if (before && full(before)) before.local = await startServer(before);
      throw error;
    } finally { if (before) before.changing = null; done?.(); }
  }
  async function unmount(name) {
    const i = mounted.findIndex((item) => item.manifest.nombre === name);
    if (i >= 0) await stop(mounted.splice(i, 1)[0]);
  }
  const close = async () => { await Promise.all(mounted.map(stop)); await new Promise((resolve) => server.close(resolve)); };
  try {
    for (const tool of mounted.filter(full)) tool.local = await startServer(tool);
  } catch (e) { await close(); throw e; }
  return { url, server, signer, mount, unmount, mounted: () => mounted, state: () => mounted.find((t) => t.local?.state)?.local.state(), close };
}

// Use from the command line -------------------------------------------------------------------------------------------
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  let port = Number(process.env.OIKSYS_SIM_PUERTO ?? 4810);
  const i = args.indexOf("--puerto");
  if (i >= 0) {
    port = Number(args[i + 1]);
    args.splice(i, 2);
  }
  const { url } = await start({ port, tools: args, defaultPerson: process.env.OIKSYS_SIM_PERSONA ?? PEOPLE.default });
  console.log(es.running(url));
}
