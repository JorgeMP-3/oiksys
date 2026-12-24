// The whole check (install, types, tests against the simulator, build) on a copy of an example.
import assert from "node:assert/strict";
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { preparar } from "../bin/preparar.mjs";
import { comprobar } from "../comprobar/comprobar.mjs";

export function ejemploCompleto(nombre, origen, { preparado = false } = {}) {
  const dir = fileURLToPath(origen);
  test(`${nombre} passes the whole check`, { skip: !existsSync(dir) && "needs the OikSys repository" }, async (t) => {
    const copia = mkdtempSync(path.join(tmpdir(), "devkit-ejemplo-"));
    t.after(() => rmSync(copia, { recursive: true, force: true }));
    const fuera = preparado ? /^(node_modules|dist)([\\/]|$)/ : /^(node_modules|dist|oiksys)([\\/]|$)/;
    cpSync(dir, copia, { recursive: true, filter: (f) => !fuera.test(path.relative(dir, f)) });
    if (!preparado) preparar(copia);
    const { ok, resultados } = await comprobar(copia);
    assert.ok(ok, JSON.stringify(resultados.filter((r) => r.errores.length)));
    // The browser does not let the box of the portal load the script of the bar: the build does not ask for it.
    const page = readFileSync(path.join(copia, "dist", "index.html"), "utf8");
    assert.match(page, /\/_shell\/v1\/pre\.js/);
    assert.doesNotMatch(page, /\/_shell\/v1\/shell\.js/);
  });
}
