// The applications the menu opens that are programs of their own and are not in this repository. In a company their
// entry opens them; here it opens a page that says so, inside the frame, instead of an error or an address that does
// not exist. A module's page (Anuncios, CRM, Tableros) and Plane's look the same: the frame is put by mount.js, as in
// any page the shell does not render.
import { readFile } from "node:fs/promises";
import { INSTALLATION, SITE } from "../../src/installation.mjs";
import { withNames } from "../../src/product-name.mjs";
import { brandLockup, outsidePage } from "../../src/render-frame.mjs";
import TEXT from "./app-pages.es.mjs";

const APPS = { anuncios: ["Anuncios", "ads"], crm: ["CRM", "crm"], tableros: ["Tableros", "boards"], plane: ["Plane", "plane"],
  correo: ["Correo", "aplicaciones"], vault: ["Vaultwarden", "aplicaciones"], cuenta: ["Tu cuenta", "perfil"], mcp: ["MCP de Plane", "conexiones"], github: ["GitHub", "herramientas"] };
// Those with an address of their own on the Internet, if the installation has them, which in this company belongs to nobody: here they open under /demo-app/.
const OUTSIDE = [[INSTALLATION.correo, "correo"], [INSTALLATION.vault, "vault"], [INSTALLATION.login, "cuenta"], [INSTALLATION.mcp, "mcp"],
  [URL.canParse(SITE.devkitUrl) && new URL("..", SITE.devkitUrl + "/").href.slice(0, -1), "github"]].filter(([address]) => address);
// The ones with a sheet in Aplicaciones, which says what they do.
const SHEETS = ["anuncios", "crm", "tableros", "plane", "correo", "vault"];

// The workspace of the session the example signs in with (test-support/tools.mjs), and that of the installation.
const WORKSPACES = ["demo", INSTALLATION.workspace];

/** The application an address belongs to, or null: a module's own address, a workspace of Plane, or one of outside. */
export function appOf(pathname) {
  const outside = /^\/demo-app\/(\w+)(?:\/|$)/.exec(pathname)?.[1];
  if (outside) return OUTSIDE.some(([, id]) => id === outside) ? outside : null;
  const first = /^\/([\w-]+)(?:\/|$)/.exec(pathname)?.[1];
  return WORKSPACES.includes(first) ? "plane" : first !== "plane" && Object.hasOwn(APPS, first ?? "") && !OUTSIDE.some(([, id]) => id === first) ? first : null;
}

const esc = (text) => text.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

/** @param {string} [item]  what the link opens there (a task, a piece), as the page that has the link names it */
export function appPage(id, item = "") {
  const [name, entry] = APPS[id], sheet = SHEETS.includes(id) ? `<a class="ok-btn is-primary" href="/next/apps/${id}/">${TEXT.sheet(name)}</a>` : "";
  return `<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><meta name="robots" content="noindex"><title>${name} · OikSys</title>
<link rel="icon" href="/_frame/v1/brand/favicon.svg" type="image/svg+xml">
<script src="/_frame/v1/pre.js"></script><link rel="stylesheet" href="/_frame/v1/tokens.css"><link rel="stylesheet" href="/_frame/v1/frame.css">
<script type="module" src="/_frame/v1/mount.js"></script></head>
<body class="ok ok-work"><main data-ok-frame data-ok-current="${entry}">
<h1 class="ok-sr">${name}</h1>
<div class="ok-state"><b>${item ? esc(item) : TEXT.title(name)}</b><p>${item ? TEXT.item(name) : TEXT.about[id]}</p><p>${TEXT.example}</p>
<div class="ok-app-actions">${sheet}<a class="ok-btn" href="/next/">${TEXT.home}</a></div></div>
</main></body></html>`;
}

/** Whoever is not of the team does open Plane, where their project is: here, its name, with no menu of the team. */
export async function guestPlanePage(project) {
  const [mark, wordmark] = await Promise.all(["oiksys-mark-small", "oiksys-wordmark"].map((file) => readFile(new URL(`../../public/_frame/v1/brand/${file}.svg`, import.meta.url), "utf8")));
  return withNames(outsidePage({ site: SITE, lockup: brandLockup({ site: SITE, mark: mark.trim(), wordmark: wordmark.trim() }), title: "Plane · {marca}",
    heading: project || TEXT.title("Plane"), text: [project ? TEXT.item("Plane") : TEXT.example], home: TEXT.back }));
}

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
  const linked = text.replaceAll(/((?:href|data-ok-plane|data-ok-kit)=\\?")(https:[^"\\]+)/g, (whole, attribute, address) => { const mine = here(address); return mine ? attribute + mine : whole; });
  if (linked.startsWith("{")) return JSON.stringify(localLinks(JSON.parse(linked)));
  return linked.replace(/<script type="application\/json" id="ok-data">([^<]+)<\/script>/, (whole, json) => {
    const data = JSON.parse(json);
    if (data.plane !== INSTALLATION.plane) return whole;
    data.plane = local;
    return whole.replace(json, () => JSON.stringify(localLinks(data)).replaceAll("<", "\\u003c"));
  });
}
