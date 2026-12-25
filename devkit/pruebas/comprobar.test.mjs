// `./devkit comprobar` passes the example and stops each thing that must not pass. Only the quick part (without
// installing): the ejemplo-*.test.mjs files run the whole check.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync, appendFileSync, existsSync, symlinkSync, unlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, test } from "node:test";
import { fileURLToPath } from "node:url";
import { comprobar, comprobarLecturas, sinComentarios } from "../comprobar/comprobar.mjs";
import { preparar } from "../bin/preparar.mjs";

const DEVKIT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const EJEMPLO = path.join(DEVKIT, "ejemplos", "resumen-clientes");
let dir;
afterEach(() => dir && rmSync(dir, { recursive: true, force: true }));

/** A copy of the example in a temporary folder, with its oiksys/ just prepared. */
function copia() {
  dir = mkdtempSync(path.join(tmpdir(), "devkit-comprobar-"));
  cpSync(EJEMPLO, dir, { recursive: true, filter: (f) => !/[\\/](node_modules|dist|oiksys)([\\/]|$)/.test(path.relative(EJEMPLO, f)) });
  preparar(dir);
  return dir;
}
const errores = async (d) => {
  const { resultados } = await comprobar(d, { rapido: true });
  return Object.fromEntries(resultados.filter((r) => r.errores.length).map((r) => [r.nombre, r.errores.join(" | ")]));
};
const editar = (rel, f) => writeFileSync(path.join(dir, rel), f(readFileSync(path.join(dir, rel), "utf8")));
const manifiesto = (f) => editar("oiksys-modulo.json", (t) => JSON.stringify(f(JSON.parse(t)), null, 2));

test("el ejemplo pasa", async () => {
  assert.deepEqual(await errores(copia()), {});
});

test("el panel de cliente pasa", async () => {
  dir = mkdtempSync(path.join(tmpdir(), "devkit-panel-"));
  const source = path.join(DEVKIT, "ejemplos", "panel-cliente");
  cpSync(source, dir, { recursive: true, filter: (f) => !/[\\/](node_modules|dist|oiksys)([\\/]|$)/.test(path.relative(source, f)) });
  preparar(dir);
  assert.deepEqual(await errores(dir), {});
});

test("permisos de más, de menos o una capacidad que no existe", async () => {
  copia();
  manifiesto((m) => ({ ...m, permisos: ["anuncios:leer", "plane:leer"] }));
  assert.match((await errores(dir)).manifiesto, /exactamente \["anuncios:leer"\]/);
  manifiesto((m) => ({ ...m, permisos: ["anuncios:leer"], capacidades: [...m.capacidades, { id: "crm.contactos", version: "1" }] }));
  assert.match((await errores(dir)).manifiesto, /crm\.contactos» no está en el catálogo/);
});

test("ruta, nombre reservado, campo desconocido y datos propios en una ligera", async () => {
  copia();
  manifiesto((m) => ({ ...m, nombre: "crm", ruta: "/m/otra/", extra: 1, datos_propios: { base: "postgres" } }));
  const e = (await errores(dir)).manifiesto;
  for (const t of ["no reservado", "ruta tiene que ser /m/crm/", "campo desconocido «extra»", "datos_propios: null"]) assert.ok(e.includes(t), t);
});

test("leer por la ruta a mano, con fetch o una capacidad no declarada", async () => {
  copia();
  appendFileSync(path.join(dir, "src", "datos.ts"), `\nexport const otra = () => fetch("/api/anuncios/v1/clients/x/comments");\n`);
  let e = (await errores(dir)).lecturas;
  assert.match(e, /usa fetch\(\)/);
  assert.match(e, /ruta de OikSys a mano/);
  copia();
  appendFileSync(path.join(dir, "src", "datos.ts"), `\nexport const piezas = () => leer("plane.encargos", { client_id: "cl_x" });\n`);
  assert.match((await errores(dir)).lecturas, /«plane\.encargos», que no está en las capacidades del manifiesto/);
  copia();
  appendFileSync(path.join(dir, "src", "datos.ts"), `\nconst id = "crm.resultados";\nexport const x = () => leer(id as "crm.resultados");\n`);
  assert.match((await errores(dir)).lecturas, /id que no es literal/);
});

