// `./devkit proponer`: checks a tool, leaves one file with it and its text, and, if the company has an organisation for
// them, uploads it to its repository (hand-in.mjs). It uploads nothing without a yes: in the terminal, or with
// `--entregar` and the code of what was shown. What is checked is a copy with only what goes up: what arrives is what passed.
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { createInterface } from "node:readline/promises";
import { stdin, stdout } from "node:process";
import { loadCatalogue } from "../catalogue/catalogue.mjs";
import { check, checkSecrets } from "../check/check.mjs";
import { unresolved } from "./continue.mjs";
import { DEVKIT } from "./prepare.mjs";
import { run } from "./environment.mjs";
import { ADMINISTRATOR, ORIGIN, PROPOSALS, REPOSITORIES } from "../installation.mjs";
import { approvedCopy, handIn, keep, kept, preview, startingPoint } from "./hand-in.mjs";
import { packed, withHome, withPeople } from "./pack.mjs";
import { zip } from "./zip.mjs";
import es from "./es.mjs";

// The built page, as paths of the tool. Vite's own notes stay out: they are never served.
const built = (copy, at = "dist/") => readdirSync(path.join(copy, at), { withFileTypes: true }).flatMap((entry) =>
  entry.name.startsWith(".") ? [] : entry.isDirectory() ? built(copy, `${at}${entry.name}/`) : [at + entry.name]);

// Where whoever administers looks at what has been handed in.
const PAGE = `${ORIGIN}/next/`;

async function yes(question) {
  const prompt = createInterface({ input: stdin, output: stdout });
  const answer = await prompt.question(question);
  prompt.close();
  return /^s(?:i|í)?$/i.test(answer.trim());
}

export async function upload(dir, manifest, tree, point, forwarded) {
  console.log(es.uploading);
  try {
    const { url, again } = await handIn(dir, manifest, tree, { address: REPOSITORIES, point, forwarded });
    console.log(again ? es.handedInAlready(manifest, url, PAGE, forwarded) : es.handedIn(manifest, url, ADMINISTRATOR, PAGE, forwarded));
    return 0;
  } catch (error) {
    if (forwarded && Object.hasOwn(es.forwardingFailed, error.code)) console.error(es.forwardingFailed[error.code](error.detail));
    else if (Object.hasOwn(es.handInFailed, error.code)) console.error(`${es.handInFailed[error.code](error.detail)}\n${es.notHandedIn}`);
    else throw error;
    return 1;
  }
}

