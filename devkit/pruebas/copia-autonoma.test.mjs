import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// The kit is published as its own repository (scripts/publicar-copia.sh): a file that imports from outside it
// works inside the OikSys repository and breaks in the copy the team downloads.
const root = fileURLToPath(new URL("..", import.meta.url));
const skip = new Set(["node_modules", "dist", ".git"]);
const walk = dir => readdirSync(dir, { withFileTypes: true }).flatMap(e =>
  skip.has(e.name) ? [] : e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]);
const importRe = /^\s*(?:import|export)\b[^;]*?\bfrom\s*["'](\.{1,2}\/[^"']+)["']|^\s*import\s*["'](\.{1,2}\/[^"']+)["']|\bimport\(\s*["'](\.{1,2}\/[^"']+)["']\s*\)/gm;

// Also a URL built from a relative path and import.meta.url: read at run time, it leaves the copy just the same, unless the
// file only uses it after checking that it exists (`existsSync`), as the tests that also cover the portal do.
const urlRe = /new URL\(\s*["'](\.{1,2}\/[^"']+)["']\s*,\s*import\.meta\.url\s*\)/g;

test("no kit file imports a relative path outside the kit", () => {
  const outside = [];
  for (const file of walk(root).filter(f => /\.(mjs|cjs|js|ts|tsx)$/.test(f))) {
    for (const m of readFileSync(file, "utf8").matchAll(importRe)) {
      const target = path.resolve(path.dirname(file), m[1] ?? m[2] ?? m[3]);
      if (!target.startsWith(root)) outside.push(`${path.relative(root, file)} -> ${m[1] ?? m[2] ?? m[3]}`);
    }
  }
  assert.deepEqual(outside, []);
});

test("a kit file that reads a path outside the kit first checks that it exists", () => {
  const unguarded = [];
  for (const file of walk(root).filter(f => /\.(mjs|cjs|js|ts|tsx)$/.test(f))) {
    const src = readFileSync(file, "utf8");
    for (const m of src.matchAll(urlRe)) {
      if (path.resolve(path.dirname(file), m[1]).startsWith(root)) continue;
      if (!src.includes(`existsSync(new URL("${m[1]}"`) && !src.includes(`existsSync(new URL("${m[1].replace(/[^/]+$/, "")}"`)) unguarded.push(`${path.relative(root, file)} -> ${m[1]}`);
    }
  }
  assert.deepEqual(unguarded, []);
});
