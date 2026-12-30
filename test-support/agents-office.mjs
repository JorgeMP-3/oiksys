// An invented company where the agent of Mateo asks Citas and Tareas for things and proposes to finish tasks: for the tests of what each agent has
// done (docs/contracts/oiksys-agent-reads-v1.md). `start` comes from companyWithTasks(…, { beside: "appointments" }).
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { bookshop, firstTasks, memberThere, ownerThere, someTasks } from "./company-with-tasks.mjs";
import { connector } from "./connected-agents.mjs";
import { task } from "./invented-plane.mjs";

export const APP = "plane-tasks", VISITS = "appointments", FINISH = "plane-tasks.finish@2", HANDOVER = "plane-tasks.handover@2", COPY = "plane-tasks.copy@1", MINE = "plane-tasks.mine@1", NEXT = "appointments.next@1";
// One task at a time, as they were until 30 December 2026: only their log is left.
export const ENDED = "plane-tasks.finish@1", HANDED = "plane-tasks.handover@1";
export const OWN = "/api/bff/v1/agent-reads", ALL = "/api/admin/agent-reads", BOOKS = "Librería Papel de Río", CAFE = "Café de la Plazuela";
const people = [{ id: ownerThere, name: "Lucía", email: "lucia@example.test", key: "plane_api_lucia" }, { id: memberThere, name: "Mateo", email: "mateo@example.test", key: "plane_api_marked" }];
export const grant = (user_id, clients, action = "leer", app = APP) => ({ kind: "persona", user_id, app, action, clients });

