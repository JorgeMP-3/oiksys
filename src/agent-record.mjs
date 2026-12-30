// What the agents of the people asked the applications for, and the changes that they proposed (oiksys.agent-reads.v1): of which client,
// when, who said yes and what became of it. It is folded from logs that can only be added to, and nothing is written here.
// No word of an appointment, a task or a change is in them. `AgentReads` (agent-reads.mjs) opens the transaction and says who looks.
import { iso } from "./context.mjs";
import { APPS, INSTALLED } from "./modules.mjs";
import { PREPARED } from "./task-proposals.mjs";

const DAY = 86_400_000, MINUTE = 60_000;
const NAMES = new Map(APPS.map(app => [app.id, app.label]));
// The manifest makes the identifier of an operation begin with its application: also of a version that is no longer installed.
const appOf = operation => operation.split(".")[0];

/** The active clients that `looking` may read now in each of these applications, by identifier: `sees(app)`. One that is not installed has none. */
export async function sight(tx, permissions, looking, apps) {
  const names = new Map((await tx.query("SELECT id, name FROM oiksys_clients WHERE state = 'active'")).map(row => [row.id, row.name]));
  const [listed, ...each] = await permissions.reaches(looking, [["clientes", "leer"], ...apps.map(app => [app, "leer"])], tx);
  const open = new Map(apps.map((app, i) => [app, new Map([...names].filter(([id]) => NAMES.has(app) && listed.has(id) && each[i].has(id)))]));
  return app => open.get(app) ?? new Map();
}

/** What was asked of each application: a row for each day, agent and the same clients asked for, also when there was nothing of them. The read that the
 * portal makes to prepare a change is not here: the agent never gets it. */
export const askedRows = (tx, { since, person, timeZone }) => tx.query(`SELECT to_char(to_timestamp(at / 1000.0) AT TIME ZONE $3, 'YYYY-MM-DD') AS day, person_id AS person, connection_id AS agent,
    (array_agg(program ORDER BY at DESC) FILTER (WHERE program IS NOT NULL))[1] AS program, operation, clients, count(*)::int AS times, max(at) AS at
  FROM oiksys_app_reads WHERE at >= $1 AND ($2::text IS NULL OR person_id = $2) AND operation <> ALL($4) GROUP BY 1, 2, 3, operation, clients`, [since, person, timeZone, PREPARED]);

/** The log of every change of one task of which something happened in these days, whole: the yes may be of the day before. */
export const changeRows = (tx, { since, person }) => tx.query(`SELECT proposal_id, person_id AS person, connection_id AS agent, program, action, client_id, item, receiver_id, event, at
  FROM oiksys_task_proposal_log WHERE proposal_id IN (SELECT proposal_id FROM oiksys_task_proposal_log WHERE at >= $1 AND ($2::text IS NULL OR person_id = $2)) ORDER BY id`, [since, person]);

const STATES = { prepared: "waiting", paused: "waiting", approved: "doing", discarded: "discarded", expired: "expired", done: "done", refused: "refused", unknown: "unknown" };
/** Each change with its last yes and what is known of it now. What the portal has not written down yet, because it was off, is said as it will be. */
export function folded(rows, now) {
  const all = new Map();
  for (const { proposal_id: id, event, at, ...row } of rows) {
    const one = all.get(id) ?? { id, ...row, prepared: at, yes: null };
    // An event that this version does not know is not a change that was done, nor one that was not.
    all.set(id, Object.assign(one, { state: STATES[event] ?? "unknown", at, ...(event === "approved" ? { yes: at } : {}) }));
  }
  for (const one of all.values()) {
    const ends = one.prepared + DAY;
    if (one.state === "waiting" && now >= ends) Object.assign(one, { state: "expired", at: ends });
    // Before its day was over it stopped being valid: the permission to prepare it was taken away, or another one took its place.
    else if (one.state === "expired" && one.at < ends) one.state = "withdrawn";
    else if (one.state === "doing" && now - one.at > MINUTE) one.state = "unknown";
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
export function changeLines(changes, sees, client = null) {
  return changes.flatMap(one => {
    const app = appOf(one.action), name = sees(app).get(one.client_id);
    return name === undefined || client !== null && one.client_id !== client ? [] : [{ ...one, app, clients: [{ id: one.client_id, name }] }];
  }).sort((a, b) => b.at - a.at);
}

/** Where the task is, in the program outside. Its name is not kept, so this is how somebody knows which one it was. */
function taskAt({ app, item }) {
  const [project, id] = item.split("."), { outside } = INSTALLED.get(app) ?? {};
  return outside ? `${outside}/projects/${project}/issues/${id}` : null;
}
const head = row => ({ agent: { id: row.agent, program: row.program ?? "" }, app: { id: row.app, name: NAMES.get(row.app) }, clients: row.clients });
export const askedLine = row => ({ day: row.day, ...head(row), times: row.times, last_at: iso(row.at) });
export const changeLine = (row, day, who) => ({ id: row.id, day: day(row.at), ...head(row), change: row.action, href: taskAt(row), ...(row.receiver_id ? { to: who(row.receiver_id) } : {}),
  prepared_at: iso(row.prepared), yes_at: row.yes === null ? null : iso(row.yes), state: row.state, at: iso(row.at) });
export const appsIn = (asked, changes) => [...new Set([...asked.map(row => appOf(row.operation)), ...changes.map(row => appOf(row.action))])];
