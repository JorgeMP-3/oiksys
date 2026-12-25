// Stand-in for the server of Peticiones (deploy/example/requests/), with its contract and nothing to install. In memory.
// It is what the tests and a quick look use. The other one keeps the permissions of OikSys; this one, a list.
import { randomBytes, randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { ACTIONS } from "./programs.mjs";
import { AREAS, SEED } from "./texts.mjs";

const day = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Madrid" });
const plain = text => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
class Refused extends Error { constructor(status, code) { super(code); this.status = status; } }

/**
 * @param {{ now?: () => number, writes?: number, saved?: { age?: number, confirmed?: "yes"|"unknown"|"unsaid" } }} [o]
 *   saved: how old the saved answer of the change is and what it says about today, for measure.mjs. Without it, a week,
 *   and what the date gives: an answer confirmed today holds today, and about any other nobody knows (`null`).
 */
export async function startStandIn({ now = Date.now, writes = 20, saved = {} } = {}) {
  const { areas, clients, guides, closed } = SEED, rows = new Map(), used = new Map(), at = (ago = 0) => new Date(now() - ago).toISOString();
  const agents = Object.fromEntries(Object.keys(areas).map(area => [area, randomBytes(32).toString("base64url")]));
  const actor = (area, agent, name = AREAS[area].name) => ({ id: `${agent ? "ag" : "p"}_${area}`, name: agent ? AREAS[area].agent : name, area, agent, person_id: `p_${area}` });
  const row = fields => ({ kind: "question", due: null, state: "open", previous_id: null, replaces: null, replaced_by: null, requester: null, created_at: at(), draft: null, draft_by: null, answer: null, closed_by: null, closed_at: null, sample: false, ...fields });
  for (const { asked, age: usual, answer, ...one } of closed) {
    const age = saved.age ?? usual, requester = actor("video", false, asked);
    rows.set(one.id, row({ ...one, state: "closed", sample: true, requester, created_at: at(age), closed_by: requester, closed_at: at(age), answer: { ...answer, author: actor(one.to, false), created_at: at(age) } }));
  }

  const quota = area => { const today = day.format(now()), spent = used.get(`${area} ${today}`) ?? 0; return { limit: writes, remaining: writes - spent, day: today }; };
  const words = (value, max) => { if (typeof value !== "string" || !value.trim() || value.length > max) throw new Refused(400, "invalid_request"); return value.trim(); };
  const waits = (one, area) => one.state === "open" ? one.to === area : one.state === "answered" && one.requester.area === area;
  // Who may read a sheet is decided by its client. The others find it through an answer that cites it, not by searching.
  const cited = (area, source) => [...rows.values()].some(one => mine(area)(one) && one.answer?.source.includes(source));
  const seen = area => guides.filter(g => areas[area].includes(g.client_id) && (g.for === area || cited(area, g.source))).map(({ for: _, ...guide }) => guide);
  const mine = area => one => areas[area].includes(one.client_id);
  function visible(area, id) { const one = rows.get(id); if (!one || !mine(area)(one)) throw new Refused(404, "not_found"); return one; }
  // A draft is seen by its author's area only. A saved answer says when it was confirmed and whether it holds today.
  function view(area) {
    return one => {
      const row = { ...one, draft: one.to === area ? one.draft : null };
      if (one.state !== "closed" || one.replaced_by || saved.confirmed === "unsaid") return row;
      const { created_at } = one.answer, today = day.format(new Date(created_at)) === day.format(now());
      return { ...row, answer: { ...one.answer, last_confirmed_at: created_at, holds_today: saved.confirmed ? saved.confirmed === "yes" || null : today || null } };
    };
  }

  const run = {
    search(area, { q = "", client_id, id }) {
      if (id) return { item: view(area)(visible(area, id)) };
      const has = (...fields) => (!client_id || fields[0] === client_id) && plain(fields.slice(1).join(" ")).includes(plain(q));
      return { items: [...rows.values()].filter(one => one.state === "closed" && !one.replaced_by && mine(area)(one) && has(one.client_id, one.subject, one.text, one.answer.text, one.answer.source)).map(view(area)),
        guides: seen(area).filter(g => has(g.client_id, g.source, g.text)), clients: clients.filter(client => areas[area].includes(client.id)) };
    },
    pending: area => ({ items: [...rows.values()].filter(one => mine(area)(one) && waits(one, area)).map(view(area)), guides: seen(area), clients: clients.filter(client => areas[area].includes(client.id)) }),
    ask(area, { client_id, to, kind, subject, text, due = null, previous_id = null }) {
      if (!areas[to] || to === area || !["question", "assignment", "problem"].includes(kind)) throw new Refused(400, "invalid_request");
      if (!areas[area].includes(client_id)) throw new Refused(404, "not_found");
      if (previous_id && visible(area, previous_id).client_id !== client_id) throw new Refused(404, "not_found");
      const one = row({ previous_id, id: randomUUID().slice(0, 8), client_id, to, kind, subject: words(subject, 160), text: words(text, 4000), due, requester: actor(area, true) });
      rows.set(one.id, one);
      return { item: view(area)(one) };
    },
    answer(area, { id, text, source }) {
      const one = visible(area, id), author = actor(area, true);
      if (one.to !== area) throw new Refused(403, "forbidden");
      if (one.state !== "open") throw new Refused(409, "conflict");
      Object.assign(one, { state: "waiting", draft_by: author, draft: { text: words(text, 4000), source: words(source, 300), author, created_at: at() } });
      return { item: view(area)(one) };
    },
    close(area, { id }) {
      const one = visible(area, id);
      if (one.requester.area !== area) throw new Refused(403, "forbidden");
      if (one.state !== "answered") throw new Refused(409, "conflict");
      Object.assign(one, { state: "closed", closed_by: actor(area, true), closed_at: at() });
      return { item: view(area)(one) };
    },
  };

  const http = createServer(async (req, res) => {
    let status = 200, data;
    try {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      if (req.url !== "/api/requests/v1/agent") throw new Refused(404, "not_found");
      const area = Object.keys(agents).find(key => req.headers.authorization === `Bearer ${agents[key]}`), body = JSON.parse(Buffer.concat(chunks));
      if (!area) throw new Refused(401, "unauthorized");
      if (!ACTIONS.includes(body.action)) throw new Refused(400, "invalid_request");
      const writing = ["ask", "answer", "close"].includes(body.action), left = quota(area);
      if (writing && left.remaining < 1) throw new Refused(429, "daily_limit");
      const result = structuredClone(run[body.action](area, body));
      if (writing) used.set(`${area} ${left.day}`, writes - left.remaining + 1);
      data = { actor: actor(area, true), quota: quota(area), ...result };
    } catch (error) { status = error.status ?? 400; data = { error: { code: error.status ? error.message : "invalid_request" } }; }
    res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" }).end(JSON.stringify(data));
  });
  await new Promise(done => http.listen(0, "127.0.0.1", done));
  return {
    address: `http://127.0.0.1:${http.address().port}`, agents,
    threads: () => structuredClone([...rows.values()]),
    // What Marta does from the screen: approve a draft, or answer herself. No route leads here, so no agent does.
    person({ action, id, text, source, replaces = null }) {
      const one = rows.get(id);
      if (!one || one.state !== { approve: "waiting", answer: "open" }[action]) throw new Error("conflict");
      if (replaces) rows.get(replaces).replaced_by = id;
      Object.assign(one, { state: "answered", replaces, answer: { text: text ?? one.draft.text, source: source ?? one.draft.source, author: actor(one.to, false), created_at: at() } });
    },
    close: () => { http.closeAllConnections(); return new Promise(done => http.close(done)); },
  };
}
