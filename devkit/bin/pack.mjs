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

// Shared by the packer and the reader of a colleague's file. The latter also validates each path component.
export function sourceFile(file) {
  const parts = file.split("/"), name = parts.at(-1);
  if (parts.length === 1) return ROOT_FILES.has(file);
  return FOLDERS.has(parts[0]) && parts.every((part) => !part.startsWith(".") && !REBUILT.has(part))
    && (FILES.test(name) || (parts[0] === "oiksys" && OWN_FILES.has(name)));
}

/** The first two paths that many computers take for one, or null: only capitals, or how an accent is kept, tell them apart. Folders count. */
export function alike(files) {
  const seen = new Map();
  for (const file of files) {
    let at = "";
    for (const part of file.split("/")) {
      at += (at && "/") + part;
      const key = at.normalize("NFC").toLowerCase();
      if (seen.has(key) && seen.get(key) !== at) return [seen.get(key), at];
      seen.set(key, at);
    }
  }
  return null;
}

/** @returns {{ files: string[], left: string[] }} paths inside the folder, with `/`; `left`, what stays out */
export function packed(dir) {
  const files = [], left = [];
  const walk = (at) => {
    for (const entry of readdirSync(path.join(dir, at), { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      const rel = at + entry.name, hidden = entry.name.startsWith(".");
      if (entry.isDirectory() && REBUILT.has(entry.name)) continue;
      if (entry.isDirectory() && !hidden && (at || FOLDERS.has(entry.name))) walk(rel + "/");
      else if (entry.isFile() && sourceFile(rel)) files.push(rel);
      else if (!rel.startsWith(RECORD)) left.push(entry.isDirectory() ? rel + "/" : rel);
    }
  };
  walk("");
  return { files, left };
}

// An archive can come from somebody else's computer, with a different home directory.
export const withHome = (dir, files, home = os.homedir()) => files.filter((file) => {
  const text = readFileSync(path.join(dir, file), "utf8").replace(/\\+/g, "/");
  return text.includes(home.replaceAll("\\", "/") + "/") || /(?:^|[\s:("'=])(?:[a-z]:)?\/(?:home|Users)\/[^/\s]+\/|(?:^|[\s("'=])\/root\//i.test(text);
});

// Telephones and e-mail addresses, which are of somebody. The invented ones end in .example, and the ones of whoever
// answers for the tool are in its manifest on purpose. It cannot know the name of a client: the person reads the list.
const MAIL = /(?<![\w.+-])[\w.+-]+@(?:[\w-]+\.)+(?!(?:png|jpe?g|svg|webp|avif|gif|ico|css|[cm]?[jt]sx?)\b)[a-z]{2,}/gi, INVENTED = /@(?:[\w-]+\.)*(?:example|invalid|test)(?:\.(?:com|org|net))?$/i;
const PHONE = /(?<![\w.,-])(?:\+\d{1,3}[ .-]?)?(?:[6789]\d{2}[ .-]\d{3}[ .-]\d{3}|[6789]\d{2}(?:[ .-]\d{2}){3})(?![\w-])|\+\d{10,14}\b/;
export const hasPhone = text => PHONE.test(text);

/** The files that have somebody's telephone or e-mail address, with the first one of each. */
export function withPeople(dir, files, known = []) {
  return files.flatMap((file) => {
    const text = readFileSync(path.join(dir, file), "utf8"), mail = text.includes("@") && [...text.matchAll(MAIL)].map(([one]) => one).find((one) => !INVENTED.test(one) && !known.includes(one));
    const found = mail || text.match(PHONE)?.[0];
    return found ? [`${file}: ${found}`] : [];
  });
}
