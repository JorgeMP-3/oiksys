// `./devkit proponer`: checks a tool and prepares its proposal. It sends nothing without a yes on the terminal.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { createInterface } from "node:readline/promises";
import { stdin, stdout } from "node:process";
import { loadCatalogue } from "../catalogue/catalogue.mjs";
import { check } from "../check/check.mjs";
import { DEVKIT } from "./prepare.mjs";
import { run } from "./environment.mjs";
import { PROPOSALS } from "../installation.mjs";
import es from "./es.mjs";

export async function propose(dir, dry) {
  const lines = [];
  const result = await check(dir, { report: (line) => { lines.push(line); console.log(line); } });
  if (!result.ok) return 1;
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
  const commit = run("git", ["-C", DEVKIT, "rev-parse", "HEAD"]);
  const kit = commit.status === 0 ? commit.stdout.trim() : es.unknownKit;
  const caps = loadCatalogue().capabilities;
  const capabilities = manifest.capacidades.map((cap) => {
    const info = caps.find((item) => item.id === cap.id);
    return `- ${cap.id} v${cap.version}: ${info.permisos.join(", ") || es.noPermissions}`;
  }).join("\n") || es.noCapabilities;
  const body = es.proposal(manifest, manifest.publicacion.roles?.join(", ") || es.notApplicable, kit, capabilities, lines.join("\n"));
  const title = es.issueTitle(manifest.nombre);
  const manual = () => console.log(`\n${body}\n` + (PROPOSALS
    ? es.byHand(PROPOSALS, title)
    : es.sendToAdministrator));
  if (!PROPOSALS || dry || !stdin.isTTY || !stdout.isTTY) { manual(); return 0; }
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
    const file = path.join(tmp, "issue.md");
    writeFileSync(file, body);
    const created = run("gh", ["issue", "create", "-R", PROPOSALS, "--title", title, "--body-file", file], { stdio: "inherit" });
    if (created.status !== 0) { console.error(es.createFailed); return 1; }
    return 0;
  } finally { rmSync(tmp, { recursive: true, force: true }); }
}
