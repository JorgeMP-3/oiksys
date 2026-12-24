// A tool's `oiksys/` folder: what the kit writes and nobody edits (ui, cliente, vite and tests).
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync, existsSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { cargarCatalogo } from "../catalogo/catalogo.mjs";
import { ficherosCliente } from "../cliente/generar.mjs";

export const DEVKIT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const FUERA_DE_LA_COPIA = new Set(["tokens-shell.css"]); // served by the shell, not by the tool

function listar(dir, base = dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? listar(p, base) : [path.relative(base, p)];
  });
}

/** {path inside oiksys/: content} of what has to be there. */
export function ficherosOiksys(catalogo = cargarCatalogo(), options = {}) {
  const f = {};
  const versions = new Map((Array.isArray(options.capacidades) ? options.capacidades : []).filter(c => c && typeof c === 'object').map(c => [c.id, c.version]));
  const selected = new Map();
  for (const cap of catalogo.capacidades) {
    const previous = selected.get(cap.id), wanted = versions.get(cap.id);
    if (!previous || cap.version === wanted || (previous.version !== wanted && Number(cap.version) > Number(previous.version))) selected.set(cap.id, cap);
  }
  catalogo = { ...catalogo, capacidades: [...selected.values()] };
  for (const n of ["LEEME.md", "LICENSE", "vite.mjs", "pruebas.mjs"]) f[n] = readFileSync(path.join(DEVKIT, "base", n));
  const ui = path.join(DEVKIT, "ui");
  for (const rel of listar(ui)) if (!FUERA_DE_LA_COPIA.has(rel)) f[path.join("ui", rel)] = readFileSync(path.join(ui, rel));
  for (const [n, c] of Object.entries(ficherosCliente(catalogo, options))) f[path.join("cliente", n)] = Buffer.from(c);
  for (const rel of listar(path.join(DEVKIT, "servidor"))) f[path.join("servidor", rel)] = readFileSync(path.join(DEVKIT, "servidor", rel));
  return f;
}

/** Write oiksys/ in a tool's folder, from scratch. */
export function preparar(dir, options = {}) {
  const destino = path.join(dir, "oiksys");
  const manifest = JSON.parse(readFileSync(path.join(dir, 'oiksys-modulo.json'), 'utf8'));
  rmSync(destino, { recursive: true, force: true });
  for (const [rel, contenido] of Object.entries(ficherosOiksys(undefined, { ...options, capacidades: manifest.capacidades }))) {
    mkdirSync(path.dirname(path.join(destino, rel)), { recursive: true });
    writeFileSync(path.join(destino, rel), contenido);
  }
}

/** Differences between a tool's oiksys/ and the kit's: [] if they match. */
export function diferenciasOiksys(dir) {
  const destino = path.join(dir, "oiksys");
  if (!existsSync(destino) || !statSync(destino).isDirectory()) return ["falta la carpeta oiksys/"];
  let manifest;
  try { manifest = JSON.parse(readFileSync(path.join(dir, 'oiksys-modulo.json'), 'utf8')); } catch { manifest = {}; }
  const esperado = ficherosOiksys(undefined, { capacidades: manifest?.capacidades });
  const hay = new Set(listar(destino));
  const out = [];
  for (const [rel, contenido] of Object.entries(esperado)) {
    if (!hay.has(rel)) out.push(`falta oiksys/${rel}`);
    else if (!readFileSync(path.join(destino, rel)).equals(contenido)) out.push(`oiksys/${rel} no coincide`);
    hay.delete(rel);
  }
  for (const rel of hay) out.push(`oiksys/${rel} sobra`);
  return out;
}
