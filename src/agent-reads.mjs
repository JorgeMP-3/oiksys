// What the agents of the people have read of a client (oiksys.agent-reads.v1): of which one, which agent and when. The tables of
// the context and of the requests keep it, in the same transaction as each answer, and nothing is written here. What was read
// never leaves, nor its title.
import { CLIENT_ID } from "./clients.mjs";
import { fail, invalid, iso } from "./context.mjs";
import { UUID } from "./roles.mjs";

export const AGENT_READS_SCHEMA = "oiksys.agent-reads.v1", READS_DAYS = 30, READS_MOST = 100;
const DAY = 86_400_000;

// `known`: the texts of a client. The rest is a request about it: `read` and also `drafted` and `prepared_message`, whose answer gives the
// question to the agent. What an agent asks are its own words, and `listed` gives none.
const GIVEN = `SELECT connection_id AS agent, person_id AS person, program, client_id, true AS known, at FROM oiksys_context_reads
    WHERE client_id = ANY($1) AND at >= $2 AND ($3::text IS NULL OR person_id = $3)
  UNION ALL SELECT l.connection, l.person, l.program, q.client_id, false, l.at FROM oiksys_request_log l JOIN oiksys_requests q ON q.id = l.request_id
    WHERE q.client_id = ANY($1) AND l.at >= $2 AND ($3::text IS NULL OR l.person = $3) AND l.connection IS NOT NULL AND l.action IN ('read', 'drafted', 'prepared_message')`;

export class AgentReads {
  /** context: the ContextStore, which says which clients somebody reads and which day it is in the company. */
  constructor(context, timeZone) { this.context = context; this.permissions = context.permissions; this.now = context.now; this.timeZone = timeZone; }

  /** One line for each day, agent and client, the last one first, of the clients whose texts `looking` may read now. `person`: whose agents,
   * or null for everybody's. The permission is asked in the transaction that reads the lines, and what it leaves out is not counted. */
  async lines(tx, looking, person) {
    const now = this.now(), today = this.context.day(now), first = new Date(Date.parse(today + "T00:00:00Z") - (READS_DAYS - 1) * DAY).toISOString().slice(0, 10);
    // From a day before, which is more than any time zone moves a day, and then by the day of the company.
    return tx.query(`SELECT to_char(to_timestamp(g.at / 1000.0) AT TIME ZONE $4, 'YYYY-MM-DD') AS day, g.agent, g.person, (array_agg(g.program ORDER BY g.at DESC))[1] AS program,
        g.client_id, c.name, count(*) FILTER (WHERE g.known)::int AS known, count(*) FILTER (WHERE NOT g.known)::int AS questions, max(g.at) AS at
      FROM (${GIVEN}) g JOIN oiksys_clients c ON c.id = g.client_id AND c.state = 'active'
      GROUP BY 1, g.agent, g.person, g.client_id, c.name HAVING to_char(to_timestamp(max(g.at) / 1000.0) AT TIME ZONE $4, 'YYYY-MM-DD') >= $5
      ORDER BY max(g.at) DESC, g.agent, g.client_id`, [await this.context.reads(tx, looking), now - (READS_DAYS + 1) * DAY, person, this.timeZone, first]);
  }
  line(row) {
    return { day: row.day, agent: { id: row.agent, program: row.program }, client: { id: row.client_id, name: row.name }, known: row.known, questions: row.questions, last_at: iso(row.at) };
  }
  only(rows, { agent, client }) { return rows.filter(row => (agent === null || row.agent === agent) && (client === null || row.client_id === client)); }

  /** To a person, what their own agents read. `looking`: who the session is, as the permissions know it. `person`: the same one as the agents know it. */
  async own(looking, person, only) {
    return this.permissions.snapshot(async tx => {
      const rows = this.only(await this.lines(tx, looking, person), only);
      return { schema_version: AGENT_READS_SCHEMA, days: READS_DAYS, total: rows.length, lines: rows.slice(0, READS_MOST).map(this.line) };
    });
  }
  /** To whoever administers, everybody's, with the agents and the clients that there are to choose from. `identity`: who the session is. Whether they
   * administer is asked again here: they may have stopped after the session was read. */
  async everybody(identity, only) {
    return this.permissions.snapshot(async tx => {
      if (!(await this.permissions.roles.effective(identity, tx)).can_manage_roles) fail(403, "forbidden");
      const all = await this.lines(tx, identity.id, null), rows = this.only(all, only), who = await this.names(tx, all.map(row => row.person));
      // The rows come with the last one first, so the first one of each agent has the name that it uses now.
      const agents = new Map(), clients = new Map();
      for (const row of all) {
        if (!agents.has(row.agent)) agents.set(row.agent, { id: row.agent, program: row.program, person: who(row.person), last_at: iso(row.at) });
        clients.set(row.client_id, { id: row.client_id, name: row.name });
      }
      return { schema_version: AGENT_READS_SCHEMA, days: READS_DAYS, total: rows.length, lines: rows.slice(0, READS_MOST).map(row => ({ ...this.line(row), person: who(row.person) })),
        agents: [...agents.values()], clients: [...clients.values()].sort((a, b) => a.name.localeCompare(b.name, "es")) };
    });
  }
  /** The names, without the ones that hold an address. Somebody who came in with Plane may have theirs under that other identifier. */
  async names(tx, people) {
    const ids = [...new Set(people)], links = new Map(ids.length ? (await tx.query("SELECT id, plane_user_id FROM oiksys_users WHERE id = ANY($1)", [ids])).map(row => [row.id, row.plane_user_id]) : []);
    const who = await this.context.people(tx, [...ids, ...links.values()]);
    return id => ({ id, display_name: who(id).display_name || who(links.get(id)).display_name });
  }
}

const OWN = "/api/bff/v1/agent-reads", EVERYBODY = "/api/admin/agent-reads";
export const agentReadsRoute = path => path === OWN || path === EVERYBODY;

/** `?agent=<connection>&client=<cl_…>`, each one once at most. Anything else is refused. */
function onlyOf(search) {
  const given = [...new URLSearchParams(search)], only = { agent: null, client: null };
  if (new Set(given.map(([name]) => name)).size !== given.length) invalid();
  for (const [name, value] of given) {
    if (name === "agent" && UUID.test(value)) only.agent = value.toLowerCase();
    else if (name === "client" && CLIENT_ID.test(value)) only.client = value;
    else invalid();
  }
  return only;
}
/** `personId()`: who the session is in OikSys, or null. The caller has checked the session: no agent and no service has one. */
export async function handleAgentReads(reads, { path, search, method, identity, personId }) {
  if (identity.is_guest !== false || path === EVERYBODY && !identity.can_manage_roles) fail(403, "forbidden");
  if (method !== "GET") fail(405, "method_not_allowed");
  const only = onlyOf(search);
  return path === EVERYBODY ? reads.everybody(identity, only) : reads.own(identity.id, await personId() ?? fail(403, "forbidden"), only);
}
