// What of a tool's folder goes in the file that `proponer` leaves. A list of what a tool is made of, not of what to take
// out: a person's folder can have anything in it, and what is not known stays on their computer and is named to them.
import { readFileSync, readdirSync } from "node:fs";
import os from "node:os";
import path from "node:path";

const ROOT_FILES = new Set([".gitignore", "AGENTS.md", "CLAUDE.md", "README.md", "index.html", "oiksys-modulo.json", "package.json",
  "pnpm-lock.yaml", "pnpm-workspace.yaml", "tsconfig.json", "vite.config.ts", "vitest.config.ts"]);
const FOLDERS = new Set(["blocks", "migrations", "oiksys", "public", "server", "src"]);
const FILES = /\.(?:[cm]?[jt]sx?|css|html|json|md|sql|svg|png|jpe?g|webp|avif|gif|ico|woff2?|txt)$/i;
const OWN_FILES = new Set(["LICENSE"]); // of oiksys/, which the kit writes
const REBUILT = new Set(["node_modules", "dist"]); // nobody needs to be told: whoever reviews it makes them again

/** @returns {{ files: string[], left: string[] }} paths inside the folder, with `/`; `left`, what stays out */
export function packed(dir) {
  const files = [], left = [];
  const walk = (at) => {
    for (const entry of readdirSync(path.join(dir, at), { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      const rel = at + entry.name, hidden = entry.name.startsWith(".");
      if (entry.isDirectory() && REBUILT.has(entry.name)) continue;
      if (entry.isDirectory() && !hidden && (at || FOLDERS.has(entry.name))) walk(rel + "/");
      else if (entry.isFile() && (at ? !hidden && (FILES.test(entry.name) || (at.startsWith("oiksys/") && OWN_FILES.has(entry.name))) : ROOT_FILES.has(entry.name))) files.push(rel);
      else left.push(entry.isDirectory() ? rel + "/" : rel);
    }
  };
  walk("");
  return { files, left };
}

/** The files that have written in them the address of this person's folder, which says their name. */
export const withHome = (dir, files, home = os.homedir()) => files.filter((file) => [home, home.replaceAll("\\", "/")].some((text) => readFileSync(path.join(dir, file)).includes(text + (text.includes("\\") ? "\\" : "/"))));
