import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { build } from "esbuild";
import ts from "typescript";
import { compile } from "tailwindcss";
import { classes } from "./classes.mjs";

// The source folder also contains guides, older examples and later revisions.
// Use the first two numbered rounds, including the two sticker edits.
export const cases = [
  "r1-claude-meeting", "r1-claude-stickers", "r1-claude-stickers-2", "r1-claude-week",
  "r1-codex-draw", "r1-codex-meeting", "r1-codex-sign", "r1-codex-stickers",
  "r1-codex-stickers-2", "r1-codex-week", "r2-claude-week", "r2-codex-badge", "r2-codex-week",
];
const read = file => readFile(file, "utf8");
const options = {
  bundle: true, minify: true, write: false, format: "iife", legalComments: "inline",
  nodePaths: [resolve("node_modules")], jsx: "automatic", outdir: "dist",
};
const kit = {
  name: "template",
  setup(builder) {
    builder.onResolve({ filter: /^@oiksys\/ui$/ }, () => ({ path: resolve("../../devkit/ui/src/cn.ts") }));
    // This experiment supplies one fixed snapshot. No live reads.
    builder.onResolve({ filter: /^\.\/reads$/ }, () => ({ path: "unused", namespace: "reads" }));
    builder.onLoad({ filter: /.*/, namespace: "reads" }, () => ({ contents: "export const usePageRead = undefined;" }));
  },
};

// This is a compatibility conversion, never a security check. Translate only
// the template's literal print action. Everything still runs inside QuickJS.
function adapt(file, source, uses) {
  const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  const changes = [];
  function visit(node) {
    if (ts.isIdentifier(node) && ["window", "document"].includes(node.text)) uses.names++;
    if (ts.isJsxAttribute(node) && node.getText() === "onClick={() => window.print()}") {
      changes.push([node.getStart(), node.end]);
      uses.print++;
    }
    ts.forEachChild(node, visit);
  }
  visit(tree);
  for (const [start, end] of changes.reverse()) source = source.slice(0, start) + "print" + source.slice(end);
  return source;
}

async function draft(name, direct = false) {
  const uses = { names: 0, print: 0 };
  // Only for the offline time comparison. Never load an arbitrary page into
  // the browser as a native script, even if the input directory changes.
  const baseline = new Map([
    ["App.tsx", "5dd0693e6af268bb6eb1b4aeea0f6cd2a275442dd8b99d4bbb44d479c1adac77"],
    ["es.ts", "95509f4c97bcfec9b6623f9f87d4e4f081a6af44b123981527de43eb881f24c6"],
  ]);
  const files = new Map([["./App", "App.tsx"], ["./es", "es.ts"], ["./logic", "logic.ts"], ["./data", "data.ts"]]);
  const trials = {
    name: "fixed-input",
    setup(builder) {
      builder.onResolve({ filter: /^\.\/App$/ }, () => ({ path: "App.tsx", namespace: "input" }));
      builder.onResolve({ filter: /.*/, namespace: "input" }, ({ path }) => {
        if (files.has(path)) return { path: files.get(path), namespace: "input" };
        if (!["react", "react/jsx-runtime", "@oiksys/client", "./page"].includes(path)) throw Error("Unknown import");
        if (!direct) return { path: resolve("guest.mjs") };
        if (path === "./page") return { path: resolve("../../deploy/rebuild/draft/page.tsx") };
        if (path === "@oiksys/client") return { path, namespace: "client" };
      });
      builder.onLoad({ filter: /.*/, namespace: "client" }, () => ({
        contents: 'import { snapshot } from "./mount.mjs"; export const useCapability = () => ({ status: "ready", data: snapshot });',
        resolveDir: process.cwd(),
      }));
      builder.onLoad({ filter: /.*/, namespace: "input" }, async ({ path }) => {
        const source = await read("/srv/cases/" + name + "/" + path);
        if (direct && createHash("sha256").update(source).digest("hex") !== baseline.get(path)) throw Error("Baseline changed");
        return { loader: path.endsWith("x") ? "tsx" : "ts", resolveDir: process.cwd(),
          contents: direct ? source : adapt(path, source, uses) };
      });
    },
  };
  const entry = direct
    ? 'import {show} from "./mount.mjs"; import {App} from "./App"; show(<App/>);'
    : 'import {start} from "./guest.mjs"; import {App} from "./App"; start(App);';
  const built = await build({ ...options, plugins: [trials, kit],
    stdin: { contents: entry, resolveDir: process.cwd(), loader: "tsx" } });
  if (!direct) console.log(name, uses);
  return built.outputFiles.find(file => file.path.endsWith(".js")).text;
}

export async function make(test) {
  const programs = new Map();
  for (const name of cases) programs.set(name, await draft(name));
  const assets = new Map();
  if (test) assets.set("/direct.js", await draft(cases[0], true));
  // The universal QuickJS bundle has a Node-only branch. No fs polyfill.
  const host = await build({ ...options, entryPoints: ["host.mjs", "worker.mjs"], plugins: [kit], external: ["fs"] });
  for (const file of host.outputFiles) assets.set(file.path.slice(file.path.lastIndexOf("/")), file.text);
  const tailwind = file => read("node_modules/tailwindcss/" + file + ".css");
  const utilities = await compile(await tailwind("theme") + "\n@tailwind utilities;");
  const css = [await tailwind("preflight"), await read("../../devkit/ui/tokens-shell.css"),
    assets.get("/host.css"), utilities.build([...classes])].join("\n");
  if (/@import|url\(/i.test(css)) throw Error("Unexpected CSS resource");
  assets.set("/host.css", css);
  return { programs, assets };
}
