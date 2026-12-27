// The applications the menu opens that are programs of their own and are not in this repository. In a company their
// entry opens them; here it opens a page that says so, inside the frame, instead of an error or an address that does
// not exist. A module's page (Anuncios, CRM, Tableros) and Plane's look the same: the server writes the menu of the
// person in them, as in any page of the portal.
import { readFileSync } from "node:fs";
import { INSTALLATION, SITE } from "../../src/installation.mjs";
import { withNames } from "../../src/product-name.mjs";
import { brandLockup, outsidePage } from "../../src/render-frame.mjs";
import { workDocument } from "../../src/render-layout.mjs";
import TEXT from "./app-pages.es.mjs";
import { clientText } from "../../public/_frame/v1/client-words.js";

const APPS = { anuncios: ["Anuncios", "ads"], crm: ["CRM", "crm"], tableros: ["Tableros", "boards"], plane: ["Plane", "plane"], reception: ["Recepción", "reception"],
  correo: ["Correo", "aplicaciones"], vault: ["Vaultwarden", "aplicaciones"], cuenta: ["Tu cuenta", "perfil"], mcp: ["MCP de Plane", "conexiones"], github: ["GitHub", "herramientas"] };
// Those with an address of their own on the Internet, if the installation has them, which in this company belongs to nobody: here they open under /demo-app/.
const OUTSIDE = [[INSTALLATION.correo, "correo"], [INSTALLATION.vault, "vault"], [INSTALLATION.login, "cuenta"], [INSTALLATION.mcp, "mcp"],
  [URL.canParse(SITE.devkitUrl) && new URL("..", SITE.devkitUrl + "/").href.slice(0, -1), "github"]].filter(([address]) => address);
// The ones with a sheet in Aplicaciones, which says what they do.
const SHEETS = ["anuncios", "crm", "tableros", "plane", "correo", "vault"];

// The workspace of the session the example signs in with (test-support/tools.mjs), and that of the installation.
const WORKSPACES = ["demo", INSTALLATION.workspace];

/** The application an address belongs to, or null: a module's own address, a workspace of Plane or one of OUTSIDE. */
export function appOf(pathname) {
  const outside = /^\/demo-app\/(\w+)(?:\/|$)/.exec(pathname)?.[1];
  if (outside) return OUTSIDE.some(([, id]) => id === outside) ? outside : null;
  const first = /^\/([\w-]+)(?:\/|$)/.exec(pathname)?.[1];
  return WORKSPACES.includes(first) ? "plane" : first !== "plane" && Object.hasOwn(APPS, first ?? "") && !OUTSIDE.some(([, id]) => id === first) ? first : null;
}

const esc = (text) => text.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

const brand = (file) => readFileSync(new URL(`../../public/_frame/v1/brand/${file}.svg`, import.meta.url), "utf8").trim();
const lockup = brandLockup({ site: SITE, mark: brand("oiksys-mark-small"), wordmark: brand("oiksys-wordmark") });

/**
 * The document of the application, with the marks that the server fills for the person (writeFrame).
 * @param {string} [item]  what the link opens there (a task, a piece), as the lists of this person name it
 * @param {{ title: string, sender_display: string, href: string }[]} [waiting]  the conversations of Recepción, each where its link leads
 * @param {object|null} [noun]  the word for the clients that the portal was built with
 */
export function appPage(id, item = "", waiting = [], noun = undefined) {
  const [name, current] = APPS[id], sheet = SHEETS.includes(id);
  return workDocument({ site: SITE, lockup, current, title: name, script: "/_frame/v1/page.js", main: `<div class="ok-none"><b>${item ? esc(item) : TEXT.title(name)}</b><p>${item ? TEXT.item(name) : clientText(TEXT.about[id], noun)}</p><p>${TEXT.example}</p>
<div class="ok-none-do">${sheet ? `<a class="ok-btn is-primary" href="/next/apps/${id}/">${TEXT.sheet(name)}</a><a class="ok-btn" href="/next/">${TEXT.home}</a>` : `<a class="ok-btn is-primary" href="/next/">${TEXT.home}</a>`}</div>
${waiting.length ? `<ul class="ok-panel-list">${waiting.map(({ title, sender_display, href }) => `<li id="${esc(href.split("#")[1] ?? "")}"><b>${esc(title)}</b><small>${esc(sender_display ?? "")}</small></li>`).join("")}</ul>` : ""}</div>` });
}

/**
 * What a project of Plane opens for a guest: a page with no menu of the team, which would send them back to their own.
 * @param {string} [project]  the name of the project, when it is one of theirs
 */
export const guestPlanePage = (project) => withNames(outsidePage({ site: SITE, lockup, title: "Plane · {marca}",
  heading: project || TEXT.title("Plane"), text: [project ? TEXT.item("Plane") : TEXT.example], home: TEXT.back }));

// The previews of Webs live in an address of their own, which here belongs to nobody: they open under this path, and
// what the portal says of that address in its script and its answers says this one.
export const PREVIEWS = "/demo-app/vista";
export const withOwnPreviews = (text, origin) => (INSTALLATION.vista ? text.replaceAll(INSTALLATION.vista, origin + PREVIEWS) : text);

/**
 * The links of a page, or of the frame's markup (frame.json), to an address of the installation, led to this same one:
 * those of the example belong to nobody. Only where a link is written, never the address as a text.
 */
export function withOwnAddresses(text, origin) {
  const local = new URL(origin).origin, own = [[INSTALLATION.origin, ""], [INSTALLATION.plane, ""], ...OUTSIDE.map(([address, id]) => [address, "/demo-app/" + id])];
  const here = (address) => { const [from, to] = own.find(([start]) => address === start || address.startsWith(start + "/")) ?? []; return from ? local + to + address.slice(from.length) : null; };
  const localLinks = (data) => {
    for (const group of data.catalogue ?? []) for (const item of group.items) { const address = here(item.href); if (address) Object.assign(item, { href: address, out: false }); }
    return data;
  };
  const linked = text.replaceAll(/((?:href|data-ok-plane)=\\?")(https:[^"\\]+)/g, (whole, attribute, address) => {
    // The root of Plane takes each person to their workspace. Here the root is Inicio, so its link goes to the workspace of the example.
    const root = attribute.startsWith("href") && [INSTALLATION.plane, INSTALLATION.plane + "/"].includes(address), mine = root ? `${local}/${WORKSPACES[0]}/` : here(address);
    return mine ? attribute + mine : whole;
  });
  if (linked.startsWith("{")) return JSON.stringify(localLinks(JSON.parse(linked)));
  return linked.replace(/<script type="application\/json" id="ok-data">([^<]+)<\/script>/, (whole, json) => {
    const data = JSON.parse(json);
    if (data.plane !== INSTALLATION.plane) return whole;
    data.plane = local;
    return whole.replace(json, () => JSON.stringify(localLinks(data)).replaceAll("<", "\\u003c"));
  });
}
