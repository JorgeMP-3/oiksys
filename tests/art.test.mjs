// Illustrations of Aplicaciones: one per app, on the common canvas, with nothing the CSP rejects, with their ids and
// styles under their own prefix and an animation that can be loaded.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { arts } from "../src/art/index.mjs";
import { assertCspSafeHtml } from "../src/csp.mjs";

const json = async (path) => JSON.parse(await readFile(new URL(`../${path}`, import.meta.url), "utf8"));
const apps = await json("content/apps.json"), site = await json("deploy/example/site.json");
const ids = [...apps.map((a) => a.id), ...(site.issuesEnabled ? ["issues"] : []), "webs"];

test("each app of Aplicaciones has its illustration", () => {
  for (const id of ids) assert.ok(arts[id] || ["anuncios", "crm", "tableros", "administracion"].includes(id), `falta el recurso de ${id}`);
});

for (const id of Object.keys(arts)) {
  test(`${id}: canvas, ids, links and CSP`, () => {
    const svg = arts[id];
    assert.match(svg, new RegExp(`^<svg class="art art-${id}" viewBox="0 0 480 300" aria-hidden="true" focusable="false">`));
    assertCspSafeHtml(svg, id);
    assert.doesNotMatch(svg, /<style|<script|\son[a-z]+=/i, "ni estilos ni scripts en línea");
    for (const [, value] of svg.matchAll(/\sid="([^"]+)"/g)) assert.ok(value.startsWith(`art-${id}-`), `id «${value}» sin el prefijo art-${id}-`);
    for (const [, ref] of svg.matchAll(/url\(#([^)]+)\)/g)) assert.ok(ref.startsWith(`art-${id}-`), `referencia a «${ref}» de fuera de ${id}`);
    for (const [, href] of svg.matchAll(/\shref="([^"]+)"/g)) assert.match(href, /^(#art-|\/brand\/|\/art\/)/, `recurso externo: ${href}`);
  });

  test(`${id}: its animation exports intro and its styles go under .art-${id}`, async () => {
    const mod = await import(`../public/art/${id}.js`);
    assert.equal(typeof mod.intro, "function");
    if (mod.idle) assert.equal(typeof mod.idle, "function");
    const css = await readFile(new URL(`../public/art/${id}.css`, import.meta.url), "utf8");
    const selectors = css.replace(/\/\*[\s\S]*?\*\//g, "").replace(/@keyframes[^{]+\{(?:[^{}]*\{[^}]*\})*[^}]*\}/g, "")
      .split("}").map((r) => r.split("{")[0]).flatMap((s) => s.split(",")).map((s) => s.trim()).filter((s) => s && !s.startsWith("@"));
    for (const sel of selectors) assert.ok(sel.includes(`.art-${id}`), `selector sin .art-${id}: ${sel}`);
  });
}

test("there are no loose illustration files", async () => {
  const js = (await readdir(new URL("../public/art/", import.meta.url))).filter((f) => f.endsWith(".js")).map((f) => f.slice(0, -3));
  assert.deepEqual(js.sort(), Object.keys(arts).sort());
});
