// The applications the menu opens that are programs of their own and are not in this repository. In a company their
// entry opens them; here it opens a page that says so, inside the frame, instead of an error or an address that does
// not exist. A module's page (Anuncios, CRM, Tableros) and Plane's look the same.
import { readFileSync } from "node:fs";
import { INSTALLATION, SITE } from "../../src/installation.mjs";
import { brandLockup } from "../../src/render-frame.mjs";
import { workDocument } from "../../src/render-layout.mjs";

const TEXT = {
  lede: { anuncios: "Los anuncios de cada cliente: lo que gastan, lo que consiguen y cómo evolucionan.", crm: "Los contactos, las citas y las ventas, y de qué campaña vienen.",
    tableros: "Las pizarras donde el equipo comenta y valora las campañas.", plane: "Los proyectos y las tareas del equipo." },
  title: (name) => `Aquí se abre ${name}`,
  body: (name) => `${name} es una aplicación aparte y no viene en este ejemplo. En una empresa que la tiene, esta entrada del menú la abre.`,
  sheet: (name) => `Ver qué hace ${name}`,
  home: "Volver a Inicio",
};
const APPS = { anuncios: ["Anuncios", "ads"], crm: ["CRM", "crm"], tableros: ["Tableros", "boards"], plane: ["Plane", "plane"] };

// The workspace of the session the example signs in with (test-support/herramientas.mjs), and that of the installation.
const WORKSPACES = ["demo", INSTALLATION.workspace];

/** The application an address belongs to, or null: a module's own address, or a workspace of Plane. */
export function appOf(pathname) {
  const first = /^\/([\w-]+)(?:\/|$)/.exec(pathname)?.[1];
  return WORKSPACES.includes(first) ? "plane" : first !== "plane" && Object.hasOwn(APPS, first ?? "") ? first : null;
}

const brand = (file) => readFileSync(new URL("../../public/_frame/v1/brand/" + file, import.meta.url), "utf8").trim();
const lockup = brandLockup({ site: SITE, mark: brand("oiksys-mark-small.svg"), wordmark: brand("oiksys-wordmark.svg") });

/** The document of the application, with the marks that the server fills for the person (writeFrame). */
export function appPage(id) {
  const [name, current] = APPS[id];
  return workDocument({ site: SITE, lockup, current, title: name, script: "/_frame/v1/page.js", main: `<div class="ok-none"><b>${TEXT.title(name)}</b><p>${TEXT.lede[id]}</p><p>${TEXT.body(name)}</p>
<div class="ok-none-do"><a class="ok-btn is-primary" href="/next/apps/${id}/">${TEXT.sheet(name)}</a><a class="ok-btn" href="/next/">${TEXT.home}</a></div></div>` });
}

/**
 * The links to Plane of a page, or of the frame's markup (frame.json), led to this same address: that of the
 * installation belongs to nobody. Only where a link is written, never the address as a text.
 */
export const withOwnPlane = (text, origin) => {
  const local = new URL(origin).origin;
  return text.replaceAll(/((?:href|data-ok-plane)=\\?")([^"\\]+)/g,
  (whole, attribute, address) => (address === INSTALLATION.plane || address.startsWith(INSTALLATION.plane + "/") ? attribute + local + address.slice(INSTALLATION.plane.length) : whole))
    .replace(/<script type="application\/json" id="ok-data">([^<]+)<\/script>/, (whole, json) => {
      const data = JSON.parse(json);
      if (data.plane !== INSTALLATION.plane) return whole;
      data.plane = local;
      for (const group of data.catalogue) for (const item of group.items) {
        if (item.id === "plane" && item.href.startsWith(INSTALLATION.plane + "/")) {
          item.href = local + item.href.slice(INSTALLATION.plane.length);
          item.out = false;
        }
      }
      return whole.replace(json, () => JSON.stringify(data).replaceAll("<", "\\u003c"));
    });
};
