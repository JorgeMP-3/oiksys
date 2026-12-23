import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Carpeta temporal de un test. El borrado va en su propio after, registrado en el mismo paso:
// si falla el cierre del navegador o del servidor, la carpeta se borra igual.
export async function tempDir(t, prefix) {
  const dir = await mkdtemp(join(tmpdir(), prefix));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

// Guarda de `npm test` (--test-global-setup): cada ejecución tiene su propio TMPDIR y falla si al
// final queda algo dentro (carpetas de tests, perfiles de Playwright). Se borra siempre. Los
// `.org.chromium.Chromium.*` los deja Chromium aunque se cierre bien, y `pulse-*` el cliente de audio de Chrome
// (el de la jaula de navegador): no son de ningún test y se van con la carpeta de la ejecución.
let run;
export async function globalSetup() {
  run = await mkdtemp(join(tmpdir(), "oiksys-app-test-"));
  process.env.TMPDIR = run;
  // The browser of the interface tests: the pinned Playwright, unless another one is given.
  const browser = import.meta.resolve("playwright-core");
  process.env.PROFILE_BROWSER_MODULE ??= browser;
  process.env.PLAYWRIGHT_MODULE ??= browser;
}
export async function globalTeardown() {
  const left = (await readdir(run)).filter(name => !name.startsWith(".org.chromium.Chromium.") && !name.startsWith("pulse-"));
  await rm(run, { recursive: true, force: true });
  if (left.length) {
    console.error(`Restos en el TMPDIR de los tests: ${left.join(", ")}. Usa tempDir(t, prefijo) de test-support/tmp.mjs.`);
    process.exitCode = 1;
  }
}
