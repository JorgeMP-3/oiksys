import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { crc32, inflateRawSync } from "node:zlib";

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
// The files of a zip, read by its list at the end, as any program that opens one does.
function unzip(bytes) {
  const end = bytes.lastIndexOf("PK\x05\x06"), files = new Map();
  for (let i = 0, at = bytes.readUInt32LE(end + 16); i < bytes.readUInt16LE(end + 10); i++) {
    const long = bytes.readUInt16LE(at + 28), name = bytes.toString("utf8", at + 46, at + 46 + long), from = bytes.readUInt32LE(at + 42) + 30 + long;
    const content = inflateRawSync(bytes.subarray(from, from + bytes.readUInt32LE(at + 20)));
    assert.equal(bytes.readUInt32LE(at + 16), crc32(content), name);
    files.set(name, content);
    at += 46 + long;
  }
  return files;
}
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
  const log = path.join(dir, "gh-log"), seen = path.join(dir, "seen-by-the-tool");
  stub("pnpm", `[ "$1" = --version ] || printf '%s' "$GH_TOKEN$GITHUB_TOKEN" >> '${seen}'\nif [ "$1" = "run" ] && [ "$2" = "build" ]; then mkdir -p dist; echo "<!doctype html>" > dist/index.html; fi\nexit 0`);
  stub("gh", `printf '%s\\n' "$*" >> '${log}'\nif [ "$1" = --version ]; then exit 0; fi\nif [ "$1" = auth ]; then [ "$GH_FAKE_FAIL" != 1 ]; exit; fi\nwhile [ "$1" != "--body-file" ]; do shift; done\ncat "$2" >> '${log}'`);
  const installation = path.join(dir, "installation.json");
  writeFileSync(installation, JSON.stringify({ origin: "https://oiksys.example", proposals: "example-company/devkit" }));
  const home = path.join(dir, "home");
  const env = { ...process.env, HOME: home, PATH: `${fakeBin}:${process.env.PATH}`, OIKSYS_KIT_INSTALLATION: installation, GH_TOKEN: "invented", GITHUB_TOKEN: "invented" };
  const sent = path.join(kit, "propuestas", `${toolName}-0.1.0.zip`);
  const execute = (...args) => spawnSync(process.execPath, [cli, ...args], { env, encoding: "utf8" });
  t.after(() => { rmSync(sent, { force: true }); rmSync(tool, { recursive: true, force: true }); rmSync(dir, { recursive: true, force: true }); });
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
  assert.equal(readFileSync(seen, "utf8"), "", "the programs of the tool and its packages do not get the sign-in to GitHub");
  assert.match(result.stdout, /bff\.my-clients v1: ninguno/);
  assert.match(result.stdout, /gh issue create -R example-company\/devkit/);
  assert.equal(existsSync(log), false, "--seco does not call gh");
  assert.equal(existsSync(sent), false, "--seco leaves no file");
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
  assert.match(readFileSync(log, "utf8"), /bff\.my-clients v1: ninguno/);
  rmSync(log);
  const failed = inTerminal({ env: { ...env, GH_FAKE_FAIL: "1" }, input: "s\n", encoding: "utf8" });
  assert.equal(failed.status, 0, failed.stdout);
  assert.match(failed.stdout, /puedes proponerla manualmente/i);
  assert.equal(readFileSync(log, "utf8"), "auth status\n");
  rmSync(log);
  // A kit without a repository for proposals never calls gh: it leaves the file to send, and says to whom.
  writeFileSync(installation, JSON.stringify({ origin: "https://oiksys.example", proposals: null, administrator: { name: "Olga Ejemplo", mail: "olga@oiksys.example" } }));
  assert.match(execute("proponer", tool).stdout, /Olga Ejemplo \(olga@oiksys\.example\)/);
  writeFileSync(installation, JSON.stringify({ origin: "https://oiksys.example", proposals: null }));
  const nowhere = inTerminal({ env, input: "s\n", encoding: "utf8" });
  assert.equal(nowhere.status, 0, nowhere.stdout);
  assert.match(nowhere.stdout, /quien administra vuestro OikSys/);
  assert.ok(nowhere.stdout.includes(sent), "it says where the file is");
  assert.doesNotMatch(nowhere.stdout, /gh issue create/);
  assert.equal(existsSync(log), false, "without a repository it does not call gh");
  // What is in the person's folder and is not of the tool stays there, and they are told.
  for (const [file, text] of [["clientes.csv", "cliente;gasto"], [".claude/settings.local.json", "{}"], [".npmrc", "color=false"], ["notas/reunion.md", "x"], ["src/.DS_Store", "x"], ["src/datos.xlsx", "x"],
    ["node_modules/x/index.js", "x"], ["dist/index.html", "old"], ["public/icon.svg", "<svg/>"], ["src/util/días.ts", "export {};"]]) {
    mkdirSync(path.dirname(path.join(tool, file)), { recursive: true }); writeFileSync(path.join(tool, file), text);
  }
  const packed = execute("proponer", tool);
  assert.equal(packed.status, 0, packed.stdout + packed.stderr);
  for (const name of ["clientes.csv", ".claude/", ".npmrc", "notas/", "src/.DS_Store", "src/datos.xlsx"]) assert.ok(packed.stdout.includes(`\n  ${name}\n`), name);
  const files = unzip(readFileSync(sent)), names = [...files.keys()];
  assert.ok(names.every((name) => name.startsWith(toolName + "/")));
  for (const name of ["PROPUESTA.md", "oiksys-modulo.json", "index.html", "package.json", "pnpm-lock.yaml", "src/App.tsx", "src/util/días.ts", "public/icon.svg", "blocks/home.html", "oiksys/client/read.ts", "oiksys/LICENSE", "oiksys/ui/LICENSE"])
    assert.ok(names.includes(`${toolName}/${name}`), name);
  assert.deepEqual(names.filter((name) => /node_modules|\/dist\/|\.git\/|\.env|\.claude|\.npmrc|DS_Store|clientes|notas|xlsx/.test(name)), []);
  for (const name of names.filter((one) => !one.endsWith("PROPUESTA.md"))) assert.deepEqual(files.get(name), readFileSync(path.join(tool, name.slice(toolName.length + 1))), name);
  const text = files.get(`${toolName}/PROPUESTA.md`).toString();
  assert.match(text, /Dueño: Persona de prueba \(persona@example\.com\)/);
  assert.match(text, /Comprobando test-cli-/);
  for (const own of [kit, os.tmpdir(), home]) assert.ok(!text.includes(own), `the text does not say ${own}`);
  // Nothing is left when the folder has a secret, or a file says where it was on this computer.
  for (const [file, content, said] of [[".env", "A=1", /\.env/], ["README.md", `cd ${home}/kit`, /README\.md/]]) {
    rmSync(sent, { force: true });
    const before = existsSync(path.join(tool, file)) ? readFileSync(path.join(tool, file)) : null;
    writeFileSync(path.join(tool, file), content);
    const refused = execute("proponer", tool);
    assert.equal(refused.status, 1, file); assert.match(refused.stderr, said); assert.equal(existsSync(sent), false, file);
    if (before) writeFileSync(path.join(tool, file), before); else rmSync(path.join(tool, file));
  }
  // A tool that already is a repository, as whoever goes on with it on another computer has it, is proposed the same.
  assert.equal(spawnSync("git", ["init", "-q", tool]).status, 0);
  assert.match(execute("proponer", tool).stdout, /en un solo archivo/);
});
