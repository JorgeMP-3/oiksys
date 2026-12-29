// A tool that fails says so instead of leaving a blank page: every tool that comes out of the kit, and the ones people
// copy ideas from, start inside ToolBoundary. What it says is tried in examples/client-dashboard/src/App.spec.tsx.
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const kit = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const tools = ["templates", "examples"].flatMap((folder) => readdirSync(path.join(kit, folder)).map((name) => path.join(kit, folder, name)));
const own = path.join(kit, "../example"); // a kit on its own does not have it
if (existsSync(own)) tools.push(own);

for (const tool of tools) test(`${path.basename(tool)} starts inside ToolBoundary`, () => {
  const src = path.join(tool, "src"), starts = readdirSync(src).filter((file) => readFileSync(path.join(src, file), "utf8").includes("createRoot("));
  assert.ok(starts.includes("main.tsx"));
  for (const file of starts) assert.match(readFileSync(path.join(src, file), "utf8"), /<ToolBoundary>\s*<(App|Block) \/>\s*<\/ToolBoundary>/, file);
});
