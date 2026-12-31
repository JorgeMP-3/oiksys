// The tests of the server of a page take the longest, and what they look at hardly ever changes: with the same server,
// tables, scope and simulator as a time that they passed, they are not run again.
//     node server-tests.mjs <folder of the template with its packages>     runs them now for the three scopes
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import { BUILDING, CACHE, KIT } from "./paths.mjs";

export const SERVER_TESTS = "node --test --test-reporter=dot server/*.test.mjs";

/** The file that says that these tests passed, whatever the name of the page is. */
export function passedOf(folder) {
  const files = (dir) => readdirSync(dir, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => path.join(e.parentPath, e.name)).sort();
  const { nombre: name, datos_propios, capacidades } = JSON.parse(readFileSync(path.join(folder, "oiksys-modulo.json"), "utf8"));
  const hash = createHash("sha256");
  for (const file of [...["server", "migrations", "oiksys/server"].flatMap((dir) => files(path.join(folder, dir))), ...files(path.join(KIT, "simulator")), path.join(KIT, "company.json"), path.join(KIT, "check/isolation-module.mjs"), path.join(folder, "pnpm-lock.yaml")])
    hash.update(path.basename(file)).update(readFileSync(file, "utf8").replaceAll(name, "<page>"));
  const key = hash.update(JSON.stringify([datos_propios.alcance, datos_propios.clientes_de, datos_propios.retencion_dias, capacidades])).digest("hex").slice(0, 16);
  return path.join(CACHE, `server-${key}`);
}

if (process.argv[1] === import.meta.filename) {
  const from = path.resolve(process.argv[2]);
  mkdirSync(CACHE, { recursive: true });
  await Promise.all(["persona", "herramienta", "cliente"].map(async (scope) => {
    const folder = path.join(BUILDING, `scope-${scope}`), file = path.join(folder, "oiksys-modulo.json");
    rmSync(folder, { recursive: true, force: true });
    cpSync(from, folder, { recursive: true, filter: (one) => path.relative(from, one) !== "node_modules" });
    symlinkSync(path.join(from, "node_modules"), path.join(folder, "node_modules"));
    const manifest = JSON.parse(readFileSync(file, "utf8"));
    // As ./devkit crear leaves it.
    Object.assign(manifest.datos_propios, { alcance: scope, ...(scope === "cliente" ? { clientes_de: "clientes" } : {}) });
    writeFileSync(file, JSON.stringify(manifest));
    const passed = passedOf(folder);
    if (!existsSync(passed)) {
      await promisify(execFile)("sh", ["-c", SERVER_TESTS], { cwd: folder, env: { ...process.env, OIKSYS_DEVKIT: KIT } });
      writeFileSync(passed, "");
    }
    rmSync(folder, { recursive: true, force: true });
  }));
}
