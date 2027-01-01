// What the agents of the people asked the applications for, and the changes that they proposed (oiksys.agent-reads.v1): of which client,
// when, who said yes and what became of it. It is folded from logs that can only be added to, and nothing is written here.
// No word of an appointment, a task or a change is in them. `AgentReads` (agent-reads.mjs) opens the transaction and says who looks.
import { iso } from "./context.mjs";
import { OURS, programLabel } from "./agent-programs.mjs";
import { APPS, INSTALLED } from "./modules.mjs";
import { CHANGED, WITHDRAWN } from "./change-of-agent.mjs";

const DAY = 86_400_000, MINUTE = 60_000;
// Until 30 December 2026 what the portal read to prepare a change of one task went to the log of the reads, with the name of that change.
const PREPARED = ["plane-tasks.finish@1", "plane-tasks.handover@1"];
// The search of the portal (oiksys.agent-search.v1) and Inicio (oiksys.agent-home.v1) are there with names of their own, and they ask for no permission but the one of the client.
const NAMES = new Map([...APPS.map(app => [app.id, app.label]), ...[...OURS].map(id => [id, programLabel(id)])]);
// The manifest makes the identifier of an operation begin with its application: also of a version that is no longer installed.
const appOf = operation => operation.split(".")[0];

/** The active clients that `looking` may read now in each of these applications, by identifier: `sees(app)`. One that is not installed has none. */
export async function sight(tx, permissions, looking, apps) {
  const names = new Map((await tx.query("SELECT id, name FROM oiksys_clients WHERE state = 'active'")).map(row => [row.id, row.name]));
  const [listed, ...each] = await permissions.reaches(looking, [["clientes", "leer"], ...apps.map(app => [OURS.has(app) ? "clientes" : app, "leer"])], tx);
  const open = new Map(apps.map((app, i) => [app, new Map([...names].filter(([id]) => NAMES.has(app) && listed.has(id) && each[i].has(id)))]));
  return app => open.get(app) ?? new Map();
}

/** What was asked of each application: a row for each day, agent and the same clients asked for, also when there was nothing of them. What the portal
 * read to prepare a change is not here: the agent never got it. */
export const askedRows = (tx, { since, person, timeZone }) => tx.query(`SELECT to_char(to_timestamp(at / 1000.0) AT TIME ZONE $3, 'YYYY-MM-DD') AS day, person_id AS person, connection_id AS agent,
    (array_agg(program ORDER BY at DESC) FILTER (WHERE program IS NOT NULL))[1] AS program, operation, clients, count(*)::int AS times, max(at) AS at
  FROM oiksys_app_reads WHERE at >= $1 AND ($2::text IS NULL OR person_id = $2) AND operation <> ALL($4) GROUP BY 1, 2, 3, operation, clients`, [since, person, timeZone, PREPARED]);

/** Everything that is written down of the changes of which something happened in these days, whole: the yes may be of the day before. They are lists with
 * one yes (oiksys.proposals.v1), which have a part for each client or each task, and the ones of one task of before 31 December 2026, in their own place.
 * Who receives a part is in the log, and until then in the part itself. */
export async function changeRows(tx, { since, person }) {
  const of = log => `proposal_id IN (SELECT proposal_id FROM ${log} WHERE at >= $1 AND ($2::text IS NULL OR person_id = $2))`;
  const tasks = await tx.query(`SELECT proposal_id, person_id AS person, connection_id AS agent, program, action, client_id, item, receiver_id, event, at
    FROM oiksys_task_proposal_log WHERE ${of("oiksys_task_proposal_log")} ORDER BY id`, [since, person]);
  const lists = await tx.query(`SELECT proposal_id, person_id AS person, connection_id AS agent, program, operation AS action, event, reason, at
    FROM oiksys_proposal_log WHERE part_id IS NULL AND event NOT IN ('ended', 'not_prepared') AND ${of("oiksys_proposal_log")} ORDER BY id`, [since, person]);
  const parts = Map.groupBy(await tx.query(`SELECT p.proposal_id, p.client_id, p.things, p.state IN ('done', 'stopped') AS over, p.outcome, (SELECT max(g.at) FROM oiksys_proposal_log g WHERE g.part_id = p.id) AS at, l.project_id::text AS project,
      COALESCE((SELECT max(g.receiver_id::text) FROM oiksys_proposal_log g WHERE g.part_id = p.id), p.people::jsonb->0->>'id') AS receiver_id, p.shown::jsonb->'for_you' IS NOT NULL AS for_you
    FROM oiksys_proposal_parts p LEFT JOIN oiksys_client_plane_links l ON l.client_id = p.client_id AND l.valid_to IS NULL WHERE p.proposal_id = ANY($1) ORDER BY p.proposal_id, p.n`, [[...new Set(lists.map(row => row.proposal_id))]]), row => row.proposal_id);
  return [...tasks, ...lists.map(row => ({ ...row, parts: (parts.get(row.proposal_id) ?? []).map(({ outcome, for_you: own, ...part }) => ({ ...part, receiver_id: part.receiver_id ?? (own ? row.person : null), ...counted(outcome ? JSON.parse(outcome) : []) })) }))];
}
export const counted = outcome => ({ made: outcome.filter(one => one === "done" || one === "differs").length, unknown: outcome.filter(one => one === "unknown").length });