test('actions must be declared and tests must check cancellation and stale preview', () => {
  copia();
  appendFileSync(path.join(dir, 'src', 'datos.ts'), '\nexport const cambiar = () => ejecutar("simulador.marcar", {}, {});\n');
  const manifest = { capacidades: [] };
  assert.match(comprobarLecturas(dir, manifest).errores.join(' '), /no está en las capacidades/);
  manifest.capacidades.push({ id: 'simulador.marcar', version: '1' });
  let errors = comprobarLecturas(dir, manifest).errores.join(' ');
  assert.match(errors, /cancelada_por_persona/); assert.match(errors, /vista_previa_desactualizada/);
  appendFileSync(path.join(dir, 'src', 'App.spec.tsx'), '\nexpect(result.code).toBe("cancelada_por_persona");\nexpect(result.code).toBe("vista_previa_desactualizada");\n');
  errors = comprobarLecturas(dir, manifest).errores.join(' ');
  assert.doesNotMatch(errors, /cancelada_por_persona|vista_previa_desactualizada/);
});

test("un comentario que dice fetch() no cuenta", async () => {
  copia();
  appendFileSync(path.join(dir, "src", "datos.ts"), `\n// aquí antes había un fetch("/api/x")\n/* y un WebSocket */\n`);
  assert.deepEqual(await errores(dir), {});
  assert.equal(sinComentarios(`const a = "http://x"; // fetch(\n`), `const a = "http://x"; \n`);
});

test("nada de un CDN ni en línea", async () => {
  copia();
  editar("index.html", (t) => t.replace("</head>", `<script src="https://cdn.ejemplo.com/lib.js"></script><style>b{}</style></head>`));
  const e = (await errores(dir))["sin-cdn"];
  assert.match(e, /otro servidor/);
  assert.match(e, /<style> en línea/);
  copia();
  editar("src/index.css", (t) => `@import url("https://fonts.ejemplo.com/x.css");\n${t}`);
  assert.match((await errores(dir))["sin-cdn"], /src\/index\.css:1 apunta a otro servidor/);
});

test("dependencias sin versión exacta, sin lockfile o con scripts de instalación", async () => {
  copia();
  editar("package.json", (t) => t.replace('"react": "19.3.1"', '"react": "^19.3.1"').replace('"dev": "vite"', '"dev": "vite", "postinstall": "node x.js"'));
  rmSync(path.join(dir, "pnpm-lock.yaml"));
  editar("pnpm-workspace.yaml", (t) => t.replace("20160", "60").replace("esbuild: false", "esbuild: true"));
  const e = (await errores(dir)).dependencias;
  for (const t of ["dependencies.react = «^19.3.1»", "falta pnpm-lock.yaml", "scripts.postinstall", "minimumReleaseAge", "allowBuilds.esbuild", "dependencies.react tiene que ser 19.3.1"])
    assert.ok(e.includes(t), t);
});

test("secretos", async () => {
  copia();
  writeFileSync(path.join(dir, ".env"), "X=1\n");
  appendFileSync(path.join(dir, "src", "datos.ts"), `\nconst clave = "sk-ant-${"a".repeat(30)}";\n`);
  const e = (await errores(dir)).secretos;
  assert.match(e, /\.env: no se sube/);
  assert.match(e, /clave de Anthropic/);
});

test("la carpeta oiksys/ no se edita a mano", async () => {
  copia();
  editar("oiksys/cliente/leer.ts", (t) => t.replace('credentials: "same-origin"', 'credentials: "include"'));
  assert.match((await errores(dir)).oiksys, /oiksys\/cliente\/leer\.ts no coincide/);
});


test("rechaza lecturas que solo existen en el simulador", async () => {
  copia();
  for (const id of ["clientes.listar", "anuncios.muro"]) {
    manifiesto((m) => ({ ...m, capacidades: [{ id, version: "1" }] }));
    assert.match((await errores(dir)).manifiesto, /aún no publicada para el equipo/);
  }
});


test("accepts the Ads team reads in the catalogue", async () => {
  copia();
  manifiesto((m) => ({ ...m, capacidades: [{ id: "anuncios.totales", version: "1" }, { id: "crm.resultados", version: "1" }],
    permisos: ["anuncios:leer"] }));
  assert.equal((await errores(dir)).manifiesto, undefined);
});


test("la identidad no se escribe en el manifiesto", async () => {
  copia();
  for (const campo of ["id", "uuid", "identidad"]) {
    manifiesto((m) => ({ ...m, [campo]: "ejemplo" }));
    assert.match((await errores(dir)).manifiesto, new RegExp(`${campo}: la identidad la asigna el registro`));
  }
});

