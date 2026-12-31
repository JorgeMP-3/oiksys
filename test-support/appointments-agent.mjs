// What somebody does with their agent in a company with Citas and no outside program. The portal, its passes, Citas and the person's session are real.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { companyWithAppointments, firstDay } from "./company-with-appointments.mjs";
import { connector } from "./connected-agents.mjs";

export const MOVE = "appointments.move@1", MAKE = "appointments.make@1", LIST = "/api/bff/v1/proposals", AGENTS = "/api/bff/v1/agents", APP = "/api/citas/v1/";
export const TODAY = "2030-01-08", NEXT = "2030-01-15", NAME = "Obrador Lumbre", OTHER = "Cocinas Brizal", REASON = "Fotos del obrador";
export const hidden = { status: 404, body: { error: { code: "not_found" } } };
/** Only «Permitir» is missing: the same names as the list of the agent. */
export const lineOff = (purpose) => ({ status: 404, body: { error: { code: "not_found" }, reason: "not_allowed", app: "Citas", purpose } });

/** What opens a company each time, where the person has allowed `operation` to their agent and nothing else. They see and change `a`, and not `b`. `slot`: what the agent says if nothing else is given. */
export async function agentOfAppointments({ after }, operation, slot) {
  const start = await companyWithAppointments({ after }, { own: { name: "Agencia Tejado" } }), { ANA, OWNER } = await import("./tools.mjs");
  const grant = (action, clients, app = "appointments") => ({ kind: "persona", user_id: ANA, action, app, clients });
  async function open(t, { now = () => new Date(2030, 0, 8, 8).getTime() } = {}) {
    const wire = connector(), company = await start({ wire, day: () => TODAY, now });
    t.after(company.close);
    const { address, db, visits } = company;
    const enter = async (who) => {
      const signIn = await fetch(address + "/__entrar?quien=" + who, { redirect: "manual" });
      const cookie = signIn.headers.getSetCookie().map(line => line.split(";")[0]).join("; ");
      const { csrf_token } = await (await fetch(address + "/auth/session", { headers: { cookie } })).json();
      return async (url, method = "GET", data, csrf = csrf_token) => {
        const response = await fetch(address + url, { method, headers: { cookie, "content-type": "application/json", "x-csrf-token": csrf }, body: JSON.stringify(data) });
        return { status: response.status, body: await response.json() };
      };
    };
    const owner = await enter("dueno"), member = await enter("empleado"), { client, put } = await firstDay(owner);
    const a = (await client(NAME)).id, b = (await client(OTHER)).id, id = randomUUID();
    await put([grant("leer", [a], "clientes"), grant("leer", [a]), grant("editar", [a]), grant("editar", "*", "mcp")]);
    visits.make({ id, client: a, date: TODAY, time: "10:00", reason: REASON }, OWNER);
    visits.make({ id: randomUUID(), client: b, date: TODAY, time: "10:00", reason: "Privada" }, OWNER);
    const agent = await wire.connect(db, ANA, { program: "Codex" });
    agent.areas.mcp = "write";
    const { proposals } = (await member(AGENTS)).body.agents[0], choice = proposals.find(one => one.id === operation);
    assert.equal(choice.allowed, false);
    const consent = (method) => member(AGENTS + "/" + agent.id + "/proposals/" + choice.stamp, method);
    const prepare = (more = {}) => wire.ask(agent, "proposals/v1/prepare", { operation, input: { ...slot, ...more } });
    assert.deepEqual(await prepare(), lineOff(choice.purpose));
    assert.equal((await consent("PUT")).status, 200);
    const lists = async (as = member) => (await as(LIST)).body.proposals;
    const yes = (one, as = member, csrf) => as(LIST, "POST", { id: one.id, decision: "approve", seen: one.seen }, csrf);
    const ready = async (more) => {
      const result = await prepare(more);
      assert.equal(result.status, 200, JSON.stringify(result.body));
      return (await lists())[0];
    };
    const turn = async enabled => {
      const path = "/api/admin/config", { version } = (await owner(path)).body;
      assert.equal((await owner(path, "PUT", { version, values: { "agent_program.appointments": enabled } })).status, 200);
    };
    const ended = async () => {
      for (const limit = Date.now() + 15_000; ; ) {
        const [one] = await lists();
        if (one.state === "ended" || one.parts[0].reason === "program_off") return one.parts[0];
        if (Date.now() > limit) assert.fail(JSON.stringify(one));
        await new Promise(resolve => setTimeout(resolve, 50));
      }
    };
    return { company, wire, agent, visits, db, id, a, b, owner, member, put, consent, prepare, lists, yes, ready, ended, turn };
  }
  return { open, grant, ANA, OWNER };
}
