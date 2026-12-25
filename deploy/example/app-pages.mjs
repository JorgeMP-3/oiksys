// The applications the menu opens that are programs of their own and are not in this repository. In a company their
// entry opens them; here it opens a page that says so, inside the frame, instead of an error or an address that does
// not exist. A module's page (Anuncios, CRM, Tableros) and Plane's look the same: the frame is put by mount.js, as in
// any page the shell does not render.
import { INSTALLATION } from "../../src/installation.mjs";
import { MATRIX } from "../../src/installation-roles.mjs";
import { withChoices } from "../choices/choices.mjs";
import TEXT from "./app-pages.es.mjs";

const APPS = { anuncios: ["Anuncios", "ads"], crm: ["CRM", "crm"], tableros: ["Tableros", "boards"], plane: ["Plane", "plane"] };

// The workspace of the session the example signs in with (test-support/herramientas.mjs), and that of the installation.
const WORKSPACES = ["demo", INSTALLATION.workspace];

/** The application an address belongs to, or null: a module's own address, or a workspace of Plane. */
export function appOf(pathname) {
  const first = /^\/([\w-]+)(?:\/|$)/.exec(pathname)?.[1];
  return WORKSPACES.includes(first) ? "plane" : first !== "plane" && Object.hasOwn(APPS, first ?? "") ? first : null;
}

export function appPage(id) {
  const [name, entry] = APPS[id];
  return withChoices(`<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><meta name="robots" content="noindex"><title>${name} · OikSys</title>
<link rel="icon" href="/_frame/v1/brand/favicon.svg" type="image/svg+xml">
<script src="/_frame/v1/pre.js"></script><link rel="stylesheet" href="/_frame/v1/tokens.css"><link rel="stylesheet" href="/_frame/v1/frame.css">
<script type="module" src="/_frame/v1/mount.js"></script></head>
<body class="ok ok-work"><main data-ok-frame data-ok-current="${entry}">
<h1 class="ok-sr">${name}</h1>
<div class="ok-state"><b>${TEXT.title(name)}</b><p>${TEXT.about[id]}</p><p>${TEXT.example}</p>
<div class="ok-app-actions"><a class="ok-btn is-primary" href="/next/apps/${id}/">${TEXT.sheet(name)}</a><a class="ok-btn" href="/next/">${TEXT.home}</a></div></div>
</main></body></html>`, { roles: [...MATRIX.roles.filter(role => role.id !== "client"), { id: "sin", label: "" }] });
}

/**
 * The links to Plane of a page, or of the frame's markup (frame.json), led to this same address: that of the
 * installation belongs to nobody. Only where a link is written, never the address as a text.
 */
export const withOwnPlane = (text, origin) => {
  const local = new URL(origin).origin;
  const localLinks = data => {
    for (const group of data.catalogue ?? []) for (const item of group.items) {
      if (item.id === "plane" && item.href.startsWith(INSTALLATION.plane + "/")) {
        item.href = local + item.href.slice(INSTALLATION.plane.length);
        item.out = false;
      }
    }
    return data;
  };
  const linked = text.replaceAll(/((?:href|data-ok-plane)=\\?")([^"\\]+)/g,
  (whole, attribute, address) => (address === INSTALLATION.plane || address.startsWith(INSTALLATION.plane + "/") ? attribute + local + address.slice(INSTALLATION.plane.length) : whole));
  if (linked.startsWith("{")) return JSON.stringify(localLinks(JSON.parse(linked)));
  return linked.replace(/<script type="application\/json" id="ok-data">([^<]+)<\/script>/, (whole, json) => {
      const data = JSON.parse(json);
      if (data.plane !== INSTALLATION.plane) return whole;
      data.plane = local;
      return whole.replace(json, () => JSON.stringify(localLinks(data)).replaceAll("<", "\\u003c"));
    });
};
