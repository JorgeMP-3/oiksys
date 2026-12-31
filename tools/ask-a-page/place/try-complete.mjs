// A page that first reads clients and only later needs storage. Its own screen, steps and tests must still work.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import path from "node:path";
import { KIT, PAGES, SOCKET, WORK, dataOf } from "./paths.mjs";

const name = `ensayo-datos-${process.pid}`, page = path.join(WORK, name);
const create = (...args) => execFileSync("sh", [path.join(import.meta.dirname, "devkit.sh"), "crear", name, ...args], { encoding: "utf8", stdio: "pipe" });
const read = (file) => readFileSync(path.join(page, file), "utf8");
const manifest = () => JSON.parse(read("oiksys-modulo.json"));
let saved;
try {
  create("--titulo", "Agenda");
  writeFileSync(path.join(page, "src/App.tsx"), read("src/App.tsx").replace("<h1 ", '<h1 id="agenda" '));
  writeFileSync(path.join(page, "steps.mjs"), 'export default async function (page) { await page.locator("h1#agenda", { hasText: "Agenda" }).waitFor(); }');
  const before = manifest(), files = ["src/App.tsx", "src/App.spec.tsx", "src/es.ts", "src/data.ts", "steps.mjs"];
  const original = files.map(read);
  const output = create("--completo", "--alcance", "cliente");
  saved = path.join(WORK, output.match(/herramientas\/(\.[\w-]+)/)[1]);
  const after = manifest();
  assert.equal(after.datos_propios.alcance, "cliente");
  assert.equal(after.datos_propios.clientes_de, "clientes");
  assert.deepEqual(after, { ...before, tipo: "modulo-completo", datos_propios: after.datos_propios, servidor: { memoria_mb: 256 } });
  assert.deepEqual(files.map(read), original);
  assert.throws(() => create("--completo", "--alcance", "persona"), /Ya existe/);
  assert.deepEqual(manifest(), after);
  console.log(execFileSync(process.execPath, [path.join(import.meta.dirname, "show.mjs"), name], { encoding: "utf8" }).split("\n")[0]);
} finally {
  await new Promise((resolve) => request({ socketPath: SOCKET, path: "/forget", method: "POST" }, (r) => r.resume().on("end", resolve)).end(JSON.stringify({ name })));
  for (const dir of [saved, page, path.join(KIT, "pictures", name), path.join(PAGES, name), dataOf(name), `${dataOf(name)}.before`]) if (dir) rmSync(dir, { recursive: true, force: true });
}
