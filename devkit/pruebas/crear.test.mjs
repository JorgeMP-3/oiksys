// `./devkit crear` makes a tool from the template that already passes the quick check.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, rmSync } from "node:fs";
import path from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { comprobar } from "../comprobar/comprobar.mjs";

const DEVKIT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const NOMBRE = `prueba-crear-${process.pid}`;
const DESTINO = path.join(DEVKIT, "herramientas", NOMBRE);
after(() => rmSync(DESTINO, { recursive: true, force: true }));

const devkit = (...a) => spawnSync(path.join(DEVKIT, "devkit"), a, { encoding: "utf8" });

test("crea la herramienta con su nombre y pasa la comprobación rápida", async () => {
  const r = devkit("crear", NOMBRE, "--titulo", "Prueba de crear");
  assert.equal(r.status, 0, r.stderr);
  const m = JSON.parse(readFileSync(path.join(DESTINO, "oiksys-modulo.json"), "utf8"));
  assert.equal(m.nombre, NOMBRE);
  assert.equal(m.ruta, `/m/${NOMBRE}/`);
  assert.equal(m.titulo, "Prueba de crear");
  assert.ok(existsSync(path.join(DESTINO, "oiksys", "cliente", "capacidades.ts")));
  assert.ok(existsSync(path.join(DESTINO, "pnpm-lock.yaml")));
  assert.ok(!readFileSync(path.join(DESTINO, "index.html"), "utf8").includes("mi-herramienta"));
  const { ok, resultados } = await comprobar(DESTINO, { rapido: true });
  assert.ok(ok, JSON.stringify(resultados.filter((x) => x.errores.length)));
});

test("no pisa una que ya existe ni acepta un nombre reservado", () => {
  assert.equal(devkit("crear", NOMBRE).status, 2);
  assert.equal(devkit("crear", "anuncios").status, 2);
  assert.equal(devkit("crear", "Con Espacios").status, 2);
});
