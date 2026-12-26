// Compatibility check for PR 66. All documents are static, with no links, scripts or external resources.
import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";
import { checkBuild, checkNoCdn } from "../../devkit/check/check.mjs";
import { withBundle } from "../../deploy/herramientas/bundle.mjs";
import { ANA, bff, publicar } from "../../test-support/herramientas.mjs";
import { tempDir } from "../../test-support/tmp.mjs";

test("the kit, publisher and portal agree on ordinary page content", async t => {
  const { raiz, sesion, pedir } = await bff(t, { permiso: async id => id === ANA });
  const reader = await sesion(ANA);
  const example = JSON.parse(await readFile(new URL("../../example/oiksys-modulo.json", import.meta.url)));
  const rows = [];
  for (const [name, html] of [
    ["control", '<main id="prebuilt">Agenda</main>'],
    ["agenda", '<main id="prerendered">Agenda</main>'],
    ["texto", "<p>Contenido prerenderizado</p>"],
  ]) {
    const dir = await tempDir(t, "page-");
    const manifest = { ...example, nombre: name, ruta: `/m/${name}/`, capacidades: [], permisos: [] };
    await mkdir(join(dir, "src"));
    await mkdir(join(dir, "dist"));
    await writeFile(join(dir, "oiksys-modulo.json"), JSON.stringify(manifest));
    for (const file of ["index.html", "dist/index.html"]) await writeFile(join(dir, file), html);
    const kit = [...checkNoCdn(dir).errors, ...checkBuild(dir, manifest).errors];
    const publish = await withBundle(raiz, dir, false, async () => "ok").catch(error => error.message);
    // Install as an existing registered version, as it would be on a volume after an upgrade.
    await publicar(raiz, manifest, { "index.html": html });
    const page = await pedir(`/m/${name}/`, reader);
    const document = await pedir(`/m/${name}/index.html`, reader, {
      headers: { "sec-fetch-dest": "iframe", "sec-fetch-site": "same-origin" },
    });
    rows.push({ name, kit, publish, page: page.status, document: document.status });
    await Promise.all([page.text(), document.text()]);
  }
  for (const row of rows) t.diagnostic(JSON.stringify(row));
  assert.deepEqual(rows, rows.map(({ name }) => ({ name, kit: [], publish: "ok", page: 200, document: 200 })));
});
