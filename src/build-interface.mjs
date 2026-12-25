// Builds the screens drawn with the kit (interface/) into interface/dist. It takes a few seconds, and the tests build the
// portal many times: it is done again only when a file it is made of has changed.
import { createHash } from "node:crypto";
import { mkdir, readFile, readdir, rename, rm, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { join } from "node:path";

const ROOT = fileURLToPath(new URL("..", import.meta.url)), OUT = join(ROOT, "interface/dist");
const MADE_OF = ["interface", "devkit/ui/src", "devkit/ui/vite.mjs", "public/_frame/v1/es-work.js", "public/_frame/v1/home-model.js", "public/_frame/v1/work-actions.js", "public/_frame/v1/work-model.js", "public/_frame/v1/clients-model.js", "public/_frame/v1/client-id.js", "public/_frame/v1/pages.js", "public/inicio-anuncios.js", "public/movimiento.js", "public/dinero.js", "public/planner-model.js", "public/display-dates.js", "src/work-icons.mjs", "src/rail.mjs", "pnpm-lock.yaml"];

async function files(path) {
  const found = await readdir(join(ROOT, path), { withFileTypes: true }).catch(() => null);
  if (!found) return [path];
  return (await Promise.all(found.filter((one) => one.name !== "dist" && one.name !== "node_modules").map((one) => files(`${path}/${one.name}`)))).flat();
}
async function fingerprint() {
  const hash = createHash("sha256");
  for (const path of (await Promise.all(MADE_OF.map(files))).flat().sort()) hash.update(path).update("\0").update(await readFile(join(ROOT, path))).update("\0");
  return hash.digest("hex");
}

/** @returns {Promise<string>} the folder with home.js, clients.js, kit.js and kit.css */
export async function buildInterface() {
  const mark = await fingerprint(), done = join(OUT, ".made-of");
  if (await readFile(done, "utf8").catch(() => "") === mark) return OUT;
  // In a folder of its own and moved at the end, so two builds at the same time never leave half of each.
  const { build } = await import("vite"), own = `${OUT}-${process.pid}`;
  await build({ configFile: join(ROOT, "interface/vite.config.mjs"), build: { outDir: own } });
  await mkdir(own, { recursive: true });
  await writeFile(join(own, ".made-of"), mark);
  await rm(OUT, { recursive: true, force: true });
  await rename(own, OUT).catch(async (error) => { await rm(own, { recursive: true, force: true }); if (!["ENOTEMPTY", "EEXIST"].includes(error.code)) throw error; });
  return OUT;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(await buildInterface());
