// The only decisions in Mi perfil are for its person and the programs the server lets the agent use.
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { highlights, waitingForMe } from "../public/_frame/v1/profile-activity.js";
import { missing, programsOf } from "../public/_frame/v1/agents-model.js";
import T from "../public/_frame/v1/es-profile.js";
import { placeOf } from "../public/_frame/v1/home-model.js";

const at = "2026-12-30T10:00:00Z", client = { id: "cl_1", name: "Benimar" }, person = { id: "me" };
test("the decisions come first and open the same question, client or proposal as Inicio", async () => {
  const request = (id, more) => ({ id, question: "¿Cuándo?", client, asked_at: at, your_turn: true, asked_by: { id: "other", display_name: "Ana" }, ...more });
  const requests = { schema_version: "oiksys.requests.v1", mine: [], to_send: [request("ask")],
    to_answer: [request("mine", { drafted_program: "Codex", drafted_by: person, state: "drafted" }),
      request("theirs", { drafted_program: "Codex", drafted_by: { id: "someone" } }), request("by-hand", { drafted_by: person })],
    to_reply: [request("message", { prepared_message: true })] };
  const proposal = { id: "one", operation: "plane-tasks.copy@1", program: "Codex", at, state: "prepared", disabled: true, leaves: "Plane", subject: "Cartel", seen: "s1",
    parts: [{ client, things: 1, text: null, without: null, items: [{ title: "Cartel", who: [], due: null, labels: [] }] }] };
  const sources = { requests, "proposed-texts": { schema_version: "oiksys.proposed-texts.v1", clients: [{ client, waiting: 1, program: "Codex", at }] }, proposals: { proposals: [proposal] } };
  const result = await waitingForMe(async url => sources[url.split("/").at(-1)], { person, sources: ["requests", "proposed", "changes"] });
  assert.equal(result.failed, false);
  assert.deepEqual(result.rows.map(row => row.id).sort(), ["ask", "cl_1", "message", "mine", "one"]);
  for (const row of result.rows) {
    if (row.id === client.id) assert.equal(row.href, "/next/clientes/?cliente=cl_1&propuestas=1");
    else assert.equal(placeOf(new URL(row.href, "https://example.test").search).open, row.key);
  }
  assert.equal(result.rows.find(row => row.id === "one").list.disabled, true);
  const recent = { at: "2026-12-30T11:00:00Z", id: "other" }, changes = { lines: [recent, { ...recent, id: "same", state: "waiting" }] };
  assert.deepEqual(highlights({ rows: [result.rows[0]] }, { changes }).map(one => one.id), ["ask", "other"]);
  assert.equal(highlights(result, { changes }).length, 3);
  const two = result.rows.slice(0, 2);
  const three = highlights({ rows: two }, { lines: [{ client, at }], changes: { lines: [{ ...recent, prepared: "2026-12-29T10:00:00Z" }] } });
  assert.deepEqual(three, [...two, { client, at, source: "known" }]);
});

test("the proposal heading counts in words and stopped programs have the same names as their doors", () => {
  const d = T.agent.door;
  assert.equal(d.proposes(1, false), "Tu agente te propone una cosa");
  assert.equal(d.proposes(3, true), "Tus agentes te proponen tres cosas");
  assert.equal(d.proposes(10, false), "Tu agente te propone diez cosas");
  assert.equal(d.proposes(11, true), "Tus agentes te proponen 11 cosas");
  const apps = programsOf([{ id: "mail.reply@1", app: "Correo" }, { id: "plane-tasks.give@1", disabled: "Plane" }, { id: "other.send@1", app: "Correo" }]);
  assert.deepEqual(apps.map(app => app.name), ["Buzón", "Tareas", "Correo"]);
  assert.equal(d.stopped(apps.slice(0, 2).map(app => app.name), false), "Tu agente no entra en Buzón y Tareas");
});

test("what cannot be read is said, and no other source is asked for", async () => {
  const asked = [];
  const result = await waitingForMe(async url => { asked.push(url); throw Object.assign(new Error(), { status: 503 }); }, { person, sources: ["changes"] });
  assert.deepEqual(asked, ["/api/bff/v1/proposals"]);
  assert.deepEqual(result, { rows: [], failed: true, more: false });
});

test("all seventeen choices keep their card text and group by program, with both mail reads and stopped programs excluded from bulk grants", async () => {
  const rows = [{ app: "Inicio", id: "oiksys-home.read@1" }, { app: "OikSys", id: "oiksys.search@1" }];
  for (const folder of ["deploy/appointments", "deploy/plane-tasks", "deploy/mail", "deploy/telegram", "test-support/agency/chat-card"]) {
    const card = JSON.parse(await readFile(new URL("../" + folder + "/oiksys-modulo.json", import.meta.url), "utf8"));
    for (const op of card.agent_operations.filter(op => ["lectura", "accion"].includes(op.tipo))) {
      const app = op.dueno === "plane-tasks" ? "Plane" : card.titulo;
      rows.push({ id: op.id + "@" + op.version, app, purpose: op.purpose, proposal: op.tipo === "accion", disabled: app === "Plane" ? app : null });
    }
  }
  for (const [proposal, count, programs, bulk] of [[false, 7, 6, 4], [true, 10, 5, 6]]) {
    const group = rows.filter(row => !!row.proposal === proposal), apps = programsOf(group);
    assert.deepEqual([group.length, apps.length, missing(group.filter(row => !row.disabled)).length], [count, programs, bulk]);
    assert.deepEqual(apps.flatMap(app => app.rows), group);
    const mail = apps.find(app => app.id === "mail");
    assert.equal(mail.name, "Buzón");
    assert.equal(apps.find(app => app.id === "plane-tasks").name, "Tareas");
    if (!proposal) {
      assert.deepEqual(mail.rows.map(row => row.id), ["mail.written-by@1", "mail.recent@1"]);
      assert.ok(missing(group).every(row => !mail.rows.includes(row)));
    }
  }
  assert.equal(programsOf([{ id: "one.read", app: "Agenda" }, { id: "two.read", app: "Agenda" }]).length, 2);
});