/** Lucía administers, and Mateo has an agent that may read both applications and prepare the end of a task. Both see the two clients. */
export async function agentsOffice(t, start) {
  const wire = connector(), projects = someTasks();
  projects[bookshop].tasks.push(task(31, { name: "Reponer los moldes", assignees: [memberThere] }));
  const company = await start({ wire, projects, people }), { db, plane, readApp } = company;
  t.after(company.close);
  const as = async who => {
    const enter = await fetch(`${company.address}/__entrar?quien=${who}`, { redirect: "manual" }), cookie = enter.headers.getSetCookie().map(one => one.split(";")[0]).join("; ");
    const session = await (await fetch(company.address + "/auth/session", { headers: { cookie } })).json();
    return async (url, method = "GET", body) => {
      const answer = await fetch(company.address + url, { method, headers: { cookie, "content-type": "application/json", "x-csrf-token": session.csrf_token }, ...(body ? { body: JSON.stringify(body) } : {}) });
      const text = await answer.text();
      return { status: answer.status, body: text ? JSON.parse(text) : null };
    };
  };
  const owner = await as("dueno"), member = await as("empleado"), users = (await owner("/api/admin/people")).body.users;
  const [adminId, memberId] = ["Lucía Roble", "Mateo Lino"].map(name => users.find(one => one.display_name === name).id);
  const ok = async sent => { const got = await sent; assert.equal(got.status, 200, JSON.stringify(got.body)); return got.body; };
  const set = async changes => { const { version } = await ok(owner("/api/admin/permisos")); await ok(owner("/api/admin/permisos", "PUT", { version, changes })); };
  const [books, cafe] = await firstTasks(owner, () => [grant(adminId, "*"), grant(memberId, "*")]);
  await set([grant(adminId, "*", "leer", VISITS), grant(memberId, "*", "leer", VISITS), grant(memberId, "*", "terminar"), grant(memberId, "*", "editar", "mcp")]);
  await owner(`/api/tareas/_key/people/${memberId}`, "PUT", { account: people[1].email });
  await ok(member("/api/tareas/_key/me", "PUT", { key: people[1].key }));
  const mine = await wire.connect(db, memberId, { program: "Claude Code" });
  mine.areas.mcp = "write";
  const { reads, proposals } = (await ok(member("/api/bff/v1/agents"))).agents.find(one => one.id === mine.id);
  const at = (kind, one) => `/api/bff/v1/agents/${mine.id}/${kind}/${one.stamp}`, finish = proposals.find(one => one.id === FINISH);
  for (const one of reads) await ok(member(at("reads", one), "PUT"));
  await ok(member(at("proposals", finish), "PUT"));
  /** A line of the log of before, as the portal wrote it. */
  const logged = async (id, event, moment, own = {}) => {
    const row = { person: memberId, connection: mine.id, program: "Claude Code", action: ENDED, client: books, item: bookshop + "." + task(3).id, receiver: null, ...own };
    await db.run(`INSERT INTO oiksys_task_proposal_log (proposal_id, person_id, connection_id, program, action, client_id, item, revision, event, at, receiver_id) VALUES ($1,$2,$3,$4,$5,$6,$7,'r',$8,$9,$10)`,
      [id, row.person, row.connection, row.program, row.action, row.client, row.item, event, Math.trunc(moment), row.receiver]);
  };
  /** A list with one yes, as the portal leaves it: `parts`, what became of each thing of each client. */
  const list = async (id, moments, parts, own = {}) => {
    const row = { person: memberId, connection: mine.id, program: "Claude Code", result: "ended", ...own };
    await db.run(`INSERT INTO oiksys_proposals (id, person_id, connection_id, generation, program, grant_id, operation, digest, named, made, result) VALUES ($1,$2,$3,$1,$4,1,$5,$6,'[]',$7,$8)`,
      [id, row.person, row.connection, row.program, COPY, id.replaceAll("-", "").repeat(2), moments[0][1], row.result]);
    for (const [event, at] of moments) await db.run(`INSERT INTO oiksys_proposal_log (proposal_id, person_id, connection_id, program, operation, things, event, at) VALUES ($1,$2,$3,$4,$5,0,$6,$7)`, [id, row.person, row.connection, row.program, COPY, event, at]);
    for (const [n, [client, state, outcome]] of parts.entries()) await db.run(`INSERT INTO oiksys_proposal_parts (id, proposal_id, n, client_id, needs, things, state, outcome) VALUES ($1,$2,$3,$4,'[]',$5,$6,$7)`,
      [randomUUID(), id, n, client, outcome.length, state, JSON.stringify(outcome)]);
  };
  const read = (moment, clients, own = {}) => { const row = { person: memberId, connection: mine.id, program: "Claude Code", operation: MINE, ...own };
    return db.run("INSERT INTO oiksys_app_reads (person_id, connection_id, program, operation, clients, at) VALUES ($1,$2,$3,$4,$5,$6)", [row.person, row.connection, row.program, row.operation, JSON.stringify(clients), moment]); };
  const tasks = async () => (await ok(readApp(mine))).items, lists = async () => (await ok(member("/api/bff/v1/proposals"))).proposals;
  /** Prepares the end of a task and gives the list that waits. */
  const prepare = async one => { await ok(company.prepare(mine, { tasks: [{ item: one.id }] }, FINISH)); return (await lists()).findLast(({ state }) => state === "prepared"); };
  /** What its person decides and, after a yes, the list when it is over. */
  const decide = async ({ id, seen }, decision = "approve") => {
    await ok(member("/api/bff/v1/proposals", "POST", { id, decision, ...(decision === "approve" ? { seen } : {}) }));
    for (const most = Date.now() + 20_000; decision === "approve";) {
      const one = (await lists()).find(each => each.id === id);
      if (one.state === "ended") return one;
      if (Date.now() > most) assert.fail("It never ended: " + JSON.stringify(one));
      await new Promise(go => setTimeout(go, 50));
    }
  };
  const own = (search = "") => ok(member(OWN + search)), all = (search = "") => ok(owner(ALL + search));
  return { company, address: company.address, db, plane, wire, owner, member, adminId, memberId, books, cafe, mine, set, ok, at, finish, logged, list, read, tasks, prepare, own, all, readApp,
    decide, client: async name => (await owner("/api/admin/client-registry", "POST", { name })).body.id };
}
