#!/usr/bin/env node
// A pretend OikSys, locally. It plays the three parts a tool touches in OikSys:
//
// 1. The shell: /_shell/v1/* and /styles.css, with the design system's tokens and a minimal bar.
// 2. The proxy: on /api/<module>/… it takes the session (here, the test person of the cookie) and passes the module a
//   signed identity in the shape of oiksys.identity.v1 (RS256, 15 s, aud = the module).
// 3. The modules: they check that identity like the real ones and answer the catalogue's capabilities with synthetic
//   data and the same errors.
//
// It also serves each tool's build on /m/<name>/ with OikSys's CSP, and /_sim/ to change person or simulate an outage.
//
//     node simulador/servidor.mjs [--puerto 4810] [a tool's folder …]
import { readFileSync, existsSync, statSync } from "node:fs";
import { createServer, request } from "node:http";
import { fork } from "node:child_process";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { cargarCatalogo, patronDeRuta } from "../catalogo/catalogo.mjs";
import { CLIENTES } from "./datos.mjs";
import { installedModules } from "../installation.mjs";
import { BUILT_INS, ACTIONS } from "../modules/catalogue.mjs";
import { ErrorApi, puede, MANEJADORES as ANUNCIOS } from "./anuncios.mjs";
import { ISS, crearFirmante } from "./identidad.mjs";
import { commentOwner } from "./comment-action.mjs";

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const DEVKIT = path.resolve(AQUI, "..");
const TOOL_ID = "00000000-0000-4000-8000-000000000001";
const PERSONAS = JSON.parse(readFileSync(path.join(AQUI, "personas.json"), "utf8"));
const planeLinked = (persona) => persona.alias !== "bruno";

/** Which kinds of person each module admits (like the core's policy) and who answers its capabilities. */
const MODULOS = {
  anuncios: { admite: ["team"], manejadores: ANUNCIOS },
  bff: { admite: ["team"], manejadores: { "bff.clientes": ({ persona, busqueda }) => {
    if ([...busqueda].length) throw new ErrorApi(400, "invalid_request");
    return { schema_version: "oiksys.bff-clientes.v1", clients: CLIENTES.filter((c) => persona.clientes.includes(c.alias) && puede(persona, "anuncios", "leer", c)).map((c) => ({ id: idDe(c), name: c.name })) };
  },
  // Self-reads: only the caller's own data, no app permission and no person identifiers.
  "bff.my-clients": ({ persona, busqueda }) => {
    if ([...busqueda].length) throw new ErrorApi(400, "invalid_request");
    const linked = planeLinked(persona);
    const clients = CLIENTES.filter(c => linked && persona.clientes.includes(c.alias) || puede(persona, "anuncios", "leer", c) || puede(persona, "crm", "leer", c))
      .map(c => ({ id: idDe(c), name: c.name, plane_project_id: linked && persona.clientes.includes(c.alias) ? c.id : null }))
      .sort((a, b) => a.name.toLocaleLowerCase("es").localeCompare(b.name.toLocaleLowerCase("es")) || a.id.localeCompare(b.id));
    return { schema_version: "oiksys.bff-my-clients.v1", plane_membership_known: linked, clients };
  },
  "bff.my-pieces": ({ persona, busqueda }) => {
    for (const [key, value] of busqueda) if (!['cursor_pending', 'cursor_to_review'].includes(key) || !value || busqueda.getAll(key).length !== 1) throw new ErrorApi(400, "invalid_request");
    return { schema_version: "oiksys.bff-my-pieces.v1", alcance: "estudio-piezas", vinculado: planeLinked(persona),
      pending: persona.alias === "ana" ? [{ id: "00000000-0000-4000-8000-000000000001", identifier: "DEMO-1", name: "Pieza de ejemplo", plane_url: "https://plane.example.test/demo/browse/DEMO-1/", phase: "briefing", client_id: idDe(CLIENTES[0]), due_date: null }] : [],
      to_review: [], next_cursor: { pending: null, to_review: null } };
  },
  "bff.my-tools": ({ persona, busqueda, herramientas }) => {
    if ([...busqueda].length) throw new ErrorApi(400, "invalid_request");
    // The simulator has no per-tool grants: a team person can use every mounted tool.
    return { schema_version: "oiksys.bff-my-tools.v1", tools: herramientas.map(({ manifiesto: m }) => ({ name: m.nombre, title: m.titulo, description: m.descripcion, path: `/m/${m.nombre}/` })) };
  },
  "bff.my-permissions": ({ persona, busqueda }) => {
    if ([...busqueda].length) throw new ErrorApi(400, "invalid_request");
    const apps = APPS.filter(app => !app.roles || app.roles.includes(persona.rol))
      .map(({ id, perClient: per_client = false, actions = ACTIONS, label, labels }) => ({
        id, per_client, ...(labels ? { label, action_labels: labels } : {}),
        actions: Object.fromEntries(actions.map((accion) => {
          const alcance = persona.permisos?.[id]?.[accion];
          if (!per_client) return [accion, { all: alcance === "*", clients: [] }];
          return [accion, { all: alcance === "*", clients: CLIENTES.filter((c) => puede(persona, id, accion, c)).map(idDe).sort() }];
        })),
      }));
    return { schema_version: "oiksys.bff-my-permissions.v1", apps };
  } } },
};
// The OikSys client id the simulator gives each synthetic client (bff.clientes and bff.my-permissions agree).
const idDe = (c) => c.oiksys_id ?? `cl_${"0".repeat(25)}3`;
// The apps and actions of oiksys.permisos.v1, as the BFF lists them in bff.my-permissions.
const APPS = [...BUILT_INS, ...installedModules().apps].filter(m => m.label && m.id !== "agente");

