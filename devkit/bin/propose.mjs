// `./devkit proponer`: checks a tool and leaves one file with it and its text, to send. It sends nothing without a yes on
// the terminal. What is checked is a copy with only what goes in the file: what arrives is what passed.
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { createInterface } from "node:readline/promises";
import { stdin, stdout } from "node:process";
import { loadCatalogue } from "../catalogue/catalogue.mjs";
import { check } from "../check/check.mjs";
import { DEVKIT } from "./prepare.mjs";
import { run } from "./environment.mjs";
import { ADMINISTRATOR, PROPOSALS } from "../installation.mjs";
import { packed, withHome } from "./pack.mjs";
import { zip } from "./zip.mjs";
import es from "./es.mjs";

export async function propose(dir, dry) {
  // The folder as it is: what is wrong in it is said before anything is copied, also in what would stay out.
  const first = [];
  if (!(await check(dir, { quick: true, report: (line) => first.push(line) })).ok) { console.error(first.join("\n")); return 1; }
  const manifest = JSON.parse(readFileSync(path.join(dir, "oiksys-modulo.json"), "utf8"));
  const template = JSON.parse(readFileSync(path.join(DEVKIT, "templates/light-tool/oiksys-modulo.json"), "utf8"));
  // The check already refuses the sample texts, except in a personal tool, which goes no further than this.
  if (!manifest.descripcion.trim() || manifest.descripcion === template.descripcion || !manifest.dueno.nombre.trim() || !manifest.dueno.correo.trim() || manifest.dueno.nombre === template.dueno.nombre || manifest.dueno.correo === template.dueno.correo) {
    console.error(es.fillIn);
    return 1;
  }
  if (manifest.publicacion.nivel === "personal") {
    console.error(es.personalOnly);
    return 1;
  }
  // Empty at the root of a repository, also when the path goes through a link.
  const prefix = run("git", ["rev-parse", "--show-prefix"], { cwd: dir });
  if (prefix.status === 0 && !prefix.stdout.trim()) {
    console.log(es.alreadyRepository);
    return 0;
  }
  const { files, left } = packed(dir), personal = withHome(dir, files);
  if (personal.length) { console.error(es.homeInside(personal)); return 1; }
  const contents = files.map((file) => [file, readFileSync(path.join(dir, file))]);
  const lines = [], copy = realpathSync(mkdtempSync(path.join(os.tmpdir(), "oiksys-propose-")));
  try {
    for (const [file, content] of contents) { mkdirSync(path.dirname(path.join(copy, file)), { recursive: true }); writeFileSync(path.join(copy, file), content); }
    // The first line names the folder: whoever receives the text needs the name of the tool, not where it was.
    const report = (line) => { const said = line.replaceAll(copy, manifest.nombre); lines.push(said); console.log(said); };
    if (!(await check(copy, { report })).ok) { if (left.length) console.error(es.leftOut(left)); return 1; }
  } finally { rmSync(copy, { recursive: true, force: true }); }
  const commit = run("git", ["-C", DEVKIT, "rev-parse", "HEAD"]);
  const kit = commit.status === 0 ? commit.stdout.trim() : es.unknownKit;
  const caps = loadCatalogue().capabilities;
  const capabilities = manifest.capacidades.map((cap) => {
    const info = caps.find((item) => item.id === cap.id);
    return `- ${cap.id} v${cap.version}: ${info.permisos.join(", ") || es.noPermissions}`;
  }).join("\n") || es.noCapabilities;
  const body = es.proposal(manifest, manifest.publicacion.roles?.join(", ") || es.notApplicable, kit, capabilities, lines.join("\n"));
  const title = es.issueTitle(manifest.nombre);
  const manual = () => { if (PROPOSALS) console.log(`\n${body}\n${es.byHand(PROPOSALS, title)}`); };
  if (dry) { if (PROPOSALS) manual(); else console.log(`\n${body}`); console.log(es.dry); return 0; }
  const file = path.join(DEVKIT, "propuestas", `${manifest.nombre}-${manifest.version}.zip`);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, zip([[`${manifest.nombre}/PROPUESTA.md`, Buffer.from(body + es.forAdministrator(manifest.nombre))], ...contents.map(([name, content]) => [`${manifest.nombre}/${name}`, content])]));
  console.log(es.fileReady(file, ADMINISTRATOR));
  if (left.length) console.log(es.leftOut(left));
  if (!PROPOSALS || !stdin.isTTY || !stdout.isTTY) { manual(); return 0; }
  console.log(`\n${body}`);
  const prompt = createInterface({ input: stdin, output: stdout });
  const answer = await prompt.question(es.question);
  prompt.close();
  if (!/^s(?:i|í)?$/i.test(answer.trim())) { console.log(es.notCreated); return 0; }
  if (run("gh", ["auth", "status"]).status !== 0) {
    console.log(es.noSession);
    manual();
    return 0;
  }
  const tmp = mkdtempSync(path.join(os.tmpdir(), "oiksys-propose-"));
  try {
    const issue = path.join(tmp, "issue.md");
    writeFileSync(issue, body);
    const created = run("gh", ["issue", "create", "-R", PROPOSALS, "--title", title, "--body-file", issue], { stdio: "inherit" });
    if (created.status !== 0) { console.error(es.createFailed); return 1; }
    console.log(es.attach(file));
    return 0;
  } finally { rmSync(tmp, { recursive: true, force: true }); }
}
