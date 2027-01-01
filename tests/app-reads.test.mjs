import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { application } from "../devkit/modules/application.mjs";
import { inputOf, resultOf } from "../src/app-read-schema.mjs";

const manifest = JSON.parse(readFileSync(new URL("../deploy/plane-tasks/oiksys-modulo.json", import.meta.url)));
test("the kit rejects unbounded declarations, undeclared permissions, ambiguous IDs and foreign routes", () => {
  application(manifest);
  for (const change of [
    (op, m) => m.agent_operations.push(op), op => op.id = "other.mine", op => op.version = 2,
    op => op.dueno = "other", op => op.tipo = "accion", op => op.por_cliente = false,
    op => op.method = "POST", op => op.path = "/api/citas/v1/lista", op => op.path += "?path",
    op => op.path = "/api/tareas/_key/get", op => op.path += "/../lista", op => op.permisos.push("other:leer"),
    op => op.permisos = ["plane-tasks:pasar"], (op, m) => delete m.acceso.acciones.leer,
    op => op.input.id = {}, op => op.output.maxItems = 201, op => op.output.fields.client = { type: "date" },
    op => delete op.output.fields.title.maxLength, op => op.output.fields.title.type = "object",
    op => op.salida.maxPages = 41, op => op.salida.query += "&field=secret",
    op => op.salida.ruta += "*/", op => delete op.salida, (op, m) => m.servidor.salida.rutas.shift()
  ]) {
    const m = structuredClone(manifest);
    change(m.agent_operations[0], m);
    assert.throws(() => application(m), undefined, String(change));
  }
});

test("team reads accept only the new query, names and unread clients of this call", async () => {
  const operation = "plane-tasks.team@1", team = card => card.agent_operations.find(op => op.id === "plane-tasks.team");
  for (const change of [op => delete op.salida, op => op.salida.query = manifest.agent_operations[0].salida.query,
    op => op.datos_personales = false, op => op.output.fields.title = { type: "names" }, op => op.path = "/api/tareas/v1/inicio"]) {
    const card = structuredClone(manifest);
    change(team(card));
    assert.throws(() => application(card));
  }
  const project = "00000000-0000-4000-8000-000000000001", clients = [{ id: "cl_a", name: "A", project }];
  const item = { id: project + "." + project, client: { id: "cl_a" }, title: "Test", due: null, assignees: ["Luis", "Nora"], url: "https://plane.example/demo/browse/A-1/" };
  const call = (extra, fields) => resultOf(Response.json({ operation, status: "incomplete", items: [{ ...item, ...fields }], unread: ["cl_a"], ...extra }), { ...team(manifest), id: operation }, clients);
  assert.deepEqual((await call()).unread, ["A"]);
  for (const unread of [[], null, undefined, ["cl_b"], ["cl_a", "cl_a"], [{ id: "cl_a", name: "A" }]]) await assert.rejects(call({ unread }), /unavailable/);
  for (const assignees of [null, [""], "Luis", [{ name: "Luis" }]]) await assert.rejects(call({}, { assignees }), /unavailable/);
  await assert.rejects(call({ status: "complete" }), /unavailable/);
});

test("only the fixed GET and the completed query can carry the activity pass", () => {
  for (const change of [op => delete op.salida, op => op.salida.query = manifest.agent_operations.find(row => row.id === "plane-tasks.team").salida.query,
    op => op.salida.maxPages++, op => op.datos_personales = false, op => op.por_cliente = false, op => op.method = "POST",
    op => op.path = "/api/tareas/v1/equipo", op => op.version = "2", op => op.input = {}]) {
    const card = structuredClone(manifest);
    change(card.agent_operations.find(row => row.tipo === "activity"));
    assert.throws(() => application(card));
  }
});

test("read schemas reject extra input and withhold the entire response on one invalid item", async () => {
  const operation = "plane-tasks.mine@1", op = { ...manifest.agent_operations[0], id: operation };
  const clients = [{ id: "cl_a", name: "A", project: "00000000-0000-4000-8000-000000000001" }];
  const item = { id: clients[0].project + "." + clients[0].project, title: "Test", state: "Open", revision: null, due: null, client: { id: "cl_a" } };
  const call = (row, extra) => resultOf(Response.json({ operation, status: "complete", items: [item, row], ...extra }), op, clients);
  inputOf(op, {});
  assert.throws(() => inputOf(op, { client: "cl_a" }));
  assert.equal((await call(item)).items[1].client.name, "A");
  for (const bad of [{ client: { id: "cl_b" } }, { client: { id: "cl_a", name: "B" } }, { id: "x" }, { extra: true },
    { title: "x".repeat(2049) }, { title: undefined }, { revision: 1 }, { due: "2027-02-29" }])
    await assert.rejects(call({ ...item, ...bad }), /unavailable/);
  for (const extra of [{ operation: "other" }, { status: "no_key" }, { items: Array(201).fill(item) }, { secret: true }])
    await assert.rejects(call(item, extra), /unavailable/);
});
