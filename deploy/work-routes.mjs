// What the examples answer in place of what is not in this repository: in the agency, Plane, Recepción and the agents; in any
// of them, the service of its own tool or application (`extra`). It runs in front of the loopback server of the example and
// asks it, on every request, who is there and what they may see now.
import { myClients } from "../src/my-clients.mjs";
import { workDemo } from "./work-demo.mjs";
import { demoOrigin } from "./demo.mjs";

const isWork = path => /^\/api\/(sections\/(?:plan|paid|studio(?:\/format-approvals)?|notifications|notices)$|reception\/v1\/summary$|agentes\/v2\/notices(?:\/[^/]+\/read)?$)/.test(path);

/**
 * The reads of a page arrive together, and each one has to know who asks and what they see. They ask it once. Whoever
 * arrives when that is already being read waits for the next time: what has just been changed always counts.
 */
export function together(read) {
  const turns = new Map();
  return (key) => {
    const turn = turns.get(key) ?? { now: null, next: null };
    turns.set(key, turn);
    return turn.next ??= (async () => {
      await turn.now?.catch(() => {});
      [turn.now, turn.next] = [turn.next, null];
      try { return await read(key); } finally { if (!turn.next && turns.get(key) === turn) turns.delete(key); }
    })();
  };
}

/**
 * Return true when this request was answered here. Everything else goes through the normal demo transport.
 * Without `company` nobody stands in for Plane: only what `extra` handles is answered.
 */
export function workRoutes({ company, server, base, transport, clients, ids, extra, configure = page => page, mode = () => null }) {
  const demo = company && workDemo({ company, clients, ids });
  const whose = together(async (cookie) => {
    const response = await fetch(base + "/auth/session", { headers: { cookie } });
    if (!response.ok) return { status: response.status };
    const session = await response.json();
    if (session.user.is_guest !== false) return { status: 403 };
    const page = configure(await server.pageFor(session));
    return { session, page, visible: (await myClients(server.permisosStore, session.user, session.plane_connected)).clients };
  });
  return async (req, res, url) => {
    const path = url.pathname, write = !["HEAD", "GET"].includes(req.method);
    if (!(demo && isWork(path)) && !extra?.handles(path)) return false;
    const json = (status, body) => res.writeHead(status, { "content-type": "application/json", "cache-control": "private, no-store" }).end(JSON.stringify(body));
    const error = (status, code) => json(status, { error: { code } });
    let body;
    if (write) {
      let size = 0;
      const chunks = [];
      for await (const chunk of req) {
        size += chunk.length;
        if (size > 65536) return error(422, "invalid_request");
        chunks.push(chunk);
      }
      try { body = chunks.length ? JSON.parse(Buffer.concat(chunks)) : {}; }
      catch { return error(422, "invalid_request"); }
    }
    // Read again after the body. A tab can outlive its account, a section or a client grant.
    const { status, session, page, visible } = await whose(transport.upstreamCookie(req.headers.cookie));
    if (status) return error(status, status === 401 ? "authentication_required" : "forbidden");
    if (write && (!session.csrf_token || req.headers["x-csrf-token"] !== session.csrf_token
      || (req.headers.origin && req.headers.origin !== demoOrigin(req)))) return error(403, "forbidden");
    const { data } = page;
    const entries = new Set(data.catalogue.flatMap(group => group.items.map(item => item.id)));
    if (extra?.handles(path)) return extra.answer({ path, url, req, res, body, json, error, visible, entries, page, user: session.user });
    const allowed = [...data.sources];
    if (data.blocks.some(block => block.id === "studio")) allowed.push("pieces");
    const state = mode(path);
    if (state === "403") return error(403, "forbidden");
    if (state === "503") return error(503, "unavailable");
    if (state === "401") return error(401, "authentication_required");
    const answer = demo.answer(req.method, url, body, { allowed, me: session.user.id, visible, projects: company === "agency" && new Set(session.user.projects?.map(project => project.id)), approve: data.can.includes("approve"), results: entries.has("results") });
    if (!answer) return error(404, "not_found");
    if (state === "vacio" && !write && answer[0] === 200) {
      for (const [key, value] of Object.entries(answer[1])) {
        if (Array.isArray(value)) answer[1][key] = [];
        else if (Array.isArray(value?.items)) value.items = [];
      }
      if (typeof answer[1].unread === "number") answer[1].unread = 0;
      if (answer[1].unread?.total) answer[1].unread = { total: 0, mentions: 0 };
      if (answer[1].pending_total) answer[1].pending_total = 0;
    }
    return json(...answer);
  };
}
