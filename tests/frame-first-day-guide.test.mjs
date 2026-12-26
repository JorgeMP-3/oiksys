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
import { menuFor } from "../public/_frame/v1/menu-model.js";
import PAGES from "../public/_frame/v1/pages.js";
import H from "../public/_frame/v1/es-help.js";
import T from "../public/_frame/v1/es.js";

const root = new URL("..", import.meta.url).pathname;
const matrix = JSON.parse(await readFile(join(root, "content/roles.json"), "utf8"));
const site = { ...JSON.parse(await readFile(join(root, "deploy/example/site.json"), "utf8")), issuesEnabled: true };
const mainOf = (html) => html.slice(html.indexOf("<main"), html.indexOf("</main>"));
const textOf = (html) => html.replace(/<[^>]+>/g, "");

test("the guide needs a session, and Ayuda answers it by itself instead of leading to it", async (t) => {
  assert.equal(FIRST_DAY_GUIDE, "/next/guias/primer-dia/");
  assert.ok(!Object.values(PAGES).includes(FIRST_DAY_GUIDE), "it is not an entry of the menu nor in the table of the change");
  // It teaches the menu of before: its address leads to the answer of Ayuda, with the menu of today (tests/help-news.test.mjs).
  assert.deepEqual(frameRoute("/next/guias/primer-dia", { live: true }), { location: PAGES.guias + "?abrir=primer-dia" });
  const on = await bff(t, { buildPages: true });
  const cookie = await on.signIn(ANA);
  const noSession = await on.request(FIRST_DAY_GUIDE, undefined, { redirect: "manual" });
  assert.deepEqual([noSession.status, noSession.headers.get("location")], [302, "/next/?next=%2Fnext%2Fguias%2Fprimer-dia%2F"]);
  assert.equal((await on.request(FIRST_DAY_GUIDE, cookie)).headers.get("location"), PAGES.guias + "?abrir=primer-dia");
  const html = firstDayGuidePage({ site, lockup: "", matrix }).replaceAll("{marca}", installation(site).name);
  assert.match(html, /<body class="ok ok-work" data-ok-issues="[01]" data-ok-current="guias">\n<div class="ok-frame">/);
  assert.match(html, /<title>Tu primer día · OikSys<\/title>/);
  assert.deepEqual([...html.matchAll(/<script[^>]*src="([^"?]+)/g)].map((m) => m[1]), ["/_frame/v1/pre.js", "/_frame/v1/page.js"]);
  assert.doesNotMatch(html, /data-oiksys-shell|\/styles\.css|\/_shell\/v1\/|\sstyle=|<style|\son[a-z]+=/, "no bridge and no inline styles");
  // The only mark left is {who}, inside the attribute page.js fills; {marca} is already the visible name.
  assert.deepEqual([...html.matchAll(/\{[a-zA-Z]+\}/g)].map((m) => m[0]), ["{who}"]);

  const guides = await (await on.request("/next/guias/", cookie)).text();
  const { guides: written } = JSON.parse(/data-ok-help="([^"]*)"/.exec(guides)[1].replaceAll("&quot;", '"').replaceAll("&amp;", "&"));
  // Its page teaches the menu of before (public/_frame/v1/es-help.js answers with the one of today).
  assert.ok(!written.some((one) => one.href === FIRST_DAY_GUIDE));
  assert.equal(H.answers["primer-dia"][1], "Tu primer día");
});

test("the parts of the first day, in their order, with the names of the menu and of the pages", () => {
  const html = mainOf(firstDayGuidePage({ site, lockup: "", matrix })), text = textOf(html);
  assert.equal([...html.matchAll(/<h2 class="ok-h2" id="ok-s-[a-z]+">([^<]+)<\/h2>/g)].map((m) => m[1]).join(" | "),
    "Entrar | El menú | Inicio y Mi vista | Para qué sirve cada aplicación | Si ves «Sin acceso» | Si algo falla | Tu agente de IA | Si ya usabas {marca}");
  // Entering: one account, the entry page's own button and the menu button of a phone.
  assert.ok(text.includes(`pulsa «${T.entry.login}»`) && text.includes(`el botón «${T.frame.menu}»`));
  assert.ok(text.includes("Tu cuenta de {marca} sirve para todo {marca}"));
  // The menu in the order the rail draws it: top, areas, tools, Ayuda, and at the foot Administración and the name.
  assert.ok(text.includes("Inicio, Bandeja, Plan y Clientes."));
  assert.ok(text.includes("Estudio y Paid Media, cada una con sus aplicaciones. Si tienes herramientas del equipo, salen en «Herramientas»."));
  assert.ok(text.includes("Se despliega con Aplicaciones, Guías, Noticias, Incidencias y Cómo se conecta."));
  assert.ok(text.includes("Administración, si administras, y tu nombre, que abre Mi perfil."));
  const shell = matrix.roles.map((role) => menuFor({ matrix, user: { id: "1", role: role.id }, issues: true, labels: { ...T.frame.entries, ...T.frame.help }, pages: PAGES, plane: "" }));
  assert.deepEqual([...new Set(shell.flatMap((menu) => menu.top.map((item) => item.label)))], ["Inicio", "Bandeja", "Plan", "Clientes"]);
  assert.deepEqual(shell.find((menu) => menu.help.length).help.map((item) => item.label), ["Aplicaciones", "Guías", "Noticias", "Incidencias", "Cómo se conecta"]);
  // Mi vista only where Views are on, as in «La interfaz nueva».
  assert.deepEqual([...html.matchAll(/<li class="ok-item" data-ok-if="views" hidden><div><b class="ok-item-title">([^<]+)<\/b>/g)].map((m) => m[1]), ["Mi vista"]);
  assert.ok(text.includes("En Mi perfil › Mi vista ordenas tu menú"));
  // Clientes says what the page of Clientes has.
  assert.ok(text.includes("Aquí verás la lista de clientes a la que tienes acceso."));
  // Without access: who to ask and where to see what one has, by the names of Mi perfil.
  assert.ok(text.includes(`Mi perfil › «${T.permissions.title}»`) && text.includes(`Mi perfil › «${T.role.title}»`));
  // A problem goes to Incidencias; the agent, to the written guide of the MCP by its title in Guías.
  assert.ok(html.includes(`<p>Cuéntalo en <a class="ok-link" href="${PAGES.incidencias}">Incidencias</a>: qué hacías`));
  const [, mcp] = WRITTEN_GUIDES.find(([id]) => id === "mcp");
  assert.ok(html.includes(`<a class="ok-link" href="${PAGES["conectar-plane"]}">${mcp}</a>`) && text.includes(`Mi perfil › «${T.agent.title}»`));
  assert.ok(html.includes(`<a class="ok-link" href="/next/guias/interfaz/">${T.interfaceGuide.title}</a>`));
  // No word of the workshop, and the product's name never by hand.
  assert.doesNotMatch(text, /marco|puente|\.m?js|\.css|frame|shell|OikSys|Nexo|BFF|módulo/i);
  assert.doesNotMatch(html, /\{(?!marca\}|who\})[a-zA-Z]+\}/, "no name left without a value");
  // An installation without Incidencias neither lists it in Ayuda nor links to it.
  const bare = mainOf(firstDayGuidePage({ site: { ...site, issuesEnabled: false }, lockup: "", matrix }));
  assert.doesNotMatch(bare, /incidencias/i);
  assert.ok(textOf(bare).includes("Se despliega con Aplicaciones, Guías, Noticias y Cómo se conecta."));
});

