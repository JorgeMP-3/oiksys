// A name that nobody declares is not seen by `node --check`, and the page only says it when somebody gets there: the seven
// settings of Administración did not open for a day because of one. TypeScript, which is here for the types of the kit, finds
// them without running anything. Types are not looked at, nor what the imported files give.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { glob } from "node:fs/promises";
import ts from "typescript";

const root = fileURLToPath(new URL("..", import.meta.url));
// The tests are not here: the one that uses such a name fails by itself.
const PLACES = "{public,src,deploy,devkit,example,modulos,mcp,content,tools}/**/*.{js,mjs,jsx,ts,tsx,html}";
// Not ours, or made by a program.
const SKIPPED = /(^|\/)(node_modules|dist|vendor|test-results|\.[^/]+)(\/|$)|\.d\.ts$/;
// «Cannot find name», with and without a suggestion, and a shorthand property without a value.
const UNDECLARED = new Set([2304, 2552, 2580, 2581, 2582, 2583, 2584, 2591, 18004]);
const NODE = new Set(["process", "Buffer", "URLPattern", "setImmediate", "clearImmediate", "global", "require", "module", "__dirname", "__filename"]);
// What is served to a browser as it is: Node's names do not exist there.
const inBrowser = (file) => file.startsWith("public/") || file.endsWith(".html");

/** The scripts written inside a page, each in the line it has there. */
const inside = (whole) => {
  const blank = (text) => text.replace(/[^\n]/g, " "), page = whole.replace(/<!--[\s\S]*?-->/g, blank);
  let at = 0, code = "";
  for (const { index, 0: tag, 1: own } of page.matchAll(/<script(?![^>]*\b(?:src=|type="(?:application|importmap)))[^>]*>([\s\S]*?)<\/script>/g)) {
    const from = index + tag.length - "</script>".length - own.length;
    code += blank(page.slice(at, from)) + own; at = from + own.length;
  }
  return code;
};

/** Every use of a name that nobody declares, as `file:line name`. */
function undeclared(sources) {
  const options = { allowJs: true, checkJs: true, noEmit: true, noResolve: true, types: [], jsx: ts.JsxEmit.Preserve, target: ts.ScriptTarget.ESNext, module: ts.ModuleKind.ESNext, lib: ["lib.esnext.d.ts", "lib.dom.d.ts", "lib.dom.iterable.d.ts"] };
  const host = ts.createCompilerHost(options), read = host.getSourceFile.bind(host), names = new Map([...sources].map(([file, code]) => [file + (file.endsWith(".html") ? ".js" : ""), code]));
  host.getSourceFile = (file, target) => (names.has(file) ? ts.createSourceFile(file, names.get(file), target, true) : read(file, target));
  const program = ts.createProgram([...names.keys()], options, host), found = new Set();
  for (const file of names.keys()) {
    const source = program.getSourceFile(file), { text } = source;
    for (const { code, start, length } of program.getSemanticDiagnostics(source)) {
      const name = text.slice(start, start + length), said = file.replace(/\.html\.js$/, ".html");
      // The types that a comment names are not used by anything.
      if (!UNDECLARED.has(code) || text.lastIndexOf("/**", start) > text.lastIndexOf("*/", start) || (NODE.has(name) && !inBrowser(said))) continue;
      found.add(`${said}:${source.getLineAndCharacterOfPosition(start).line + 1} ${name}`);
    }
  }
  return [...found];
}

test("a name without a declaration is found wherever it is written, and nothing else is", () => {
  const code = "/** @returns {Item} */\nexport const open = (one, panel) => one.topic({ panel, about });\nconst told = wrote;\nprocess.exit(told);\n";
  const page = "<!-- A <script> without src -->\n<script type=\"module\">\n  const own = document.title; lost(own);\n</script>\n";
  assert.deepEqual(undeclared([["src/one.mjs", code], ["public/one.js", code], ["deploy/one.html", inside(page)]]),
    ["src/one.mjs:2 about", "src/one.mjs:3 wrote", "public/one.js:2 about", "public/one.js:3 wrote", "public/one.js:4 process", "deploy/one.html:3 lost"]);
});

test("the code uses no name that nobody declares", async () => {
  const sources = new Map();
  for await (const found of glob(PLACES, { cwd: root, exclude: (file) => SKIPPED.test(typeof file === "string" ? file : file.name) })) {
    const file = found.split(path.sep).join("/"), text = SKIPPED.test(file) ? null : readFileSync(path.join(root, file), "utf8");
    if (text !== null) sources.set(file, file.endsWith(".html") ? inside(text) : text);
  }
  assert.ok(sources.size > 300, `the code is found: ${sources.size} files`);
  assert.deepEqual(undeclared(sources), []);
});
