// Lo que cuelga de /equipo/ se llama «Administración» en todo lo visible.
// La ruta /equipo/ y los identificadores (equipo, aud=equipo, /api/equipo/…) no cambian. Si se elige otro
// nombre, se revierte este commit entero.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { build } from "../test-support/build.mjs";
import { tempDir } from "../test-support/tmp.mjs";

test("#420: /equipo/ se llama «Administración» en la barra, su página y «no disponible», sin ninguna «Equipo» visible", async t => {
  const out = await tempDir(t, "nombre-admin-"); await build(out, { marca: "OikSys" });
  const read = (p) => readFile(join(out, p), "utf8");
  const nav = JSON.parse(await read("_shell/v1/nav.json")).rail;
  assert.match(nav, /<a href="\/equipo\/" data-section="administration"[^>]*title="Administración"[^>]*>.*?<span>Administración<\/span><\/a>/);
  const modulo = await readFile(new URL("../modulos/equipo/web/index.html", import.meta.url), "utf8");
  assert.match(modulo, /<title data-oiksys-marca="Administración · \{MARCA\}">Administración<\/title>/);
  assert.match(modulo, /<h1 class="ok-h1">Administración<\/h1>/);
  assert.match(await read("_shell/no-disponible/administration/index.html"), /<h1 id="ox-down-title">Administración no está disponible ahora<\/h1>/);
  for (const page of ["_shell/v1/nav.json", "shell/index.html", "aplicaciones/index.html", "guias/index.html", "_shell/no-disponible/administration/index.html"])
    assert.doesNotMatch(await read(page), />\s*Equipo\s*</, `${page}: ninguna «Equipo» como nombre visible`);
});
