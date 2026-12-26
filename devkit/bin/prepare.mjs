// A tool's `oiksys/` folder: what the kit writes and nobody edits (ui, client, server, vite and tests).
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync, existsSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadCatalogue } from "../catalogue/catalogue.mjs";
import { clientFiles } from "../client/generate.mjs";
import es from "./es.mjs";

export const DEVKIT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const NOT_COPIED = new Set(["tokens-shell.css"]); // served by the shell, not by the tool

function listFiles(dir, base = dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? listFiles(p, base) : [path.relative(base, p)];
  });
}

/**
 * {path inside oiksys/: content} of what has to be there. `wanted` are the capabilities of the manifest: when the
 * catalogue has several versions of one, the tool gets the types of the version it asks for.
 */
export function oiksysFiles(catalogue = loadCatalogue(), options = {}) {
  const f = {};
  const versions = new Map((Array.isArray(options.wanted) ? options.wanted : []).filter(c => c && typeof c === 'object').map(c => [c.id, c.version]));
  const selected = new Map();
  for (const cap of catalogue.capabilities) {
    const previous = selected.get(cap.id), wanted = versions.get(cap.id);
    if (!previous || cap.version === wanted || (previous.version !== wanted && Number(cap.version) > Number(previous.version))) selected.set(cap.id, cap);
  }
  catalogue = { ...catalogue, capabilities: [...selected.values()] };
  for (const n of ["README.md", "LICENSE", "vite.mjs", "testing.mjs", "es.mjs"]) f[n] = readFileSync(path.join(DEVKIT, "base", n));
  const ui = path.join(DEVKIT, "ui");
  for (const rel of listFiles(ui)) if (!NOT_COPIED.has(rel)) f[path.join("ui", rel)] = readFileSync(path.join(ui, rel));
  for (const [n, c] of Object.entries(clientFiles(catalogue, options))) f[path.join("client", n)] = Buffer.from(c);
  for (const rel of listFiles(path.join(DEVKIT, "server"))) f[path.join("server", rel)] = readFileSync(path.join(DEVKIT, "server", rel));
  return f;
}

/** Write oiksys/ in a tool's folder, from scratch. */
export function prepare(dir, options = {}) {
  const destination = path.join(dir, "oiksys");
  const manifest = JSON.parse(readFileSync(path.join(dir, 'oiksys-modulo.json'), 'utf8'));
  rmSync(destination, { recursive: true, force: true });
  for (const [rel, content] of Object.entries(oiksysFiles(undefined, { ...options, wanted: manifest.capacidades }))) {
    mkdirSync(path.dirname(path.join(destination, rel)), { recursive: true });
    writeFileSync(path.join(destination, rel), content);
  }
}

/** Differences between a tool's oiksys/ and the kit's: [] if they match. */
export function oiksysDifferences(dir) {
  const destination = path.join(dir, "oiksys");
  if (!existsSync(destination) || !statSync(destination).isDirectory()) return [es.folderMissing];
  let manifest;
  try { manifest = JSON.parse(readFileSync(path.join(dir, 'oiksys-modulo.json'), 'utf8')); } catch { manifest = {}; }
  const expected = oiksysFiles(undefined, { wanted: manifest?.capacidades });
  const present = new Set(listFiles(destination));
  const out = [];
  for (const [rel, content] of Object.entries(expected)) {
    if (!present.has(rel)) out.push(es.fileMissing(rel));
    else if (!readFileSync(path.join(destination, rel)).equals(content)) out.push(es.fileChanged(rel));
    present.delete(rel);
  }
  for (const rel of present) out.push(es.fileExtra(rel));
  return out;
}
