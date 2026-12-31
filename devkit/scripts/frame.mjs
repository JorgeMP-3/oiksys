#!/usr/bin/env node
// Refresh frame/, the kit's copy of the scripts of the frame that a tool runs in, from public/herramientas/ of the portal. The
// simulator serves them, so a page is tried in the frame that it is published in.
// Run it in the OikSys repository after changing those scripts: node devkit/scripts/frame.mjs
import { copyFileSync, existsSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const SOURCE = fileURLToPath(new URL("../../public/herramientas/", import.meta.url));
export const COPY = fileURLToPath(new URL("../frame/", import.meta.url));
export const inCore = existsSync(new URL("../../public/herramientas/", import.meta.url));
export const scripts = () => readdirSync(SOURCE).sort();

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  if (!inCore) throw new Error("This script only runs inside the OikSys repository");
  for (const name of scripts()) copyFileSync(path.join(SOURCE, name), path.join(COPY, name));
}