const TIPOS = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8", ".json": "application/json; charset=utf-8", ".svg": "image/svg+xml",
  ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".woff2": "font/woff2", ".ico": "image/x-icon",
  ".txt": "text/plain; charset=utf-8", ".webmanifest": "application/manifest+json",
};

const leerCookies = (cabecera = "") =>
  Object.fromEntries(cabecera.split(";").map((p) => p.trim().split("=")).filter(([k]) => k).map(([k, ...v]) => [k, decodeURIComponent(v.join("="))]));

function personaDe(req, porDefecto) {
  const alias = leerCookies(req.headers.cookie).oiksys_sim_persona ?? porDefecto;
  const p = PERSONAS.personas.find((x) => x.alias === alias);
  return p ? { ...p, authorization_version: `sim-${p.alias}-1` } : null; // «nadie» or unknown: no session
}
const falloDe = (req) => leerCookies(req.headers.cookie).oiksys_sim_fallo ?? null;

function enviar(res, status, cuerpo, cabeceras = {}) {
  const json = typeof cuerpo === "string" ? cuerpo : JSON.stringify(cuerpo);
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "private, no-store", ...cabeceras });
  res.end(json);
}
const errorJson = (res, status, code) => enviar(res, status, { error: { code } });

function servirFichero(res, fichero, cabeceras = {}) {
  if (!existsSync(fichero) || !statSync(fichero).isFile()) return errorJson(res, 404, "not_found");
  res.writeHead(200, { "Content-Type": TIPOS[path.extname(fichero)] ?? "application/octet-stream", "Cache-Control": "no-cache", ...cabeceras });
  res.end(readFileSync(fichero));
}

/** A tool's CSP: the shell's, with connect-src limited to the routes of its capabilities. */
export function cspDe(manifiesto, capacidades, origen) {
  const rutas = new Set(["/_sim/yo"]);
  for (const { id } of manifiesto.capacidades ?? []) {
    const c = capacidades.find((x) => x.id === id);
    if (!c) continue;
    const corte = c.ruta.indexOf("{");
    rutas.add(corte < 0 ? c.ruta : c.ruta.slice(0, c.ruta.lastIndexOf("/", corte) + 1));
  }
  const connect = [...rutas].sort().map((r) => `${origen}${r}`).join(" ");
  return [
    "default-src 'self'", "script-src 'self'", "style-src 'self'", "img-src 'self' data:", "font-src 'self'",
    `connect-src ${connect}`, "object-src 'none'", "base-uri 'none'", "form-action 'self'", "frame-ancestors 'none'",
  ].join("; ");
}

