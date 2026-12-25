// The page of Peticiones and its files. The document is the one every page of the portal has (workDocument): the menu,
// the name and the title are written by the server, and the page only draws what is inside.
import { readdir, readFile } from "node:fs/promises";
import { brandLockup } from "../../../src/render-frame.mjs";
import { workDocument } from "../../../src/render-layout.mjs";
import { SITE } from "../../../src/installation.mjs";
import T from "./public/texts.js";

const TYPES = { js: "text/javascript; charset=utf-8", css: "text/css; charset=utf-8" };

/** @param {string} root  where the application lives («ruta» of its manifest) */
export async function pageFiles(root) {
  const mark = file => readFile(new URL("../../../public/_frame/v1/brand/" + file, import.meta.url), "utf8");
  const lockup = brandLockup({ site: SITE, mark: await mark("oiksys-mark-small.svg"), wordmark: await mark("oiksys-wordmark.svg") });
  const files = new Map(), folder = new URL("./public/", import.meta.url);
  for (const name of await readdir(folder)) files.set(root + name, { type: TYPES[name.split(".").at(-1)], body: await readFile(new URL(name, folder)) });
  files.set(root + "words.js", { type: TYPES.js, body: await readFile(new URL("words.mjs", import.meta.url)) });
  return {
    file: path => files.get(path) ?? null,
    /** @param {{ agent: boolean }} o  whether this person has an agent to write to */
    document: ({ agent }) => workDocument({ site: SITE, lockup, current: "requests", title: T.title, script: root + "page.js", styles: [root + "page.css"],
      action: { id: "new-request", label: T.new }, main: `<div class="ok-app-root" data-rq></div>`,
      views: [{ id: "open", label: T.views.open, href: root }, { id: "saved", label: T.views.saved, href: root + "?ver=respondidas" },
        ...(agent ? [{ id: "agent", label: T.views.agent, href: root + "?ver=agente" }] : [])] }),
  };
}
