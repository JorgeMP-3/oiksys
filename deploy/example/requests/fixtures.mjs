// The installation supplies the roster, areas, leads and sample work. Only
// the portal's permission and membership stores decide access after seeding.
import { OWNER, GUEST } from "../../../test-support/herramientas.mjs";
import { Membership, seedMembership } from "../../../src/membership.mjs";
import { ClientRegistry } from "../../../src/clientes.mjs";

export function roster({ people, areas, ownerName, guestName }) {
  function actor(key, agent = false) {
    const { id: person_id, name, area } = people[key], team = areas[area];
    if (agent && team.lead !== key) throw new Error("Missing agent assignment");
    return { id: agent ? team.agent_id : person_id, name: agent ? team.agent : name, area, agent, person_id };
  }
  const lead = (area, agent = false) => actor(areas[area].lead, agent);
  const names = { [OWNER]: ownerName, [GUEST]: guestName };
  const ids = {};
  for (const [key, { id, name }] of Object.entries(people)) {
    ids[key] = id;
    names[id] = name;
  }
  return { actor, lead, names, ids };
}

export async function seed({ db, roleStore, permisosStore: store }, { people, areas, clients }) {
  const registry = new ClientRegistry(db);
  const known = (await registry.list()).clients;
  for (const client of Object.values(clients)) {
    if (client.id) await registry.create(OWNER, { name: client.name }, () => true, () => client.id);
    else {
      const match = known.filter(c => c.name === client.name);
      if (match.length !== 1) throw new Error("Missing or ambiguous example client");
      client.id = match[0].id;
    }
  }

  const owner = { id: OWNER, ...await roleStore.effective({ id: OWNER, is_guest: false }) };
  const changes = [];
  const legacy = await roleStore.membership.current() !== "1";
  for (const [key, { id: user_id, area, name, client }] of Object.entries(people)) {
    const team = areas[area], scope = [clients[client].id];
    if (legacy) await roleStore.seen({ id: user_id, display_name: name, is_guest: false });
    const assignment = await roleStore.confirm(owner, user_id, team.role);
    if (assignment.status !== 200) throw new Error("Cannot seed request roles");
    if (user_id !== OWNER) changes.push({ kind: "persona", user_id, app: "clientes", action: "leer", clients: scope });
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
  const result = await store.update(owner, { version: await store.version(), changes }, () => owner);
  if (result.status !== 200) throw new Error("Cannot seed request permissions");
}

export function samples({ change, work = [], guides = [], clients }, { actor, lead }, now) {
  const time = ms => new Date(ms).toISOString();
  const client_id = clients[change.client].id;
  const rows = work.map(([kind, subject, text, reply, source], i) => {
    const state = ["open", "waiting", "answered", "closed"][Math.floor(i / 3)];
    const [from, to] = i % 2 ? [change.to, change.from] : [change.from, change.to];
    const start = now - (i + 1) * 3600000;
    const draft = reply ? { text: reply, source, author: lead(to, true), created_at: time(start + 300000) } : null;
    const answer = i >= 6 ? { text: reply, source, author: lead(to), created_at: time(start + 900000) } : null;
    return { id: `sample-${i + 1}`, client_id, to, kind, subject, text,
      due: time(now + (i % 4) * 86400000).slice(0, 10), state, requester: lead(from, i % 3 !== 0),
      created_at: time(start), draft, answer, closed_by: i >= 9 ? lead(from) : null,
      closed_at: i >= 9 ? time(start + 1800000) : null, sample: true };
  });
  const start = now - 7 * 86400000, requester = actor(change.previousRequester);
  rows.push({ id: change.id, client_id, to: change.to, kind: "question", subject: change.subject,
    text: change.question, due: null, state: "closed", requester, created_at: time(start), draft: null,
    answer: { text: change.previous, source: change.previousSource, author: lead(change.to), created_at: time(start + 900000),
      sheet: { client_id, source: change.previousSource, text: change.previous, created_at: time(start) } },
    closed_by: requester, closed_at: time(start + 1800000), sample: true });
  return { rows, guides: [{ client_id, to: change.to, source: change.source, text: change.current, created_at: time(now) },
    ...guides.map(({ client, ...g }) => ({ client_id: clients[client].id, ...g }))] };
}
