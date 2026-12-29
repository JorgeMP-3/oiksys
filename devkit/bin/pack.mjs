// What of a tool's folder goes in the file that `proponer` leaves and in its repository. A list of what a tool is made of, not of what to take
// out: a person's folder can have anything in it, and what is not known stays on their computer and is named to them.
import { readFileSync, readdirSync } from "node:fs";
import os from "node:os";
import path from "node:path";

const ROOT_FILES = new Set([".gitignore", "AGENTS.md", "CLAUDE.md", "README.md", "index.html", "oiksys-modulo.json", "package.json",
  "pnpm-lock.yaml", "pnpm-workspace.yaml", "tsconfig.json", "vite.config.ts", "vitest.config.ts"]);
const FOLDERS = new Set(["blocks", "migrations", "oiksys", "public", "server", "src"]);
const FILES = /\.(?:[cm]?[jt]sx?|css|html|json|md|sql|svg|png|jpe?g|webp|avif|gif|ico|woff2?|txt)$/i;
const OWN_FILES = new Set(["LICENSE"]); // of oiksys/, which the kit writes
const REBUILT = new Set(["node_modules", "dist"]); // nobody needs to be told: they are made again
/** Which repository is the one of this tool: written by hand-in.mjs in the person's folder, and only there. */
export const RECORD = ".oiksys-repository.json";

/** @returns {{ files: string[], left: string[] }} paths inside the folder, with `/`; `left`, what stays out */
export function packed(dir) {
  const files = [], left = [];
  const walk = (at) => {
    for (const entry of readdirSync(path.join(dir, at), { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      const rel = at + entry.name, hidden = entry.name.startsWith(".");
      if (entry.isDirectory() && REBUILT.has(entry.name)) continue;
      if (entry.isDirectory() && !hidden && (at || FOLDERS.has(entry.name))) walk(rel + "/");
      else if (entry.isFile() && (at ? !hidden && (FILES.test(entry.name) || (at.startsWith("oiksys/") && OWN_FILES.has(entry.name))) : ROOT_FILES.has(entry.name))) files.push(rel);
      else if (rel !== RECORD) left.push(entry.isDirectory() ? rel + "/" : rel);
    }
  };
  walk("");
  return { files, left };
}

/** The files that have written in them the address of this person's folder, which says their name. */
export const withHome = (dir, files, home = os.homedir()) => files.filter((file) => [home, home.replaceAll("\\", "/")].some((text) => readFileSync(path.join(dir, file)).includes(text + (text.includes("\\") ? "\\" : "/"))));

// Telephones and e-mail addresses, which are of somebody. The invented ones end in .example, and the ones of whoever
// answers for the tool are in its manifest on purpose. It cannot know the name of a client: the person reads the list.
const MAIL = /[\w.+-]+@(?:[\w-]+\.)+(?!(?:png|jpe?g|svg|webp|avif|gif|ico|css|[cm]?[jt]sx?)\b)[a-z]{2,}/gi, INVENTED = /@(?:[\w-]+\.)*(?:example|invalid|test)(?:\.(?:com|org|net))?$/i;
const PHONE = /(?<![\w.,-])(?:\+\d{1,3}[ .-]?)?(?:[6789]\d{2}[ .-]\d{3}[ .-]\d{3}|[6789]\d{2}(?:[ .-]\d{2}){3})(?![\w-])|\+\d{10,14}\b/;
const WRITTEN = /\.(?:[cm]?[jt]sx?|html|json|md|sql|txt)$/i, NOT_THEIRS = /^(?:oiksys\/|pnpm-lock\.yaml$|oiksys-modulo\.json$)/;

/** The files that have somebody's telephone or e-mail address, with the first one of each. */
export function withPeople(dir, files, known = []) {
  return files.filter((file) => WRITTEN.test(file) && !NOT_THEIRS.test(file)).flatMap((file) => {
    const text = readFileSync(path.join(dir, file), "utf8"), mail = [...text.matchAll(MAIL)].map(([one]) => one).find((one) => !INVENTED.test(one) && !known.includes(one));
    const found = mail ?? text.match(PHONE)?.[0];
    return found ? [`${file}: ${found}`] : [];
  });
}
