// Where everything is inside the container, and what is written down of each page.
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";

export const KIT = process.env.PLACE_KIT ?? "/srv/kit"; // read only
export const WORK = path.join(KIT, "herramientas"); // where the agent works. The address never serves it
export const STATE = process.env.PLACE_STATE ?? "/srv/place";
export const PAGES = path.join(STATE, "pages"); // <name>/<version>/, whole and never changed again
export const VENDOR = path.join(STATE, "vendor");
export const CACHE = path.join(STATE, "cache"); // only to be faster
export const BUILDING = path.join(STATE, "building"); // where ./show tries a copy
export const SOCKET = process.env.PLACE_SOCKET ?? "/run/ask-a-page/control.sock"; // where ./show asks for the change
export const BROWSER = process.env.PLACE_BROWSER ?? "/run/ask-a-page-browser/address"; // where the browser answers (browser.mjs)
export const ADDRESS = process.env.PLACE_ADDRESS ?? "http://localhost:4393"; // make.sh says the real one;
export const NAME = /^[a-z][a-z0-9-]{1,30}[a-z0-9]$/;

export const folderOf = (name, version) => path.join(PAGES, name, String(version));
export const dataOf = (name) => path.join(STATE, "data", name);

/** { shown: [1, 2, 3], when } of a page: the last one is what is seen. Null if it was never shown. */
export function stateOf(name) {
  const file = path.join(PAGES, name, "state.json");
  return existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : null;
}
export function writeState(name, state) {
  const file = path.join(PAGES, name, "state.json");
  writeFileSync(`${file}.new`, JSON.stringify(state));
  renameSync(`${file}.new`, file); // whole or not at all, also if the machine stops here
}
export const pagesShown = () => (existsSync(PAGES) ? readdirSync(PAGES).filter((name) => NAME.test(name) && stateOf(name)?.shown.length) : []);

/** Keeps a finished folder as the next version of the page, whole from its first moment. */
export function keepVersion(name, from) {
  mkdirSync(path.join(PAGES, name), { recursive: true });
  const version = 1 + Math.max(0, ...readdirSync(path.join(PAGES, name)).map(Number).filter(Number.isInteger));
  renameSync(from, folderOf(name, version));
  return version;
}
