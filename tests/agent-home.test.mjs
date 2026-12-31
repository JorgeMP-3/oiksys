// The agent of a person reads what that person finds in Inicio (oiksys.agent-home.v1), in the invented agency with Tareas, Citas and Campañas: the portal, the
// passes, the applications, the way out and the sessions are real. The words and the order, one by one, are in home-words.test.mjs; the page in a browser, in agent-home-page.test.mjs.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { companyWithApplications, firstWeek } from "../test-support/company-with-applications.mjs";
import { connector } from "../test-support/connected-agents.mjs";

const start = await companyWithApplications({ after });
const { ANA: LUIS, OWNER: MARTA } = await import("../test-support/tools.mjs");
const LOOK = "app-reads/v1/home", LINE = "Leer lo que me espera en Inicio y qué ha pasado con lo que me preparó", TASKS = "Ver mis tareas abiertas con cliente, estado y fecha", NEXT = "Ver la fecha y hora de la próxima cita de un cliente";
const DAY = "2026-12-31", NOW = Date.parse("2026-12-31T09:20:00+01:00");

test("probe", async t => {
  const wire = connector(), clock = { now: NOW }, company = await start({ wire });
  t.after(company.close);
  await firstWeek(company);
  const enter = async who => {
    const cookie = (await fetch(company.address + "/__entrar?quien=" + who, { redirect: "manual" })).headers.getSetCookie().map(line => line.split(";")[0]).join("; ");
    const { csrf_token } = await (await fetch(company.address + "/auth/session", { headers: { cookie } })).json();
    const call = async (url, method = "GET", body) => { const answer = await fetch(company.address + url, { method, headers: { cookie, "content-type": "application/json", "x-csrf-token": csrf_token }, body: JSON.stringify(body) }); return { status: answer.status, body: await answer.json() }; };
    return call;
  };
  const marta = await enter("dueno"), agent = await wire.connect(company.db, MARTA);
  const lines = (await marta("/api/bff/v1/agents")).body.agents[0].reads;
  console.log(lines.map(({ purpose, allowed }) => [purpose, allowed]));
  for (const { purpose, stamp } of lines) if ([LINE, TASKS, NEXT].includes(purpose)) console.log((await marta(`/api/bff/v1/agents/${agent.id}/reads/${stamp}`, "PUT")).status);
  const began = performance.now(), said = await wire.ask(agent, LOOK);
  console.log(said.status, Math.round(performance.now() - began), JSON.stringify(said.body, null, 1));
});
