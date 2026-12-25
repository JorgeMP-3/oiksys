// Administración (/equipo/): who comes in, with which role, and what each person may see. One page for every company.
import { readFileSync } from "node:fs";
import { frameDocument } from "./render-frame.mjs";
import T from "../public/_frame/v1/es.js";

/** Today's panel of a company with Plane, inside the frame: the content of its <main>, with its own scripts. */
export function agencyAdminPage({ matrix, ...options }) {
  const page = readFileSync(new URL("../modulos/equipo/web/index.html", import.meta.url), "utf8");
  const main = /<main [^>]*>([\s\S]*)<\/main>/.exec(page)[1].replaceAll(/<span data-oiksys-marca="([^"]*)"><\/span>/g, "$1");
  return frameDocument({ ...options, title: T.local.admin, current: "administration", panel: true,
    styles: ["/equipo/panel.css", "/equipo/admin.css"], script: "/_frame/v1/admin.js", main: `<div class="adm" data-panel aria-busy="true">${main}</div>` });
}
