// The agents people have connected, and how they are cut off (oiksys.agent-connections.v1). The connector keeps the
// connections; here is decided who may see and end them, and it stays in the record who ended somebody else's.
import { AgentCuts } from "./agent-cuts.mjs";
import { holdsAddress } from "./characters.mjs";
import { UUID } from "./roles.mjs";

const SCHEMA = "oiksys.agent-connections.v1", LEVELS = ["none", "read", "write"];
const AREAS = ["plane", "anuncios", "crm", "tableros", "context", "mcp"], ENDINGS = ["person", "administrator", "access", "program", "expired"];
const fail = (status, code) => { throw Object.assign(new Error(code), { status, code }); };
const unavailable = () => fail(503, "agents_unavailable");
const text = value => typeof value === "string" && value.length <= 300;
const moment = value => value === null || (Number.isSafeInteger(value) && value >= 0);

// An answer that is not understood is not an answer: nobody is told that there are no agents because of it.
function connection(value) {
  if (!value || !UUID.test(value.id) || !UUID.test(value.person_id) || !(value.agents_generation === null || UUID.test(value.agents_generation))
    || !text(value.program) || !value.program || typeof value.verified !== "boolean" || !(value.goes_to === null || text(value.goes_to))
    || !value.areas || AREAS.some(area => !LEVELS.includes(value.areas[area])) || typeof value.allow_delete !== "boolean"
    || !Number.isSafeInteger(value.created_at) || !moment(value.last_used_at) || !moment(value.ended_at)
    || (value.ended_at === null ? value.ended_by !== null : !ENDINGS.includes(value.ended_by))) unavailable();
  return value;
}

/** The connector, on the internal network. */
export function connectorClient({ origin, token, fetchImpl = fetch, timeout = 5000 }) {
  const call = async (path, body) => {
    let response;
    try {
      response = await fetchImpl(origin + "/internal/connections/v1/" + path, { redirect: "manual", signal: AbortSignal.timeout(timeout),
        method: body ? "POST" : "GET", headers: { authorization: "Bearer " + token, ...(body ? { "content-type": "application/json" } : {}) },
        ...(body ? { body: JSON.stringify(body) } : {}) });
      const value = await response.json();
      if (response.status === 404 && body && value?.error?.code === "not_found") return null;
      if (response.status === 200 && value?.schema_version === SCHEMA) return value;
    } catch { response?.body?.cancel().catch(() => {}); }
    return unavailable();
  };
  const list = async path => {
    const { connections } = await call(path);
    return Array.isArray(connections) ? connections.map(connection) : unavailable();
  };
  return {
    all: () => list("all"),
    async of(person) {
      const found = await list("people/" + person);
      return found.every(one => one.person_id === person) ? found : unavailable();
    },
    // Ending twice is ending once, so a lost answer is asked again.
    async end(id, person, by) {
      const once = async () => {
        const answer = await call(id + "/end", { person_id: person, by });
        if (!answer) return null;
        const ended = connection(answer.connection);
        return ended.id === id && ended.person_id === person && ended.ended_at !== null ? ended : unavailable();
      };
      try { return await once(); } catch { return once(); }
    },
  };
}

export class Agents {
  /** `cuts`: what stops the calls that an agent had half way when it is cut off (context.mjs). */
  constructor({ db, client, permissions, address, now = Date.now, cuts = new AgentCuts() }) {
    this.cuts = cuts; this.db = db; this.client = client; this.permissions = permissions; this.address = address; this.now = now;
  }
  // Ended, whatever the connector says, if its person no longer has the access it was accepted with.
  shown(one, person) {
    const valid = person?.status === "active" && person.agents_generation === one.agents_generation;
    const connected = one.ended_at === null && valid;
    return { id: one.id, program: one.program, verified: one.verified, goes_to: one.goes_to, areas: one.areas, allow_delete: one.allow_delete,
      created_at: one.created_at, last_used_at: one.last_used_at, connected, ended_at: one.ended_at,
      ended_by: connected ? null : one.ended_by ?? "access" };
  }
  async people(ids) {
    const rows = ids.length ? await this.db.query(`SELECT u.id, u.status, u.agents_generation, COALESCE(NULLIF(i.name, ''), p.name) AS name
      FROM oiksys_users u LEFT JOIN identities i ON i.user_id = u.id LEFT JOIN identities p ON p.user_id = u.plane_user_id
      WHERE u.id = ANY($1)`, [ids]) : [];
    return new Map(rows.map(row => [row.id, row]));
  }
  async mayConnect(person) { return (await this.permissions.check(person, "mcp", "leer")).permitido; }

