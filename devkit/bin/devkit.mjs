#!/usr/bin/env node
// ./devkit — create, try and check tools for OikSys. No dependencies: only Node 24.
import { cpSync, existsSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { ADMINISTRATOR, installedModules } from "../installation.mjs";
import { loadCatalogue } from "../catalogue/catalogue.mjs";
import { CLIENT_LIST } from "../modules/catalogue.mjs";
import { check } from "../check/check.mjs";
import { start } from "../simulator/server.mjs";
import { environment, run } from "./environment.mjs";
import { propose } from "./propose.mjs";
import { save } from "./save.mjs";
import { resume } from "./continue.mjs";
import { forward } from "./forward.mjs";
import { DEVKIT, prepare } from "./prepare.mjs";
import es from "./es.mjs";

const NAME = /^[a-z][a-z0-9-]{1,30}[a-z0-9]$/;

function option(args, name) {
  const i = args.indexOf(name);
  if (i < 0) return undefined;
  const v = args[i + 1];
  args.splice(i, 2);
  return v;
}

function textFiles(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return ["node_modules", "dist", "oiksys"].includes(e.name) ? [] : textFiles(p);
    return [p];
  });
}

function create(args) {
  const title = option(args, "--titulo");
  const scope = option(args, "--alcance");
  const full = args.includes("--completo");
  if (full) args.splice(args.indexOf("--completo"), 1);
  if ((scope && (!full || !["persona", "herramienta", "cliente"].includes(scope))) || args.length !== 1) { console.error(es.usageCreate); return 2; }
  const [name] = args;
  if (!name || !NAME.test(name) || installedModules().reserved.has(name)) {
    console.error(es.nameRules);
    return 2;
  }
  const destination = path.join(DEVKIT, "herramientas", name);
  if (existsSync(destination)) {
    console.error(es.exists(path.relative(process.cwd(), destination)));
    return 2;
  }
  const template = path.join(DEVKIT, "templates", full ? "full-module" : "light-tool");
  cpSync(template, destination, { recursive: true, filter: (f) => !/[\\/](node_modules|dist|oiksys)([\\/]|$)/.test(path.relative(template, f)) });
  if (scope === "cliente") cpSync(path.join(DEVKIT, "screens/clients"), path.join(destination, "src"), { recursive: true }); // the rows of all of them, with their names
  // The sample name and title of the template give way to the ones of this tool.
  const sample = JSON.parse(readFileSync(path.join(template, "oiksys-modulo.json"), "utf8"));
  const visible = title ?? name.replace(/-/g, " ").replace(/^./, (c) => c.toUpperCase());
  for (const f of textFiles(destination)) {
    const t = readFileSync(f, "utf8");
    const n = t.replaceAll(sample.nombre, name).replaceAll(sample.titulo, visible);
    if (n !== t) writeFileSync(f, n);
  }
  if (full && scope) {
    const file = path.join(destination, "oiksys-modulo.json");
    const manifest = JSON.parse(readFileSync(file, "utf8"));
    manifest.datos_propios.alcance = scope;
    if (scope === "cliente") {
      manifest.datos_propios.clientes_de = CLIENT_LIST;
      manifest.capacidades = [{ id: "bff.my-clients", version: "1" }];
    }
    writeFileSync(file, JSON.stringify(manifest, null, 2) + "\n");
  }
  prepare(destination);
  console.log(es.created(name));
  if (!environment()) console.warn(es.createdButEnvironment);
  return 0;
}

async function simulate(args) {
  const port = Number(option(args, "--puerto") ?? process.env.OIKSYS_SIM_PUERTO ?? 4810);
  for (const d of args) {
    if (!existsSync(path.join(d, "oiksys-modulo.json"))) {
      console.error(es.noManifest(d));
      return 2;
    }
    if (!existsSync(path.join(d, "dist", "index.html"))) console.warn(es.noBuildYet(d));
  }
  const { url } = await start({ port, tools: args });
  console.log(es.simulatorAt(url));
  for (const d of args) console.log(`  ${url}/m/${JSON.parse(readFileSync(path.join(d, "oiksys-modulo.json"), "utf8")).nombre}/`);
  await new Promise(() => {});
}

