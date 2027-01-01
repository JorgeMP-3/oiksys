// Agencia Tejado, invented: three clients with their project in the invented Plane, a piece with three steps in the first one, and
// two people. Mateo has connected an agent that may prepare copies, and Lucía administers.
import assert from "node:assert/strict";
import { cafe, bookshop, memberThere, ownerThere } from "./company-with-tasks.mjs";
import { connector } from "./connected-agents.mjs";
import { task, uuid } from "./invented-plane.mjs";

export const APP = "plane-tasks", COPY = "plane-tasks.copy@1", GIVE = "plane-tasks.give@1", FINISH = "plane-tasks.finish@2", HAND = "plane-tasks.handover@2", MOVE = "plane-tasks.reschedule@1", workshop = uuid(3, 3), stranger = uuid(2, 9);
export const people = [{ id: ownerThere, name: "Lucía", email: "lucia@example.test", key: "plane_api_lucia" }, { id: memberThere, name: "Mateo", email: "mateo@example.test", key: "plane_api_mateo" }, { id: stranger, name: "Iria", email: "iria@example.test", key: "plane_api_iria" }];
export const PIECE = `${bookshop}.${uuid(7, 50)}`;
const labels = (kind) => ({ "Sale en: web": uuid(kind, 2), "Sale en: escaparate": uuid(kind, 3) });

/** The projects as they are each time: a piece of Mateo with a step of his, one of Lucía and one of somebody who is only in the first project. */
export function projects() {
  const members = { [ownerThere]: 20, [memberThere]: 15 }, step = (n, name, who) => task(n, { name: `${name} · Cartel de otoño`, assignees: [who], parent: uuid(7, 50) });
  return {
    [bookshop]: { members: { ...members, [stranger]: 15 }, labels: { ...labels(41), Urgente: uuid(41, 9) }, tasks: [
      task(50, { name: "Cartel de otoño", assignees: [memberThere], labels: ["Sale en: web", "Urgente"], description_html: "<p>Tejados desde <strong>39 €</strong> el metro.</p><image-component src=\"x\"></image-component>" }),
      step(51, "Guion", memberThere), step(52, "Diseño", ownerThere), step(53, "Revisión", stranger), task(54, { name: "Otra cosa", assignees: [memberThere] })] },
    [cafe]: { members, labels: labels(42), tasks: [] }, [workshop]: { members, labels: labels(43), tasks: [] },
  };
}
/** The same ones with some tasks of Mateo: two in the first client, one that he shares there, and one in the second. */
export function work() {
  const all = projects(), mine = (n, name, more = {}) => task(n, { name, assignees: [memberThere], state: "En curso", ...more });
  all[bookshop].tasks.push(mine(70, "Medir el alero", { target_date: "2027-01-08" }), mine(71, "Pedir la chapa"), mine(72, "Fotos de la obra", { assignees: [memberThere, ownerThere] }), task(73, { name: "De Lucía", assignees: [ownerThere] }));
  all[cafe].tasks.push(mine(80, "Llamar al perito"), mine(81, "Ya está", { state: "Hecha" }));
  return all;
}
/** The identifier of a task, as a read gives it. */
export const at = (project, n) => `${project}.${uuid(7, n)}`;
export const grant = (user_id, clients, action = "leer", app = APP) => ({ kind: "persona", user_id, app, action, clients });

/** More colleagues of the agency, `[name, ...]`: each one with their identifier here (`id`) and what Plane has of them (`plane`). */
export const colleagues = (...names) => names.map((name, n) => ({ id: uuid(4, n + 1), name, plane: { id: uuid(2, 20 + n), name, email: `colega${n}@example.test`, key: `plane_api_colega${n}` } }));