const STATES = { prepared: "waiting", paused: "waiting", undone: "waiting", asked: "waiting", approved: "doing", discarded: "discarded", expired: "expired", done: "done", refused: "refused", unknown: "unknown" };
/** Each change with its last yes and what is known of it now. What the portal has not written down yet, because it was off, is said as it will be. */
export function folded(rows, now) {
  const all = new Map();
  for (const { proposal_id: id, event, reason, at, ...row } of rows) {
    const one = all.get(id) ?? { id, ...row, prepared: at, yes: null };
    // The agent changed what waited (oiksys.proposals.v1): it is what it is now, and its day begins again. Or it took it back.
    if (event === "prepared" && reason === CHANGED) Object.assign(one, { ...row, prepared: at, changed: true, yes: null });
    if (event === "expired" && reason === WITHDRAWN) one.taken = true;
    // An event that this version does not know is not a change that was done, nor one that was not.
    all.set(id, Object.assign(one, { state: STATES[event] ?? "unknown", at, ...(event === "approved" ? { yes: at } : event === "undone" || event === "asked" ? { yes: null } : {}) }));
  }
  for (const one of all.values()) {
    const ends = one.prepared + DAY;
    if (one.state === "waiting" && now >= ends) Object.assign(one, { state: "expired", at: ends });
    // Before its day was over it stopped being valid: the permission to prepare it was taken away, or the agent took it back (`taken`).
    else if (one.state === "expired" && one.at < ends) one.state = "withdrawn";
    // A task is done in seconds. A list goes on for a day if it has to, and each part says how it is.
    else if (one.state === "doing" && !one.parts && now - one.at > MINUTE) one.state = "unknown";
  }
  return [...all.values()];
}

/** What of those rows `sees` lets out, only of that client if there is one: with the same clients in sight, they are one line. */
export function askedLines(rows, sees, client = null) {
  const lines = new Map();
  for (const row of rows) {
    const app = appOf(row.operation), names = sees(app), ids = JSON.parse(row.clients).filter(id => names.has(id) && (client === null || id === client)).sort();
    if (!ids.length) continue;
    const key = JSON.stringify([row.day, row.person, row.agent, app, ids]), one = lines.get(key);
    if (!one) lines.set(key, { ...row, app, clients: ids.map(id => ({ id, name: names.get(id) })).sort((a, b) => a.name.localeCompare(b.name, "es")) });
    else Object.assign(one, { times: one.times + row.times, at: Math.max(one.at, row.at) });
  }
  return [...lines.values()].sort((a, b) => b.at - a.at);
}
/** The same of the changes. How a list ended comes only from the parts in sight, so that nothing says that there are more. */
export function changeLines(changes, sees, client = null) {
  return changes.flatMap(one => {
    const app = appOf(one.action), names = sees(app), whole = one.parts ?? [{ client_id: one.client_id, things: 1, made: one.state === "done" ? 1 : 0, unknown: one.state === "unknown" ? 1 : 0 }];
    const parts = whole.filter(part => names.has(part.client_id) && (client === null || part.client_id === client)), clients = new Map();
    if (!parts.length) return [];
    for (const { client_id: id, things, made, unknown } of parts) {
      const own = clients.get(id) ?? { id, name: names.get(id), things: 0, made: 0, unknown: 0 };
      clients.set(id, Object.assign(own, { things: own.things + things, made: own.made + made, unknown: own.unknown + unknown }));
    }
    // Of a list, only when everything in sight is for the same person.
    const to = new Set(one.parts ? parts.map(part => part.receiver_id ?? null) : [one.receiver_id]), projects = [...new Set(parts.filter(part => part.unknown).map(part => part.project ?? null))];
    return [{ ...one, app, clients: [...clients.values()], projects, receiver_id: to.size === 1 ? [...to][0] : null, ...over(one, parts) }];
  }).sort((a, b) => b.at - a.at);
}
/** What waits of a client that its person does not see any more: that there is one, how many things it was, and nothing of whom. They cannot answer it. */
export const lostChanges = (changes, sees) => last(changes.filter(one => one.state === "waiting" && !personal(one.action) && NAMES.has(appOf(one.action)) && !(one.parts ?? [one]).some(part => sees(appOf(one.action)).has(part.client_id)))
  .map(one => ({ ...one, app: appOf(one.action), things: one.parts?.reduce((all, part) => all + part.things, 0) || 1 })));
