// The written guide «Tu primer día» (/next/guias/primer-dia/): a native page of the new frame for the office team's
// first day. Its names are the menu's and the pages' own, its applications are the modules of the role matrix plus
// Plane, and «Sin acceso» names who administers once the BFF says who they are.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import test from "node:test";
import { bff, ANA } from "../test-support/tools.mjs";
import { build } from "../test-support/build.mjs";
import { tempDir } from "../test-support/tmp.mjs";
import { copyScripts, fakePage, settled } from "../test-support/frame-page.mjs";
import { FIRST_DAY_GUIDE, frameRoute } from "../src/frame-entry.mjs";
import { installation } from "../src/render-frame.mjs";
import { firstDayApps, firstDayGuidePage } from "../src/render-frame-first-day.mjs";
import { WRITTEN_GUIDES } from "../src/guides.mjs";
import { HELP } from "../public/_frame/v1/menu-model.js";
import PAGES from "../public/_frame/v1/pages.js";
import H from "../public/_frame/v1/es-help.js";
import P from "../public/_frame/v1/es-profile.js";
import T from "../public/_frame/v1/es.js";
import W from "../public/_frame/v1/es-work.js";

const root = new URL("..", import.meta.url).pathname;
const matrix = JSON.parse(await readFile(join(root, "content/roles.json"), "utf8"));
const site = { ...JSON.parse(await readFile(join(root, "deploy/example/site.json"), "utf8")), issuesEnabled: true };
const mainOf = (html) => html.slice(html.indexOf("<main"), html.indexOf("</main>"));
const textOf = (html) => html.replace(/<[^>]+>/g, "");

test("the guide needs a session, and Ayuda answers it by itself instead of leading to it", async (t) => {
  assert.equal(FIRST_DAY_GUIDE, "/next/guias/primer-dia/");
  assert.ok(!Object.values(PAGES).includes(FIRST_DAY_GUIDE), "it is not an entry of the menu nor in the table of the change");
  assert.deepEqual(frameRoute("/next/guias/primer-dia", { live: true }), { location: FIRST_DAY_GUIDE });
  assert.deepEqual(frameRoute(FIRST_DAY_GUIDE, { live: true }), { file: FIRST_DAY_GUIDE + "index.html", session: true });
  const on = await bff(t, { buildPages: true });
  const cookie = await on.signIn(ANA);
  const noSession = await on.request(FIRST_DAY_GUIDE, undefined, { redirect: "manual" });
  assert.deepEqual([noSession.status, noSession.headers.get("location")], [302, "/next/?next=%2Fnext%2Fguias%2Fprimer-dia%2F"]);
  const served = await on.request(FIRST_DAY_GUIDE, cookie), html = await served.text();
  assert.equal(served.status, 200);
  assert.match(html, /<body class="ok ok-work" data-ok-issues="[01]" data-ok-current="guias">\n<div class="ok-frame is-bar is-sheet">/);
  assert.match(html, /<title>Tu primer día · OikSys<\/title>/);
  assert.deepEqual([...html.matchAll(/<script[^>]*src="([^"?]+)/g)].map((m) => m[1]), ["/_frame/v1/pre.js", "/_frame/v1/page.js"]);
  assert.doesNotMatch(html, /data-oiksys-shell|\/styles\.css|\/_shell\/v1\/|\sstyle=|<style|\son[a-z]+=/, "no bridge and no inline styles");
  // The only mark left is {who}, inside the attribute page.js fills; {marca} is already the visible name.
  assert.deepEqual([...html.matchAll(/\{[a-zA-Z]+\}/g)].map((m) => m[0]), ["{who}"]);

  const guides = await (await on.request("/next/guias/", cookie)).text();
  const { whole } = JSON.parse(/data-ok-help="([^"]*)"/.exec(guides)[1].replaceAll("&quot;", '"').replaceAll("&amp;", "&"));
  // Ayuda answers it in a few lines (public/_frame/v1/es-help.js), and leads from there to this page.
  assert.equal(whole["primer-dia"], FIRST_DAY_GUIDE);
  assert.equal(H.answers["primer-dia"][1], "Tu primer día");
});