function catalogue() {
  const { document, capabilities } = loadCatalogue();
  console.log(es.catalogueTitle(document.info.version, document.info["x-oiksys-catalogo"]));
  for (const c of capabilities) {
    console.log(`${c.id}  v${c.version}  ${c.estabilidad}`);
    console.log(`  ${c.metodo} ${c.ruta}`);
    console.log(es.capability(c.permisos.join(", ") || es.ownRead, c.contrato));
    console.log(`  ${es.capabilities[c.id]}\n`);
  }
  return 0;
}

const [command, ...args] = process.argv.slice(2);
let code;
switch (command) {
  case "entorno": code = environment() ? 0 : 1; break;
  case "cuenta":
    console.log(es.account(ADMINISTRATOR, run("gh", ["--version"]).status === 0));
    code = 0;
    break;
  case "continuar": {
    const local = option(args, "--reunir");
    if (args.length !== 2 || (!local && process.argv.includes("--reunir"))) { console.error(es.usageResume); code = 2; break; }
    code = await resume(path.resolve(args[0]), path.resolve(args[1]), local && path.resolve(local));
    break;
  }
  case "entregar":
  case "guardar": {
    const archive = command === "entregar", by = archive ? option(args, "--por") : undefined;
    const [input, flag, approved] = args;
    if ((archive && process.argv.includes("--por") && !by) || ![1, 3].includes(args.length) || (args.length === 3 && (flag !== "--confirmar" || !approved)) ||
        (!archive && !statSync(input, { throwIfNoEntry: false })?.isDirectory())) { console.error(archive ? es.usageForward : es.usageSave); code = 2; break; }
    code = await (archive ? forward : save)(path.resolve(input), approved, by);
    break;
  }
  case "proponer": {
    const asked = args.includes("--entregar"), shown = option(args, "--entregar");
    const requested = option(args, "--solicita"), by = option(args, "--por");
    const dirs = args.filter((arg) => !arg.startsWith("--")), fileOnly = args.includes("--archivo"), dry = args.includes("--seco");
    if ((process.argv.includes("--solicita") && !requested) || (process.argv.includes("--por") && !by)
      || dirs.length !== 1 || args.length !== 1 + Number(fileOnly || dry) || (asked && (!shown || fileOnly || dry || requested || by))
      || !statSync(dirs[0], { throwIfNoEntry: false })?.isDirectory()) { console.error(es.usagePropose); code = 2; break; }
    code = await propose(path.resolve(dirs[0]), { dry, fileOnly, approved: shown, requested, by });
    break;
  }
  case "crear": code = create(args); break;
  case "preparar": {
    const dirs = args.filter((arg) => !arg.startsWith("--"));
    if (dirs.length !== 1 || args.some((arg) => arg.startsWith("--") && arg !== "--no-publicadas") || !statSync(dirs[0], { throwIfNoEntry: false })?.isDirectory()) { console.error(es.usagePrepare); code = 2; break; }
    const dir = path.resolve(dirs[0]);
    prepare(dir, { unpublished: args.includes("--no-publicadas") });
    if (args.includes("--no-publicadas")) writeFileSync(path.join(dir, ".oiksys-dev-unpublished"), "Simulator only; never publish.\n");
    else rmSync(path.join(dir, ".oiksys-dev-unpublished"), { force: true });
    console.log(es.prepared(dirs[0]));
    code = 0;
    break;
  }
  case "simular": code = await simulate(args); break;
  case "comprobar": {
    const quick = args.includes("--rapido");
    const rename = args.includes("--renombrar");
    const dir = args.find((a) => !a.startsWith("--"));
    if (!dir) { console.error(es.usageCheck); code = 2; break; }
    code = (await check(path.resolve(dir), { quick, rename, report: console.log })).ok ? 0 : 1;
    break;
  }
  case "catalogo": code = catalogue(); break;
  default:
    console.log(es.help);
    code = command && !["-h", "--help", "ayuda"].includes(command) ? 2 : 0;
}
process.exitCode = code;
