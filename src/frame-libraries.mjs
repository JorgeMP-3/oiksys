// The two free libraries the screens of the frame are drawn with, copied as they are from their packages, and the icons
// of those screens: files of /_frame/v1/ that are not written in public/. There is no bundler.
import { readFile } from "node:fs/promises";
import ICONS from "./work-icons.mjs";

// In Node the package answers with the copy for servers: the browser's is one folder up.
const LIT = new URL("../", import.meta.resolve("lit-html")), BASECOAT = new URL("./", import.meta.resolve("basecoat-css/basecoat.min"));
const DRAWS = ["lit-html.js", "directive.js", "directive-helpers.js", "directives/repeat.js", "directives/guard.js", "directives/keyed.js", "directives/unsafe-html.js", "directives/unsafe-svg.js"];
const FILES = {
  // lit-html (BSD-3-Clause): draws a list again touching only what has changed.
  ...Object.fromEntries(DRAWS.map((name) => [`lib/${name}`, new URL(name, LIT)])), "lib/lit-html-LICENSE.txt": new URL("LICENSE", LIT),
  // Basecoat (MIT): the keys and the focus of a menu.
  "lib/basecoat.js": new URL("basecoat.min.js", BASECOAT), "lib/dropdown-menu.js": new URL("dropdown-menu.min.js", BASECOAT), "lib/basecoat-LICENSE.txt": new URL("../../LICENSE.md", BASECOAT),
};

/** @returns {Promise<[string, Buffer | string][]>} each file, with its name inside /_frame/v1/ */
export async function frameLibraries() {
  return [["work-icons.js", `export default ${JSON.stringify(ICONS)};\n`], ...await Promise.all(Object.entries(FILES).map(async ([name, path]) => [name, await readFile(path)]))];
}
