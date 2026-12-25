// What Mi perfil needs and the example companies do not switch on: the access keys, and the menu of each person in a company without Plane, which OikSys does not keep yet.
import { randomBytes, randomUUID } from "node:crypto";

const KEYS = "/api/bff/v1/personal-tokens", VIEWS = "/api/views/v1";
const answer = (res, status, body) => (res.writeHead(status, { "content-type": "application/json", "cache-control": "private, no-store" }).end(JSON.stringify(body)), true);
const refuse = (res, status, code) => answer(res, status, { error: { code } });
async function bodyOf(req) { let text = ""; for await (const chunk of req) if ((text += chunk).length > 65536) return null; try { return text ? JSON.parse(text) : {}; } catch { return null; } }
const allowed = (req, session) => ["GET", "HEAD"].includes(req.method) || (session.csrf_token && req.headers["x-csrf-token"] === session.csrf_token);

/**
 * The keys people make, in memory, with the rules of src/personal-tokens.mjs: eight hours, three at most, shown once.
 * `mode`: «caducada» asks to sign in again, as fifteen minutes after signing in; a number, that failure.
 */
export function keyDesk(now = Date.now) {
  const people = new Map(), HOUR = 3600_000;
  const of = (id) => { if (!people.has(id)) { const at = now() - 50 * HOUR, prefix = "oks_pat_Yq3k"; people.set(id, { tokens: [{ id: randomUUID(), prefix, created_at: at, expires_at: at + 8 * HOUR, revoked_at: null, scope: null }], audit: [{ at: at + HOUR, prefix, action: "use", capability: "bff.my-clients", status: 200 }, { at, prefix, action: "create", capability: null, status: 201 }] }); } return people.get(id); };
  return async (req, res, url, session, mode = "ok") => {
    if (url.pathname !== KEYS && !url.pathname.startsWith(KEYS + "/")) return false;
    if (!session) return refuse(res, 401, "authentication_required");
    if (session.user.is_guest !== false || !allowed(req, session)) return refuse(res, 403, "forbidden");
    if (/^\d{3}$/.test(mode)) return refuse(res, Number(mode), "unavailable");
    const own = of(session.user.id), at = now(), note = (one, action, status) => own.audit.unshift({ at, prefix: one.prefix, action, capability: null, status });
    if (req.method === "GET") return answer(res, 200, { tokens: own.tokens, tokens_next: null, audit: own.audit, audit_next: null });
    if (req.method === "POST") {
      if (mode === "caducada") return refuse(res, 403, "reauthentication_required");
      if (own.tokens.filter((one) => !one.revoked_at && one.expires_at > at).length >= 3) return refuse(res, 409, "token_limit");
      // Nothing opens with it: the example only keeps its beginning, as the portal does.
      const secret = "oks_pat_" + randomBytes(32).toString("base64url"), one = { id: randomUUID(), prefix: secret.slice(0, 12), created_at: at, expires_at: at + 8 * HOUR, revoked_at: null, scope: null };
      own.tokens.unshift(one);
      note(one, "create", 201);
      return answer(res, 201, { ...one, token: secret });
    }
    const one = req.method === "DELETE" && own.tokens.find((token) => !token.revoked_at && url.pathname === `${KEYS}/${token.id}`);
    if (!one) return refuse(res, 404, "not_found");
    one.revoked_at = at;
    note(one, "revoke", 200);
    return answer(res, 200, { revoked: true });
  };
}

/** The menus people put in order, in memory: the same answers as /api/views/v1, with one menu for each person. */
export function menuDesk(pageOf) {
  const own = new Map();
  const configure = (page) => {
    const order = own.get(page.data.person.id)?.menu, items = page.data.catalogue.flatMap((group) => group.items);
    if (order) page.menu = order.map((id) => items.find((item) => item.id === id)).filter(Boolean);
    return page;
  };
  async function respond(req, res, url, session) {
    if (url.pathname !== VIEWS && !url.pathname.startsWith(VIEWS + "/")) return false;
    if (!session) return refuse(res, 401, "authentication_required");
    const page = session.user.is_guest === false && await pageOf(session);
    if (!page || !allowed(req, session)) return refuse(res, 403, "forbidden");
    const route = url.pathname.slice(VIEWS.length), me = session.user.id, mine = own.get(me), body = ["POST", "PUT"].includes(req.method) ? await bodyOf(req) : null;
    // What a person may put in their menu: what they may open, without the pages the frame itself has.
    const entries = page.data.catalogue.flatMap((group) => group.items).filter((item) => !["guias", "incidencias", "perfil", "administration", "tools"].includes(item.id)).map((item) => ({ id: item.id, title: item.label, kind: "section" }));
    entries.sort((a, b) => (b.id === "home") - (a.id === "home"));
    const builtin = { id: null, name: "", description: "", author: null, shared: false, menu: page.menu.map((item) => item.id), inicio: [], revision: 0 }, view = mine ?? builtin;
    const valid = () => Array.isArray(body?.menu) && body.menu.includes("home") && body.menu.every((id) => entries.some((entry) => entry.id === id));
    if (req.method === "GET") return route === "/active" ? answer(res, 200, { source: mine ? "chosen" : "builtin", view, more: [] }) : route === "/catalogue" ? answer(res, 200, { entries, blocks: [] })
      : route === "" ? answer(res, 200, { own: mine ? [mine] : [], shared: [], defaults: {}, active: { source: mine ? "chosen" : "builtin", view_id: view.id } }) : refuse(res, 404, "not_found");
    if (route === "/active" && req.method === "PUT") { if (body?.view_id === null) own.delete(me); return answer(res, 200, { source: own.has(me) ? "chosen" : "builtin", view: own.get(me) ?? builtin }); }
    if ((route === "" && req.method === "POST") || (mine && route === "/" + mine.id && req.method === "PUT")) {
      if (!valid()) return refuse(res, 400, "invalid_view");
      if (mine && route && body.revision !== mine.revision) return answer(res, 409, { error: { code: "revision_conflict" }, view: mine });
      const saved = { id: mine?.id ?? randomUUID(), name: String(body.name ?? "").slice(0, 60), description: "", author: { id: me, name: session.user.display_name }, shared: false, menu: body.menu, inicio: [], revision: (mine?.revision ?? 0) + 1 };
      own.set(me, saved);
      return answer(res, route ? 200 : 201, { view: saved });
    }
    if (mine && route === "/" + mine.id && req.method === "DELETE") { own.delete(me); return answer(res, 200, { deleted: true }); }
    return refuse(res, 404, "not_found");
  }
  return { configure, answer: respond };
}
