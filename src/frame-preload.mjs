// A frame page asks its entry script, which imports others, which import others: on a first visit every level
// of that chain is one more round trip before the menu is painted. The build names the whole chain in the
// document, so the browser asks for every module at once (#946).
import { readFile } from "node:fs/promises";
import { join } from "node:path";

const ENTRY = /<script type="module" src="(\/_frame\/v1\/[^"]+)"><\/script>/g;
// Only what the module asks for when it loads: `from "…"` and a bare `import "…"`. An import() is asked when
// it is used, and is left out with everything only it reaches.
const STATIC = /(?:\bfrom\s*|^\s*import\s*)(["'])(\.{1,2}\/[^"'\n]+)\1/gm;
const ORIGIN = "http://build.invalid";

// The addresses the browser will ask for under `entry`, exactly as it resolves them (path and ?v=<hash>),
// nearest level first. The entry is not one of them: the document already asks for it.
export async function staticGraph(outDir, entry) {
  const first = new URL(entry, ORIGIN).href, seen = new Set([first]), queue = [first];
  for (const address of queue) {
    const source = await readFile(join(outDir, decodeURIComponent(new URL(address).pathname)), "utf8");
    for (const [, , specifier] of source.matchAll(STATIC)) {
      const next = new URL(specifier, address).href;
      if (!seen.has(next)) { seen.add(next); queue.push(next); }
    }
  }
  return queue.slice(1).map((address) => address.slice(ORIGIN.length));
}

// The document with one <link rel="modulepreload"> for each module of its entry script's static graph, right
// before the entry script.
export async function withPreloads(html, outDir) {
  let out = html;
  for (const [tag, entry] of html.matchAll(ENTRY)) {
    const links = (await staticGraph(outDir, entry)).map((href) => `<link rel="modulepreload" href="${href}">\n`).join("");
    out = out.replace(tag, links + tag);
  }
  return out;
}