test("each application: the modules of the matrix in the order of the menu, plus Plane from Estudio", () => {
  const apps = firstDayApps({ matrix, site });
  assert.deepEqual(apps.map((app) => [app.id, app.label, app.place, app.href]), [
    ["plane", "Plane", "Estudio", installation(site).plane],
    ["ads", "Anuncios", "Paid Media", "/anuncios/"],
    ["boards", "Tableros", "Paid Media", "/tableros/"],
    ["crm", "CRM", "Paid Media", "/crm/"],
    ["administration", "Administración", "Al pie del menú", "/equipo/"],
  ]);
  // Every module of the matrix is a row: a new one fails here.
  assert.deepEqual(apps.filter((app) => app.id !== "plane").map((app) => app.id).sort(), matrix.sections.filter((s) => s.status === "module").map((s) => s.id).sort());
  const html = mainOf(firstDayGuidePage({ site, lockup: "", matrix }));
  for (const app of apps) {
    assert.ok(html.includes(`<a class="ok-item-title" href="${app.href}"${app.out ? ' target="_blank" rel="noopener"' : ""}>${app.label}</a><p class="ok-meta">${app.place}${app.out ? " · se abre en otra pestaña" : ""}</p><p>`), app.id);
    assert.ok(app.text.length > 10, app.id);
  }
  // What a module is for is the matrix's own sentence, the one the team already reads.
  assert.equal(apps.find((app) => app.id === "ads").text, matrix.sections.find((s) => s.id === "ads").description);
  // The menu opens Plane from Estudio (menuFor), and only where the installation has it.
  assert.equal(firstDayApps({ matrix, site: { issuesEnabled: true } }).some((app) => app.id === "plane"), false);
  // A module the menu does not place yet goes to the top, where the menu puts it.
  const extra = { ...matrix, sections: [...matrix.sections, { id: "nueva", label: "Nueva", status: "module", href: "/nueva/", description: "Una aplicación nueva del equipo." }] };
  assert.deepEqual(firstDayApps({ matrix: extra, site })[0], { id: "nueva", label: "Nueva", place: T.interfaceGuide.top, href: "/nueva/", text: "Una aplicación nueva del equipo." });
});

test("«Sin acceso» names who administers when the BFF says so; if not, the usual sentence stays", async (t) => {
  const dist = await tempDir(t, "frame-first-day-guide-dist-");
  await build(dist);
  t.after(() => { for (const name of ["document", "matchMedia", "addEventListener", "localStorage", "location", "fetch"]) delete globalThis[name]; });
  const html = await readFile(join(dist, "next/guias/primer-dia/index.html"), "utf8");
  const [, template, today] = html.match(/<p data-ok-admins-named="([^"]+)">([^<]+)<\/p>/) ?? [];
  assert.ok(template?.includes("pídele el rol o el permiso a {who} y vuelve a abrirla."), template);
  assert.ok(today?.includes("pide el rol o el permiso a quien administra OikSys y vuelve a abrirla."), today);
  const session = { user: { id: "1", role: "studio", display_name: "Ana", is_guest: false }, capabilities: {}, csrf_token: "c", workspace: { slug: "demo" } };
  for (const [status, body, expected] of [
    [200, { schema_version: "oiksys.bff-administrators.v1", administrators: [{ name: "Marta" }] }, "pídele el rol o el permiso a Marta y vuelve"],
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
  // A page without that sentence asks nobody.
  const copy = await tempDir(t, "frame-first-day-guide-none-");
  await copyScripts(dist, copy);
  const page = fakePage({ session });
  await import(pathToFileURL(join(copy, "_frame/v1/page.js")).href);
  for (let i = 0; i < 4; i++) await settled();
  assert.equal(page.asked.filter((request) => request.url === "/api/bff/v1/administrators").length, 0);
});
