// The menu of the agent is opened over any page. Personal reads must not name an invented client and the
// last decision on an old proposal must not pass for new work by the agent.
import assert from "node:assert/strict";
import { test } from "node:test";
import { latestOf } from "../public/_frame/v1/agent-menu.js";
import { readsOf } from "../public/_frame/v1/agent-reads.js";

test("the agent menu takes up to three from all kinds of activity, at the time of the agent's work", () => {
  const agent = { id: "a", program: "Assistant" }, day = "2026-12-30", client = { id: "c", name: "Óptica Sol" };
  const at = hour => day + "T0" + hour + ":00:00Z", app = { id: "appointments", name: "Citas" };
  const change = { id: "p", day, agent, app, clients: [{ ...client, things: 1, made: 0, unknown: 0 }], change: "appointments.move@1", state: "discarded", prepared_at: at(1), yes_at: null, at: at(6) };
  const body = {
    schema_version: "oiksys.agent-reads.v1", lines: [{ agent, client, day, known: 1, questions: 0, last_at: at(2) }], total: 1,
    asked: { lines: [{ agent, app, day, clients: [client], last_at: at(3), times: 1 }], total: 1 },
    changes: { lines: [change, { ...change, id: "q", prepared_at: at(4), at: at(4), state: "waiting" }], total: 2 },
    personal: { asked: { lines: [{ agent, app: { id: "mail", name: "Correo" }, day, read: "mail.written-by@1", last_at: at(5), times: 1 }], total: 1 } },
  };
  assert.deepEqual(latestOf(readsOf({ status: 200, body })), [
    { at: at(5), text: "Ha pedido información a Correo." },
    { at: at(4), text: "Ha propuesto mover una cita." },
    { at: at(3), text: "Ha preguntado en Citas por Óptica Sol." },
  ]);
  assert.deepEqual(latestOf(readsOf({ status: 403 })), []);
});
