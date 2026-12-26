import assert from "node:assert/strict";
import test from "node:test";
import { planAnswer } from "../deploy/example/plan-data.mjs";
import { byClient, byStanding, choicesOf, planState } from "../public/_frame/v1/plan-model.js";
import { planBlockOf } from "../public/_frame/v1/clients-model.js";

const projects = ["a", "b", "c"].map((id) => ({ id, identifier: id.toUpperCase(), name: id }));
const visible = projects.map(({ id }) => ({ id: "client-" + id, name: "Client " + id, plane_project_id: id }));
const current = (options = {}) => planAnswer({ query: new URLSearchParams(), mode: "ok", now: new Date("2026-12-25T12:00Z"), projects, visible, ...options })[1];

test("the example follows Madrid time, including January, and recognises the previous month's campaigns", () => {
  for (const [at, month, previous] of [["2026-12-25T12:00Z", "2026-12", "2026-11"], ["2026-12-31T23:30Z", "2027-01", "2026-12"]]) {
    const now = new Date(at), value = current({ now }), state = { ...planState("/", month), value };
    assert.deepEqual([value.month, value.previous_month], [month, previous]);
    assert.deepEqual([value.current.length, value.previous.length], [10, 9]);
    assert.equal(value.current.filter((row) => row.due_date === null).length, 1);
    assert.deepEqual(byStanding(state).slice(0, 2).map(({ id, rows }) => [id, rows.length]), [["late", 1], ["tight", 1]]);
    assert.equal(byClient(state).filter((client) => !client.cycle).length, 1);
    assert.deepEqual(current({ now, query: new URLSearchParams({ month: previous }) }).current, value.previous);
    assert.ok(value.current.every((row) => !row.vn_vo));
    assert.deepEqual(choicesOf(value).products.map(({ brand, models }) => [brand, models.length]), [["Calamiga", 1], ["Nortelia", 2], ["Surna", 4]]);
  }
});

test("the client block and Plan see the same projects and the same month, including an empty project", () => {
  const part = current({ visible: visible.slice(0, 1) });
  assert.equal(part.projects.length, 1);
  assert.ok([...part.current, ...part.previous].every((row) => row.project_id === "a"));
  assert.deepEqual(current({ query: new URLSearchParams({ project_id: "a" }) }), part);
  assert.equal(planBlockOf(part).pieces, 5);
  assert.equal(planBlockOf(part).alerts, 1);
  assert.equal(planBlockOf(current({ query: new URLSearchParams({ project_id: "c" }) })).kind, "empty");
  assert.deepEqual(current({ visible: [] }).projects, []);
  assert.equal(current({ mode: "vacio" }).current.length, 0);
});

test("the large example keeps every root accessible without a second read", () => {
  const value = current({ mode: "muchos" }), state = { ...planState("/", value.month), value };
  const full = [...value.current, ...value.previous], visible = byStanding(state).flatMap(({ rows }) => rows);
  assert.equal(new Set(full.map((row) => row.work_item.id)).size, 228);
  assert.equal(visible.length, full.length - value.current.filter((row) => row.origin).length);
  assert.equal(byClient(state).flatMap((one) => [...one.rows, ...one.previous]).length, visible.length);
});
