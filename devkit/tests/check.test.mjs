// `./devkit comprobar` passes the example and stops each thing that must not pass. Only the quick part (without
// installing): the example-*.test.mjs files run the whole check.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync, appendFileSync, existsSync, symlinkSync, unlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, test } from "node:test";
import { fileURLToPath } from "node:url";
import { check, checkReads } from "../check/check.mjs";
import { stripComments, testsOf } from "../check/source.mjs";
import { prepare } from "../bin/prepare.mjs";

const DEVKIT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const EXAMPLE = path.join(DEVKIT, "examples", "client-summary");
let dir;
afterEach(() => dir && rmSync(dir, { recursive: true, force: true }));

/** A copy of the example in a temporary folder, with its oiksys/ just prepared. */
function copyExample() {
  dir = mkdtempSync(path.join(tmpdir(), "devkit-check-"));
  cpSync(EXAMPLE, dir, { recursive: true, filter: (f) => !/[\\/](node_modules|dist|oiksys)([\\/]|$)/.test(path.relative(EXAMPLE, f)) });
  prepare(dir);
  return dir;
}
const errorsOf = async (d) => {
  const { results } = await check(d, { quick: true });
  return Object.fromEntries(results.filter((r) => r.errors.length).map((r) => [r.name, r.errors.join(" | ")]));
};
const edit = (rel, f) => writeFileSync(path.join(dir, rel), f(readFileSync(path.join(dir, rel), "utf8")));
const editManifest = (f) => edit("oiksys-modulo.json", (t) => JSON.stringify(f(JSON.parse(t)), null, 2));

test("the example passes", async () => {
  assert.deepEqual(await errorsOf(copyExample()), {});
});

test("the client dashboard passes", async () => {
  dir = mkdtempSync(path.join(tmpdir(), "devkit-panel-"));
  const source = path.join(DEVKIT, "examples", "client-dashboard");
  cpSync(source, dir, { recursive: true, filter: (f) => !/[\\/](node_modules|dist|oiksys)([\\/]|$)/.test(path.relative(source, f)) });
  prepare(dir);
  assert.deepEqual(await errorsOf(dir), {});
});

test("too many permissions, too few, or a capability that does not exist", async () => {
  copyExample();
  editManifest((m) => ({ ...m, permisos: ["anuncios:leer"] }));
  assert.match((await errorsOf(dir)).manifest, /exactamente \[\]/);
  editManifest((m) => ({ ...m, permisos: [], capacidades: [{ id: "bff.clientes", version: "1" }] }));
  assert.match((await errorsOf(dir)).manifest, /exactamente \["anuncios:leer"\]/);
  editManifest((m) => ({ ...m, permisos: ["anuncios:leer"], capacidades: [...m.capacidades, { id: "crm.contactos", version: "1" }] }));
  assert.match((await errorsOf(dir)).manifest, /crm\.contactos» no está en el catálogo/);
});

test("address, reserved name, unknown field and own data in a light tool", async () => {
  copyExample();
  editManifest((m) => ({ ...m, nombre: "crm", ruta: "/m/otra/", extra: 1, datos_propios: { base: "postgres" } }));
  const e = (await errorsOf(dir)).manifest;
  for (const t of ["no reservado", "ruta tiene que ser /m/crm/", "campo desconocido «extra»", "datos_propios: null"]) assert.ok(e.includes(t), t);
});

test("a read by a path written by hand, with fetch or of an undeclared capability", async () => {
  copyExample();
  appendFileSync(path.join(dir, "src", "data.ts"), `\nexport const other = () => fetch("/api/anuncios/v1/clients/x/comments");\n`);
  let e = (await errorsOf(dir)).reads;
  assert.match(e, /usa fetch\(\)/);
  assert.match(e, /ruta de OikSys a mano/);
  copyExample();
  appendFileSync(path.join(dir, "src", "data.ts"), `\nexport const work = () => readCapability("plane.encargos", { client_id: "cl_x" });\n`);
  assert.match((await errorsOf(dir)).reads, /«plane\.encargos», que no está en las capacidades del manifiesto/);
  copyExample();
  appendFileSync(path.join(dir, "src", "data.ts"), `\nconst id = "crm.resultados";\nexport const x = () => readCapability(id as "crm.resultados");\n`);
  assert.match((await errorsOf(dir)).reads, /id que no es literal/);
});

