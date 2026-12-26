// Spanish format of the native metrics of Estudio and Paid.
import { test } from "node:test";
import assert from "node:assert/strict";
import { metricValue } from "../public/display-numbers.js";

test("money, integers and percentages in Spanish; null is «Sin lectura»", () => {
  assert.match(metricValue("spend", "1174.00", "EUR"), /^1\.174\s€$/);
  assert.match(metricValue("spend", "18640.00", "EUR"), /^18\.640\s€$/);
  assert.match(metricValue("spend", "18640.00"), /^18\.640\s€$/, "without a currency, euros: € is the default");
  assert.match(metricValue("spend", "640.5", "EUR"), /^640,50\s€$/);
  assert.match(metricValue("cpl", "2.72", "EUR"), /^2,72\s€$/);
  assert.equal(metricValue("impressions", 108008), "108.008");
  assert.equal(metricValue("leads", 432), "432");
  assert.equal(metricValue("ctr", "2.11"), "2,11 %");
  assert.equal(metricValue("leads", null), "Sin lectura");
  assert.equal(metricValue("cpl", "n/d", "EUR"), "n/d");
  assert.match(metricValue("spend", "10.00", "eur"), /^10,00\s€$/, "a badly formed currency does not break the format");
});

test("a single formatter of money in the whole shell", async () => {
  const { formatMoney } = await import("../public/dinero.js");
  assert.match(formatMoney(13.55), /^13,55\s€$/);
  assert.match(formatMoney("172"), /^172,00\s€$/);
  assert.match(formatMoney(12600, "EUR"), /^12\.600\s€$/);
  assert.match(formatMoney(-1500, "EUR"), /^-1\.500\s€$/);
  assert.match(formatMoney(8400, "EUR"), /^8\.400\s€$/, "the thousands separator also with four digits");
  assert.equal(formatMoney(null), "—");
  assert.equal(formatMoney("n/d", "EUR", "Sin lectura"), "Sin lectura");
  // No script of the shell formats money by itself.
  const { readdir, readFile } = await import("node:fs/promises");
  for (const name of (await readdir(new URL("../public/", import.meta.url))).filter(n => n.endsWith(".js") && n !== "dinero.js")) {
    const source = await readFile(new URL(`../public/${name}`, import.meta.url), "utf8");
    assert.doesNotMatch(source, /style:\s*"currency"/, `${name} formats money without dinero.js`);
  }
});