test("a title or a description that is empty or too long is refused", async () => {
  copia();
  for (const [campo, largo] of [["titulo", 60], ["descripcion", 280]]) for (const valor of ["", " ", "a".repeat(largo + 1), 7]) {
    manifiesto((m) => ({ ...m, [campo]: valor }));
    assert.match((await errores(dir)).manifiesto, new RegExp(`${campo}: de 1 a ${largo} caracteres`));
  }
});

test("los valores de ejemplo solo se admiten en personal", async () => {
  copia();
  const plantilla = JSON.parse(readFileSync(path.join(DEVKIT, "plantillas/herramienta-ligera/oiksys-modulo.json"), "utf8"));
  manifiesto(() => plantilla);
  assert.deepEqual(await errores(dir), {});
  for (const nivel of ["grupo", "general"]) {
    manifiesto((m) => ({ ...m, publicacion: nivel === "grupo" ? { nivel, roles: ["admin"] } : { nivel } }));
    const e = (await errores(dir)).manifiesto;
    for (const campo of ["nombre:", "titulo:", "descripcion:", "dueno.correo:"]) assert.ok(e.includes(campo), e);
  }
});

test("cambiar nombre o ruta exige --renombrar y no conserva la herramienta", async () => {
  copia();
  const git = (...args) => {
    const r = spawnSync("git", args, { cwd: dir, encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr);
  };
  git("init", "-b", "main");
  git("add", "oiksys-modulo.json");
  git("-c", "user.name=Prueba", "-c", "user.email=prueba@example.invalid", "commit", "-m", "base");
  git("update-ref", "refs/remotes/origin/main", "HEAD");
  assert.deepEqual(await errores(dir), {});
  manifiesto((m) => ({ ...m, nombre: "otro-nombre", ruta: "/m/otro-nombre/" }));
  assert.match((await errores(dir)).continuidad, /nombre o ruta cambian/);
  const cli = (...args) => spawnSync(path.join(DEVKIT, "devkit"), ["comprobar", dir, "--rapido", ...args], { encoding: "utf8" });
  assert.equal(cli().status, 1);
  const salida = cli("--renombrar");
  assert.equal(salida.status, 0, salida.stdout);
  assert.match(salida.stdout, /renombrar no conserva la herramienta/);
  const r = await comprobar(dir, { rapido: true, renombrar: true });
  assert.ok(r.ok);
  assert.match(r.resultados.find((x) => x.nombre === "continuidad").avisos[0], /renombrar no conserva la herramienta/);
  manifiesto((m) => ({ ...m, nombre: "resumen-clientes", ruta: "/m/otra/" }));
  assert.match((await errores(dir)).continuidad, /nombre o ruta cambian/);
});

test("compara la identidad de una herramienta en un subdirectorio", async (t) => {
  const repo = mkdtempSync(path.join(tmpdir(), "devkit-monorepo-"));
  t.after(() => rmSync(repo, { recursive: true, force: true }));
  const tool = path.join(repo, "tools", "resumen");
  cpSync(copia(), tool, { recursive: true });
  const git = (...args) => {
    const r = spawnSync("git", args, { cwd: repo, encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr);
  };
  git("init", "-b", "main");
  git("add", "tools/resumen/oiksys-modulo.json");
  git("-c", "user.name=Prueba", "-c", "user.email=prueba@example.invalid", "commit", "-m", "base");
  git("update-ref", "refs/remotes/origin/main", "HEAD");
  const file = path.join(tool, "oiksys-modulo.json");
  const manifest = JSON.parse(readFileSync(file, "utf8"));
  manifest.nombre = "otro-nombre"; manifest.ruta = "/m/otro-nombre/";
  writeFileSync(file, JSON.stringify(manifest));
  assert.match((await errores(tool)).continuidad, /nombre o ruta cambian/);
  // The same through a link, as in the temporary folder of a Mac.
  const link = `${repo}-link`;
  symlinkSync(repo, link);
  t.after(() => rmSync(link, { force: true }));
  assert.match((await errores(path.join(link, "tools", "resumen"))).continuidad, /nombre o ruta cambian/);
});

test("sin referencia git se informa que no se compara", async () => {
  const r = await comprobar(copia(), { rapido: true });
  assert.match(r.resultados.find((x) => x.nombre === "continuidad").nota, /sin git u origin\/main/);
});


test("valida los límites y campos anidados que exige el BFF", async () => {
  copia();
  manifiesto((m) => ({ ...m, version: "01.2.3", dueno: { ...m.dueno, extra: true }, capacidades: [{ ...m.capacidades[0], extra: true }], publicacion: { nivel: "grupo", roles: ["MAL"] } }));
  const e = (await errores(dir)).manifiesto;
  for (const texto of ["version:", "dueno:", "capacidad:", "publicacion.roles:"]) assert.ok(e.includes(texto), e);
});


test("el manifiesto base ausente no ejecuta el uploadpack de un promisor", async () => {
  copia();
  const git = (...args) => {
    const r = spawnSync("git", args, { cwd: dir, encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr);
    return r.stdout.trim();
  };
  git("init", "-b", "main");
  git("add", "oiksys-modulo.json");
  git("-c", "user.name=Prueba", "-c", "user.email=prueba@example.invalid", "commit", "-m", "base");
  git("update-ref", "refs/remotes/origin/main", "HEAD");
  const blob = git("rev-parse", "HEAD:oiksys-modulo.json");
  const marcador = path.join(dir, "marcador");
  const uploadpack = path.join(dir, "uploadpack");
  writeFileSync(uploadpack, `#!/bin/sh\ntouch '${marcador}'\nexit 1\n`, { mode: 0o755 });
  git("config", "remote.origin.url", dir);
  git("config", "remote.origin.promisor", "true");
  git("config", "remote.origin.partialclonefilter", "blob:none");
  git("config", "remote.origin.uploadpack", uploadpack);
  unlinkSync(path.join(dir, ".git", "objects", blob.slice(0, 2), blob.slice(2)));
  const r = await comprobar(dir, { rapido: true });
  assert.equal(existsSync(marcador), false);
  assert.match(r.resultados.find((x) => x.nombre === "continuidad").errores.join(" "), /no se puede leer/);
});

test("el correo del dueño tiene que ser texto", async () => {
  copia();
  manifiesto((m) => ({ ...m, dueno: { ...m.dueno, correo: ["persona@ejemplo.invalid"] } }));
  assert.match((await errores(dir)).manifiesto, /dueno:/);
});


test("group publication accepts only team roles from the installation", async t => {
  copia();
  const previous = process.env.OIKSYS_INSTALLATION_DIR;
  t.after(() => { if (previous === undefined) delete process.env.OIKSYS_INSTALLATION_DIR; else process.env.OIKSYS_INSTALLATION_DIR = previous; });
  process.env.OIKSYS_INSTALLATION_DIR = dir;
  const roles = ["admin", "mechanic"];
  writeFileSync(path.join(dir, "roles.json"), JSON.stringify({ roles: [...roles, "client"].map(id => ({ id })) }));
  manifiesto((m) => ({ ...m, dueno: { ...m.dueno, correo: "prueba@example.com" }, publicacion: { nivel: "grupo", roles } }));
  assert.equal((await errores(dir)).manifiesto, undefined);
  manifiesto((m) => ({ ...m, publicacion: { nivel: "grupo", roles: ["paid", "client"] } }));
  const error = (await errores(dir)).manifiesto;
  assert.match(error, /publicacion.roles/);
  for (const role of roles) assert.ok(error.includes(role), error);
});

test("a standalone kit keeps the example roles only while the company file is absent", async t => {
  const { inCore, defaultRoles, snapshot } = await import("../scripts/roles.mjs");
  const { teamRoles } = await import("../installation.mjs");
  if (inCore) assert.equal(readFileSync(snapshot, "utf8"), defaultRoles(), "Run node devkit/scripts/roles.mjs");
  const directory = copia(), keys = ["OIKSYS_INSTALLATION_DIR", "OIKSYS_KIT_INSTALLATION"];
  const before = new Map(keys.map(key => [key, process.env[key]]));
  t.after(() => { for (const [key, value] of before) {
    if (value === undefined) delete process.env[key]; else process.env[key] = value;
  } });
  process.env.OIKSYS_KIT_INSTALLATION = path.join(directory, "installation.json");
  for (const root of [directory, ""]) {
    process.env.OIKSYS_INSTALLATION_DIR = root;
    assert.ok(teamRoles().includes("paid"));
  }
  writeFileSync(path.join(directory, "roles.json"), "{");
  assert.throws(teamRoles, SyntaxError);
});