/** Opens the agency. `start` is of companyWithTasks(). It gives the two people, the agent, the identifiers of the clients and what a test needs to look. */
export async function agency(t, start, options = {}) {
  const wire = connector(), company = await start({ wire, projects: projects(), people, ...options });
  if (options.closes !== false) t.after(company.close);
  const as = async (who) => {
    const enter = await fetch(`${company.address}/__entrar?quien=${who}`, { redirect: "manual" }), cookie = enter.headers.getSetCookie().map((one) => one.split(";")[0]).join("; ");
    const session = await (await fetch(company.address + "/auth/session", { headers: { cookie } })).json();
    return { cookie, api: async (url, method = "GET", body, headers = {}) => {
      const answer = await fetch(company.address + url, { method, redirect: "manual", headers: { cookie, "content-type": "application/json", "x-csrf-token": session.csrf_token, ...headers }, ...(body ? { body: JSON.stringify(body) } : {}) }), text = await answer.text();
      return { status: answer.status, body: answer.headers.get("content-type")?.includes("json") ? JSON.parse(text) : text };
    } };
  };
  const yes = ({ status, body }) => { assert.ok([200, 201].includes(status), JSON.stringify([status, body])); return body; };
  const [owner, member] = [await as("dueno"), await as("empleado")], users = yes(await owner.api("/api/admin/people")).users;
  [owner.id, member.id] = ["Lucía Roble", "Mateo Lino"].map((name) => users.find((one) => one.display_name === name).id);
  const set = async (changes) => { const { version } = yes(await owner.api("/api/admin/permisos")); yes(await owner.api("/api/admin/permisos", "PUT", { version, changes })); };
  const client = async (name, plane_project_id) => yes(await owner.api("/api/admin/client-registry", "POST", { name, plane_project_id })).id;
  const [a, b, c] = [await client("Tejados Alameda", bookshop), await client("Cubiertas Benimar", cafe), await client("Canalones Cierzo", workshop)];
  await set([owner, member].flatMap(({ id }) => [grant(id, "*"), grant(id, "*", "leer", "clientes"), grant(id, "*", "crear"), grant(id, "*", "pasar"), grant(id, "*", "terminar"), grant(id, "*", "editar", "mcp")]));
  /** Connects the Plane of somebody and an agent of theirs, and allows the list and every change. */
  const connect = async (who, person) => {
    yes(await owner.api(`/api/tareas/_key/people/${who.id}`, "PUT", { account: person.email }));
    yes(await who.api("/api/tareas/_key/me", "PUT", { key: person.key }));
    const agent = await wire.connect(company.db, who.id);
    agent.areas.mcp = "write";
    const { reads, proposals } = yes(await who.api("/api/bff/v1/agents")).agents.find(({ id }) => id === agent.id), copy = proposals.find(({ id }) => id === COPY);
    for (const [kind, one] of [["reads", reads.find(({ id }) => id === "plane-tasks.mine@1")], ...proposals.map((one) => ["proposals", one])]) yes(await who.api(`/api/bff/v1/agents/${agent.id}/${kind}/${one.stamp}`, "PUT"));
    return Object.assign(agent, { consent: `/api/bff/v1/agents/${agent.id}/proposals/${copy.stamp}` });
  };
  /** Somebody of `colleagues()` comes into the team. `project`: also with their account connected, and in that project of Plane. */
  const join = async ({ id, name, plane }, grants, project = null) => {
    await company.db.run("INSERT INTO oiksys_users (id,status,created) VALUES ($1,'active',0)", [id]);
    await company.db.run("INSERT INTO identities (user_id,name,is_guest) VALUES ($1,$2,false)", [id, name]);
    await company.db.run("INSERT INTO local_membership (user_id,member_type) VALUES ($1,'team') ON CONFLICT DO NOTHING", [id]);
    await company.db.run("INSERT INTO role_assignments VALUES ($1,'member',$2,0)", [id, owner.id]);
    await set(grants(id));
    if (!project) return;
    yes(await owner.api(`/api/tareas/_key/people/${id}`, "PUT", { account: plane.email }));
    company.keep.connect({ person: id, account: plane.id, key: plane.key });
    company.plane.projects[project].members[plane.id] = 15;
  };
  const agent = await connect(member, people[1]);
  const lists = async (who = member) => yes(await who.api("/api/bff/v1/proposals")).proposals;
  const decide = (who, one, decision) => who.api("/api/bff/v1/proposals", "POST", { id: one.id, decision, ...(decision === "approve" ? { seen: one.seen } : {}) });
  /** What there is in Plane that OikSys created, by project. */
  const made = (project) => company.plane.projects[project].tasks.filter(({ external }) => external?.startsWith("oiksys "));
  /** Waits until the first list says so, or fails with what it says. */
  const until = async (says, who = member, most = 45_000) => {
    for (const end = Date.now() + most; ;) { const [one] = await lists(who); if (says(one)) return one; if (Date.now() > end) assert.fail("It never got there: " + JSON.stringify(one)); await new Promise((go) => setTimeout(go, 60)); }
  };
  return { company, wire, owner, member, a, b, c, agent, set, connect, join, lists, decide, made, until, as };
}
