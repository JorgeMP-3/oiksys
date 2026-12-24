import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, writeFileSync, rmSync, appendFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { arrancar } from '../simulador/servidor.mjs';
import { comprobarManifiesto, comprobarServidor } from '../comprobar/comprobar.mjs';
import { preparar } from '../bin/preparar.mjs';

const kit = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
function fixture(t) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'oiksys-b2-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  cpSync(path.join(kit, 'plantillas/modulo-completo'), dir, { recursive: true });
  preparar(dir);
  return dir;
}
function manifest(dir, edit) {
  const file = path.join(dir, 'oiksys-modulo.json');
  const value = JSON.parse(readFileSync(file)); edit(value); writeFileSync(file, JSON.stringify(value));
}
test('B2 manifest fields and B1 rejection', (t) => {
  const dir = fixture(t);
  assert.deepEqual(comprobarManifiesto(dir).errores, []);
  for (const edit of [
    (m) => { m.servidor.memoria_mb = 513; },
    (m) => { m.servidor.memoria_mb = 63; },
    (m) => { delete m.servidor; },
    (m) => { m.datos_propios.base = 'sqlite'; },
    (m) => { m.datos_propios.que = ''; },
    (m) => { m.datos_propios.datos_personales = 'sí'; },
    (m) => { m.datos_propios.retencion_dias = 3651; },
    (m) => { m.datos_propios.alcance = 'otro'; },
    (m) => { m.datos_propios.alcance = 'cliente'; m.datos_propios.clientes_de = 'plane'; },
    (m) => { m.tipo = 'herramienta-ligera'; delete m.servidor; },
    (m) => { m.datos_propios.retencion_dias = 0; },
    (m) => { m.datos_propios.alcance = 'cliente'; },
    (m) => { m.tipo = 'herramienta-ligera'; },
  ]) {
    const value = readFileSync(path.join(dir, 'oiksys-modulo.json'));
    manifest(dir, edit); assert.ok(comprobarManifiesto(dir).errores.length); writeFileSync(path.join(dir, 'oiksys-modulo.json'), value);
  }
});
test('migrations and forbidden network imports fail', (t) => {
  const dir = fixture(t);
  assert.deepEqual(comprobarServidor(dir).errores, []);
  const file = path.join(dir, 'migraciones/0001_inicial.sql');
  const original = readFileSync(file, 'utf8');
  for (const sql of ['DROP TABLE notes', 'ALTER TABLE notes RENAME TO x', 'ALTER TABLE notes ALTER COLUMN text TYPE int', 'TRUNCATE notes']) {
    writeFileSync(file, original + '\n' + sql); assert.match(comprobarServidor(dir).errores.join(' '), /aditivos/);
  }
  writeFileSync(file, original);
  writeFileSync(path.join(dir, 'migraciones/0003_falta.sql'), 'CREATE TABLE x (id int);');
  assert.match(comprobarServidor(dir).errores.join(' '), /numeración/);
  const server = path.join(dir, 'servidor/index.ts');
  for (const bad of ["import x from 'node:net';", "import x from 'node:http';", "import x from 'node:https';", "import x from 'node:tls';", "import x from 'node:dgram';", "import x from 'node:child_process';", "import x from 'node:worker_threads';", "import x from 'undici';", "import x from './../../fuera.mjs';", "import x from 'node:process';", 'fetch("https://example.invalid");', 'import("https://example.invalid/x");']) {
    const originalSource = readFileSync(server, 'utf8'); appendFileSync(server, '\n' + bad);
    assert.match(comprobarServidor(dir).errores.join(' '), /permitid|dinámico/); writeFileSync(server, originalSource);
  }
});
test('crear --completo sets scope and rejects invalid scope', (t) => {
  const name = `f65k-test-${process.pid}`;
  const dir = path.join(kit, 'herramientas', name);
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const result = spawnSync(process.execPath, [path.join(kit, 'bin/devkit.mjs'), 'crear', name, '--completo', '--alcance', 'cliente'], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  const m = JSON.parse(readFileSync(path.join(dir, 'oiksys-modulo.json')));
  assert.equal(m.datos_propios.alcance, 'cliente'); assert.equal(m.datos_propios.clientes_de, 'anuncios');
  assert.equal(spawnSync(process.execPath, [path.join(kit, 'bin/devkit.mjs'), 'crear', 'notas-invalido', '--completo', '--alcance', 'otro']).status, 2);
});

test('a lightweight tool cannot call its own API and skipped server tests fail', async (t) => {
  const { comprobarLecturas } = await import('../comprobar/comprobar.mjs');
  const dir = fixture(t);
  const manifest = { tipo: 'herramienta-ligera', capacidades: [] };
  writeFileSync(path.join(dir, 'src', 'bad.ts'), 'import { llamar } from "@oiksys/cliente"; llamar("/notas");');
  assert.match(comprobarLecturas(dir, manifest).errores.join(' '), /módulo completo/);
  appendFileSync(path.join(dir, 'servidor', 'index.test.mjs'), '\ntest.skip("isolation", () => {});');
  assert.match(comprobarServidor(dir).errores.join(' '), /omitidas/);
});


test('a B2 fails clearly when an existing simulator occupies its port', async (t) => {
  const dir = fixture(t);
  const existing = await arrancar({ puerto: 0, silencioso: true });
  t.after(() => existing.cerrar());
  const previous = process.env.OIKSYS_DEVKIT;
  process.env.OIKSYS_DEVKIT = kit;
  t.after(() => { if (previous === undefined) delete process.env.OIKSYS_DEVKIT; else process.env.OIKSYS_DEVKIT = previous; });
  const { herramienta } = await import(pathToFileURL(path.join(dir, 'oiksys/vite.mjs')).href);
  const plugin = herramienta({ puertoSimulador: Number(new URL(existing.url).port) }).find((p) => p.name === 'oiksys-herramienta');
  await assert.rejects(plugin.configureServer({ httpServer: null }), /puerto.*ocupado/i);
});
