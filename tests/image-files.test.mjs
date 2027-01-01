// What each of our images runs has to find inside the image everything that it imports: each one takes only the files that its recipe names.
// On 31 December 2026 the check of the kit began to read a file of the frame, the image of the tools did not have it, and «oiksys tools» stopped
// working in every company. Nothing said so until an installation from zero, a night later.
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import test from "node:test";

const ROOT = new URL("../", import.meta.url).pathname, read = (file) => readFileSync(path.join(ROOT, file), "utf8");
const under = (place) => (statSync(path.join(ROOT, place)).isDirectory() ? readdirSync(path.join(ROOT, place), { recursive: true, withFileTypes: true }).filter((one) => one.isFile()).map((one) => path.relative(ROOT, path.join(one.parentPath, one.name))) : [place]);

/** Each stage of the recipe: its files, by the name that they have inside, and the folders that it takes from another stage, which are not read here. */
function stages(recipe) {
  const all = new Map();
  let now;
  for (const line of recipe.replace(/\\\n\s*/g, " ").split("\n")) {
    const [word, ...rest] = line.trim().split(/\s+/);
    if (word === "FROM") {
      const from = all.get(rest[0]);
      now = { files: new Map(from?.files), made: new Set(from?.made), command: from?.command };
      all.set(rest[2] ?? "", now);
    } else if (word === "CMD") now.command = JSON.parse(rest.join(" "));
    else if (word === "COPY") {
      const other = rest[0].startsWith("--from="), names = rest.filter((one) => !one.startsWith("--")), to = names.pop();
      for (const name of names) {
        const inside = (file) => path.normalize(to.endsWith("/") || to === "." || names.length > 1 ? path.join(to, path.basename(file)) : to);
        if (other) now.made.add(inside(name));
        else if (statSync(path.join(ROOT, name)).isDirectory()) for (const file of under(name)) now.files.set(path.join(to, path.relative(name, file)), file);
        else now.files.set(inside(name), name);
      }
    }
  }
  return all;
}

const IMPORTS = /(?:^|[;}\s])(?:import|export)\s[^"'();]*?from\s*["'](\.[^"']+)["']|(?:^|[;}\s])import\s*["'](\.[^"']+)["']|\bimport\(\s*["'](\.[^"']+)["']\s*\)/g;

/** What is missing in this image, going from file to file: «who imports it: what». */
function missing({ files, made }, starts) {
  const seen = new Set(), lost = new Set(), next = [...starts];
  while (next.length) {
    const file = next.pop();
    if (seen.has(file)) continue;
    seen.add(file);
    for (const [, one, two, three] of read(files.get(file)).replace(/\/\*[^]*?\*\/|^\s*\/\/.*$/gm, "").matchAll(IMPORTS)) {
      if (three && file.startsWith("public/")) continue; // What a file of the pages loads later, it loads in the browser.
      const wanted = path.join(path.dirname(file), one ?? two ?? three);
      if ([...made].some((place) => wanted === place || wanted.startsWith(place + "/"))) continue;
      if (!files.has(wanted)) lost.add(`${file}: ${wanted}`);
      else if (/\.m?js$/.test(wanted)) next.push(wanted);
    }
  }
  assert.ok(seen.size > starts.length, "the imports were followed");
  return [...lost].sort();
}

const all = stages(read("deploy/server/Dockerfile"));

test("the portal, and what the operator runs in its image, find all that they import", () => {
  const portal = all.get("portal"), byHand = [...portal.files].filter(([, file]) => /^deploy\/server\/(?:[\w-]+|(?:way|mail|mcp|telegram)-out\/[\w-]+)\.mjs$/.test(file)).map(([inside]) => inside);
  assert.deepEqual(portal.command, ["node", "src/server.mjs"]);
  assert.ok(byHand.length > 8, byHand.join(" "));
  assert.deepEqual(missing(portal, ["src/server.mjs", ...byHand]), []);
});

test("the collector and the publisher of the tools find all that they import", () => {
  const starts = [...read("deploy/server/tools.yaml").matchAll(/command: \[node, ([\w/.-]+)\]/g)].map(([, file]) => file);
  assert.deepEqual(starts.sort(), ["deploy/herramientas/collector.mjs", "deploy/herramientas/publisher.mjs"]);
  assert.deepEqual(missing(all.get("tools"), starts), []);
});

test("the compiler of the pages finds all that it imports", () => {
  const { command: [, start] } = all.get("rebuilder");
  assert.deepEqual(missing(all.get("rebuilder"), [start]), []);
});
