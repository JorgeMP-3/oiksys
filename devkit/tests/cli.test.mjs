import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const kit = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const cli = path.join(kit, "bin/devkit.mjs");
const version = JSON.parse(readFileSync(path.join(kit, "templates/light-tool/package.json"))).packageManager.match(/^pnpm@([^+]+)/)[1];
const toolName = `test-cli-${process.pid}`;
const tool = path.join(kit, "herramientas", toolName);
const scratch = mkdtempSync(path.join(os.tmpdir(), "devkit-cli-"));
const bin = path.join(scratch, "bin");
mkdirSync(bin);
const fake = (name, body) => { const file = path.join(bin, name); writeFileSync(file, `#!/bin/sh\n${body}\n`); chmodSync(file, 0o755); };
// `proponer` only asks when there is a person in front. Both ends say they are a terminal, the same way on every system:
// the `script` command takes other arguments on a Mac.
const terminal = "data:text/javascript,process.stdin.isTTY = process.stdout.isTTY = true;";
const inTerminal = (options) => spawnSync(process.execPath, ["--import", terminal, cli, "proponer", tool], options);
const call = (...args) => spawnSync(process.execPath, [cli, ...args], { encoding: "utf8", env: { ...process.env, PATH: `${bin}:${process.env.PATH}` } });

test("without Node, the command says how to install it", () => {
  const empty = mkdtempSync(path.join(os.tmpdir(), "devkit-no-node-"));
  try {
    for (const name of ["dirname", "cat"]) symlinkSync(spawnSync("which", [name], { encoding: "utf8" }).stdout.trim(), path.join(empty, name));
    const r = spawnSync("/bin/sh", [path.join(kit, "devkit"), "entorno"], { encoding: "utf8", env: { PATH: empty } });
    assert.equal(r.status, 1); assert.match(r.stderr, /nodejs\.org/);
  } finally { rmSync(empty, { recursive: true, force: true }); }
});

test("entorno checks versions, and gh is optional", (t) => {
  t.after(() => rmSync(scratch, { recursive: true, force: true }));
  fake("node", 'echo v24.1.0');
  fake("pnpm", `echo ${version}`);
  fake("gh", 'exit 1');
  let r = call("entorno");
  assert.equal(r.status, 0, r.stdout);
  assert.match(r.stdout, /gh:.*opcional/);
  fake("node", 'echo v22.0.0');
  r = call("entorno"); assert.equal(r.status, 1); assert.match(r.stdout, /nodejs.org/);
  fake("node", 'echo v24.1.0');
  fake("pnpm", 'exit 1');
  r = call("entorno"); assert.equal(r.status, 1); assert.ok(r.stdout.includes(`npx -y pnpm@${version}`)); assert.doesNotMatch(r.stdout, /npm install -g/);
  fake("pnpm", 'echo 10.0.0');
  r = call("entorno"); assert.equal(r.status, 0); assert.match(r.stdout, /10\.0\.0/);
  fake("pnpm", 'echo 9.15.0');
  r = call("entorno"); assert.equal(r.status, 1); assert.ok(r.stdout.includes(`npx -y pnpm@${version}`));
});

test("proponer checks, refuses the sample texts, and prepares and opens the issue", (t) => {
  const dir = mkdtempSync(path.join(os.tmpdir(), "devkit-propose-"));
  const fakeBin = path.join(dir, "bin"); mkdirSync(fakeBin);
  const stub = (name, body) => { const f = path.join(fakeBin, name); writeFileSync(f, `#!/bin/sh\n${body}\n`); chmodSync(f, 0o755); };
  stub("pnpm", 'if [ "$1" = "run" ] && [ "$2" = "build" ]; then mkdir -p dist; echo "<!doctype html>" > dist/index.html; fi\nexit 0');
  const log = path.join(dir, "gh-log");
  stub("gh", `printf '%s\\n' "$*" >> '${log}'\nif [ "$1" = --version ]; then exit 0; fi\nif [ "$1" = auth ]; then [ "$GH_FAKE_FAIL" != 1 ]; exit; fi\nwhile [ "$1" != "--body-file" ]; do shift; done\ncat "$2" >> '${log}'`);
  const installation = path.join(dir, "installation.json");
  writeFileSync(installation, JSON.stringify({ origin: "https://oiksys.example", proposals: "example-company/devkit" }));
  const env = { ...process.env, PATH: `${fakeBin}:${process.env.PATH}`, OIKSYS_KIT_INSTALLATION: installation };
  const execute = (...args) => spawnSync(process.execPath, [cli, ...args], { env, encoding: "utf8" });
  t.after(() => { rmSync(tool, { recursive: true, force: true }); rmSync(dir, { recursive: true, force: true }); });
  assert.equal(execute("crear", toolName).status, 0);
  rmSync(log, { force: true });
  let result = execute("proponer", tool, "--seco");
  assert.equal(result.status, 1); assert.match(result.stderr, /descripción|personal/);
  const manifestFile = path.join(tool, "oiksys-modulo.json");
  const m = JSON.parse(readFileSync(manifestFile));
  m.descripcion = "Una herramienta de prueba."; m.dueno = { nombre: "Persona de prueba", correo: "persona@example.com" }; m.publicacion = { nivel: "grupo", roles: ["studio"] };
  writeFileSync(manifestFile, JSON.stringify(m, null, 2));
  result = execute("proponer", tool, "--seco");
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.match(result.stdout, /bff\.clientes v1: anuncios:leer/);
  assert.match(result.stdout, /gh issue create -R example-company\/devkit/);
  assert.equal(existsSync(log), false, "--seco does not call gh");
  result = execute("proponer", tool);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(existsSync(log), false, "without a terminal it does not call gh");
  const rejected = inTerminal({ env, input: "n\n", encoding: "utf8" });
  assert.equal(rejected.status, 0, rejected.stdout);
  assert.equal(existsSync(log), false, "without a yes it does not call gh");
  const interactive = inTerminal({ env, input: "s\n", encoding: "utf8" });
  assert.equal(interactive.status, 0, interactive.stdout);
  assert.match(readFileSync(log, "utf8"), /^auth status\nissue create/);
  assert.match(readFileSync(log, "utf8"), /Nueva herramienta: test-cli-/);
  assert.match(readFileSync(log, "utf8"), /bff\.clientes v1: anuncios:leer/);
  rmSync(log);
  const failed = inTerminal({ env: { ...env, GH_FAKE_FAIL: "1" }, input: "s\n", encoding: "utf8" });
  assert.equal(failed.status, 0, failed.stdout);
  assert.match(failed.stdout, /puedes proponerla manualmente/i);
  assert.equal(readFileSync(log, "utf8"), "auth status\n");
  rmSync(log);
  // A kit without a repository for proposals never calls gh: it prints the text to send.
  writeFileSync(installation, JSON.stringify({ origin: "https://oiksys.example", proposals: null }));
  const nowhere = inTerminal({ env, input: "s\n", encoding: "utf8" });
  assert.equal(nowhere.status, 0, nowhere.stdout);
  assert.match(nowhere.stdout, /quien administra tu OikSys/);
  assert.doesNotMatch(nowhere.stdout, /gh issue create/);
  assert.equal(existsSync(log), false, "without a repository it does not call gh");
  // A tool that already is a repository is not proposed again, also when its path goes through a link.
  assert.equal(spawnSync("git", ["init", "-q", tool]).status, 0);
  const link = path.join(dir, "link");
  symlinkSync(tool, link);
  for (const folder of [tool, link]) assert.match(execute("proponer", folder).stdout, /ya tiene repositorio/);
});
