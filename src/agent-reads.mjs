// What the agents of the people have read of a client (oiksys.agent-reads.v1): of which one, which agent and when. The tables of
// the context and of the requests keep it, in the same transaction as each answer, and nothing is written here. What was read
// never leaves, nor its title. What they asked the applications for, and the changes that they proposed, are in agent-record.mjs.
import { appsIn, askedLine, askedLines, askedRows, changeLine, changeLines, changeRows, folded, lostChangeLine, lostChanges, personalAsked, personalAskedLine, personalChangeLine, personalChanges, sight } from "./agent-record.mjs";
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
  /** context: the ContextStore, which says which clients somebody reads and which day it is in the company. `waits(person)`: the changes that this person
   * finds in Inicio now, `{ proposals }` (proposals.mjs). */
  constructor(context, timeZone, waits = null) { this.waits = waits; this.context = context; this.permissions = context.permissions; this.now = context.now; this.timeZone = timeZone; }

  /** The first of the days that are shown, and from which moment to look: a day before, which is more than any time zone moves a day. */
  days() {
    const now = this.now(), today = this.context.day(now);
    return { since: now - (READS_DAYS + 1) * DAY, first: new Date(Date.parse(today + "T00:00:00Z") - (READS_DAYS - 1) * DAY).toISOString().slice(0, 10) };
  }
  /** One line for each day, agent and client, the last one first, of the clients whose texts `looking` may read now. `person`: whose agents,
   * or null for everybody's. The permission is asked in the transaction that reads the lines, and what it leaves out is not counted. */
  async lines(tx, looking, person) {
    const { since, first } = this.days();
    return tx.query(`SELECT to_char(to_timestamp(g.at / 1000.0) AT TIME ZONE $4, 'YYYY-MM-DD') AS day, g.agent, g.person, (array_agg(g.program ORDER BY g.at DESC))[1] AS program,
        g.client_id, c.name, count(*) FILTER (WHERE g.known)::int AS known, count(*) FILTER (WHERE NOT g.known)::int AS questions, max(g.at) AS at
      FROM (${GIVEN}) g JOIN oiksys_clients c ON c.id = g.client_id AND c.state = 'active'
      GROUP BY 1, g.agent, g.person, g.client_id, c.name HAVING to_char(to_timestamp(max(g.at) / 1000.0) AT TIME ZONE $4, 'YYYY-MM-DD') >= $5
      ORDER BY max(g.at) DESC, g.agent, g.client_id`, [await this.context.reads(tx, looking), since, person, this.timeZone, first]);
  }
  /** What was asked of the applications and what was proposed, by the same rule: only of the clients that `looking` may read now in each application.
   * `lines`: the ones of the texts. The reads of the applications did not keep the name of the agent until December 2026: another row of the same one that is in sight has it. */
  async acts(tx, looking, person, lines) {
    const { since, first } = this.days(), day = at => this.context.day(at);
    const asked = (await askedRows(tx, { since, person, timeZone: this.timeZone })).filter(row => row.day >= first);
    const changes = folded(await changeRows(tx, { since, person }), this.now()).filter(row => day(row.at) >= first);
    const sees = await sight(tx, this.permissions, looking, appsIn(asked, changes)), acts = { asked: client => askedLines(asked, sees, client), changes: client => changeLines(changes, sees, client) };
    // Only when the rows are of one person, who is the one that looks. For whoever administers there is not even an empty list.
    if (person !== null) acts.personal = { asked: () => personalAsked(asked), changes: () => personalChanges(changes), lost: () => lostChanges(changes, sees) };
    // Only from what is in sight: the name in a line of another client would say something of what is not.
    const named = new Map([...lines, ...acts.changes(null), ...acts.asked(null), ...(acts.personal ? [...acts.personal.lost(), ...acts.personal.changes(), ...acts.personal.asked()] : [])].filter(row => row.program).map(row => [row.agent, row.program]));
    for (const row of asked) row.program ??= named.get(row.agent) ?? null;
    return acts;
  }
  /** The lists of the answer after the first one. `whose(row)`: what goes with each line. What is only of the person is of no client: with one chosen there is none. */
  acted(acts, { agent, client }, who, whose = () => ({})) {
    const some = (rows, line) => { const own = rows.filter(row => agent === null || row.agent === agent); return { total: own.length, lines: own.slice(0, READS_MOST).map(row => ({ ...line(row), ...whose(row) })) }; };
    const day = at => this.context.day(at), of = rows => client === null ? rows() : [], { personal } = acts;
    return { asked: some(acts.asked(client), askedLine), changes: { ...some(acts.changes(client), row => changeLine(row, day, who)), ...(personal ? { lost: some(of(personal.lost), row => lostChangeLine(row, day)).lines } : {}) },
      ...(personal ? { personal: { asked: some(of(personal.asked), personalAskedLine), changes: some(of(personal.changes), row => personalChangeLine(row, day)) } } : {}) };
  }
  line(row) {
    return { day: row.day, agent: { id: row.agent, program: row.program }, client: { id: row.client_id, name: row.name }, known: row.known, questions: row.questions, last_at: iso(row.at) };
  }
  only(rows, { agent, client }) { return rows.filter(row => (agent === null || row.agent === agent) && (client === null || row.client_id === client)); }

  /** To a person, what their own agents did, and what is only theirs. `looking`: who the session is, as the permissions know it. `person`: the same one as the agents know it. */
  async own(looking, person, only) {
    const found = await this.permissions.snapshot(async tx => {
      const all = await this.lines(tx, looking, person), rows = this.only(all, only), acts = await this.acts(tx, looking, person, all), who = await this.names(tx, acts.changes(null).map(row => row.receiver_id));
      return { schema_version: AGENT_READS_SCHEMA, days: READS_DAYS, total: rows.length, lines: rows.slice(0, READS_MOST).map(this.line), ...this.acted(acts, only, who) };
    });
    const waiting = [found.changes, found.personal.changes].flatMap(({ lines }) => lines).filter(({ state }) => state === "waiting");
    // Of one that waits and is not in Inicio nobody is going to get a yes: they have lost a client of it, or the permission. When that cannot be known, nothing is said of it.
    const open = waiting.length && this.waits ? await this.waits(person).then(({ proposals }) => new Set(proposals.map(({ id }) => id)), () => null) : null;
    if (open) for (const one of waiting) if (!open.has(one.id)) one.closed = true;
    return found;
  }
  /** To whoever administers, everybody's, with the agents and the clients that there are to choose from. `identity`: who the session is. Whether they
   * administer is asked again here: they may have stopped after the session was read. */
  async everybody(identity, only) {
    return this.permissions.snapshot(async tx => {
      if (!(await this.permissions.roles.effective(identity, tx)).can_manage_roles) fail(403, "forbidden");
      const all = await this.lines(tx, identity.id, null), rows = this.only(all, only), acts = await this.acts(tx, identity.id, null, all);
      const every = [...all.map(row => ({ ...row, clients: [{ id: row.client_id, name: row.name }] })), ...acts.asked(null), ...acts.changes(null)].sort((a, b) => b.at - a.at);
      const who = await this.names(tx, every.flatMap(row => [row.person, row.receiver_id])), whose = row => ({ person: who(row.person) });
      // The last one comes first, so the first one of each agent has the name that it uses now.
      const agents = new Map(), clients = new Map();
      for (const row of every) {
        if (!agents.has(row.agent)) agents.set(row.agent, { id: row.agent, program: row.program ?? "", person: who(row.person), last_at: iso(row.at) });
        for (const client of row.clients) clients.set(client.id, client);
      }
      return { schema_version: AGENT_READS_SCHEMA, days: READS_DAYS, total: rows.length, lines: rows.slice(0, READS_MOST).map(row => ({ ...this.line(row), ...whose(row) })), ...this.acted(acts, only, who, whose),
        agents: [...agents.values()], clients: [...clients.values()].sort((a, b) => a.name.localeCompare(b.name, "es")) };
    });
  }
  /** The names, without the ones that hold an address. Somebody who came in with Plane may have theirs under that other identifier. */
  async names(tx, people) {
    const ids = [...new Set(people.filter(Boolean))], links = new Map(ids.length ? (await tx.query("SELECT id, plane_user_id FROM oiksys_users WHERE id = ANY($1)", [ids])).map(row => [row.id, row.plane_user_id]) : []);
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