test('actions must be declared and tests must check cancellation and stale preview', () => {
  copyExample();
  appendFileSync(path.join(dir, 'src', 'data.ts'), '\nexport const change = () => proposeAction("simulador.marcar", {}, {});\n');
  const manifest = { capacidades: [] };
  assert.match(checkReads(dir, manifest).errors.join(' '), /no está en las capacidades/);
  manifest.capacidades.push({ id: 'simulador.marcar', version: '1' });
  let errors = checkReads(dir, manifest).errors.join(' ');
  assert.match(errors, /cancelada_por_persona/); assert.match(errors, /vista_previa_desactualizada/);
  const spec = readFileSync(path.join(dir, 'src', 'App.spec.tsx'), 'utf8');
  appendFileSync(path.join(dir, 'src', 'App.spec.tsx'), '\nit("cancelada_por_persona", () => { expect(1).toBe(1); });\nit("vista_previa_desactualizada", () => { expect(1).toBe(1); }); // cancelada_por_persona\n');
  errors = checkReads(dir, manifest).errors.join(' ');
  assert.match(errors, /cancelada_por_persona/); assert.match(errors, /vista_previa_desactualizada/);
  writeFileSync(path.join(dir, 'src', 'App.spec.tsx'), spec);
  appendFileSync(path.join(dir, 'src', 'App.spec.tsx'), '\nexpect(result.code).toBe("cancelada_por_persona");\nexpect(result.code).toBe("vista_previa_desactualizada");\n');
  errors = checkReads(dir, manifest).errors.join(' ');
  assert.doesNotMatch(errors, /cancelada_por_persona|vista_previa_desactualizada/);
});

test("what the frame stops is said while the page is written, with what to do instead, and it is not a failure", () => {
  const warned = (code) => { copyExample(); appendFileSync(path.join(dir, "src", "data.ts"), `\n${code}\n`); const { errors, warnings } = checkReads(dir, { capacidades: [{ id: "bff.clientes" }] }); return [errors.length, warnings.join(" ")]; };
  const [before, clean] = warned("");
  for (const [code, says] of [["window.open('x')", /Dialog de @oiksys\/ui/], ['const a = <a target="_blank">x</a>;', /con un botón que la copie/], ["link.download = 'a.csv'", /separadas por tabuladores/],
    ["localStorage.setItem('a', '1')", /callOwnApi\(\)/], ["if (confirm('x')) go()", /Dialog de @oiksys\/ui/], ["window.alert('x')", /Dialog/], ['const f = <iframe src="x" />;', /como texto/], ["navigator.clipboard.readText()", /evento paste/]]) {
    const [errors, text] = warned(code);
    assert.equal(errors, before, code); assert.match(text, says, code); assert.match(text, /data\.ts:\d+ /, code);
  }
  for (const code of ["onConfirm(1); dialog.confirm(2); function prompt() {}", "// localStorage", "navigator.clipboard.writeText('x'); window.print();"]) assert.equal(warned(code)[1], clean, code);
});

test("a comment that says fetch() does not count", async () => {
  copyExample();
  appendFileSync(path.join(dir, "src", "data.ts"), `\n// there was a fetch("/api/x") here before\n/* and a WebSocket */\n`);
  assert.deepEqual(await errorsOf(dir), {});
  assert.equal(stripComments(`const a = "http://x"; // fetch(\n`), `const a = "http://x"; \n`);
});

test("only a test counts as one: not a comment, a text or a test with nothing inside", () => {
  const names = (source) => testsOf(source).map((t) => t.fullName);
  for (const nothing of [
    "// test('isolation', () => { check(); })", "/* it('isolation', () => { check(); }) */", `const x = "test('isolation', () => { check(); })";`,
    "/isolation/.test('isolation');", "test('isolation');", "test('isolation', () => {});", "test('isolation', async (t) => { /* later */ });",
    "it('isolation', function () {\n  // later\n});", "it('isolation', { timeout: 5 }, () => {});", "it('isolation', () => {}, 3000);",
    "test.skip('isolation', () => { check(); });", "test.todo('isolation');", "describe('isolation', () => {});",
  ]) assert.deepEqual(names(nothing), [], nothing);
  for (const real of [
    "test('isolation', () => { check(); });", "it(`isolation`, async () => check());", 'test("isolation", check);', "it.only('isolation', () => { check(); }, 3000);",
    "const a = /it's/; // don't\ntest('isolation', () => { check(); });", "const a = <p>don't</p>;\ntest('isolation', () => { check(')'); });",
    "const a = `${b ? `'` : '}'}`; test('isolation', () => { check(); });",
  ]) assert.deepEqual(names(real), ["isolation"], real);
  assert.deepEqual(names("describe('isolation', () => { it('of a client', () => { check(); }); });\nit('other', () => { check(); });"), ["isolation of a client", "other"]);
  assert.equal(stripComments("a.match(/x\\//); b(); // c"), "a.match(/x\\//); b(); ");
});

