// Los scripts del navegador no pasan por ningún build: si uno no se puede leer, el navegador lo
// descarta entero y la página se queda sin buscador, índice ni animaciones. Se comprueban todos.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const pub = fileURLToPath(new URL("../public/", import.meta.url));
const scripts = [...(await readdir(pub)).filter((f) => f.endsWith(".js")), ...(await readdir(join(pub, "art"))).filter((f) => f.endsWith(".js")).map((f) => `art/${f}`)];

for (const file of scripts) {
  test(`public/${file} se puede leer`, async () => {
    await assert.doesNotReject(promisify(execFile)(process.execPath, ["--check", join(pub, file)]), file);
  });
}
