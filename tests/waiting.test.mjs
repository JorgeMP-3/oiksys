// The page that a door shows while an update has the company closed (deploy/server/waiting). Nothing else can serve it then,
// so it carries its own copy of the look, of the mark and of its small program. Here they are compared with the ones of the portal.
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";

const read = (path) => readFile(new URL("../" + path, import.meta.url), "utf8");
const [page, door, tokens, mark, lockup] = await Promise.all(["deploy/server/waiting/index.html", "deploy/server/Caddyfile", "public/_frame/v1/tokens.css",
  "public/_frame/v1/brand/oiksys-mark.svg", "public/_frame/v1/brand/oiksys-lockup.svg"].map(read));

test("the door lets run the program of the page, and only that one", () => {
  const scripts = [...page.matchAll(/<script>([^]*?)<\/script>/g)];
  assert.equal(scripts.length, 1);
  assert.equal(page.match(/<script/g).length, 1);
  assert.ok(door.includes(`script-src 'sha256-${createHash("sha256").update(scripts[0][1]).digest("base64")}'`), "Write in deploy/server/Caddyfile the new print of the program.");
});

test("it says it in Spanish, and nothing of the company nor from another site", () => {
  assert.match(page, /<html lang="es">/);
  assert.match(page, /<h1>OikSys se está actualizando<\/h1>\s*<p>Esta página vuelve sola en un minuto\.<\/p>/);
  assert.doesNotMatch(page, /https?:|\{\{|src=|href=/);
});

test("it looks like the entry, in light and in dark", () => {
  const [light, dark] = [":root,\n:root[data-ok-theme=\"oiksys\"] {", ":root:not([data-ok-theme])[data-ok-mode=\"dark\"],"].map((start) => tokens.slice(tokens.indexOf(start)).split("}")[0]);
  const values = (css) => Object.fromEntries([...css.matchAll(/(--ok-[\w-]+): (#\w+);/g)].map(([, name, value]) => [name, value]));
  const [own, night] = page.match(/:root \{[^}]*\}/g).map(values);
  assert.equal(Object.keys(own).length, 5);
  assert.deepEqual(Object.keys(night), Object.keys(own));
  for (const name of Object.keys(own)) {
    assert.equal(own[name], values(light)[name], name);
    assert.equal(night[name], values(dark)[name], name + ", in dark");
  }
  for (const drawing of [mark, lockup]) for (const [path] of drawing.matchAll(/ d="[^"]+"/g)) assert.ok(page.includes(path), "The mark has changed.");
});
