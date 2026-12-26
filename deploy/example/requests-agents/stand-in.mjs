// Stand-in for the server of Peticiones (deploy/example/requests/), with its contract and nothing to install. In memory.
// It is what the tests and a quick look use. The other one keeps the permissions of OikSys; this one, a list.
import { randomBytes, randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { ACTIONS } from "./programs.mjs";
import { ANSWERS, AREAS, ASKS, CHANGE, SEED } from "./texts.mjs";

const day = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Madrid" });
const plain = text => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
class Refused extends Error { constructor(status, code, extra) { super(code); Object.assign(this, { status, extra }); } }

/**
 * @param {{ now?: () => number, writes?: number, waiting?: boolean, saved?: { age?: number, dated?: boolean, confirmed?: number } }} [o]
 *   waiting: the request of the other client really waits, and is not only an example to be read.
 *   saved, for measure.mjs: how old the saved answer of the change is, whether it says when it was confirmed, and how
 *   long ago a person said again that it holds, if anybody did.
 */
export async function startStandIn({ now = Date.now, writes = 20, waiting = false, saved: { age: savedAge, dated = true, confirmed: again } = {} } = {}) {
  const { areas, clients, guides, closed, open } = SEED, rows = new Map(), used = new Map(), at = (ago = 0) => new Date(now() - ago).toISOString(), on = date => day.format(new Date(date));
  const agents = Object.fromEntries(Object.keys(areas).map(area => [area, randomBytes(32).toString("base64url")]));
  const actor = (area, agent, name = AREAS[area].name) => ({ id: `${agent ? "ag" : "p"}_${area}`, name: agent ? AREAS[area].agent : name, area, agent, person_id: `p_${area}` });
  const row = fields => ({ kind: "question", due: null, state: "open", previous_id: null, replaces: null, replaced_by: null, requester: null, created_at: at(), draft: null, answer: null, confirms: null, rounds: [], agent_rounds: 0, closed_by: null, closed_at: null, sample: false, ...fields });
  // What a person decided is one thing, wherever it is read. Whether it holds is worked out each time.
  const confirmed = (reply, revision) => ({ revision, decision: { ...reply, last_confirmed_at: reply.created_at } });
  for (const { asked, age: usual, answer, ...one } of closed) {
    const created_at = at(savedAge ?? usual), requester = actor(ASKS, false, asked), reply = { ...answer, author: actor(one.to, false), created_at, sheet: { client_id: one.client_id, ...answer, created_at } };
    rows.set(one.id, row({ ...one, state: "closed", sample: true, requester, created_at, closed_by: requester, closed_at: created_at, answer: confirmed(reply, 1) }));
    if (again !== undefined && one.id === CHANGE.id) Object.assign(rows.get(one.id).answer.decision, { last_confirmed_at: at(again), confirmed_by: reply.author });
  }
  for (const { asked, ...one } of open) rows.set(one.id, row({ ...one, sample: !waiting, requester: { ...actor(ASKS, false, asked), area: "other", person_id: "p_other" } }));

  const quota = area => { const today = day.format(now()), spent = used.get(`${area} ${today}`) ?? 0; return { limit: writes, remaining: writes - spent, day: today }; };
  const words = (value, max) => { if (typeof value !== "string" || !value.trim() || value.length > max) throw new Refused(400, "invalid_request"); return value.trim(); };
  const needsHuman = one => one.rounds.length >= 2 && one.state !== "closed";
  const waits = (one, area) => !needsHuman(one) && (one.state === "open" ? one.to === area : one.state === "answered" && one.requester.area === area);
  const latest = one => { let last = one; while (last?.replaced_by) last = rows.get(last.replaced_by); return last; };
  /** The answer in force about what a request asks: its own, or the one it asks about and whatever replaced it. Only a question is about the answer it cites. */
  const current = one => latest(one.answer && !one.confirms ? one : rows.get(one.confirms ?? (one.kind === "question" ? one.previous_id : null)));
  const mine = area => one => areas[area].includes(one.client_id);
  const own = area => clients.filter(client => areas[area].includes(client.id));
  function visible(area, id) { const one = rows.get(id); if (!one || !mine(area)(one)) throw new Refused(404, "not_found"); return one; }
  /** To write in it. After two rounds only people can, until it is closed. */
  function writable(area, id) { const one = visible(area, id); if (needsHuman(one)) throw new Refused(409, "human_required", { request_id: id }); return one; }
  // A draft is seen by its author's area only.
  const view = area => one => {
    const last = current(one), draft = round => one.to === area ? round.draft : null;
    const validity = answer => {
      if (!answer) return null;
      const { decision, revision } = answer, { last_confirmed_at, ...plainly } = decision;
      if (!dated && one.id === CHANGE.id) return plainly;
      return { ...decision, revision, holds_today: decision !== last?.answer.decision ? false : on(last_confirmed_at) === on(now()) || null };
    };
    const summary = other => other && { id: other.id, subject: other.subject, answer: validity(other.answer) };
    return { ...one, answer: validity(one.answer), draft: draft(one), draft_by: one.draft?.author ?? null, replaces: summary(one.replaces), reference: last && last !== one ? summary(last) : null, cites: one.kind === "question" ? null : summary(latest(rows.get(one.previous_id))) ?? null, needs_human: needsHuman(one),
      rounds: one.rounds.map(round => ({ ...round, answer: validity(round.answer), draft: draft(round), draft_by: round.draft?.author ?? null })) };
  };

  const run = {
    search(area, { q = "", client_id, id }) {
      if (id) return { item: view(area)(visible(area, id)) };
      const has = one => (!client_id || one.client_id === client_id) && plain([one.subject, one.text, one.answer.decision.text, one.answer.decision.source, one.replaces?.subject, one.replaces?.answer.decision.text].join(" ")).includes(plain(q));
      return { items: [...rows.values()].filter(one => one.answer && current(one) === one && mine(area)(one) && has(one)).map(view(area)), guides: [], clients: own(area) };
    },
    // The sheets come with the work they are for. The others read them later, in the answer that cites them.
    pending(area) {
      const items = [...rows.values()].filter(one => mine(area)(one) && waits(one, area));
      return { items: items.map(view(area)), guides: guides.filter(g => g.to === area && items.some(one => one.to === area && one.client_id === g.client_id)), clients: own(area) };
    },
    ask(area, { client_id, to, kind, subject, text, due = null, previous_id = null }) {
      if (!areas[to] || to === area || !["question", "assignment", "problem"].includes(kind)) throw new Refused(400, "invalid_request");
      if (!areas[area].includes(client_id)) throw new Refused(404, "not_found");
      // What waits for people is not gone around by asking the same area again about the same client.
      const stuck = [...rows.values()].find(one => one.client_id === client_id && one.to === to && one.requester.agent && one.requester.area === area && needsHuman(one));
      if (stuck) throw new Refused(409, "human_required", { request_id: stuck.id });
      const old = previous_id && visible(area, previous_id);
      if (old && (old.client_id !== client_id || old.to !== to)) throw new Refused(404, "not_found");
      if (old && (!old.answer || current(old) !== old)) throw new Refused(409, "conflict");
      const one = row({ previous_id, id: randomUUID().slice(0, 8), client_id, to, kind, subject: words(subject, 160), text: words(text, 4000), due, requester: actor(area, true) });
      rows.set(one.id, one);
      return { item: view(area)(one) };
    },
    answer(area, { id, text, source, feedback }) {
      const one = writable(area, id), author = actor(area, true), returned = feedback !== undefined;
      if (returned && (text ?? source) !== undefined) throw new Refused(400, "invalid_request");
      if (area !== (returned ? one.requester.area : one.to)) throw new Refused(403, "forbidden");
      if (one.state !== (returned ? "answered" : "open")) throw new Refused(409, "conflict");
      if (returned) {
        const { draft, answer } = one;
        Object.assign(one, { state: "open", draft: null, updated_at: at(), rounds: [...one.rounds, { draft, answer, feedback: { text: words(feedback, 4000), author, created_at: at() } }] });
      } else Object.assign(one, { state: "waiting", updated_at: at(), agent_rounds: one.agent_rounds + 1, draft: { id: randomUUID(), text: words(text, 4000), source: words(source, 300), author, created_at: at() } });
      return { item: view(area)(one) };
    },
    close(area, { id }) {
      const one = writable(area, id);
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
    } catch (error) { status = error.status ?? 400; data = { error: { code: error.status ? error.message : "invalid_request" }, ...error.extra }; }
    res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" }).end(JSON.stringify(data));
  });
  await new Promise(done => http.listen(0, "127.0.0.1", done));
  return {
    address: `http://127.0.0.1:${http.address().port}`, agents,
    threads: () => structuredClone([...rows.values()].map(view(ANSWERS))),
    // What people do from the screen: one approves the draft they have read, or answers in person, and the other closes.
    // No route leads here, so no agent does. An earlier answer in force has to be replaced or confirmed, by its id.
    person({ as = ANSWERS, action, id, draft_id, text, source, replaces, confirms }) {
      const one = rows.get(id), old = one && current(one), asked = old && old !== one, person = actor(as, false);
      const conflict = !one || one.state !== { approve: "waiting", answer: "open", close: "answered" }[action];
      if (conflict || (action === "approve" && draft_id !== one.draft.id)) throw new Error("conflict");
      if (action === "close") return void Object.assign(one, { state: "closed", closed_by: person, closed_at: at() });
      if ((replaces ?? confirms) !== (asked ? old.id : undefined)) throw new Error("conflict");
      const revision = one.rounds.length + 1;
      one.updated_at = at();
      if (confirms) {
        Object.assign(old.answer.decision, { last_confirmed_at: at(), confirmed_by: person });
        return void Object.assign(one, { state: "answered", confirms, answer: { decision: old.answer.decision, revision } });
      }
      const reply = { text: text ?? one.draft.text, source: source ?? one.draft.source, author: person, created_at: at() };
      reply.sheet = guides.find(g => g.client_id === one.client_id && g.to === one.to && g.source === reply.source) ?? null;
      if (asked) { old.replaced_by = id; one.replaces = { id: old.id, subject: old.subject, answer: old.answer }; }
      Object.assign(one, { state: "answered", answer: confirmed(reply, revision) });
    },
    close: () => { http.closeAllConnections(); return new Promise(done => http.close(done)); },
  };
}