export async function propose(dir, { dry = false, approved, fileOnly = false, requested, by } = {}) {
  if (unresolved(dir)) { console.error(es.unresolved); return 1; }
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
  // Only what reads is handed in this way. The rest goes in its file, to be reviewed and published by hand.
  const caps = loadCatalogue().capabilities, actions = manifest.capacidades.some((cap) => caps.find((item) => item.id === cap.id)?.tipo === "accion");
  const toRepository = (Boolean(REPOSITORIES) || fileOnly) && manifest.tipo !== "modulo-completo" && !actions, byFile = REPOSITORIES ? es.onlyReads : es.noRepositories;
  // A change after the preview needs a fresh yes.
  if (approved) {
    const shown = toRepository && approvedCopy(dir, manifest, REPOSITORIES, approved);
    if (!shown) { console.error(toRepository ? es.otherCode : byFile); return 1; }
    return upload(dir, manifest, shown.tree, shown.point);
  }
  const { files, left } = packed(dir), personal = withHome(dir, files);
  if (personal.length) { console.error(es.homeInside(personal)); return 1; }
  const people = toRepository ? withPeople(dir, files, [manifest.dueno.correo, ADMINISTRATOR?.mail]) : [];
  if (people.length) { console.error(es.peopleInside(people)); return 1; }
  const contents = files.map((file) => [file, readFileSync(path.join(dir, file))]);
  let code, point, tree, header = "";
  const lines = [], work = realpathSync(mkdtempSync(path.join(os.tmpdir(), "oiksys-propose-"))), copy = path.join(work, "copy");
  try {
    for (const [file, content] of contents) { mkdirSync(path.dirname(path.join(copy, file)), { recursive: true }); writeFileSync(path.join(copy, file), content); }
    // The first line names the folder: whoever receives the text needs the name of the tool, not where it was.
    const report = (line) => { const said = line.replaceAll(copy, manifest.nombre); lines.push(said); console.log(said); };
    if (!(await check(copy, { report })).ok) { if (left.length) console.error(es.leftOut(left)); return 1; }
    if (toRepository && !dry) {
      const errors = checkSecrets(copy).errors;
      if (errors.length) { console.error(errors.join("\n")); return 1; }
      const page = built(copy);
      if (contents.some(([file, bytes]) => !readFileSync(path.join(copy, file)).equals(bytes))
        || withHome(copy, page).length || withPeople(copy, page, [manifest.dueno.correo, ADMINISTRATOR?.mail]).length) {
        console.error(es.unsafeBuild); return 1;
      }
      const staging = fileOnly ? path.join(work, "staging.git") : undefined;
      tree = kept(manifest, keep(manifest, copy, [...files, ...page], staging), staging);
      try {
        point = startingPoint(dir, manifest.nombre, REPOSITORIES);
        Object.assign(point, { requested: requested ?? point.requested, by: by ?? null });
        code = preview(dir, manifest, tree, REPOSITORIES, point, fileOnly, contents);
      }
      catch (error) {
        if (!Object.hasOwn(es.handInFailed, error.code)) throw error;
        console.error(es.handInFailed[error.code](error.detail));
        return 1;
      }
      const details = Buffer.from(JSON.stringify([point.requested, point.restore])).toString("base64url");
      header = `<!-- oiksys-transfer-v2 ${point.reference} ${tree} ${point.base ?? "-"} ${point.seen ?? "-"} ${point.previous ?? "-"} ${details} -->\n`;
      for (const file of page) contents.push([file, readFileSync(path.join(copy, file))]);
    }
  } finally { rmSync(work, { recursive: true, force: true }); }
  const commit = run("git", ["-C", DEVKIT, "rev-parse", "HEAD"]);
  const kit = commit.status === 0 ? commit.stdout.trim() : es.unknownKit;
  const capabilities = manifest.capacidades.map((cap) => {
    const info = caps.find((item) => item.id === cap.id);
    return `- ${cap.id} v${cap.version}: ${info.permisos.join(", ") || es.noPermissions}`;
  }).join("\n") || es.noCapabilities;
  const body = es.proposal(manifest, manifest.publicacion.roles?.join(", ") || es.notApplicable, kit, capabilities, lines.join("\n"));
  const title = es.issueTitle(manifest.nombre);
  const goesUp = () => console.log(es.goesUp(manifest, REPOSITORIES, files.filter((file) => !file.startsWith("oiksys/")), left));
  const manual = () => { if (PROPOSALS) console.log(`\n${body}\n${es.byHand(PROPOSALS, title)}`); };
  if (dry && toRepository) { console.log(`\n${body}`); goesUp(); console.log(es.dry); return 0; }
  if (dry) { if (PROPOSALS) manual(); else console.log(`\n${body}`); console.log(es.dry); return 0; }
  const file = path.join(DEVKIT, "propuestas", `${manifest.nombre}-${manifest.version}.zip`);
  mkdirSync(path.dirname(file), { recursive: true });
  const note = header + body + (toRepository ? es.forColleague : es.forAdministrator(manifest.nombre));
  writeFileSync(file, zip([[`${manifest.nombre}/PROPUESTA.md`, Buffer.from(note)], ...contents.map(([name, content]) => [`${manifest.nombre}/${name}`, content])]));
  if (fileOnly) {
    console.log(toRepository ? es.sendFile(file, ADMINISTRATOR) : es.fileReady(file, ADMINISTRATOR));
    if (left.length) console.log(es.leftOut(left));
    return 0;
  }
  if (toRepository) {
    goesUp();
    console.log(es.people(point));
    console.log(es.fileInstead(file));
    if (!stdin.isTTY || !stdout.isTTY) { console.log(es.askFirst(path.relative(process.cwd(), path.join(DEVKIT, "devkit")), path.relative(process.cwd(), dir) || ".", code)); return 0; }
    if (!await yes(es.questionUpload)) { console.log(es.notUploaded); return 0; }
    return propose(dir, { approved: code });
  }
  console.log(es.fileReady(file, ADMINISTRATOR));
  console.log(byFile);
  if (left.length) console.log(es.leftOut(left));
  if (!PROPOSALS || !stdin.isTTY || !stdout.isTTY) { manual(); return 0; }
  console.log(`\n${body}`);
  if (!await yes(es.question)) { console.log(es.notCreated); return 0; }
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
