// The invented agency in its first week, with the agents of its people: what each one is answered when they ask for the Inicio of their person
// (oiksys.agent-home.v1). For agent-home.test.mjs, and for agent-home-page.test.mjs, that compares it with what the page shows.
import assert from "node:assert/strict";
import { firstWeek } from "./company-with-applications.mjs";
import { connector } from "./connected-agents.mjs";

export const LINES = { home: "Leer lo que me espera en Inicio y qué ha pasado con lo que me preparó", tasks: "Ver mis tareas abiertas con cliente, estado y fecha", next: "Ver el día, la hora y el cliente de cada cita que veo en Citas" };
export const MOVE = "appointments.move@1";
const ok = ({ status, body }) => { assert.ok(status < 300, status + JSON.stringify(body)); return body; };

/** `start`: what companyWithApplications() gives. The clock is the real one: the applications look at how old a pass is with theirs. */
export async function agencyWithAgents(t, start, options = {}) {
  const { ANA, OWNER } = await import("./tools.mjs"), { AgentHome } = await import("../src/agent-home.mjs");
  // The one that this portal has made, for its limits. With the machine full, what comes would depend on what came in time: only the test about that has the ones it has.
  let home = null;
  const { look: own } = AgentHome.prototype;
  AgentHome.prototype.look = function look(given) { home ??= Object.assign(this, { limit: 60_000, answers: 60_000 }); return own.call(this, given); };
  const wire = connector(), company = await start({ wire, ...options });
  t.after(async () => { AgentHome.prototype.look = own; await company.close(); });
  await firstWeek(company);
  const { address, db } = company;
  const enter = async who => {
    const cookie = (await fetch(address + "/__entrar?quien=" + who, { redirect: "manual" })).headers.getSetCookie().map(line => line.split(";")[0]).join("; ");
    const { csrf_token } = await (await fetch(address + "/auth/session", { headers: { cookie } })).json();
    return async (url, method = "GET", body) => {
      const answer = await fetch(address + url, { method, headers: { cookie, "content-type": "application/json", "x-csrf-token": csrf_token }, body: JSON.stringify(body) });
      return { status: answer.status, body: await answer.json() };
    };
  };
  const known = new Map((await db.query("SELECT user_id, name FROM identities")).map(one => [one.name, one.user_id]));
  const people = { marta: OWNER, luis: ANA, nora: known.get("Nora Vidal"), bea: known.get("Bea Soto") }, api = { marta: await enter("dueno"), luis: await enter("empleado"), nora: await enter("nora"), bea: await enter("bea") }, owner = api.marta;
  const clients = Object.fromEntries((await db.query("SELECT id, name FROM oiksys_clients WHERE state='active'")).map(({ id, name }) => [name, id]));
  /** The owner gives a person those permissions, each one as `app.action`, over those clients. */
  const give = async (who, over, ...actions) => {
    const { version } = ok(await owner("/api/admin/permisos"));
    ok(await owner("/api/admin/permisos", "PUT", { version, changes: actions.map(one => one.split(".")).map(([app, action]) => ({ kind: "persona", user_id: people[who], app, action, clients: over })) }));
  };
  await give("marta", "*", "mcp.leer", "mcp.editar");
  const lines = async (who, agent) => ok(await api[who]("/api/bff/v1/agents")).agents.find(({ id }) => id === agent.id);
  const consent = async (agent, purpose, method = "PUT") => {
    const one = await lines(agent.who, agent), change = one.proposals?.find(({ id }) => id === purpose);
    ok(await api[agent.who](`/api/bff/v1/agents/${agent.id}/${change ? "proposals" : "reads"}/${(change ?? one.reads.find(line => line.purpose === purpose)).stamp}`, method));
  };
  /** An agent of that person, with what they allow it. */
  const connect = async (who, allow = Object.values(LINES), own = {}) => {
    const agent = Object.assign(await wire.connect(db, people[who], own), { who });
    agent.areas.mcp = "write";
    for (const purpose of allow) await consent(agent, purpose);
    return agent;
  };
  /** Its Inicio, as many times as a test asks: only the one about it looks at how many are too many. */
  const look = async (agent, more) => { if (home) home.may = () => true; return wire.ask(agent, "app-reads/v1/home", more); };
  const turn = async (key, value) => { const { version } = ok(await owner("/api/admin/config")); ok(await owner("/api/admin/config", "PUT", { version, values: { [key]: value } })); };
  return { ...company, wire, api, people, clients, give, lines, consent, connect, look, turn, ok, limits: own => Object.assign(home, own) };
}
