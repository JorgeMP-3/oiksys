#!/usr/bin/env node
// ./devkit — create, try and check tools for OikSys. No dependencies: only Node 24.
import { cpSync, existsSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { cargarCatalogo } from "../catalogo/catalogo.mjs";
import { comprobar } from "../comprobar/comprobar.mjs";
import { arrancar } from "../simulador/servidor.mjs";
import { environment } from "./entorno.mjs";
import { propose } from "./proponer.mjs";
import { DEVKIT, preparar } from "./preparar.mjs";

const AYUDA = `Uso: ./devkit <orden> …

  entorno                              Comprueba lo necesario para empezar
  proponer <carpeta> [--seco]          Comprueba y prepara la propuesta de una herramienta
  crear <nombre> [--completo [--alcance persona|herramienta|cliente]] [--titulo "Título"]   Saca una herramienta nueva de la plantilla en herramientas/<nombre>/
  preparar <carpeta> [--no-publicadas]  (Re)escribe su carpeta oiksys/: ui, cliente y tipos del catálogo
  simular [carpeta …] [--puerto 4810]  Sirve builds sin caja; para probar lecturas usa pnpm dev
  comprobar <carpeta> [--rapido] [--renombrar]  Lo que se mira antes de proponerla (--rapido: sin instalar ni pruebas)
  catalogo                             Las capacidades que puede leer una herramienta

Más en README.md y AGENTS.md.`;

const NOMBRE = /^[a-z][a-z0-9-]{1,30}[a-z0-9]$/;
const RESERVADOS = new Set(["anuncios", "crm", "equipo", "tableros", "issues", "api", "internal", "m", "admin", "auth", "nexo", "_shell"]);

function opcion(args, nombre) {
  const i = args.indexOf(nombre);
  if (i < 0) return undefined;
  const v = args[i + 1];
  args.splice(i, 2);
  return v;
}

function textos(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return ["node_modules", "dist", "oiksys"].includes(e.name) ? [] : textos(p);
    return [p];
  });
}

function crear(args) {
  const titulo = opcion(args, "--titulo");
  const scope = opcion(args, "--alcance");
  const full = args.includes("--completo");
  if (full) args.splice(args.indexOf("--completo"), 1);
  if ((scope && (!full || !["persona", "herramienta", "cliente"].includes(scope))) || args.length !== 1) { console.error("Uso: ./devkit crear <nombre> [--completo [--alcance persona|herramienta|cliente]] [--titulo título]"); return 2; }
  const [nombre] = args;
  if (!nombre || !NOMBRE.test(nombre) || RESERVADOS.has(nombre)) {
    console.error("El nombre va en minúsculas, con guiones, de 3 a 32 caracteres, y no puede ser uno reservado (anuncios, crm…).");
    return 2;
  }
  const destino = path.join(DEVKIT, "herramientas", nombre);
  if (existsSync(destino)) {
    console.error(`Ya existe ${path.relative(process.cwd(), destino)}.`);
    return 2;
  }
  const plantilla = path.join(DEVKIT, "plantillas", full ? "modulo-completo" : "herramienta-ligera");
  cpSync(plantilla, destino, { recursive: true, filter: (f) => !/[\\/](node_modules|dist|oiksys)([\\/]|$)/.test(path.relative(plantilla, f)) });
  const visible = titulo ?? nombre.replace(/-/g, " ").replace(/^./, (c) => c.toUpperCase());
  for (const f of textos(destino)) {
    const t = readFileSync(f, "utf8");
    const n = t.replaceAll("mi-herramienta", nombre).replaceAll("Mi herramienta", visible);
    if (n !== t) writeFileSync(f, n);
  }
  if (full && scope) {
    const file = path.join(destino, "oiksys-modulo.json");
    const manifest = JSON.parse(readFileSync(file, "utf8"));
    manifest.datos_propios.alcance = scope;
    if (scope === "cliente") manifest.datos_propios.clientes_de = "anuncios";
    writeFileSync(file, JSON.stringify(manifest, null, 2) + "\n");
  }
  preparar(destino);
  console.log(`Hecha: herramientas/${nombre}/

  cd herramientas/${nombre}
  pnpm install --frozen-lockfile     # las dependencias, fijadas por el lockfile
  pnpm dev                           # la abre contra el simulador de OikSys
  ../../devkit comprobar .           # lo que se mira antes de proponerla

Rellena oiksys-modulo.json (descripción y dueño) antes de proponerla.`);
  if (!environment()) console.warn("Aviso: puedes crear la herramienta, pero necesitas corregir el entorno para probarla.");
  return 0;
}

