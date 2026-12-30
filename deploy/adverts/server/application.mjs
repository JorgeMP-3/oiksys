// «Panel de anuncios». The page makes only GET requests under /api/panel-de-anuncios/v1/.
// Each JSON success gives until (yesterday in the company), currency and invented alongside the following.
//   adverts?days&order&client&where&state  -> clients, waiting, networks, adverts (cards), silent, now, before, byDay
//   campaigns?client&where                 -> clients, waiting, networks, running, stopped (campaigns, worst first)
//   campaign?id&days                       -> campaign, adverts (all its cards)
//   advert?id&days                         -> advert (card + body, button, starts, ends, own verdict, days), campaign, others (cards)
//   picture?id                             -> image bytes with their type
//   pictures?ids                           -> up to 60 comma-separated advert IDs as keys with data URLs, omitting unavailable pictures
//   cliente?client                         -> oiksys-work.v1 block for that client, last 30 days
// A card has id, client, where, format, text, picture, stopped, warning and the sum for the requested period.
// Search cards also have site and body. A warning has of (advert or campaign) and group (look or watch), or is null.
// A campaign has id, client, where, name, stopped, starts, ends, target, mended, days and the fields of judge().
// A sum has spent (whole cents), results, cost and missing. An unread amount is null. A day has date, spend and results.
// byDay has date, missing and, per network, { spent, results } or null. Verdicts and their days always cover the last five weeks.
// Only the filter gets all the visible client IDs. An unknown ID and somebody else's ID both give 404.
import { createPublicKey, verify } from "node:crypto";
import { readFile } from "node:fs/promises";
import { chosenCampaigns, detail, look, NETWORKS, orders, PERIODS, read, START } from "./panel.mjs";
import t, { apiece, count, money } from "./es.mjs";
import { source } from "./source.mjs";

const PAGE = "/panel-de-anuncios/", API = "/api" + PAGE + "v1/";
const TYPES = { html: "text/html; charset=utf-8", js: "text/javascript", mjs: "text/javascript", css: "text/css" };
const files = new Map([[PAGE, "page.html"], ...["page.js", "page.css", "frame-link.js", "es.mjs", "chart.js", "day-bars.js", "dom.js", "icons.js", "verdict.mjs"].map(name => [PAGE + name, name])]);
const CSP = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; manifest-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";
const REQUESTS = {
  cliente: ["client"], adverts: ["days", "order", "client", "where", "state"], campaigns: ["client", "where"],
  advert: ["id", "days"], campaign: ["id", "days"], picture: ["id"], pictures: ["ids"],
};
const CLIENT = /^cl_[0-9a-z]{1,40}$/, UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const clientList = list => Array.isArray(list) && list.every(id => typeof id === "string" && CLIENT.test(id)) && new Set(list).size === list.length;

class Refused extends Error {
  constructor(status, code) { super(code); this.status = status; this.code = code; }
}

function choiceOf(path, ask) {
  const keys = [...ask.keys()], invalid = new Refused(422, "invalid_request");
  if (new Set(keys).size !== keys.length || keys.some(key => !REQUESTS[path].includes(key))) throw invalid;
  const days = ask.get("days"), where = ask.get("where") || "", state = ask.get("state") || "";
  const order = ask.get("order") || START.order, client = ask.get("client") || "", id = ask.get("id");
  const ids = ask.get("ids")?.split(",") ?? [];
  if ((days && !PERIODS.map(String).includes(days)) || !orders.includes(order) || (where && !NETWORKS.includes(where))
    || (state && !["running", "stopped"].includes(state)) || (client && !CLIENT.test(client))
    || (REQUESTS[path].includes("id") && !id) || (path === "pictures" && (!ids.length || ids.length > 60 || ids.includes("")))) throw invalid;
  return { days: Number(days) || START.days, order, client, where, state, id, ids };
}