/** What became of a list that is being done, from the parts that whoever looks may know. */
const over = (one, parts) => one.parts && one.state === "doing" ? { state: endOf(parts), at: Math.max(one.at, ...parts.map(part => part.at ?? 0)) } : {};
export function endOf(parts) {
  const sum = key => parts.reduce((all, part) => all + part[key], 0), made = sum("made");
  return parts.some(part => !part.over) ? "doing" : made === sum("things") ? "done" : made ? "partly" : sum("unknown") ? "unknown" : "refused";
}

/** Where to look in the program outside. Of one task, the task: its name is not kept, so this is how somebody knows which one it was. Of a list of which
 * nobody knows something, the tasks of the client where it is, if it is only one. */
function outsideOf({ app, item, projects = [] }) {
  const { outside } = INSTALLED.get(app) ?? {}, [project, id] = item?.split(".") ?? (projects.length === 1 ? projects : []);
  return outside && project ? `${outside}/projects/${project}/issues${id ? "/" + id : ""}` : null;
}
const cardOf = operation => INSTALLED.get(appOf(operation))?.manifest.agent_operations?.find(op => op.id + "@" + op.version === operation);
/** What the card of the program calls it, for a page that has no words of its own for that change. */
const purposeOf = operation => cardOf(operation)?.purpose ?? null;
const head = row => ({ agent: { id: row.agent, program: row.program ?? "" }, app: { id: row.app, name: NAMES.get(row.app) } });
export const askedLine = row => ({ day: row.day, ...head(row), clients: row.clients, times: row.times, last_at: iso(row.at) });
export const changeLine = (row, day, who) => ({ id: row.id, day: day(row.at), ...head(row), clients: row.clients, change: row.action, purpose: purposeOf(row.action), href: outsideOf(row), ...(!row.receiver_id ? {} : row.receiver_id === row.person ? { for_you: true } : { to: who(row.receiver_id) }),
  ...moments(row) });
const moments = row => ({ prepared_at: iso(row.prepared), yes_at: row.yes === null ? null : iso(row.yes), state: row.state, at: iso(row.at),
  ...(row.changed ? { changed: true } : {}), ...(row.taken ? { taken: true } : {}) });
export const appsIn = (asked, changes) => [...new Set([...asked.map(row => appOf(row.operation)), ...changes.map(row => appOf(row.action))])];

// What is of a person and of no client: their mail, and what is theirs in a program of outside. `own` of agent-reads.mjs gives it to that person, and nobody
// else is told that there is any. What was read, where, to whom and with which words is not kept anywhere, so it is not here either.
/** Whether an operation is of a person, as its card says. Of a version that is not in it any more, what the application says of itself. */
const personal = operation => { const app = INSTALLED.get(appOf(operation)); return Boolean(app) && (cardOf(operation) ? cardOf(operation).por_cliente === false : !app.perClient); };
const last = rows => rows.sort((a, b) => b.at - a.at);
export const personalAsked = rows => last(rows.filter(row => personal(row.operation) && row.clients === "[]").map(row => ({ ...row, app: appOf(row.operation) })));
export const personalChanges = changes => last(changes.filter(one => personal(one.action) && one.parts?.length && one.parts.every(part => part.client_id === null))
  .map(one => ({ ...one, app: appOf(one.action), ...over(one, one.parts) })));
export const personalAskedLine = row => ({ day: row.day, ...head(row), read: row.operation, purpose: purposeOf(row.operation), times: row.times, last_at: iso(row.at) });
export const lostChangeLine = (row, day) => ({ id: row.id, day: day(row.at), ...head(row), change: row.action, purpose: purposeOf(row.action), things: row.things, closed: true, ...moments(row) });
export const personalChangeLine = (row, day) => ({ id: row.id, day: day(row.at), ...head(row), change: row.action, purpose: purposeOf(row.action), ...moments(row) });