test("a comment does not hide what allowBuilds lets through, nor does writing it in one line", async () => {
  for (const text of ["allowBuilds: # packages\n  # one\n  esbuild: true # needed", "allowBuilds: { esbuild: true }"]) {
    copyExample();
    edit("pnpm-workspace.yaml", (t) => t.replace(/allowBuilds:\n\s+esbuild: false/, text));
    assert.match((await errorsOf(dir)).dependencies, /allowBuilds/, text);
  }
});

test("nothing from a CDN and nothing inline", async () => {
  copyExample();
  edit("index.html", (t) => t.replace("</head>", `<script src="https://cdn.example.com/lib.js"></script><style>b{}</style></head>`));
  const e = (await errorsOf(dir))["no-cdn"];
  assert.match(e, /otro servidor/);
  assert.match(e, /<style> en línea/);
  copyExample();
  edit("src/index.css", (t) => `@import url("https://fonts.example.com/x.css");\n${t}`);
  assert.match((await errorsOf(dir))["no-cdn"], /src\/index\.css:1 apunta a otro servidor/);
});

test("nor a name looked up in advance, which would take out what it says", async () => {
  for (const [text, what] of [[`\n<link rel="preconnect" href="/">\n`, "preconnect"], [`\n<link rel=prerender href="/">\n`, "prerender"], [`\n<link rel="dns&#45;prefetch" href="/">\n`, "dns-prefetch"]]) {
    copyExample();
    appendFileSync(path.join(dir, "index.html"), text);
    assert.match((await errorsOf(dir))["no-cdn"], new RegExp(`index\\.html:\\d+ ${what}: el navegador pregunta a otro servidor`), text);
  }
  // The words are not the request: what the tool says, and its code, which runs after the guard of the box.
  copyExample();
  appendFileSync(path.join(dir, "index.html"), `\n<p id="prerendered">Contenido prerenderizado, sin preconnect.</p>\n`);
  appendFileSync(path.join(dir, "src", "data.ts"), `\nexport const prerender = "dns-prefetch";\n`);
  assert.deepEqual(await errorsOf(dir), {});
});

test("the portal sets DNS prefetch control even when a template already says off", async () => {
  copyExample();
  edit("index.html", text => text.replace("</head>", '<meta http-equiv="X-DNS-Prefetch-Control" content="off"></head>'));
  assert.match((await errorsOf(dir))["no-cdn"], /index\.html:\d+ .*X-DNS-Prefetch-Control.*el portal ya envía/);
});

test("dependencies without an exact version, without a lockfile or with install scripts", async () => {
  copyExample();
  edit("package.json", (t) => t.replace('"react": "19.3.1"', '"react": "^19.3.1"').replace('"dev": "vite"', '"dev": "vite", "postinstall": "node x.js"'));
  rmSync(path.join(dir, "pnpm-lock.yaml"));
  edit("pnpm-workspace.yaml", (t) => t.replace("20160", "60").replace("esbuild: false", "esbuild: true"));
  const e = (await errorsOf(dir)).dependencies;
  for (const t of ["dependencies.react = «^19.3.1»", "falta pnpm-lock.yaml", "scripts.postinstall", "minimumReleaseAge", "allowBuilds.esbuild", "dependencies.react tiene que ser 19.3.1"])
    assert.ok(e.includes(t), t);
});

test("secrets", async () => {
  copyExample();
  writeFileSync(path.join(dir, ".env"), "X=1\n");
  appendFileSync(path.join(dir, "src", "data.ts"), `\nconst key = "sk-ant-${"a".repeat(30)}";\n`);
  const e = (await errorsOf(dir)).secrets;
  assert.match(e, /\.env: no se sube/);
  assert.match(e, /clave de Anthropic/);
});

test("the oiksys/ folder is not edited by hand", async () => {
  copyExample();
  edit("oiksys/client/read.ts", (t) => t.replace('credentials: "same-origin"', 'credentials: "include"'));
  assert.match((await errorsOf(dir)).oiksys, /oiksys\/client\/read\.ts no coincide/);
});

test("refuses reads that only exist in the simulator", async () => {
  copyExample();
  for (const id of ["clientes.listar", "anuncios.muro"]) {
    editManifest((m) => ({ ...m, capacidades: [{ id, version: "1" }] }));
    assert.match((await errorsOf(dir)).manifest, /aún no publicada para el equipo/);
  }
});