async function simular(args) {
  const puerto = Number(opcion(args, "--puerto") ?? process.env.OIKSYS_SIM_PUERTO ?? 4810);
  for (const d of args) {
    if (!existsSync(path.join(d, "oiksys-modulo.json"))) {
      console.error(`${d}: no tiene oiksys-modulo.json`);
      return 2;
    }
    if (!existsSync(path.join(d, "dist", "index.html"))) console.warn(`${d}: sin build todavía (pnpm build); la sirvo cuando lo tenga.`);
  }
  const { url } = await arrancar({ puerto, herramientas: args });
  console.log(`Simulador de OikSys en ${url}/_sim/ · datos sintéticos · Ctrl+C para parar`);
  for (const d of args) console.log(`  ${url}/m/${JSON.parse(readFileSync(path.join(d, "oiksys-modulo.json"), "utf8")).nombre}/`);
  await new Promise(() => {});
}

function catalogo() {
  const { documento, capacidades } = cargarCatalogo();
  console.log(`Catálogo ${documento.info.version} (${documento.info["x-oiksys-catalogo"]})\n`);
  for (const c of capacidades) {
    console.log(`${c.id}  v${c.version}  ${c.estabilidad}`);
    console.log(`  ${c.metodo} ${c.ruta}`);
    console.log(`  permisos: ${c.permisos.join(", ") || "ninguno (lectura propia)"} · contrato: ${c.contrato}`);
    console.log(`  ${documento.paths[c.ruta].get.summary}\n`);
  }
  return 0;
}

const [orden, ...args] = process.argv.slice(2);
let codigo;
switch (orden) {
  case "entorno": codigo = environment() ? 0 : 1; break;
  case "proponer": {
    const dirs = args.filter((arg) => !arg.startsWith("--"));
    if (dirs.length !== 1 || args.some((arg) => arg.startsWith("--") && arg !== "--seco") || !statSync(dirs[0], { throwIfNoEntry: false })?.isDirectory()) { console.error("Uso: ./devkit proponer <carpeta> [--seco]"); codigo = 2; break; }
    codigo = await propose(path.resolve(dirs[0]), args.includes("--seco"));
    break;
  }
  case "crear": codigo = crear(args); break;
  case "preparar": {
    const dirs = args.filter((arg) => !arg.startsWith("--"));
    if (dirs.length !== 1 || args.some((arg) => arg.startsWith("--") && arg !== "--no-publicadas") || !statSync(dirs[0], { throwIfNoEntry: false })?.isDirectory()) { console.error("Uso: ./devkit preparar <carpeta> [--no-publicadas]"); codigo = 2; break; }
    const dir = path.resolve(dirs[0]);
    preparar(dir, { unpublished: args.includes("--no-publicadas") });
    if (args.includes("--no-publicadas")) writeFileSync(path.join(dir, ".oiksys-dev-unpublished"), "Simulator only; never publish.\n");
    else rmSync(path.join(dir, ".oiksys-dev-unpublished"), { force: true });
    console.log(`${dirs[0]}/oiksys/ al día con este devkit.`);
    codigo = 0;
    break;
  }
  case "simular": codigo = await simular(args); break;
  case "comprobar": {
    const rapido = args.includes("--rapido");
    const renombrar = args.includes("--renombrar");
    const dir = args.find((a) => !a.startsWith("--"));
    if (!dir) { console.error("Uso: ./devkit comprobar <carpeta> [--rapido] [--renombrar]"); codigo = 2; break; }
    codigo = (await comprobar(path.resolve(dir), { rapido, renombrar, informar: console.log })).ok ? 0 : 1;
    break;
  }
  case "catalogo": codigo = catalogo(); break;
  default:
    console.log(AYUDA);
    codigo = orden && !["-h", "--help", "ayuda"].includes(orden) ? 2 : 0;
}
process.exitCode = codigo;
