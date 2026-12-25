import test from "node:test";
import assert from "node:assert/strict";
import { startRequests } from "../deploy/example/requests/start.mjs";
import { checkChange, checkConcurrentQuestions, connect } from "../test-support/requests-change.mjs";

test("the workshop confirms a changed measurement before cutting, with and without agents", async t => {
  const demo = await startRequests({ port: 0, company: "workshop" });
  t.after(demo.close);
  const { login, agent } = connect(demo);
  const delivery = await login("delivery");
  const own = (await delivery.board()).items;
  assert.ok(own.length && !JSON.stringify(own).includes("Librería"));
  await delivery.get("balda-ventana", 404);
  await agent("delivery")({ action: "search", id: "balda-ventana" }, 404);
  assert.ok((await (await login("empleado")).board()).items.length > 4);
  await checkChange(demo, "workshop", { followUp: true });
  await checkConcurrentQuestions(demo, "workshop");
});
