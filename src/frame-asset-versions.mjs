import { readdir, readFile, writeFile } from "node:fs/promises";
import { posix, join } from "node:path";
import { hashOfBytes } from "./asset-hash.mjs";

const FRAME = "/_frame/v1";
// The stylesheets that a script puts in the page, which no document names.
const SHEETS = { [`${FRAME}/bridge.js`]: "bridge.all.css", [`${FRAME}/mount.js`]: "work.css", [`${FRAME}/layer.js`]: "layer.css" };
const IMPORT = /(?:\bfrom\s*|\bimport\(\s*(?:new URL\(\s*)?|^\s*import\s+)(["'])(\.{1,2}\/[\w./-]+\.js)(?:\?v=[0-9a-f]+)?\1/gm;

// Rewrite leaves before hashing their importers. Re-running this on a built predecessor also replaces its old hashes.
export async function versionFrameAssets(outDir, entries) {
  const versions = new Map(), active = new Set();
  async function version(path) {
    if (versions.has(path)) return versions.get(path);
    if (active.has(path)) throw new Error(`Cycle in the frame asset graph at ${path}`);
    active.add(path);
    const file = join(outDir, path);
    let source = await readFile(file, "utf8");
    if (path.endsWith(".js")) {
      const replacements = new Map();
      for (const [match, quote, specifier] of source.matchAll(IMPORT)) {
        const dependency = posix.resolve(posix.dirname(path), specifier);
        replacements.set(match, match.slice(0, match.indexOf(quote) + 1) + `${specifier}?v=${await version(dependency)}${quote}`);
      }
      const css = SHEETS[path], cssVersion = css && await version(`${FRAME}/${css}`);
      if (css) source = source.replace(new RegExp(`sheet\\("${css.replaceAll(".", "\\.")}(?:\\?v=[0-9a-f]+)?"\\)`), `sheet("${css}?v=${cssVersion}")`);
      if (replacements.size) source = source.replace(IMPORT, match => replacements.get(match));
      if (replacements.size || css) await writeFile(file, source);
    }
    const hash = hashOfBytes(source);
    versions.set(path, hash);
    active.delete(path);
    return hash;
  }
  for (const name of await readdir(join(outDir, FRAME))) {
    if (name.endsWith(".js")) await version(`${FRAME}/${name}`);
  }
  for (const path of entries) {
    if (path.endsWith(".js")) await version(path);
  }
  await version("/_shell/v1/shell.js");
  return versions;
}
