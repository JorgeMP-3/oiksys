// OikSys has one look (docs/contracts/oiksys-shell-v1.md): the earlier one does not come back through the kit, nor
// through a tool the kit has just made. The colours of a company come from its installation, never from here.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, rmSync } from "node:fs";
import path from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";

const DEVKIT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const EXAMPLE = existsSync(new URL("../../example/", import.meta.url)) && path.resolve(DEVKIT, "../example");
const skip = new Set(["node_modules", "dist", "test-results", "herramientas", ".git"]);
const walk = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
  skip.has(e.name) ? [] : e.isDirectory() ? walk(path.join(dir, e.name)) : e.isFile() ? [path.join(dir, e.name)] : []);

const names = /yellow|amarill[oa]|\borange|naranja|\brubik|octopus|\bpulpo/i;
// Tools made before 2026-12-26 link /nexo-ui.css and go on working: these answer it. A page made now does not ask for it.
const answersOldSheet = /(?:^|\/)(?:base|oiksys)\/vite\.mjs$|(?:^|\/)(?:simulator\/(?:server|real)|modules\/box)\.mjs$/;

const literal = /#(?:[\da-f]{8}|[\da-f]{6}|[\da-f]{3,4})\b|(?:rgb|hsl)a?\([\d.,%\s/_-]+(?:deg[\d.,%\s/_-]+)?\)/gi;
/** Orange to yellow (hue 16–60°), also when it is dark or pale; not a grey. */
function warm(value) {
  let r, g, b;
  if (value[0] === "#") {
    const hex = value.length <= 5 ? value.slice(1).replace(/./g, "$&$&") : value.slice(1);
    [r, g, b] = Buffer.from(hex, "hex");
  } else {
    const parts = value.slice(value.indexOf("(") + 1).trim().split(/[,\s/_]+/);
    if (/^hsl/i.test(value)) {
      const [h, s, l] = parts.map(parseFloat);
      return h >= 16 && h <= 60 && (2 * Math.min(l, 100 - l) * s) / 100 >= 3;
    }
    [r, g, b] = parts.map((p) => parseFloat(p) * (p.endsWith("%") ? 2.55 : 1));
  }
  return r >= g && r - b >= 8 && 60 * (g - b) >= 16 * (r - b);
}

/** What a file has of the earlier look. */
function earlierLook(file, text) {
  const found = [];
  const name = names.exec(file) ?? names.exec(text);
  if (name) found.push(name[0]);
  if (text.includes("nexo-ui.css") && !answersOldSheet.test(file)) found.push("nexo-ui.css");
  // A warning is orange in any look: only its own tokens may be.
  const colours = text.replace(/--ox-warn(?:-soft)?\s*:[^;}]*/g, "");
  if (/\.(?:css|svg|html|tsx?|m?js|md)$/.test(file)) {
    for (const { 0: value, index } of colours.matchAll(literal)) {
      // `#421` in prose is an issue.
      if (/^#\d{3,4}$/.test(value) && !/[:="'[]\s*$/.test(colours.slice(Math.max(0, index - 3), index))) continue;
      if (warm(value)) found.push(value);
    }
  }
  return found;
}
const inTree = (root) => walk(root).filter((f) => f !== fileURLToPath(import.meta.url)).flatMap((f) => {
  const file = path.relative(root, f).split(path.sep).join("/");
  const found = earlierLook(file, readFileSync(f, "utf8"));
  return found.length ? [`${file}: ${[...new Set(found)].join(", ")}`] : [];
});

test("recognises the earlier look, and only that", () => {
  for (const [file, text] of [
    ["a.css", ".a { color: #fbbe0a }"], ["a.css", ".a { color: rgb(251 190 10 / 0.18) }"], ["a.css", ".a { color: hsl(45 97% 51%) }"],
    ["a.tsx", '<p className="bg-[#fc0]">'], ["a.tsx", "// one yellow button per screen"], ["a.css", "--yellow-hover: red"],
    ["a.css", 'font-family: "Rubik"'], ["index.html", '<link rel="stylesheet" href="/nexo-ui.css">'], ["rubik.woff2", ""],
  ]) assert.notDeepEqual(earlierLook(file, text), [], `${file}: ${text}`);
  for (const [file, text] of [
    ["a.css", "--ox-warn: #a04000; --ox-warn-soft: #fff0e5; color: #0047ff"], ["a.css", "color: #111318; background: rgb(0 0 0 / 0.12)"],
    ["a.md", "see #421 and #640"], ["base/vite.mjs", '"/nexo-ui.css"'], ["a.mjs", '"__Host-nexo"'],
  ]) assert.deepEqual(earlierLook(file, text), [], `${file}: ${text}`);
});

test("nothing in the kit has the earlier look", () => assert.deepEqual(inTree(DEVKIT), []));

test("nothing in the example has the earlier look", { skip: !EXAMPLE && "needs the OikSys repository (example/)" }, () =>
  assert.deepEqual(inTree(EXAMPLE), []));

for (const [kind, ...flags] of [["light tool"], ["full module", "--completo"]]) {
  test(`a ${kind} just made does not have the earlier look`, () => {
    const name = `test-look-${kind.split(" ")[0]}-${process.pid}`;
    const destination = path.join(DEVKIT, "herramientas", name);
    after(() => rmSync(destination, { recursive: true, force: true }));
    const r = spawnSync(path.join(DEVKIT, "devkit"), ["crear", name, ...flags], { encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(inTree(destination), []);
  });
}