test("accepts the Ads team reads in the catalogue", async () => {
  copyExample();
  editManifest((m) => ({ ...m, capacidades: [{ id: "anuncios.totales", version: "1" }, { id: "crm.resultados", version: "1" }],
    permisos: ["anuncios:leer"] }));
  assert.equal((await errorsOf(dir)).manifest, undefined);
});

test("the identity is not written in the manifest", async () => {
  copyExample();
  for (const field of ["id", "uuid", "identidad"]) {
    editManifest((m) => ({ ...m, [field]: "example" }));
    assert.match((await errorsOf(dir)).manifest, new RegExp(`${field}: la identidad la asigna el registro`));
  }
});

test("a title or a description that is empty or too long is refused", async () => {
  copyExample();
  for (const [field, length] of [["titulo", 60], ["descripcion", 280]]) for (const value of ["", " ", "a".repeat(length + 1), 7]) {
    editManifest((m) => ({ ...m, [field]: value }));
    assert.match((await errorsOf(dir)).manifest, new RegExp(`${field}: de 1 a ${length} caracteres`));
  }
});

test("the sample values are only accepted at level personal", async () => {
  copyExample();
  const template = JSON.parse(readFileSync(path.join(DEVKIT, "templates/light-tool/oiksys-modulo.json"), "utf8"));
  editManifest(() => template);
  assert.deepEqual(await errorsOf(dir), {});
  for (const level of ["grupo", "general"]) {
    editManifest((m) => ({ ...m, publicacion: level === "grupo" ? { nivel: level, roles: ["admin"] } : { nivel: level } }));
    const e = (await errorsOf(dir)).manifest;
    for (const field of ["nombre:", "titulo:", "descripcion:", "dueno.correo:"]) assert.ok(e.includes(field), e);
  }
});

