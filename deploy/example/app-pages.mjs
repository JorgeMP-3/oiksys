// The applications the menu opens that are programs of their own and are not in this repository. In a company their
// entry opens them; here it opens a page that says so, inside the frame, instead of an error or an address that does
// not exist. A module's page (Anuncios, CRM, Tableros) and Plane's look the same: the frame is put by mount.js, as in
// any page the shell does not render.
import { readFile } from "node:fs/promises";
import { INSTALLATION, SITE } from "../../src/installation.mjs";
import { withNames } from "../../src/product-name.mjs";
import { brandLockup, outsidePage } from "../../src/render-frame.mjs";

const TEXT = {
  lede: { anuncios: "Los anuncios de cada cliente: lo que gastan, lo que consiguen y cómo evolucionan.", crm: "Los contactos, las citas y las ventas, y de qué campaña vienen.",
    tableros: "Las pizarras donde el equipo comenta y valora las campañas.", plane: "Los proyectos y las tareas del equipo.",
    reception: "Lo que escriben los clientes por correo y WhatsApp, hasta que alguien lo clasifica.",
    correo: "Donde cada persona conecta su buzón.", vault: "Las contraseñas del equipo.",
    cuenta: "Donde cada persona pone o quita su segundo factor.", mcp: "La dirección que se pone en Claude o en ChatGPT para trabajar con Plane.",
    github: "Donde están los programas de la empresa." },
  title: (name) => `Aquí se abre ${name}`,
  body: (name) => `${name} es una aplicación aparte y no viene en este ejemplo. En una empresa que la tiene, se abre desde aquí.`,
  sheet: (name) => `Ver qué hace ${name}`,
  home: "Volver a Inicio",
  back: "Volver a tu proyecto",
  // The link was to one thing of the application: its page here says which.
  item: (name) => `Es lo que abre ${name} con este enlace. ${name} es una aplicación aparte y no viene en este ejemplo.`,
};
const APPS = { anuncios: ["Anuncios", "ads"], crm: ["CRM", "crm"], tableros: ["Tableros", "boards"], plane: ["Plane", "plane"], reception: ["Recepción", "tray"],
  correo: ["Correo", "aplicaciones"], vault: ["Vaultwarden", "aplicaciones"], cuenta: ["Tu cuenta", "perfil"], mcp: ["MCP de Plane", "conexiones"], github: ["GitHub", "herramientas"] };
// Those with an address of their own on the Internet, if the installation has them, which in this company belongs to nobody: here they open under /demo-app/.
const OUTSIDE = [[INSTALLATION.correo, "correo"], [INSTALLATION.vault, "vault"], [INSTALLATION.login, "cuenta"], [INSTALLATION.mcp, "mcp"],
  [URL.canParse(SITE.devkitUrl) && new URL("..", SITE.devkitUrl + "/").href.slice(0, -1), "github"]].filter(([address]) => address);
// The ones with a sheet in Aplicaciones, which says what they do.
const SHEETS = ["anuncios", "crm", "tableros", "plane", "correo", "vault"];

// The workspace of the session the example signs in with (test-support/herramientas.mjs), and that of the installation.
const WORKSPACES = ["demo", INSTALLATION.workspace];

/** The application an address belongs to, or null: a module's own address, a workspace of Plane or one of OUTSIDE. */
export function appOf(pathname) {
  const outside = /^\/demo-app\/(\w+)(?:\/|$)/.exec(pathname)?.[1];
  if (outside) return OUTSIDE.some(([, id]) => id === outside) ? outside : null;
  const first = /^\/([\w-]+)(?:\/|$)/.exec(pathname)?.[1];
  return WORKSPACES.includes(first) ? "plane" : first !== "plane" && Object.hasOwn(APPS, first ?? "") && !OUTSIDE.some(([, id]) => id === first) ? first : null;
}

const esc = (text) => text.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

/**
 * @param {string} [item]  what the link opens there (a task, a piece), as the page that has the link names it
 * @param {{ id: string, title: string, from: string }[]} [waiting]  the conversations of Recepción, each where its link leads
 */
export function appPage(id, item, waiting = []) {
  const [name, entry] = APPS[id], sheet = !SHEETS.includes(id) ? "" : `<a class="ok-btn is-primary" href="/next/apps/${id}/">${TEXT.sheet(name)}</a>`;
  return `<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>${name} · OikSys</title>
<link rel="icon" href="/_frame/v1/brand/favicon.svg" type="image/svg+xml">
<script src="/_frame/v1/pre.js"></script><link rel="stylesheet" href="/_frame/v1/tokens.css"><link rel="stylesheet" href="/_frame/v1/frame.css">
<script type="module" src="/_frame/v1/mount.js"></script></head>
<body class="ok"><main data-ok-frame data-ok-current="${entry}">
<header class="ok-ph"><div class="ok-ph-main"><h1 class="ok-h1">${name}</h1><p class="ok-lede">${TEXT.lede[id]}</p></div></header>
<div class="ok-state"><b>${item ? esc(item) : TEXT.title(name)}</b><p>${item ? TEXT.item(name) : TEXT.body(name)}</p>
<div class="ok-app-actions">${sheet}<a class="ok-btn" href="/next/">${TEXT.home}</a></div></div>
${waiting.length ? `<ul class="ok-list ok-section">${waiting.map((one) => `<li class="ok-item" id="${one.id}"><div><b class="ok-item-title">${esc(one.title)}</b><p>${esc(one.from)}</p></div></li>`).join("")}</ul>
` : ""}</main></body></html>`;
}

/**
 * What a project of Plane opens for a guest: a page with no menu of the team, which would send them back to their own.
 * @param {string} [project]  the name of the project, when it is one of theirs
 */
export async function guestPlanePage(project) {
  const [mark, wordmark] = await Promise.all(["oiksys-mark-small", "oiksys-wordmark"].map((file) => readFile(new URL(`../../public/_frame/v1/brand/${file}.svg`, import.meta.url), "utf8")));
  return withNames(outsidePage({ site: SITE, lockup: brandLockup({ site: SITE, mark: mark.trim(), wordmark: wordmark.trim() }), title: "Plane · {marca}",
    heading: project || TEXT.title("Plane"), text: [project ? TEXT.item("Plane") : TEXT.body("Plane")], home: TEXT.back }));
}

// The previews of Webs live in an address of their own, which here belongs to nobody: they open under this path, and
// what the portal says of that address (its script, its answers and its policy) says this one.
export const PREVIEWS = "/demo-app/vista";
export const withOwnPreviews = (text, origin) => (INSTALLATION.vista ? text.replaceAll(INSTALLATION.vista, origin + PREVIEWS) : text);

/**
 * The links of a page, or of the frame's markup (frame.json), to an address of the installation, led to this same one:
 * those of the example belong to nobody. Only where a link is written, never the address as a text.
 */
export function withOwnAddresses(text, origin) {
  const own = [[INSTALLATION.origin, ""], [INSTALLATION.plane, ""], ...OUTSIDE.map(([address, id]) => [address, "/demo-app/" + id])];
  return text.replaceAll(/((?:href|data-ok-plane)=\\?")(https:[^"\\]+)/g, (whole, attribute, address) => {
    const [from, to] = own.find(([start]) => address === start || address.startsWith(start + "/")) ?? [];
    return from ? attribute + origin + to + address.slice(from.length) : whole;
  });
}
