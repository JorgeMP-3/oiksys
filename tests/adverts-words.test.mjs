import assert from "node:assert/strict";
import { test } from "node:test";
import { why } from "../deploy/adverts/server/es.mjs";
import { judge } from "../deploy/adverts/server/verdict.mjs";
import { read } from "../deploy/adverts/server/panel.mjs";
import { source } from "../deploy/adverts/server/source.mjs";

test("there is a sentence for every verdict at every price, without a hole", () => {
  const data = read(source(() => "2026-12-29", { sampleAgency: true })(["cl_a", "cl_b", "cl_c"]));
  for (const one of data.campaigns) for (let target = 500; target <= 8000; target += 100) {
    const j = judge(one.days, target), text = why(j, target);
    assert.match(text, /\.$/);
    assert.doesNotMatch(text, /undefined|null|NaN|Infinity/, text);
  }
});