test("changing nombre or ruta needs --renombrar and does not keep the tool", async () => {
  copyExample();
  const git = (...args) => {
    const r = spawnSync("git", args, { cwd: dir, encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr);
  };
  git("init", "-b", "main");
  git("add", "oiksys-modulo.json");
  git("-c", "user.name=Test", "-c", "user.email=test@example.invalid", "commit", "-m", "base");
  git("update-ref", "refs/remotes/origin/main", "HEAD");
  assert.deepEqual(await errorsOf(dir), {});
  editManifest((m) => ({ ...m, nombre: "otro-nombre", ruta: "/m/otro-nombre/" }));
  assert.match((await errorsOf(dir)).continuity, /nombre o ruta cambian/);
  const cli = (...args) => spawnSync(path.join(DEVKIT, "devkit"), ["comprobar", dir, "--rapido", ...args], { encoding: "utf8" });
  assert.equal(cli().status, 1);
  const output = cli("--renombrar");
  assert.equal(output.status, 0, output.stdout);
  assert.match(output.stdout, /renombrar no conserva la herramienta/);
  const r = await check(dir, { quick: true, rename: true });
  assert.ok(r.ok);
  assert.match(r.results.find((x) => x.name === "continuity").warnings[0], /renombrar no conserva la herramienta/);
  editManifest((m) => ({ ...m, nombre: "resumen-clientes", ruta: "/m/otra/" }));
  assert.match((await errorsOf(dir)).continuity, /nombre o ruta cambian/);
});

test("compares the identity of a tool in a subdirectory", async (t) => {
  const repo = mkdtempSync(path.join(tmpdir(), "devkit-monorepo-"));
  t.after(() => rmSync(repo, { recursive: true, force: true }));
  const tool = path.join(repo, "tools", "resumen");
  cpSync(copyExample(), tool, { recursive: true });
  const git = (...args) => {
    const r = spawnSync("git", args, { cwd: repo, encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr);
  };
  git("init", "-b", "main");
  git("add", "tools/resumen/oiksys-modulo.json");
  git("-c", "user.name=Test", "-c", "user.email=test@example.invalid", "commit", "-m", "base");
  git("update-ref", "refs/remotes/origin/main", "HEAD");
  const file = path.join(tool, "oiksys-modulo.json");
  const manifest = JSON.parse(readFileSync(file, "utf8"));
  manifest.nombre = "otro-nombre"; manifest.ruta = "/m/otro-nombre/";
  writeFileSync(file, JSON.stringify(manifest));
  assert.match((await errorsOf(tool)).continuity, /nombre o ruta cambian/);
  // The same through a link, as in the temporary folder of a Mac.
  const link = `${repo}-link`;
  symlinkSync(repo, link);
  t.after(() => rmSync(link, { force: true }));
  assert.match((await errorsOf(path.join(link, "tools", "resumen"))).continuity, /nombre o ruta cambian/);
});

test("without a git reference it says that it does not compare", async () => {
  const r = await check(copyExample(), { quick: true });
  assert.match(r.results.find((x) => x.name === "continuity").note, /sin git u origin\/main/);
});

test("checks the limits and nested fields the BFF asks for", async () => {
  copyExample();
  editManifest((m) => ({ ...m, version: "01.2.3", dueno: { ...m.dueno, extra: true }, capacidades: [{ ...m.capacidades[0], extra: true }], publicacion: { nivel: "grupo", roles: ["MAL"] } }));
  const e = (await errorsOf(dir)).manifest;
  for (const text of ["version:", "dueno:", "capacidad:", "publicacion.roles:"]) assert.ok(e.includes(text), e);
});

test("a missing base manifest does not run the uploadpack of a promisor", async () => {
  copyExample();
  const git = (...args) => {
    const r = spawnSync("git", args, { cwd: dir, encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr);
    return r.stdout.trim();
  };
  git("init", "-b", "main");
  git("add", "oiksys-modulo.json");
  git("-c", "user.name=Test", "-c", "user.email=test@example.invalid", "commit", "-m", "base");
  git("update-ref", "refs/remotes/origin/main", "HEAD");
  const blob = git("rev-parse", "HEAD:oiksys-modulo.json");
  const marker = path.join(dir, "marker");
  const uploadpack = path.join(dir, "uploadpack");
  writeFileSync(uploadpack, `#!/bin/sh\ntouch '${marker}'\nexit 1\n`, { mode: 0o755 });
  git("config", "remote.origin.url", dir);
  git("config", "remote.origin.promisor", "true");
  git("config", "remote.origin.partialclonefilter", "blob:none");
  git("config", "remote.origin.uploadpack", uploadpack);
  unlinkSync(path.join(dir, ".git", "objects", blob.slice(0, 2), blob.slice(2)));
  const r = await check(dir, { quick: true });
  assert.equal(existsSync(marker), false);
  assert.match(r.results.find((x) => x.name === "continuity").errors.join(" "), /no se puede leer/);
});

test("the owner's email has to be text", async () => {
  copyExample();
  editManifest((m) => ({ ...m, dueno: { ...m.dueno, correo: ["persona@ejemplo.invalid"] } }));
  assert.match((await errorsOf(dir)).manifest, /dueno:/);
});

test("group publication accepts only team roles from the installation", async (t) => {
  copyExample();
  const previous = process.env.OIKSYS_INSTALLATION_DIR;
  t.after(() => { if (previous === undefined) delete process.env.OIKSYS_INSTALLATION_DIR; else process.env.OIKSYS_INSTALLATION_DIR = previous; });
  process.env.OIKSYS_INSTALLATION_DIR = dir;
  const roles = ["admin", "mechanic"];
  writeFileSync(path.join(dir, "roles.json"), JSON.stringify({ roles: [...roles, "client"].map((id) => ({ id })) }));
  editManifest((m) => ({ ...m, dueno: { ...m.dueno, correo: "prueba@example.com" }, publicacion: { nivel: "grupo", roles } }));
  assert.equal((await errorsOf(dir)).manifest, undefined);
  editManifest((m) => ({ ...m, publicacion: { nivel: "grupo", roles: ["paid", "client"] } }));
  let error = (await errorsOf(dir)).manifest;
  assert.match(error, /publicacion.roles/);
  for (const role of roles) assert.ok(error.includes(role), error);
  writeFileSync(path.join(dir, "roles.json"), "{");
  editManifest((m) => ({ ...m, publicacion: { nivel: "grupo", roles: ["admin"] } }));
  error = (await errorsOf(dir)).manifest;
  assert.match(error, /no se pudo leer roles\.json/);
});

test("a standalone kit keeps the example roles only while the company file is absent", async (t) => {
  const { inCore, defaultRoles, snapshot } = await import("../scripts/roles.mjs");
  const { teamRoles } = await import("../installation.mjs");
  if (inCore) assert.equal(readFileSync(snapshot, "utf8"), defaultRoles(), "Run node devkit/scripts/roles.mjs");
  const directory = copyExample(), keys = ["OIKSYS_INSTALLATION_DIR", "OIKSYS_KIT_INSTALLATION"];
  const before = new Map(keys.map((key) => [key, process.env[key]]));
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
