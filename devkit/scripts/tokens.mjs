#!/usr/bin/env node
// Refresh ui/tokens-shell.css, the kit's copy of the shell's design tokens, from public/_shell/v1/shell.css.
// Run it in the OikSys repository after changing those tokens: node devkit/scripts/tokens.mjs
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

export const COPY = new URL("../ui/tokens-shell.css", import.meta.url);
export const inCore = existsSync(new URL("../../public/_shell/v1/shell.css", import.meta.url));

/** The tokens of the shell: everything before its first component, without comments. */
export function shellTokens() {
  const shell = readFileSync(new URL("../../public/_shell/v1/shell.css", import.meta.url), "utf8");
  const end = shell.indexOf(".ox-app.ox-app");
  if (end < 0) throw new Error("Cannot find the end of the shell tokens (.ox-app.ox-app)");
  return shell.slice(0, end).replace(/\/\*[\s\S]*?\*\//g, "").replace(/[ \t]+$/gm, "").replace(/\n{2,}/g, "\n").trim() + "\n";
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  if (!inCore) throw new Error("This script only runs inside the OikSys repository");
  writeFileSync(COPY, "/* Copied from public/_shell/v1/shell.css by scripts/tokens.mjs: do not edit. OikSys serves these values at\n" +
    "   /_shell/v1/shell.css, and the simulator serves this copy at the same path. */\n\n" + shellTokens());
}