function paginaControl(volver, persona, fallo, herramientas) {
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const v = encodeURIComponent(volver);
  const filas = PERSONAS.personas
    .map((p) => `<li><a href="/_sim/persona?alias=${p.alias}&amp;volver=${v}">${esc(p.nombre)}</a>${persona?.alias === p.alias ? " ← ahora" : ""}<br><small>${esc(p.explica)}</small></li>`)
    .join("");
  const fallos = [["ninguno", "Todo responde"], ["identidad", "La identidad o los permisos no responden (503 en todo)"], ["crm", "El CRM no responde (503 en crm.resultados)"], ["servidor", "El servidor de la herramienta no responde"], ["desactualizada", "La vista previa de una acción ha cambiado"]]
    .map(([t, d]) => `<li><a href="/_sim/fallo?tipo=${t}&amp;volver=${v}">${esc(d)}</a>${(fallo ?? "ninguno") === t ? " ← ahora" : ""}</li>`)
    .join("");
  const enlaces = herramientas.map((h) => `<li><a href="/m/${esc(h.nombre)}/">/m/${esc(h.nombre)}/</a> · ${esc(h.titulo)}</li>`).join("") || "<li>Ninguna. Pasa su carpeta al arrancar.</li>";
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Simulador de OikSys</title>
<link rel="stylesheet" href="/styles.css"></head><body style="padding:24px;max-width:760px">
<h1>Simulador de OikSys</h1><p>Datos sintéticos. Nada de esto es real.</p>
<h2>Persona de prueba</h2><ul>${filas}<li><a href="/_sim/persona?alias=nadie&amp;volver=${v}">Sin sesión</a> (401)</li></ul>
<h2>Fallos</h2><ul>${fallos}</ul>
<h2>Herramientas</h2><ul>${enlaces}</ul>
<h2>Para mirar</h2><ul><li><a href="/_sim/identidad?modulo=anuncios">La identidad firmada que recibe Anuncios ahora</a></li>
<li><a href="/_sim/jwks.json">La clave pública de esta sesión</a></li><li><a href="/_sim/catalogo">El catálogo</a></li></ul>
<p><a href="${esc(volver)}">Volver</a></p></body></html>`;
}

/**
 * Start the simulator. `herramientas` are folders with oiksys-modulo.json; their dist/ is served on /m/<name>/.
 * @returns {Promise<{url: string, cerrar: () => Promise<void>, firmante: object}>}
 */
export async function arrancar({ puerto = 4810, host = "127.0.0.1", herramientas = [], personaPorDefecto = PERSONAS.por_defecto, silencioso = false, ahora, rutaCatalogo, actionClock, aislarServidores = false } = {}) {
  const firmante = crearFirmante();
  const assertions = new Map();
  const { documento, capacidades } = cargarCatalogo(rutaCatalogo);
  const antiguas = cargarCatalogo(path.join(AQUI, "capacidades-no-publicadas.openapi.json")).capacidades.filter((c) => !capacidades.some((v) => v.id === c.id));
  const rutas = [...capacidades, ...antiguas].map((c) => ({ ...c, patron: patronDeRuta(c.ruta), modulo: c.ruta.split("/")[2] }));
  const montadas = herramientas.map((dir) => {
    const manifiesto = JSON.parse(readFileSync(path.join(dir, "oiksys-modulo.json"), "utf8"));
    return { dir: path.resolve(dir), nombre: manifiesto.nombre, titulo: manifiesto.titulo, manifiesto };
  });
  const tokens = readFileSync(path.join(DEVKIT, "ui", "tokens-shell.css"), "utf8") + readFileSync(path.join(AQUI, "shell", "rail.css"), "utf8");
  const log = (...a) => silencioso || console.log(...a);
  const actionPreviews = new Map(); let actionRevision = 0;
  const ownerComment = commentOwner({ clients: CLIENTES, can: puede, now: actionClock });

  const servidor = createServer(async (req, res) => {
    try {
      await atender(req, res);
    } catch (e) {
      log("error", e);
      if (!res.headersSent) errorJson(res, 500, "simulador");
    }
  });

  async function callCommentOwner(person, params, input, key, fault) {
    const address = servidor.address();
    const bind = address.address === '::' ? '::1' : address.address === '0.0.0.0' ? '127.0.0.1' : address.address;
    const host = bind.includes(':') ? `[${bind}]` : bind;
    const endpoint = `http://${host}:${address.port}/api/anuncios/v1/clients/${encodeURIComponent(params.client_id)}/ads/${encodeURIComponent(params.ad_id)}/comments/accion`;
    const headers = { 'content-type': 'application/json', 'x-oiksys-identity': firmante.firmar(person, 'anuncios', { canal: 'herramienta', herramienta: TOOL_ID, ...(key ? { intento: key } : {}) }),
      ...(key ? { 'Idempotency-Key': key } : {}), ...(fault ? { cookie: `oiksys_sim_fallo=${fault}` } : {}) };
    const response = await fetch(endpoint, { method: 'POST', headers, body: JSON.stringify(input) });
    return { status: response.status, body: await response.json() };
  }

  async function atender(req, res) {
    const url = new URL(req.url, `http://${req.headers.host ?? "localhost"}`);
    const p = url.pathname;

    if (p === "/_sim/blocks.js" || p === "/_sim/block-relay.mjs") return servirFichero(res, path.join(AQUI, path.basename(p)));
    const blockRoute = p.match(/^\/__bloques\/(?:(?<tool>[a-z][a-z0-9-]{1,30}[a-z0-9])\/)?(?<place>inicio|cliente)\/(?<id>[a-z][a-z0-9-]{0,30}[a-z0-9])$/);
    if (blockRoute) {
      if (!blockRoute.groups.tool && montadas.length !== 1) {
        res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
        return res.end("Hay varias herramientas: usa /__bloques/<herramienta>/<lugar>/<id>.");
      }
      const matches = montadas.filter(tool => !blockRoute.groups.tool || tool.nombre === blockRoute.groups.tool).flatMap(tool => (tool.manifiesto.bloques ?? []).filter(b => b.lugar === blockRoute.groups.place && b.id === blockRoute.groups.id).map(block => ({ tool, block })));
      if (matches.length !== 1) return errorJson(res, 404, "not_found");
      const { tool, block } = matches[0];
      const clients = CLIENTES.map(c => ({ id: idDe(c), nombre: c.name }));
      const client = url.searchParams.get("cliente") ?? clients[0]?.id;
      if (block.lugar === "cliente" && !clients.some(c => c.id === client)) return errorJson(res, 400, "invalid_client");
      const available = capacidades.filter(c => tool.manifiesto.capacidades.some(m => m.id === c.id && m.version === c.version));
      const config = { tool: tool.manifiesto, block, client: block.lugar === "cliente" ? client : null, clients, capabilities: available };
      if (url.searchParams.has("config")) return enviar(res, 200, config);
      res.writeHead(200, { "Content-Type": TIPOS[".html"], "Cache-Control": "no-store" });
      return res.end(`<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Simulador de bloques</title><link rel="stylesheet" href="/styles.css"></head><body><main><h1>Simulador de bloques</h1><p>Datos sintéticos.</p><a href="/_sim/?volver=${encodeURIComponent(p + url.search)}">Cambiar persona o fallo</a><div id="block"></div></main><script type="module" src="/_sim/blocks.js"></script></body></html>`);
    }
    // The shell -------------------------------------------------------------------------------------------------------
    if (p === "/_shell/v1/shell.css") return servirFichero2(res, tokens, ".css");
    if (["/_shell/v1/pre.js", "/_shell/v1/marca.js", "/_shell/v1/shell.js"].includes(p)) return servirFichero(res, path.join(AQUI, "shell", path.basename(p)));
    if (p === "/styles.css") return servirFichero(res, path.join(AQUI, "shell", "base.css"));
    if (p === "/nexo-ui.css") return servirFichero2(res, "/* vacío en el simulador */\n", ".css");
    if (p === "/manifest.webmanifest") return servirFichero2(res, JSON.stringify({ name: "OikSys (simulador)", start_url: "/" }), ".webmanifest");

    // Control of the simulator ----------------------------------------------------------------------------------------
    if (p === "/" ) return redirigir(res, "/_sim/");
    if (p === "/_sim/" || p === "/_sim") {
      res.writeHead(200, { "Content-Type": TIPOS[".html"], "Cache-Control": "no-store" });
      return res.end(paginaControl(url.searchParams.get("volver") ?? "/_sim/", personaDe(req, personaPorDefecto), falloDe(req), montadas));
    }
    if (p === "/_sim/persona" || p === "/_sim/fallo") {
      const [cookie, valor] = p === "/_sim/persona" ? ["oiksys_sim_persona", url.searchParams.get("alias")] : ["oiksys_sim_fallo", url.searchParams.get("tipo")];
      if (!/^[a-z]+$/.test(valor ?? "")) return errorJson(res, 400, "invalid_request");
      const borrar = cookie === "oiksys_sim_fallo" && valor === "ninguno";
      res.setHeader("Set-Cookie", `${cookie}=${borrar ? "" : valor}; Path=/; SameSite=Lax${borrar ? "; Max-Age=0" : ""}`);
      return redirigir(res, seguro(url.searchParams.get("volver")));
    }
    if (p === "/_sim/yo") {
      const yo = personaDe(req, personaPorDefecto);
      return enviar(res, 200, { persona: yo && { alias: yo.alias, nombre: yo.nombre, rol: yo.rol, member_type: yo.member_type, explica: yo.explica }, fallo: falloDe(req), herramientas: montadas.map(h => ({ titulo: h.titulo, ruta: h.manifiesto.ruta, area: h.manifiesto.area?.titulo ?? "Herramientas", bloques: h.manifiesto.bloques ?? [] })) });
    }
    if (p === "/_sim/jwks.json") return enviar(res, 200, firmante.jwks);
    if (p === '/_sim/acciones' && req.method === 'POST') {
      const persona = personaDe(req, personaPorDefecto);
      if (!persona || persona.member_type !== 'team') return errorJson(res, 403, 'forbidden');
      let data = ''; for await (const part of req) { data += part; if (Buffer.byteLength(data) > 65536) return errorJson(res, 413, 'invalid_request'); }
      let body; try { body = JSON.parse(data); } catch { return errorJson(res, 400, 'invalid_request'); }
      if (body.modo === 'vista_previa' && body.capacidad === 'simulador.marcar') {
        const id = crypto.randomUUID();
        actionPreviews.set(id, { persona: persona.alias, revision: actionRevision, token: crypto.randomUUID(), key: null, recibo: null });
        if (body.cuerpo?.desactualizar === true) actionRevision++;
        return enviar(res, 200, { confirmacion: id, titulo: 'Marcar un elemento sintético', resumen: 'Marcar el elemento de prueba', detalles: [] });
      }
      if (body.modo === 'vista_previa' && body.capacidad === 'anuncios.comentar') {
        const params = body.params;
        if (!params || Object.keys(params).sort().join(',') !== 'ad_id,client_id' || typeof params.client_id !== 'string' || typeof params.ad_id !== 'string') return errorJson(res, 400, 'invalid_body');
        const result = await callCommentOwner(persona, params, { modo: 'vista_previa', cuerpo: body.cuerpo });
        if (result.status !== 200) return enviar(res, result.status, result.body);
        const id = crypto.randomUUID(), { confirm_token, ...preview } = result.body;
        actionPreviews.set(id, { persona: persona.alias, kind: 'comment', params, token: confirm_token, content: body.cuerpo, key: crypto.randomUUID() });
        return enviar(res, 200, { confirmacion: id, titulo: 'Comentar un anuncio', resumen: preview.resumen, detalles: preview.detalles });
      }
      if (body.modo === 'confirmar' || body.modo === 'consultar') {
        const entry = actionPreviews.get(body.confirmacion);
        if (!entry || entry.persona !== persona.alias) return errorJson(res, 403, 'forbidden');
        if (entry.kind === 'comment') {
          const mode = body.modo === 'confirmar' ? 'aplicar' : 'consultar';
          const input = { modo: mode, confirm_token: entry.token, ...(mode === 'aplicar' ? { cuerpo: entry.content } : {}) };
          const result = await callCommentOwner(persona, entry.params, input, entry.key, falloDe(req));
          return enviar(res, result.status, result.body);
        }
        if (body.modo !== 'confirmar') return errorJson(res, 400, 'invalid_request');
        if (entry.recibo) return enviar(res, 200, entry.recibo);
        if (entry.revision !== actionRevision) return errorJson(res, 409, 'vista_previa_desactualizada');
        entry.key = crypto.randomUUID(); actionRevision++;
        entry.recibo = { schema_version: 'oiksys.recibo-accion.v1', recibo: crypto.randomUUID(), resumen: 'Elemento sintético marcado', deshacer: false };
        return enviar(res, 200, entry.recibo);
      }
      return errorJson(res, 400, 'invalid_request');
    }
    if (p === "/_sim/catalogo") return enviar(res, 200, documento);
    if (p === "/_sim/identidad") {
      const yo = personaDe(req, personaPorDefecto);
      if (!yo) return errorJson(res, 401, "unauthenticated");
      const jwt = firmante.firmar(yo, url.searchParams.get("modulo") ?? "anuncios");
      const [cab, claims] = jwt.split(".").slice(0, 2).map((x) => JSON.parse(Buffer.from(x, "base64url").toString("utf8")));
      return enviar(res, 200, { nota: "Esto lo ve el módulo, nunca el navegador. Aquí se enseña para aprender.", cabecera: cab, claims });
    }

    if (p === "/internal/identity/v1/me") {
      if (!req.headers["x-oiksys-identity"]) return errorJson(res, 404, "not_found");
      const verified = firmante.verificar(req.headers["x-oiksys-identity"], `herramienta:${TOOL_ID}`);
      if (!verified.ok || verified.claims.member_type !== "team") return errorJson(res, 401, "unauthenticated");
      const person = PERSONAS.personas.find((item) => item.id === verified.claims.sub);
      if (!person) return errorJson(res, 503, "identity_unavailable");
      const snapshot = assertions.get(verified.claims.jti);
      if (!snapshot) return errorJson(res, 503, "identity_unavailable");
      const clientes = snapshot?.manifiesto.datos_propios?.alcance === "cliente" ? CLIENTES.filter((c) => person.clientes.includes(c.alias) && puede(person, snapshot.manifiesto.datos_propios.clientes_de, "leer", c)).map((c) => ({ id: idDe(c), nivel: "read" })).sort((a, b) => a.id.localeCompare(b.id)) : [];
      return enviar(res, 200, { schema_version: "oiksys.identity.v1", user: { id: person.id, member_type: person.member_type }, clients: [], clientes, capabilities: {}, authorization_version: verified.claims.authorization_version, valid_until: new Date(verified.claims.exp * 1000).toISOString() });
    }
    const own = p.match(/^\/api\/m\/([a-z0-9-]+)\//);
    if (own) {
      const tool = montadas.find((item) => item.nombre === own[1] && item.local);
      if (!tool) return errorJson(res, 404, "not_found");
      const person = personaDe(req, personaPorDefecto);
      if (!person) return errorJson(res, 401, "unauthenticated");
      if (person.member_type !== "team") return errorJson(res, 403, "forbidden");
      if (["identidad", "servidor"].includes(falloDe(req))) return errorJson(res, 503, "unavailable");
      const assertion = firmante.firmar(person, `herramienta:${TOOL_ID}`);
      const claims = JSON.parse(Buffer.from(assertion.split(".")[1], "base64url").toString("utf8"));
      assertions.set(claims.jti, tool);
      const expiry = setTimeout(() => assertions.delete(claims.jti), 15000);
      expiry.unref();
      const upstream = request({ host: "127.0.0.1", port: tool.local.port, path: req.url, method: req.method, headers: { "x-oiksys-identity": assertion, ...(req.headers["content-type"] ? { "content-type": req.headers["content-type"] } : {}) } }, (reply) => { res.writeHead(reply.statusCode, reply.headers); reply.pipe(res); });
      upstream.on("error", () => { if (!res.headersSent) errorJson(res, 503, "unavailable"); else res.destroy(); });
      req.pipe(upstream);
      return;
    }

    // Herramientas ---------------------------------------------------------------------------------------------
    const m = p.match(/^\/m\/([a-z0-9-]+)(\/.*)?$/);
    if (m) {
      const h = montadas.find((x) => x.nombre === m[1]);
      if (!h) return errorJson(res, 404, "not_found");
      if (!m[2]) return redirigir(res, `/m/${h.nombre}/`);
      const dist = path.join(h.dir, "dist");
      const pedido = path.resolve(dist, `.${decodeURIComponent(m[2])}`);
      if (pedido !== dist && !pedido.startsWith(dist + path.sep)) return errorJson(res, 404, "not_found");
      const fichero = m[2].endsWith("/") ? path.join(pedido, "index.html") : pedido;
      const document = m[2].slice(1);
      const isBlock = (h.manifiesto.bloques ?? []).some(b => b.documento === document);
      const csp = isBlock ? `default-src 'none'; script-src http://${req.headers.host}; style-src http://${req.headers.host}; img-src http://${req.headers.host} data:; font-src http://${req.headers.host}; connect-src 'none'; frame-ancestors http://${req.headers.host}; sandbox allow-scripts` : cspDe(h.manifiesto, capacidades, `http://${req.headers.host}`);
      const cabeceras = { "Content-Security-Policy": csp, "X-Content-Type-Options": "nosniff", "Access-Control-Allow-Origin": "*" };
      // The page of a build comes without the bar (base/vite.mjs): in OikSys it is in the page around the tool, and here
      // there is none around it.
      if (!isBlock && path.basename(fichero) === "index.html" && existsSync(fichero)) {
        res.writeHead(200, { "Content-Type": TIPOS[".html"], "Cache-Control": "no-cache", ...cabeceras });
        return res.end(readFileSync(fichero, "utf8").replace("</head>", '<script type="module" src="/_shell/v1/shell.js"></script></head>'));
      }
      return servirFichero(res, fichero, cabeceras);
    }

    // The owner route accepts only a simulated signed broker identity, never a tool session.
    const commentRoute = p.match(/^\/api\/anuncios\/v1\/clients\/([^/]+)\/ads\/([^/]+)\/comments\/accion$/);
    if (commentRoute && req.method === 'POST') {
      const verified = firmante.verificar(req.headers['x-oiksys-identity'], 'anuncios');
      if (!verified.ok) return errorJson(res, 401, 'unauthenticated');
      if (verified.claims.canal !== 'herramienta' || verified.claims.herramienta !== TOOL_ID) return errorJson(res, 403, 'forbidden');
      const person = PERSONAS.personas.find(item => item.id === verified.claims.sub && item.member_type === 'team');
      if (!person) return errorJson(res, 403, 'forbidden');
      let data = ''; for await (const part of req) { data += part; if (Buffer.byteLength(data) > 65536) return errorJson(res, 413, 'invalid_request'); }
      let input; try { input = JSON.parse(data); } catch { return errorJson(res, 400, 'invalid_request'); }
      if (!input || !['vista_previa', 'aplicar', 'consultar'].includes(input.modo)) return errorJson(res, 400, 'invalid_request');
      if (input.modo !== 'vista_previa' && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(verified.claims.intento ?? '')) return errorJson(res, 403, 'forbidden');
      const result = ownerComment(person, decodeURIComponent(commentRoute[1]), decodeURIComponent(commentRoute[2]), input, req.headers['idempotency-key'], falloDe(req));
      return enviar(res, result.status, result.body);
    }

    // The proxy and the modules ---------------------------------------------------------------------------------------
    const api = p.match(/^\/api\/([a-z0-9-]+)\//);
    if (api) return apiModulo(req, res, url, api[1]);
    return errorJson(res, 404, "not_found");
  }

  function apiModulo(req, res, url, modulo) {
    const mod = MODULOS[modulo];
    if (!mod) return errorJson(res, 404, "not_found");
    const persona = personaDe(req, personaPorDefecto);
    const fallo = falloDe(req);
    // Proxy: without a session there is no identity; a kind of person the module does not admit stops before reaching
    // it.
    if (!persona) return fin(401, "unauthenticated");
    if (!mod.admite.includes(persona.member_type)) return fin(403, "forbidden");
    const cabecera = firmante.firmar(persona, modulo);

    // Module: checks the identity, asks for the person's snapshot and answers.
    const v = firmante.verificar(cabecera, modulo);
    if (!v.ok) return fin(401, "unauthenticated");
    if (fallo === "identidad") return fin(503, "identity_unavailable");
    if (req.method !== "GET" && req.method !== "HEAD") return fin(405, "method_not_allowed");
    const ruta = rutas.find((r) => r.modulo === modulo && r.patron.test(url.pathname));
    if (!ruta) return fin(404, "not_found");
    const args = url.pathname.match(ruta.patron).slice(1).map(decodeURIComponent);
    try {
      const cuerpo = mod.manejadores[ruta.id]({ persona, claims: v.claims, busqueda: url.searchParams, args, fallo, ahora: ahora?.(), herramientas: montadas });
      return fin(200, cuerpo);
    } catch (e) {
      if (e instanceof ErrorApi) return fin(e.status, e.code);
      throw e;
    }

    function fin(status, cuerpo) {
      log(`${req.method} ${url.pathname}${url.search} · ${persona?.alias ?? "sin sesión"} → ${status}`);
      return typeof cuerpo === "string" ? errorJson(res, status, cuerpo) : enviar(res, status, cuerpo);
    }
  }

  function servirFichero2(res, texto, ext) {
    res.writeHead(200, { "Content-Type": TIPOS[ext], "Cache-Control": "no-cache" });
    res.end(texto);
  }
  function redirigir(res, a) {
    res.writeHead(302, { Location: a });
    res.end();
  }
  const seguro = (v) => (typeof v === "string" && /^\/(?!\/)/.test(v) ? v : "/_sim/");

  await new Promise((ok, mal) => servidor.once("error", mal).listen(puerto, host, ok));
  const { port } = servidor.address();
  const url = `http://${host}:${port}`;
  try {
    for (const tool of montadas.filter((item) => item.manifiesto.tipo === "modulo-completo")) {
      if (aislarServidores) {
        const child = fork(path.join(DEVKIT, 'comprobar/aislamiento-modulo.mjs'), [], { stdio: ['ignore', 'ignore', 'ignore', 'ipc'] });
        const port = await new Promise((resolve, reject) => {
          const timer = setTimeout(() => { child.kill(); reject(new Error('el módulo no arrancó a tiempo')); }, 60000);
          child.once('error', (error) => { clearTimeout(timer); reject(error); });
          child.once('exit', () => { clearTimeout(timer); reject(new Error('el módulo terminó antes de arrancar')); });
          child.once('message', (message) => { clearTimeout(timer); resolve(message.port); });
          child.send({ dir: tool.dir, manifest: tool.manifiesto, identity: { jwk: firmante.jwks.keys[0], issuer: ISS, toolId: TOOL_ID }, meUrl: `${url}/internal/identity/v1/me` });
        });
        tool.local = {
          port,
          estado: () => new Promise((resolve, reject) => {
            const timer = setTimeout(() => reject(new Error('estado del módulo agotó el plazo')), 10000);
            child.once('message', (message) => { clearTimeout(timer); message.error ? reject(new Error(message.error)) : resolve(message.state); });
            child.send('estado');
          }),
          db: { close: async () => {} },
          close: async () => {
            if (child.exitCode !== null || child.signalCode !== null) return;
            const timer = setTimeout(() => child.kill(), 5000);
            child.send('cerrar', () => {});
            await new Promise((resolve) => child.once('exit', resolve));
            clearTimeout(timer);
          },
        };
        continue;
      }
      const require = createRequire(path.join(tool.dir, "package.json"));
      const { PGlite } = await import(pathToFileURL(require.resolve("@electric-sql/pglite")).href);
      const pg = new PGlite();
      const adapt = (client) => ({ query: async (sql, params = []) => client.query(sql, params) });
      const db = { ...adapt(pg), transaction: (fn) => pg.transaction((tx) => fn(adapt(tx))), close: () => pg.close() };
      const { start } = await import(pathToFileURL(path.join(tool.dir, "servidor", "index.ts")).href);
      const local = await start({ db, manifest: tool.manifiesto, identity: { jwk: firmante.jwks.keys[0], issuer: ISS, toolId: TOOL_ID }, meUrl: `${url}/internal/identity/v1/me` });
      tool.local = { ...local, db };
    }
  } catch (e) { await Promise.all(montadas.filter((t) => t.local).map(async (t) => { await t.local.close(); await t.local.db.close(); })); await new Promise((ok) => servidor.close(ok)); throw e; }
  return { url, firmante, estado: () => montadas.find((t) => t.local?.estado)?.local.estado(), cerrar: async () => { await Promise.all(montadas.filter((t) => t.local).map(async (t) => { await t.local.close(); await t.local.db.close(); })); await new Promise((ok) => servidor.close(ok)); } };
}

// Use from the command line -------------------------------------------------------------------------------------------
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  let puerto = Number(process.env.OIKSYS_SIM_PUERTO ?? 4810);
  const i = args.indexOf("--puerto");
  if (i >= 0) {
    puerto = Number(args[i + 1]);
    args.splice(i, 2);
  }
  const { url } = await arrancar({ puerto, herramientas: args, personaPorDefecto: process.env.OIKSYS_SIM_PERSONA ?? PERSONAS.por_defecto });
  console.log(`Simulador de OikSys en ${url}/_sim/ · datos sintéticos · Ctrl+C para parar`);
}
