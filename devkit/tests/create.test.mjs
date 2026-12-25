// `./devkit crear` makes a tool from the template that already passes the quick check.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, rmSync } from "node:fs";
import path from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { check } from "../check/check.mjs";

const DEVKIT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const NAME = `test-create-${process.pid}`;
const DESTINATION = path.join(DEVKIT, "herramientas", NAME);
after(() => rmSync(DESTINATION, { recursive: true, force: true }));

const devkit = (...a) => spawnSync(path.join(DEVKIT, "devkit"), a, { encoding: "utf8" });

test("makes the tool with its name and passes the quick check", async () => {
  const r = devkit("crear", NAME, "--titulo", "Prueba de crear");
  assert.equal(r.status, 0, r.stderr);
  const m = JSON.parse(readFileSync(path.join(DESTINATION, "oiksys-modulo.json"), "utf8"));
  assert.equal(m.nombre, NAME);
  assert.equal(m.ruta, `/m/${NAME}/`);
  assert.equal(m.titulo, "Prueba de crear");
  assert.ok(existsSync(path.join(DESTINATION, "oiksys", "cliente", "capabilities.ts")));
  assert.ok(existsSync(path.join(DESTINATION, "pnpm-lock.yaml")));
  assert.ok(!readFileSync(path.join(DESTINATION, "index.html"), "utf8").includes("mi-herramienta"));
  const { ok, results } = await check(DESTINATION, { quick: true });
  assert.ok(ok, JSON.stringify(results.filter((x) => x.errors.length)));
});

test("does not overwrite an existing one or accept a reserved name", () => {
  assert.equal(devkit("crear", NAME).status, 2);
  assert.equal(devkit("crear", "anuncios").status, 2);
  assert.equal(devkit("crear", "Con Espacios").status, 2);
});