  async own(person) {
    const [connections, people, may, offered] = await Promise.all([this.cuts.read(() => this.client.of(person)), this.people([person]),
      this.mayConnect(person), this.reads?.offered(person)]);
    return { schema_version: "oiksys.bff-agents.v1", address: this.address, may_connect: may,
      agents: connections.map(one => {
        const agent = this.shown(one, people.get(person));
        const reads = agent.connected && offered?.(one, may);
        if (reads?.length) {
          const actions = reads.filter(r => r.proposal);
          if (actions.length) agent.proposals = actions;
          if (actions.length !== reads.length) agent.reads = reads.filter(r => !r.proposal);
        }
        return agent;
      }) };
  }
  async endOwn(person, id) {
    const ended = await this.cuts.attempt(id, person, async () => {}, () => this.client.end(id, person, "person"));
    if (ended) await this.reads?.left?.over(id);
    return ended ? this.shown(ended, null) : fail(404, "not_found");
  }
  async everybody() {
    const connections = await this.cuts.read(() => this.client.all()), people = await this.people([...new Set(connections.map(one => one.person_id))]);
    return { schema_version: "oiksys.admin-agents.v1", agents: connections.map(one => {
      const person = people.get(one.person_id), name = person?.name ?? "";
      return { ...this.shown(one, person), person: { id: one.person_id, display_name: holdsAddress(name) ? "" : name, active: person?.status === "active" } };
    }) };
  }
  // authorized(tx): whether the actor still administers, looked at again in the transaction that writes who did it.
  async endAnybodys(actor, id, authorized) {
    const found = (await this.cuts.read(() => this.client.all())).find(one => one.id === id);
    if (!found) fail(404, "not_found");
    const request = () => this.db.tx(async tx => {
      await tx.query("SELECT pg_advisory_xact_lock(hashtext('bff.ajustes'))");
      if (!await authorized(tx)) fail(403, "forbidden");
      await tx.run("INSERT INTO agent_audit (actor_id, person_id, connection_id, program, action, at) VALUES ($1, $2, $3, $4, 'agent_end_requested', $5)",
        [actor, found.person_id, id, found.program, this.now()]);
    });
    const ended = found.ended_at === null ? await this.cuts.attempt(id, found.person_id, request, () => this.client.end(id, found.person_id, "administrator")) : found;
    if (!ended) fail(404, "not_found");
    await this.reads?.left?.over(id);
    // The last request is the one that ended it, also when its answer was lost and this is another attempt.
    if (ended.ended_by === "administrator") await this.db.run(`INSERT INTO agent_audit (actor_id, person_id, connection_id, program, action, at, request_id)
      SELECT actor_id, person_id, connection_id, program, 'agent_ended', $2, id FROM agent_audit WHERE connection_id = $1 AND action = 'agent_end_requested'
        AND NOT EXISTS (SELECT 1 FROM agent_audit done WHERE done.connection_id = $1 AND done.action = 'agent_ended')
      ORDER BY id DESC LIMIT 1 ON CONFLICT (request_id) DO NOTHING`, [id, this.now()]);
    return this.shown(ended, null);
  }
}

const OWN = "/api/bff/v1/agents", ADMIN = "/api/admin/agents";
export const CLAUDE = OWN + "/claude.mcpb";
export const agentsRoute = path => [OWN, ADMIN].some(base => path === base || path.startsWith(base + "/"));
export function readConsent(path) {
  const match = /^\/api\/bff\/v1\/agents\/([^/]+)\/reads\/([^/]+)$/.exec(path);
  const proposal = /^\/api\/bff\/v1\/agents\/([^/]+)\/proposals\/([^/]+)$/.exec(path);
  const found = match ?? proposal;
  if (found && UUID.test(found[1])) return { id: found[1].toLowerCase(), stamp: found[2], proposal: Boolean(proposal), withdrawn: new Set() };
}

/** `personId()`: who the session is in OikSys, or null. The caller has checked the session, and `Origin` and CSRF in a write. */
export async function handleAgents(agents, { path, search, method, identity, personId, authorized, consent }) {
  const admin = path.startsWith(ADMIN), base = admin ? ADMIN : OWN;
  if (identity.is_guest !== false || (admin && !identity.can_manage_roles)) fail(403, "forbidden");
  if (search) fail(400, "invalid_request");
  if (path === CLAUDE) {
    if (method !== "GET") fail(405, "method_not_allowed");
    const person = await personId();
    if (!person || await agents.mayConnect(person) !== true) fail(403, "forbidden");
    return agents.address;
  }
  if (consent) {
    if (!agents.reads) fail(404, "not_found");
    if (!["PUT", "DELETE"].includes(method)) fail(405, "method_not_allowed");
    return agents.reads.consent(personId, consent, method === "PUT");
  }
  const id = path === base ? null : path.slice(base.length + 1).toLowerCase();
  if (id !== null && !UUID.test(id)) fail(404, "not_found");
  if (method !== (id === null ? "GET" : "DELETE")) fail(405, "method_not_allowed");
  if (admin) return id === null ? agents.everybody() : { agent: await agents.endAnybodys(identity.id, id, authorized) };
  const person = await personId();
  if (!person) fail(403, "forbidden");
  return id === null ? agents.own(person) : { agent: await agents.endOwn(person, id) };
}
