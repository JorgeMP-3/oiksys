// When Resultados shows what is wrong: before the figures, together with them, and without moving them when it comes late.
import assert from "node:assert/strict";
import test from "node:test";
import { createResults } from "../public/_frame/v1/results-state.js";
import { TOGETHER } from "../public/_frame/v1/work-actions.js";

const settle = () => new Promise((done) => setImmediate(done));
async function setup(alerts) {
  let query = "";
  const results = createResults({ today: () => "2026-12-25", may: { report: false, ads: true }, link: (href) => href, memory: { get: () => null, set() {} },
    address: { search: () => query, push: (next) => { query = next; }, replace: (next) => { query = next; } },
    session: async () => ({ user: { projects: ["Uno", "Dos"].map((name, i) => ({ id: `00000000-0000-4000-8000-00000000000${i}`, name })) } }),
    read: (url) => (url.startsWith("/api/sections/paid") && !url.includes("from=") ? alerts() : url.startsWith("/api/sections/paid") ? Promise.resolve(nothing) : Promise.reject(new Error("no registry"))) });
  results.start();
  await settle();
  return results;
}
const nothing = { schema_version: "nexo-paid.v1", stats: { items: [] }, alerts: { items: [] }, offer_alerts: { items: [] } };

test("what is wrong comes with the figures when it is quick, and keeps no place when there is nothing", async () => {
  const { wrong } = (await setup(async () => nothing)).state();
  assert.deepEqual([wrong.kind, wrong.rows, Boolean(wrong.late)], ["ready", [], false]);
});

test("when it is slow the figures do not wait for it: its place stays until another client is opened", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let answer;
  const results = await setup(() => new Promise((done) => { answer = done; }));
  assert.deepEqual([results.state().wrong.kind, Boolean(results.state().wrong.late)], ["loading", false]);
  t.mock.timers.tick(TOGETHER);
  assert.deepEqual(results.state().wrong, { kind: "loading", late: true });
  answer(nothing);
  await settle();
  assert.deepEqual([results.state().wrong.kind, results.state().wrong.late], ["ready", true]);
  results.go({ client: results.state().clients[1].id });
  assert.equal(results.state().wrong.late, false);
});

test("trying again keeps the figures on screen", async () => {
  let fails = true;
  const results = await setup(async () => { if (fails) throw Object.assign(new Error(), { status: 503 }); return nothing; });
  assert.equal(results.state().wrong.kind, "down");
  fails = false;
  results.retry();
  assert.deepEqual(results.state().wrong, { kind: "loading", late: true });
  await settle();
  assert.equal(results.state().wrong.kind, "ready");
});
