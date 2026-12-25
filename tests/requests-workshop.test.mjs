import test from "node:test";
import { startRequests } from "../deploy/example/requests/start.mjs";
import { checkChange } from "../test-support/requests-change.mjs";

test("the workshop confirms a changed measurement before cutting, with and without agents", async t => {
  const demo = await startRequests({ port: 0, company: "workshop" });
  t.after(demo.close);
  await checkChange(demo, "workshop", { followUp: true });
});
