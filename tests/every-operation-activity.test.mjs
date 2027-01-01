import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import { agencyWithAgents } from "../test-support/agency-agents.mjs";
import { companyWithApplications } from "../test-support/company-with-applications.mjs";
import { bookshop, memberThere } from "../test-support/company-with-tasks.mjs";
import { task } from "../test-support/invented-plane.mjs";
import { allow, choices, ok, refused, walk } from "../test-support/walk-operations.mjs";

const start = await companyWithApplications({ after });
const { AgentActivity } = await import("../src/agent-activity.mjs");
const line = "oiksys-activity.read@1";

test("Every operation · the company record and its three application sources", async t => {
  const f = await agencyWithAgents(t, start);
  const { db, wire, api, people, plane, visits, pieces, calendar, gallery } = f;
  const book = f.clients["Librería Papel de Río"], bakery = f.clients["Obrador Lumbre"];
  await f.give("marta", [book], "clientes.leer");
  await f.give("luis", "*", "mcp.leer", "mcp.editar");
  await f.give("luis", [book], "clientes.leer", "appointments.leer", "appointments.editar");
  const agent = await f.connect("marta", []), other = await f.connect("luis", ["appointments.make@1"]);
  assert.equal((await choices(api.marta, agent)).find(one => one.id === line).allowed, false);
  assert.ok(!(await choices(api.luis, other)).some(one => one.id === line));
  await allow(api.marta, agent, line);
  const date = new Date(Date.now() + 20 * 86400_000).toISOString().slice(0, 10);
  const visit = randomUUID(), picture = randomUUID(), campaign = randomUUID();
  visits.make({ id: visit, client: book, time: "09:00", date, reason: "Entrega de libros" }, people.luis);
  visits.cancel({ id: visit, revision: 0 }, people.luis);
  pieces.keep({ id: picture, client: book, small: { bytes: Buffer.from("s") }, picture: { bytes: Buffer.from("p"), width: 30, height: 40 } }, people.luis);
  pieces.make({ id: campaign, client: book, name: "Cartel del domingo", due: date, picture, file: "cartel.jpg" }, people.luis);
  plane.projects[bookshop].tasks = [task(86, { name: "Escaparate", state: "Hecha", completed_at: new Date().toISOString(), assignees: [memberThere] })];
  ok(await wire.ask(other, "proposals/v1/prepare", { operation: "appointments.make@1",
    input: { client: book, date, time: "17:30", reason: "Palabras privadas" } }));

  // Several walks ask the same person in quick succession.
  const original = AgentActivity.prototype.look;
  t.mock.method(AgentActivity.prototype, "look", function (given) { this.may = () => true; return original.call(this, given); });
  const ask = (who, filter = { period: "week", client: book }) => wire.ask(who, "app-reads/v1/activity", { filter });
  const hidden = async () => {
    const answer = await ask(agent, { client: bakery });
    refused(answer);
    assert.equal(answer.body.reason, "no_client");
  };
  const colleague = async () => {
    const answer = await ask(other);
    refused(answer);
    assert.equal(answer.body.error.code, "admin_required");
  };
  const source = (name, matches) => {
    const absent = answer => assert.ok(!ok(answer).lines.some(matches));
    return { ask, hidden, colleague, lost: absent,
      off: answer => { absent(answer); assert.ok(answer.body.disabled.includes(name)); },
      allowed: body => {
        assert.equal(body.client.id, book);
        assert.ok(body.lines.some(matches), name);
        assert.ok(body.lines.every(one => one.client?.id === book));
      } };
  };
  const outside = () => [calendar, gallery].map(db => db.prepare("SELECT total_changes() AS n").get().n)
    .concat(plane.asked.filter(call => call.method !== "GET").length);
  await walk(t, "activity", { db, wire, agent, api: api.marta, owner: api.marta, outside }, {
    what_was_done: { ask, hidden, colleague, allowed: async body => {
      assert.deepEqual(body.failed, []);
      const activity = ok(await ask(agent, { other_agents: true }));
      assert.ok(activity.lines.some(one => one.action === "Preparó" && one.url.includes(other.id)));
      assert.doesNotMatch(JSON.stringify(activity), /Palabras privadas/);
    } },
    "plane-tasks.activity@1": source("Tareas de Plane", row => row.title === "Escaparate" && row.assigned_to?.includes("Luis")),
    "appointments.activity@1": source("Citas", row => row.url === "/citas/?item=" + visit && row.action === "Anuló"),
    "campaigns.activity@1": source("Campañas", row => row.url === "/campanas/?item=" + campaign),
  });
});