test("the parts of the first day, in their order, with the names of the menu and of the pages", () => {
  const html = mainOf(firstDayGuidePage({ site, lockup: "", matrix })), text = textOf(html);
  assert.equal([...html.matchAll(/<h2 class="ok-h2" id="ok-s-[a-z]+">([^<]+)<\/h2>/g)].map((m) => m[1]).join(" | "),
    "Entrar | El menú | Inicio y Tu menú | Para qué sirve cada aplicación | Si ves «Sin acceso» | Si algo falla | Tu agente de IA | Si ya usabas {marca}");
  // Entering: one account, the entry page's own button and the menu button of a phone.
  assert.ok(text.includes(`pulsa «${T.entry.login}»`) && text.includes(`«${W.frame.allShort}» abre todo lo demás`));
  assert.ok(text.includes("Tu cuenta de {marca} sirve para todo {marca}"));
  // The menu: what each role uses, «Menú completo», Ayuda, and at the foot Administración and the name.
  assert.ok(text.includes("Arriba, en el ordenador: Inicio, Clientes y «Aplicaciones», que abre las tuyas y las herramientas del equipo."));
  assert.ok(text.includes(W.frame.all + "Todo lo que puedes abrir, por grupos y con un filtro: páginas, aplicaciones y herramientas del equipo."));
  assert.ok(text.includes("Respuestas cortas y guías. Ahí están también Aplicaciones, Novedades, Problemas y Cómo se conecta."));
  assert.ok(text.includes("arriba a la derecha: Administración, si administras, el modo claro u oscuro, Mi perfil y «Salir»."));
  assert.deepEqual(HELP.map(([id]) => T.frame.help[id]), ["Aplicaciones", "Guías", "Noticias", "Incidencias", "Cómo se conecta"]);
  // «Tu menú» only where Views are on, as in «La interfaz nueva».
  assert.deepEqual([...html.matchAll(/<li class="ok-item" data-ok-if="views" hidden><div><b class="ok-item-title">([^<]+)<\/b>/g)].map((m) => m[1]), ["Tu menú"]);
  assert.ok(text.includes("En Mi perfil › «Tu menú» lo pones en orden"));
  // Clientes says what the page of Clientes has.
  assert.ok(text.includes("La lista de clientes a la que tienes acceso."));
  // Without access: who to ask and where to see what one has, by the names of Mi perfil.
  assert.ok(text.includes(`Mi perfil › «${P.can.title}»`) && text.includes(`Mi perfil › «${P.post.title}»`));
  // A problem goes to Ayuda; the agent, to the written guide of the MCP by its title in Guías.
  assert.ok(html.includes(`<p>Cuéntalo en <a class="ok-link" href="${PAGES.guias}?ver=problemas">Ayuda, en «Problemas»</a>: qué hacías`));
  const [, mcp] = WRITTEN_GUIDES.find(([id]) => id === "mcp");
  assert.ok(html.includes(`<a class="ok-link" href="${PAGES["conectar-plane"]}">${mcp}</a>`) && text.includes(`Mi perfil › «${P.agent.title}»`));
  assert.ok(html.includes(`<a class="ok-link" href="/next/guias/interfaz/">${T.interfaceGuide.title}</a>`));
  // No word of the workshop, and the product's name never by hand.
  assert.doesNotMatch(text, /marco|puente|\.m?js|\.css|frame|shell|OikSys|Nexo|BFF|módulo/i);
  assert.doesNotMatch(html, /\{(?!marca\}|who\})[a-zA-Z]+\}/, "no name left without a value");
  // An installation without Incidencias neither lists it in Ayuda nor links to it.
  const bare = mainOf(firstDayGuidePage({ site: { ...site, issuesEnabled: false }, lockup: "", matrix }));
  assert.doesNotMatch(bare, /incidencias/i);
  assert.ok(textOf(bare).includes("Ahí están también Aplicaciones, Novedades y Cómo se conecta."));
});

test("each application: Plane, and the modules of the matrix in its order", () => {
  const apps = firstDayApps({ matrix, site });
  assert.deepEqual(apps.map((app) => [app.id, app.label, app.href]), [
    ["plane", "Plane", installation(site).plane],
    ["ads", "Anuncios", "/anuncios/"],
    ["boards", "Tableros", "/tableros/"],
    ["crm", "CRM", "/crm/"],
    ["administration", "Administración", "/equipo/"],
  ]);
  // Every module of the matrix is a row: a new one fails here.
  assert.deepEqual(apps.filter((app) => app.id !== "plane").map((app) => app.id).sort(), matrix.sections.filter((s) => s.status === "module").map((s) => s.id).sort());
  const html = mainOf(firstDayGuidePage({ site, lockup: "", matrix }));
  for (const app of apps) {
    assert.ok(html.includes(`<a class="ok-item-title" href="${app.href}"${app.out ? ' target="_blank" rel="noopener"' : ""}>${app.label}</a>${app.out ? '<p class="ok-meta">Se abre en otra pestaña</p>' : ""}<p>`), app.id);
    assert.ok(app.text.length > 10, app.id);
  }
  // What a module is for is the matrix's own sentence, the one the team already reads.
  assert.equal(apps.find((app) => app.id === "ads").text, matrix.sections.find((s) => s.id === "ads").description);
  // Plane is there only where the installation has it.
  assert.equal(firstDayApps({ matrix, site: { issuesEnabled: true } }).some((app) => app.id === "plane"), false);
  // A new module is a row by itself, before what is at the foot of the menu.
  const extra = { ...matrix, sections: [...matrix.sections, { id: "nueva", label: "Nueva", status: "module", href: "/nueva/", description: "Una aplicación nueva del equipo." }] };
  assert.deepEqual(firstDayApps({ matrix: extra, site }).at(-2), { id: "nueva", label: "Nueva", href: "/nueva/", text: "Una aplicación nueva del equipo." });
});

