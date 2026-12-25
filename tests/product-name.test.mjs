// The visible name of the product (src/product-name.mjs): the build puts it in place of the markers, and what hangs
// from /equipo/ is called «Administración».
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { build, posterOf } from "../test-support/build.mjs";
import { withNames } from "../src/product-name.mjs";
import { tempDir } from "../test-support/tmp.mjs";

const read = (path) => readFile(new URL("../" + path, import.meta.url), "utf8");

test("the markers keep the case they are written in", () => {
  assert.equal(withNames("Tu {marca} · EMPRESA EJEMPLO {MARCA}"), "Tu OikSys · EMPRESA EJEMPLO OIKSYS");
  assert.equal(withNames("Entra en {company} · {COMPANY}"), "Entra en Empresa Ejemplo · EMPRESA EJEMPLO");
});

test("the build writes one output, which says only the name of the product, with the posters of that name", async (t) => {
  const dist = await tempDir(t, "name-");
  await build(dist);
  for (const file of await readdir(dist, { recursive: true })) {
    // The subtitles of a recording are what was said in it.
    if (!/\.(?:html|js|json|css|webmanifest)$/.test(file)) continue;
    // Nobody reads the comments of the published code. The foot that Incidencias writes in GitHub and reads back is data.
    const text = (await readFile(join(dist, file), "utf8")).replace(/Creada desde NEXO por/g, "")
      .replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "").replace(/\s\/\/ .*$/gm, "");
    assert.doesNotMatch(text, /\{(?:marca|MARCA|company|COMPANY)\}/, `a marker is left in ${file}`);
    assert.equal(text.match(/.{0,40}\b(?:Nexo|NEXO)\b.{0,20}/)?.[0], undefined, file);
  }
  // The poster of «Así funciona» shows the name: an installation may still keep the one of the earlier name beside it.
  for (const video of ["nexo", "nexo-mini"])
    assert.ok((await readFile(join(dist, `guias/video/${video}.webp`))).equals(posterOf(`${video}.oiksys.webp`)), video);
  assert.deepEqual((await readdir(join(dist, "guias/video"))).filter((file) => /\.(?:oiksys|nexo)\.webp$/.test(file)), []);
  // The modules take the name from /_shell/v1/marca.js (oiksys-shell.v1).
  assert.match(await readFile(join(dist, "_shell/v1/marca.js"), "utf8"), /const nombre = "OikSys";/);
});

test("Guías and Conexiones name the product as the rest of the portal does, not in capitals", async () => {
  const guides = JSON.parse(await read("content/guides.json")), map = JSON.parse(await read("content/nexo-map.json"));
  assert.equal(guides.tools.nexo, "{marca}");
  assert.equal(guides.guides.find((guide) => guide.id === "nexo").title, "Así funciona {marca}");
  assert.ok(JSON.stringify(map).includes('"name":"{marca} web"'));
});

test("/equipo/ is called «Administración» in the menu, in its page and when it does not answer", async (t) => {
  const dist = await tempDir(t, "administration-"); await build(dist);
  const { sections } = JSON.parse(await read("content/roles.json"));
  assert.equal(sections.find((section) => section.href === "/equipo/").label, "Administración");
  const module = await read("modulos/equipo/web/index.html");
  assert.match(module, /<title data-oiksys-marca="Administración · \{MARCA\}">Administración<\/title>/);
  assert.match(module, /<h1 class="ok-h1">Administración<\/h1>/);
  for (const page of ["_shell/no-disponible/administration/index.html", "next/index.html", "next/aplicaciones/index.html", "next/guias/index.html"]) {
    const html = await readFile(join(dist, page), "utf8");
    if (page.startsWith("_shell/")) assert.match(html, /<h1[^>]*>Administración no está disponible ahora<\/h1>/);
    assert.doesNotMatch(html, />\s*Equipo\s*</, `${page}: «Equipo» is not a name anybody sees`);
  }
});