/** A pass is for this application alone. The gateway and the portal also check it. */
function identity(token, key, kid, issuer, app) {
  const bad = new Refused(401, "authentication_required");
  if (!token || token.length > 8192) throw bad;
  const parts = token.split(".");
  if (parts.length !== 3 || parts.some(part => !part || Buffer.from(part, "base64url").toString("base64url") !== part)) throw bad;
  const [header, claims, signature] = parts;
  let head, pass;
  try { head = JSON.parse(Buffer.from(header, "base64url")); pass = JSON.parse(Buffer.from(claims, "base64url")); }
  catch { throw bad; }
  const now = Math.floor(Date.now() / 1000);
  if (head?.alg !== "RS256" || head.kid !== kid || head.typ !== "oiksys.identity.v1+jwt" || Object.keys(head).length !== 3
    || !verify("RSA-SHA256", Buffer.from(header + "." + claims), key, Buffer.from(signature, "base64url"))
    || pass?.aud !== app || pass.iss !== issuer || !UUID.test(pass.sub) || !UUID.test(pass.jti) || !/^[0-9a-f]{64}$/.test(pass.authorization_version)
    || ![pass.iat, pass.nbf, pass.exp].every(Number.isSafeInteger) || pass.iat !== pass.nbf || pass.nbf > now || pass.exp - pass.iat > 15) throw bad;
  // The portal gives the same one for some seconds, and it may arrive with three left (REUSE_MARGIN, src/identity/routes.mjs).
  if (now >= pass.exp) throw new Refused(401, "expired");
  if (pass.member_type !== "team" || ["canal", "herramienta", "intento"].some(name => Object.hasOwn(pass, name))) throw new Refused(403, "forbidden");
  return pass;
}

