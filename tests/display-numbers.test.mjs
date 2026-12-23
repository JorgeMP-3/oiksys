// Formato español de las métricas nativas de Estudio y Paid (#150).
import { test } from "node:test";
import assert from "node:assert/strict";
import { metricValue } from "../public/display-numbers.js";

test("dinero, enteros y porcentajes en español; null es «Sin lectura»", () => {
  assert.match(metricValue("spend", "1174.00", "EUR"), /^1\.174\s€$/);
  assert.match(metricValue("spend", "18640.00", "EUR"), /^18\.640\s€$/);
  assert.match(metricValue("spend", "18640.00"), /^18\.640\s€$/, "sin moneda, euros (#421: € siempre)");
  assert.match(metricValue("spend", "640.5", "EUR"), /^640,50\s€$/);
  assert.match(metricValue("cpl", "2.72", "EUR"), /^2,72\s€$/);
  assert.equal(metricValue("impressions", 108008), "108.008");
  assert.equal(metricValue("leads", 432), "432");
  assert.equal(metricValue("ctr", "2.11"), "2,11 %");
  assert.equal(metricValue("leads", null), "Sin lectura");
  assert.equal(metricValue("cpl", "n/d", "EUR"), "n/d");
  assert.match(metricValue("spend", "10.00", "eur"), /^10,00\s€$/, "una moneda mal formada no rompe el formato");
});

test("un solo formateador del dinero en todo el shell (#421)", async () => {
  const { dinero } = await import("../public/dinero.js");
  assert.match(dinero(13.55), /^13,55\s€$/);
  assert.match(dinero("172"), /^172,00\s€$/);
  assert.match(dinero(12600, "EUR"), /^12\.600\s€$/);
  assert.match(dinero(-1500, "EUR"), /^-1\.500\s€$/);
  assert.match(dinero(8400, "EUR"), /^8\.400\s€$/, "el punto de los miles también con cuatro cifras");
  assert.equal(dinero(null), "—");
  assert.equal(dinero("n/d", "EUR", "Sin lectura"), "Sin lectura");
  // Ningún script del shell formatea el dinero por su cuenta.
  const { readdir, readFile } = await import("node:fs/promises");
  for (const name of (await readdir(new URL("../public/", import.meta.url))).filter(n => n.endsWith(".js") && n !== "dinero.js")) {
    const source = await readFile(new URL(`../public/${name}`, import.meta.url), "utf8");
    assert.doesNotMatch(source, /style:\s*"currency"/, `${name} formatea el dinero sin dinero.js`);
  }
});
