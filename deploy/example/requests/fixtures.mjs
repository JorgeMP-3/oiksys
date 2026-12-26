// The installation supplies the roster, areas, leads and sample work. Only
// the portal's permission and membership stores decide access after seeding.
import { OWNER, GUEST } from "../../../test-support/herramientas.mjs";
import { Membership, seedMembership } from "../../../src/membership.mjs";
import { ClientRegistry } from "../../../src/clientes.mjs";
import { CLIENT_MODULES } from "../../../src/modules.mjs";
import { atWork, workday } from "../../calendar.mjs";

export function roster({ people, areas, ownerName, guestName }) {
  function actor(key, agent = false) {
    const { id: person_id, name, area } = people[key], team = areas[area];
    if (agent && team.lead !== key) throw new Error("Missing agent assignment");
    return { id: agent ? team.agent_id : person_id, name: agent ? team.agent : name, area, agent, person_id };
  }
  const lead = (area, agent = false) => actor(areas[area].lead, agent);
  const names = { ...(ownerName && { [OWNER]: ownerName }), ...(guestName && { [GUEST]: guestName }) };
  const ids = {};
  for (const [key, { id, name }] of Object.entries(people)) {
    ids[key] = id;
    names[id] = name;
  }
  return { actor, lead, names, ids };
}

// The clients are the ones the example portal already has: Peticiones never creates one.
export async function seed({ db, roleStore, permisosStore: store }, { people, areas, clients }) {
  const known = (await new ClientRegistry(db).list()).clients;
  for (const client of Object.values(clients)) {
    const match = known.filter(c => c.name === client.name);
    if (match.length !== 1) throw new Error("Missing or ambiguous example client");
    client.id = match[0].id;
  }

  const owner = { id: OWNER, ...await roleStore.effective({ id: OWNER, is_guest: false }) };
  const changes = [];
  const legacy = await roleStore.membership.current() !== "1";
  for (const [key, { id: user_id, area, name, clients: own, only }] of Object.entries(people)) {
    const team = areas[area], scope = own.map(client => clients[client].id);
    if (legacy) await roleStore.seen({ id: user_id, display_name: name, is_guest: false });
    const assignment = await roleStore.confirm(owner, user_id, team.role);
    if (assignment.status !== 200) throw new Error("Cannot seed request roles");
    // Somebody with a single client has it in the whole portal: their role would name the others.
    const directory = ["clientes", ...(only ? CLIENT_MODULES.filter(app => app !== "requests") : [])];
    if (user_id !== OWNER) for (const app of directory) changes.push({ kind: "persona", user_id, app, action: "leer", clients: scope });
    const actions = ["leer", "ask", "close"];
    if (key === team.lead) actions.push("answer", "approve");
    for (const action of actions) changes.push({ kind: "persona", user_id, app: "requests", action, clients: scope });
    if (key === team.lead && team.agent_id) {
      await store.setAgent(team.agent_id, team.agent, "active");
      changes.push({ kind: "agente", agent_id: team.agent_id, app: "requests", action: "leer", clients: scope });
      for (const action of ["leer", "editar"]) changes.push({ kind: "persona", user_id, app: "mcp", action, clients: "*" });
    }
  }
  if (legacy) {
    await seedMembership(db);
    await new Membership(db, "1").prepare();
  }
  const grant = async () => {
    const result = await store.update(owner, { version: await store.version(), changes }, () => owner);
    if (result.status !== 200) throw new Error("Cannot seed request permissions");
  };
  await grant();
  return grant;
}

const DAY = 86400000, HOUR = 3600000, date = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Madrid" });
/** That long ago, or on the day of work before it: the hour is put in its place by atWork (../../calendar.mjs) with each thing done. */
function worked(now, ago) {
  const [day, today] = [date.format(atWork(now - ago)), date.format(now)], back = (Date.parse(today) - Date.parse(day)) / DAY;
  return now - ago - (Date.parse(day) - Date.parse(workday(today, -back)));
}

/** The threads of the first day: the case of the company, and a few more so that the place looks like a week of work. What an
 * agent signs in them was written here, and it says so: no agent, real or acted, has done it. */
export function samples({ change, work = [], guides = [], clients }, team, now) {
  const signs = who => who.agent ? { ...who, sample: true } : who, actor = (...who) => signs(team.actor(...who)), lead = (...who) => signs(team.lead(...who));
  const time = ms => new Date(atWork(ms)).toISOString();
  const { id: client_id } = clients[change.client];
  const rows = work.map((one, i) => {
    const start = worked(now, one.hours * HOUR), at = minutes => time(start + minutes * 60000);
    const { state, kind, subject, text } = one, requester = actor(one.from, one.agent);
    const said = ({ text, source }, author, minutes) => ({ text, source, author, created_at: at(minutes) });
    const rounds = (one.rounds ?? []).map((round, n) => ({ answer: said(round, lead(one.to), 40 + n * 90),
      draft: said(round, lead(one.to, true), 5 + n * 90), feedback: { text: round.feedback, author: actor(one.from), created_at: at(80 + n * 90) } }));
    const answer = one.answer ? said(one.answer, lead(one.to), 45) : rounds.at(-1)?.answer ?? null;
    const closed = state === "closed";
    return { id: `sample-${i + 1}`, client_id: clients[one.client].id, to: one.to, kind, subject, text, due: null, state, requester,
      created_at: time(start), draft: one.draft ? said(one.draft, lead(one.to, true), 4) : one.answer ? said(one.answer, lead(one.to, true), 4) : null,
      answer, rounds, closed_by: closed ? requester : null, closed_at: closed ? at(70) : null, sample: true };
  });
  const start = worked(now, 7 * DAY), requester = actor(change.previousRequester);
  rows.push({ id: change.id, client_id, to: change.to, kind: "question", subject: change.subject,
    text: change.question, due: null, state: "closed", requester, created_at: time(start), draft: null,
    answer: { text: change.previous, source: change.previousSource, author: lead(change.to), created_at: time(start + 900000),
      sheet: { client_id, source: change.previousSource, text: change.previous, created_at: time(start) } },
    closed_by: requester, closed_at: time(start + 1800000), sample: true });
  return { rows, guides: [{ client_id, to: change.to, source: change.source, text: change.current, created_at: new Date(now).toISOString() },
    ...guides.map(({ client, ...g }) => ({ client_id: clients[client].id, ...g }))] };
}
