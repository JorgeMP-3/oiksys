import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Temporary folder of a test. Its removal goes in its own after, registered in the same step: if closing the browser or
// the server fails, the folder is removed all the same.
export async function tempDir(t, prefix) {
  const dir = await mkdtemp(join(tmpdir(), prefix));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

// Guard of `pnpm test:portal` (--test-global-setup): each run has its own TMPDIR and fails if something is left inside at the
// end (folders of tests, profiles of Playwright). It is always removed. Chromium leaves the `.org.chromium.Chromium.*`
// even if it closes well, and Chrome's audio client leaves `pulse-*`: they belong to no test and go with the folder of
// the run.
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