/** The portal is asked again for every request, including pictures. Nothing of a request goes to the output. */
export function adverts({ app, issuer, jwk, authorization, base = "http://proxy:8081/internal/", figures = source(), timeout = 4500 }) {
  const key = createPublicKey({ format: "jwk", key: jwk });

  async function portal(path, signal, headers = { authorization }) {
    const response = await fetch(base + path, { headers, signal, redirect: "error" });
    // Of the credential of this application, it is a fault. Of the pass, it ran out on the way.
    if (response.status === 401) throw new Refused(401, headers.authorization ? "authentication_required" : "expired");
    if (response.status === 403) throw new Refused(403, "forbidden");
    if (response.status !== 200) throw Error();
    return response.json();
  }

  // The list includes only active clients. With none, distinguish an empty company from a person waiting for theirs.
  async function waitsFor(person, signal) {
    const permission = await portal("permisos/v1/personas/" + person, signal);
    if (permission.schema_version !== "oiksys.permisos.v1" || permission.user_id !== person || !permission.permisos
      || typeof permission.permisos !== "object" || Array.isArray(permission.permisos)) throw Error();
    const granted = permission.permisos[app]?.leer;
    if (granted === undefined) throw new Refused(403, "forbidden");
    if (granted === "*") return "company";
    if (!clientList(granted)) throw Error();
    if (granted.length) return "person";
    throw new Refused(403, "forbidden");
  }

  async function whoAsks(token) {
    const pass = identity(token, key, jwk.kid, issuer, app), signal = AbortSignal.timeout(timeout);
    const params = new URLSearchParams({ persona: pass.sub, app, accion: "leer" });
    const [me, list] = await Promise.all([portal("identity/v1/me", signal, { "X-Oiksys-Identity": token }), portal("permisos/v1/clientes?" + params, signal)]);
    if (me.schema_version !== "oiksys.identity.v1" || !me.user?.id || !me.user.member_type || !me.authorization_version
      || list.schema_version !== "oiksys.permisos.v1" || list.user_id !== pass.sub || list.app !== app || list.accion !== "leer" || !clientList(list.clientes)) throw Error();
    if (me.user.id !== pass.sub || me.user.member_type !== "team" || me.authorization_version !== pass.authorization_version) throw new Refused(403, "forbidden");
    return { clients: list.clientes, waiting: list.clientes.length ? null : await waitsFor(pass.sub, signal) };
  }

  async function answer(path, choice, who, res, json) {
    const absent = new Refused(404, "not_found");
    if ((choice.client || path === "cliente") && !who.clients.includes(choice.client)) throw absent;
    const data = await figures(who.clients);
    // This delivery cannot show two currencies. Refuse before adding anything or ranking campaigns by money.
    const currency = data.clients[0]?.currency ?? "EUR";
    if (!/^[A-Z]{3}$/.test(currency) || data.clients.some(client => client.currency !== currency)) throw Error();
    const send = body => json(200, { until: data.dates.at(-1), currency, invented: data.invented, ...body });
    if (path === "picture") {
      const file = await data.picture(choice.id);
      if (!file) throw absent;
      return res.writeHead(200, { "content-type": file.type, "content-security-policy": "default-src 'none'; sandbox", "cross-origin-resource-policy": "same-origin" }).end(file.bytes);
    }
    if (path === "pictures") {
      const pictures = {};
      for (const id of new Set(choice.ids)) {
        const file = await data.picture(id);
        if (file) pictures[id] = `data:${file.type};base64,${file.bytes.toString("base64")}`;
      }
      return send(pictures);
    }
    const panel = read(data);
    if (path === "cliente") {
      const { now } = look(panel, choice);
      const items = now.spent === null || !panel.adverts.some(ad => ad.client === choice.client) ? [] : [
        { label: t.sampleSpend, text: money(now.spent) + (now.missing ? " · " + t.missing(now.missing) : "") },
        { label: t.results, text: count(now.results) }, { label: t.each, text: now.cost === null ? t.none : apiece(now.cost) },
      ];
      return json(200, { schema_version: "oiksys-work.v1", client_id: choice.client, items });
    }
    if (path === "adverts" || path === "campaigns") {
      // Check the whole permitted list before applying filters. A filter that returns
      // nothing must still let the person get back to their other adverts.
      const networks = NETWORKS.filter(where => panel.adverts.some(ad => ad.where === where));
      const waiting = who.waiting ?? (networks.length ? null : data.clients.some(one => one.read) ? "adverts" : "account");
      return send({ clients: who.clients, waiting, networks, ...(path === "adverts" ? look(panel, choice) : chosenCampaigns(panel, choice)) });
    }
    const open = path === "advert" ? panel.adverts.find(one => one.id === choice.id) : null;
    const campaign = path === "campaign" ? panel.campaigns.find(one => one.id === choice.id) : open?.campaign;
    if (!campaign) throw absent;
    return send(detail(panel, campaign, choice.days, open));
  }

  return async (req, res) => {
    res.setHeader("cache-control", "private, no-store");
    res.setHeader("x-content-type-options", "nosniff");
    const json = (status, body) => res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body));
    if (req.url === "/api/panel-de-anuncios/salud" && req.method === "GET") return json(200, { ok: true });
    const pageMethod = ["GET", "HEAD"].includes(req.method);
    let again = null;
    try {
      const { pathname, search, searchParams } = new URL(req.url, "http://application");
      // What the browser asks for by itself, with no script that could ask twice: the page, its files and the picture of an open advert.
      if (pageMethod && (files.has(pathname) || pathname === API + "picture")) again = pathname + search;
      const who = await whoAsks(req.headers["x-oiksys-identity"]);
      const file = files.get(pathname);
      if (file && pageMethod) {
        const body = await readFile(new URL(file, import.meta.url));
        return res.writeHead(200, { "content-type": TYPES[file.split(".").at(-1)], "content-security-policy": CSP }).end(body);
      }
      const path = pathname.startsWith(API) ? pathname.slice(API.length) : "";
      if (!file && !Object.hasOwn(REQUESTS, path)) throw new Refused(404, "not_found");
      if (req.method !== "GET") throw new Refused(405, "method_not_allowed");
      return await answer(path, choiceOf(path, searchParams), who, res, json);
    } catch (error) {
      if (!req.complete) res.setHeader("connection", "close");
      // Whoever opens the page does not read a code: it is asked for again, and the portal gives another pass, or the sign-in.
      if (error.code === "expired" && again) return res.writeHead(302, { location: again }).end();
      if (!(error instanceof Refused)) return json(503, { error: { code: "unavailable" } });
      if (error.status === 403 && pageMethod && req.url.split("?")[0] === PAGE) return res.writeHead(302, { location: `/_shell/sin-acceso/${app}/` }).end();
      return json(error.status, { error: { code: error.code } });
    }
  };
}
