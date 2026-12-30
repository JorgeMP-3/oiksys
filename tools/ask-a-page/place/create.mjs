// Add the full template's storage to a light page. Do not copy its sample screen, tests of that screen or steps.mjs.
import { spawnSync } from "node:child_process";
import { cpSync, lstatSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { BUILDING, KIT, NAME, WORK } from "./paths.mjs";
import { exchange, install, lock, stage } from "./work.mjs";
import es from "./es.mjs";

const full = path.join(KIT, "templates/full-module");
const read = (dir, file) => JSON.parse(readFileSync(path.join(dir, file), "utf8"));
const write = (dir, file, value) => writeFileSync(path.join(dir, file), JSON.stringify(value, null, 2) + "\n");

async function complete(name, scope) {
  const page = path.join(WORK, name);
  const stat = (file) => lstatSync(path.join(page, file), { throwIfNoEntry: false });
  if (!stat(".")?.isDirectory() || !stat("src")?.isDirectory() ||
      !["oiksys-modulo.json", "package.json", "pnpm-lock.yaml"].every((file) => stat(file)?.isFile())) throw new Error(es.cannotComplete(name));
  const manifest = read(page, "oiksys-modulo.json");
  if (manifest.nombre !== name || manifest.tipo !== "herramienta-ligera" || manifest.datos_propios !== null || "servidor" in manifest) throw new Error(es.cannotComplete(name));
  const files = ["server", "migrations", "src/records.ts"];
  const conflict = files.find(stat);
  if (conflict) throw new Error(es.conflict(conflict));

  const saved = await stage(name, page, (next) => {
    const { tipo, datos_propios, servidor } = read(full, "oiksys-modulo.json");
    datos_propios.alcance = scope;
    if (scope === "cliente") datos_propios.clientes_de = "anuncios";
    write(next, "oiksys-modulo.json", { ...manifest, tipo, datos_propios, servidor });
    for (const file of [...files, "pnpm-lock.yaml"]) cpSync(path.join(full, file), path.join(next, file), { recursive: true });

    const packages = read(next, "package.json"), template = read(full, "package.json");
    packages.dependencies.postgres = template.dependencies.postgres;
    packages.devDependencies["@electric-sql/pglite"] = template.devDependencies["@electric-sql/pglite"];
    packages.scripts.test += " && node --test server/*.test.mjs";
    write(next, "package.json", packages);
  });
  exchange(name, saved);
  console.log(es.completed(name, path.basename(saved)));
}

try {
  const { positionals, values } = parseArgs({ allowPositionals: true, options: { completo: { type: "boolean" }, alcance: { type: "string" }, titulo: { type: "string" } } });
  const [name] = positionals;
  if (positionals.length !== 1 || !NAME.test(name)) throw new Error(es.createUsage);
  mkdirSync(BUILDING, { recursive: true });
  await lock(path.join(BUILDING, `${name}.lock`));
  const page = path.join(WORK, name);
  if (values.completo && lstatSync(page, { throwIfNoEntry: false })) {
    if (!["persona", "herramienta", "cliente"].includes(values.alcance)) throw new Error(es.completeUsage);
    await complete(name, values.alcance);
  } else {
    const made = spawnSync(process.execPath, [path.join(KIT, "bin/devkit.mjs"), "crear", ...process.argv.slice(2)], { encoding: "utf8" });
    if (made.status !== 0) throw new Error(made.stderr.trim() || made.stdout.trim());
    await install(page);
    if (values.completo) cpSync(path.join(import.meta.dirname, "steps.example.mjs"), path.join(page, "steps.mjs"));
    console.log(es.created(name, values.completo));
  }
} catch (error) {
  console.error(error.stdout || error.message);
  process.exitCode = 1;
}