test("«Sin acceso» names who administers when the BFF says so; if not, the usual sentence stays", async (t) => {
  const dist = await tempDir(t, "frame-first-day-guide-dist-");
  await build(dist);
  t.after(() => { for (const name of ["document", "matchMedia", "addEventListener", "localStorage", "location", "fetch"]) delete globalThis[name]; });
  const html = await readFile(join(dist, "next/guias/primer-dia/index.html"), "utf8");
  const [, template, today] = html.match(/<p data-ok-admins-named="([^"]+)">([^<]+)<\/p>/) ?? [];
  assert.ok(template?.includes("pídele el puesto o el permiso a {who} y vuelve a abrirla."), template);
  assert.ok(today?.includes("pide el puesto o el permiso a quien administra OikSys y vuelve a abrirla."), today);
  const session = { user: { id: "1", role: "studio", display_name: "Ana", is_guest: false }, capabilities: {}, csrf_token: "c", workspace: { slug: "demo" } };
  for (const [status, body, expected] of [
    [200, { schema_version: "oiksys.bff-administrators.v1", administrators: [{ name: "Marta" }] }, "pídele el puesto o el permiso a Marta y vuelve"],
    [200, { schema_version: "oiksys.bff-administrators.v1", administrators: [{ name: "Marta" }, { name: "Olga" }] }, "a Marta u Olga y vuelve"],
    [404, {}, today],
  ]) {
    const copy = await tempDir(t, "frame-first-day-guide-");
    await copyScripts(dist, copy);
    const page = fakePage({ session });
    const node = document.querySelector("[data-ok-admins-named]");
    Object.assign(node.dataset, { okAdminsNamed: template });
    node.textContent = today;
    await import(pathToFileURL(join(copy, "_frame/v1/page.js")).href);
    for (let i = 0; i < 4; i++) await settled();
    const asked = page.asked.filter((request) => request.url === "/api/bff/v1/administrators");
    assert.equal(asked.length, 1, "one request only, to the route of the contract");
    asked[0].answer(status, body);
    for (let i = 0; i < 4; i++) await settled();
    assert.ok(node.textContent.includes(expected), node.textContent);
  }
  // «Sin acceso» has another sentence for whoever administers and is not an owner: where it is, and who gives it, never themselves.
  for (const [who, expected] of [[{ can_manage_roles: true, display_name: "Ana" }, "Está allí: te lo da Olga."], [{ display_name: "Ana" }, "Pídeselo a Ana u Olga."]]) {
    const copy = await tempDir(t, "frame-first-day-guide-there-");
    await copyScripts(dist, copy);
    const page = fakePage({ session: { ...session, user: { ...session.user, ...who } } }), node = document.querySelector("[data-ok-admins-named]");
    Object.assign(node.dataset, { okAdminsNamed: "Pídeselo a {who}.", okAdminsThere: "Está allí: te lo da {who}." });
    await import(pathToFileURL(join(copy, "_frame/v1/page.js")).href);
    for (let i = 0; i < 4; i++) await settled();
    page.asked.find((request) => request.url === "/api/bff/v1/administrators").answer(200, { schema_version: "oiksys.bff-administrators.v1", administrators: [{ name: "Ana" }, { name: "Olga" }] });
    for (let i = 0; i < 4; i++) await settled();
    assert.equal(node.textContent, expected);
  }
  // A page without that sentence asks nobody.
  const copy = await tempDir(t, "frame-first-day-guide-none-");
  await copyScripts(dist, copy);
  const page = fakePage({ session });
  await import(pathToFileURL(join(copy, "_frame/v1/page.js")).href);
  for (let i = 0; i < 4; i++) await settled();
  assert.equal(page.asked.filter((request) => request.url === "/api/bff/v1/administrators").length, 0);
});
