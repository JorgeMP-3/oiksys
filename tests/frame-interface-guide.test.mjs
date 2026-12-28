// The written guide «La interfaz nueva» (/next/guias/interfaz/): a native page of the new frame, whose table
// «Antes → Ahora» follows the menu of the frame. An entry of the menu that is not in the guide fails here.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import test from "node:test";
import { bff, ANA } from "../test-support/tools.mjs";
import { frameRoute, INTERFACE_GUIDE } from "../src/frame-entry.mjs";
import { INSTALLATION } from "../src/installation.mjs";
import { installation } from "../src/render-frame.mjs";
import { aliasRows, interfaceGuidePage, interfaceRows } from "../src/render-frame-guide.mjs";
import { ALIASES, CANONICAL } from "../src/frame-pages.mjs";
import { WRITTEN_GUIDES } from "../src/guides.mjs";
import { personMenu } from "../src/person-menu.mjs";
import PAGES from "../public/_frame/v1/pages.js";
import H from "../public/_frame/v1/es-help.js";
import { opening } from "../public/_frame/v1/pieces-model.js";
import T from "../public/_frame/v1/es.js";
import W from "../public/_frame/v1/es-work.js";

const root = new URL("..", import.meta.url).pathname;
const matrix = JSON.parse(await readFile(join(root, "content/roles.json"), "utf8"));
const site = { ...JSON.parse(await readFile(join(root, "deploy/example/site.json"), "utf8")), issuesEnabled: true };
const mainOf = (html) => html.slice(html.indexOf("<main"), html.indexOf("</main>"));
// Everything the server can write in «Menú completo» and at the foot of the menu, for somebody who sees it all. What leads to
// Ayuda is apart: the guide says in which part of it each of the pages of before is.
function menuEntries(plane = true) {
  const { data, foot } = personMenu({ matrix, user: { id: "1", is_guest: false, role: "admin", can_manage_roles: true }, see: () => true, readable: new Set(["anuncios", "crm", "tableros"]), connected: plane, workspace: "demo", tools: [] });
  const own = new Set(["perfil", "guias", "incidencias"]), items = data.catalogue.flatMap((group) => group.items).filter((item) => !own.has(item.id));
  assert.ok(foot.some((item) => item.id === "administration"));
  // Plane opens at the workspace of each person, and the guide is the same for everybody.
  return items.map((item) => (item.id === "plane" ? { ...item, href: installation(site).plane } : item));
}

test("the guide asks for a session and is not in pages.js", async (t) => {
  assert.equal(INTERFACE_GUIDE, "/next/guias/interfaz/");
  assert.ok(!Object.values(PAGES).includes(INTERFACE_GUIDE), "it is not an entry of the menu nor in the table of the change");
  assert.deepEqual(frameRoute("/next/guias/interfaz", { live: true }), { location: INTERFACE_GUIDE });
  const on = await bff(t, { buildPages: true });
  const cookie = await on.signIn(ANA);
  const noSession = await on.request(INTERFACE_GUIDE, undefined, { redirect: "manual" });
  assert.deepEqual([noSession.status, noSession.headers.get("location")], [302, "/next/?next=%2Fnext%2Fguias%2Finterfaz%2F"]);
  const served = await on.request(INTERFACE_GUIDE, cookie), html = await served.text();
  assert.equal(served.status, 200);
  // A native page of the frame: its rail in the markup, Guías as the menu entry, page.js, no v1 stylesheet.
  assert.match(html, /<body class="ok ok-work" data-ok-issues="[01]" data-ok-current="guias">\n<div class="ok-frame">/);
  assert.match(html, /<title>La interfaz nueva · OikSys<\/title>/);
  assert.deepEqual([...html.matchAll(/<script[^>]*src="([^"?]+)/g)].map((m) => m[1]), ["/_frame/v1/pre.js", "/_frame/v1/page.js"]);
  assert.doesNotMatch(html, /data-oiksys-shell|\/styles\.css|\/_shell\/v1\/|\sstyle=|<style|\son[a-z]+=|\{[a-zA-Z]+\}/, "no bridge, no inline styles and no marker without a value");

  // Ayuda answers it in a few lines, and leads from there to this page (tests/frame-first-day-guide.test.mjs says the same of its own).
  const guides = await (await on.request("/next/guias/", cookie)).text();
  const { guides: written, whole } = JSON.parse(/data-ok-help="([^"]*)"/.exec(guides)[1].replaceAll("&quot;", '"').replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&#39;", "'").replaceAll("&amp;", "&"));
  assert.equal(whole.interfaz, INTERFACE_GUIDE);
  assert.equal(H.answers.interfaz[1], "La interfaz nueva");
  assert.deepEqual(written.filter((one) => one.href && !one.href.startsWith("/next/")), [], "no written guide leads to the earlier frame");
  // A video recorded with the interface of before (content/guides.json, old_interface) says so, and so do the two whose
  // steps are told again (es-help.js, `retold`). The two that only showed that interface are not here: an answer took the
  // place of each (NOW, help-model.js).
  assert.deepEqual(written.filter((one) => one.old).map((one) => one.id), ["plane-recepcion", "plane-notificaciones", "webs-publicar", "webs-comparar", "webs-aprobar"]);
});

test("the table «Antes → Ahora» has every entry of the menu of the frame, with its name and its address", () => {
  const html = mainOf(interfaceGuidePage({ site, lockup: "", matrix }));
  const entries = menuEntries(), help = [["aplicaciones", "Aplicaciones", "/next/guias/?tipo=aplicaciones"], ["guias", "Guías", "/next/guias/"], ["noticias", "Novedades", "/next/guias/?ver=novedades"], ["incidencias", "Problemas", "/next/guias/?ver=problemas"], ["conexiones", "Cómo se conecta", "/next/guias/?abrir=conexiones"]];
  assert.deepEqual(entries.map((item) => item.id).sort(), ["administration", "ads", "boards", "clients", "correo", "crm", "home", "paid", "plan", "plane", "results", "studio", "tray", "vault", "webs"]);
  // A row that opens outside (Plane, the mail, the passwords) opens beside, as the menu opens it, and says so.
  for (const item of entries) assert.ok(html.includes(`<a class="ok-link" href="${item.href}"${item.out ? ' target="_blank" rel="noopener"' : ""}>${item.label}</a>${item.out ? " (se abre en otra pestaña)" : ""}</td></tr>`), `missing in the guide: ${item.id} (${item.label})`);
  assert.deepEqual(entries.filter((item) => item.out).map((item) => item.id), ["plane", "correo", "vault"]);
  // Nothing else is a row of the menu, and each says where the v1 rail had it.
  const rows = interfaceRows({ matrix, site });
  assert.deepEqual(rows.map((row) => row.id).sort(), [...entries.map((item) => item.id), ...help.map(([id]) => id)].sort());
  const row = (id) => rows.find((r) => r.id === id);
  // Clientes and Bandeja are the frame's own: the guide says they did not exist before.
  assert.deepEqual(row("clients"), { id: "clients", before: ["No existía"], place: "Menú completo", label: "Clientes", href: "/next/clientes/" });
  assert.deepEqual(row("tray"), { id: "tray", before: ["No existía"], place: "Menú completo", label: "Bandeja", href: "/next/bandeja/" });
  assert.deepEqual(rows.map((r) => r.id).slice(0, 3), ["home", "tray", "clients"]);
  // Each role has its own menu: what is true for everybody is that the rest is in «Menú completo».
  assert.equal(row("home").place, "Tu menú");
  assert.deepEqual(row("plan"), { id: "plan", before: ["General", "Planificador"], place: "Menú completo", label: "Plan", href: "/next/planificador/" });
  assert.deepEqual(row("studio"), { id: "studio", before: ["Departamentos", "Estudio"], place: "Menú completo", label: "Piezas", href: "/next/estudio/" });
  assert.deepEqual(row("crm"), { id: "crm", before: ["General", "CRM"], place: "Menú completo", label: "CRM", href: "/crm/" });
  assert.deepEqual(row("administration"), { id: "administration", before: ["Departamentos", "Administración"], place: "Al pie del menú", label: "Administración", href: "/equipo/" });
  for (const [id, label, href] of help) assert.deepEqual(row(id), { id, before: ["Portal", T.frame.help[id]], place: "Ayuda", label, href });
  assert.ok(html.includes("<tr><td>General › Planificador</td><td>Menú completo › <a"));
  // The blocks of the Inicio of before, each in the page that has it now.
  const now = Object.fromEntries([...html.matchAll(/<tr><td>Inicio › ([^<]+)<\/td><td><a class="ok-link" href="([^"]+)">([^<]+)<\/a>([^<]*)<\/td>/g)].map((m) => [m[1], [m[2], m[3] + m[4]]]));
  assert.deepEqual(now, { "Avisos": ["/next/", "Inicio › «Te toca»"], "Accesos rápidos": ["/next/todo/", "Menú completo: lo primero, en tu menú"], "Te toca hoy": ["/next/", "Inicio › «Te toca»"], "Notificaciones": ["/next/", "Inicio › «Avisos»"],
    "Mi organización": ["/next/estudio/?vista=equipo", "Piezas › «Mi organización»"], "Tus clientes": ["/next/clientes/", "Clientes"], "Por clasificar": ["/next/", "Inicio › «Te toca»"] });
  assert.equal(opening("?vista=equipo").view, "team", "the address of that view is the one Piezas reads");
  // A section «en preparación» is not in the menu, so it is not in the guide.
  assert.ok(matrix.sections.some((s) => s.status === "soon"));
  for (const soon of matrix.sections.filter((s) => s.status === "soon")) assert.equal(row(soon.id), undefined, soon.id);
  // The table is the frame's, inside its scrolling wrapper, so it does not break a narrow screen.
  assert.match(html, /<div class="ok-table-wrap" tabindex="0" role="group" aria-labelledby="ok-s-where">\n<table class="ok-table" aria-labelledby="ok-s-where">\n<thead><tr><th scope="col">Antes<\/th><th scope="col">Ahora<\/th><\/tr><\/thead>/);
  // Mi perfil, the look and signing out: not entries of the menu, three more rows that lead to Mi perfil.
  assert.equal(html.split(`<a class="ok-link" href="${PAGES.perfil}">Mi perfil</a>`).length - 1, 3);
  assert.ok(html.includes("› «Aspecto», y en tu nombre</td>") && html.includes("› «Sesión», y en tu nombre</td>"));
});

test("the guide says what there is: sections, names of the menu and of Mi perfil, the search box and who to tell", async () => {
  const html = mainOf(interfaceGuidePage({ site, lockup: "", matrix })), text = html.replace(/<[^>]+>/g, "");
  assert.equal([...html.matchAll(/<h2 class="ok-h2" id="ok-s-[a-z]+">([^<]+)<\/h2>/g)].map((m) => m[1]).join(" | "),
    "Qué cambia | Qué hay en Mi perfil | Dónde está cada cosa | Si no puedes entrar en algo | En el móvil | Con el teclado | Si algo no está donde esperas");
  const all = [...T.interfaceGuide.changes, ...T.interfaceGuide.profile, ...T.interfaceGuide.keys];
  assert.equal((html.match(/<li class="ok-item"[ >]/g) ?? []).length, all.length);
  // A row that is true only for some sessions comes hidden, with the mark shell.js shows it by: the search box and
  // its key only where the session has the search, Mi vista only where Views are on. The rest is always there.
  const marked = (mark) => [...html.matchAll(new RegExp(`<li class="ok-item"${mark} hidden><div><b class="ok-item-title">([^<]+)</b>`, "g"))].map((m) => m[1]);
  assert.deepEqual(marked(' data-ok-if="search"'), ["Hay un buscador arriba", "/"]);
  assert.deepEqual(marked(' data-ok-if="views"'), ["Mi vista"]);
  assert.equal((html.match(/<li class="ok-item">/g) ?? []).length, all.length - 3);
  assert.deepEqual(all.filter((row) => row[2]).map((row) => row[2]), ["search", "views", "search"]);
  // Nothing outside those rows names the search box as if it were there.
  const always = html.replace(/<li class="ok-item" data-ok-[^>]* hidden>[\s\S]*?<\/li>/g, "").replace(/<[^>]+>/g, "");
  assert.doesNotMatch(always, /buscador|lupa/);
  // The menu, by the names the frame itself shows, and how many entries it shows of it (src/frame-person.mjs).
  assert.ok(text.includes(`está en «${W.frame.all}», por grupos y con un filtro`) && text.includes("seis en el ordenador y cuatro en la barra del móvil"));
  assert.match(await readFile(join(root, "src/frame-person.mjs"), "utf8"), /IN_MENU = 6, IN_TABS = 4/);
  // What people chose before and is kept without being drawn is said by name: the areas of the menu and the blocks of Inicio.
  assert.ok(text.includes("El menú ya no se agrupa por áreas") && text.includes("En Inicio ya no se eligen los bloques"));
  assert.ok(text.includes("En «Menú completo» solo sale lo que tú puedes abrir."));
  assert.ok(html.includes("Anuncios, CRM, Tableros y Administración conservan por ahora su menú de antes."));
  assert.doesNotMatch(html, /\{(?!marca\})[a-z]+\}/, "no name left without a value ({marca} is put by the build)");

  // Mi perfil: the guide names its sections as the page does, and in the page's order.
  const profile = await readFile(join(root, "src/render-frame.mjs"), "utf8");
  const order = ["ok-s-agent", "ok-s-role", "ok-s-permissions", "whoSeesWhat(matrix, {", "ok-s-look", "ok-s-app-prefs", "ok-s-views", "ok-s-view-as", "ok-s-second", "ok-s-stored", "ok-s-session"].map((id) => profile.indexOf(id.startsWith("ok-") ? `id="${id}"` : `\n\${${id}`));
  assert.ok(order.every((at, i) => at > 0 && (i === 0 || at > order[i - 1])), "the order of the sections of Mi perfil");
  const section = html.slice(html.indexOf('id="ok-s-profile"'), html.indexOf('id="ok-s-where"'));
  const sections = [T.agent.title, T.role.title, T.permissions.title, T.whoSees.title, T.profile.look, T.profile.apps, T.views.title, T.profile.viewAs.title, T.profile.secondFactor.title, T.stored.title, T.profile.session];
  assert.deepEqual([...section.matchAll(/<b class="ok-item-title">([^<]+)<\/b>/g)].map((m) => m[1]), sections);
  assert.deepEqual(sections, ["Mi agente", "Tu rol", "Lo que puedes ver y hacer", "Quién ve qué", "Aspecto", "Preferencias de las aplicaciones", "Mi vista", "Ver como", "Segundo factor", "Lo que {marca} guarda de tu perfil", "Sesión"]);
  // Every section of the page is in the guide: a new one there fails here.
  assert.equal((profile.slice(profile.indexOf('id="ok-s-agent"'), profile.indexOf('id="ok-s-session"')).match(/<h2 class="ok-h2" id="ok-s-/g) ?? []).length + 3, sections.length, "the first and the last are left out of the slice, and «Quién ve qué» is written by whoSeesWhat");
  // Mi vista is in the page only where Views are on (OIKSYS_BFF_VIEWS; the page keeps it hidden until then), and
  // the guide's row follows the same signal of the session; what it says is what the section says.
  assert.match(profile, /id="mi-vista" aria-labelledby="ok-s-views" data-ok-views-section hidden>/);
  assert.match(section, /<li class="ok-item" data-ok-if="views" hidden><div><b class="ok-item-title">Mi vista<\/b><p>Ordenas tu menú\. No da ni quita acceso: lo que no pongas en él sigue en «Menú completo»\.<\/p>/);
  assert.ok(T.views.lede.startsWith("Ordena tu menú.") && T.views.lede.includes("no da ni quita acceso"));
  // Mi agente also has the WhatsApp agent, for whoever has it (the page keeps that block hidden until it knows).
  assert.match(profile, /data-ok-whatsapp hidden>/);
  // So does the card of the plugins of each role, hidden until the page knows the role.
  assert.match(profile, /data-ok-plugins="\$\{esc\(id\)\}" hidden>/);
  assert.ok(section.includes("los plugins de tu rol"));
  assert.ok(section.includes("si lo tienes disponible, el acceso al agente de WhatsApp") && T.agent.whatsapp.title === "Agente de WhatsApp");
  assert.ok(section.includes(`El botón «${T.frame.logout}».`));
  // What it says of the permissions is what that section lists.
  for (const action of ["ver", "editar", "borrar"]) assert.ok(Object.values(T.permissions.actions).map((name) => name.toLowerCase()).includes(action) && section.includes(action), action);
  assert.ok(section.includes("tus herramientas") && T.permissions.tools.title === "Tus herramientas");

  // Inicio: its two views by the names the page gives them, and nothing of what the interface of before had but to say it is gone.
  assert.ok(text.includes(`En «${W.home.views.mine}», lo que espera por ti`) && text.includes(`En «${W.home.views.arrived}», lo que te dicen`));
  assert.doesNotMatch(text.replace("El menú ya no se agrupa por áreas", ""), /tu panel|por áreas|agrupan sus aplicaciones/, "what the interface of before had");

  // The search: what it finds, how many letters and its keys are the ones of the script and of its texts.
  const shell = await readFile(join(root, "public/_frame/v1/shell.js"), "utf8"), search = await readFile(join(root, "public/_frame/v1/search.js"), "utf8");
  // What it finds is taken from the box's own words, so it follows them when the box finds more.
  assert.match(T.search.hint, /^Buscar \S/);
  assert.ok(text.includes(`Encuentra ${T.search.hint.slice("Buscar ".length)}.`) && text.includes("Escribe al menos dos letras") && T.search.short === "Escribe al menos dos letras");
  assert.match(shell, /event\.key === "\/" \? [^\n]* : event\.key\.toLowerCase\(\) === "k" && \(event\.ctrlKey \|\| event\.metaKey\)/);
  assert.ok(text.includes("/Va al buscador. También Ctrl+K, o ⌘+K en un Mac."));
  assert.match(search, /event\.key === "ArrowDown" \|\| event\.key === "ArrowUp"/);
  assert.match(search, /event\.key !== "Enter"/);
  assert.ok(text.includes("muévete con las flechas y pulsa Intro"));
  assert.ok(search.includes('event.key === "Escape"') && text.includes("⌘+K en un Mac. Esc lo cierra."));
  // In the lists of Inicio and Clientes: the arrows go from one row to another, and Esc closes what is open beside.
  assert.match(await readFile(join(root, "public/_frame/v1/work-controls.js"), "utf8"), /\{ ArrowDown: 1, j: 1, ArrowUp: -1, k: -1 \}/);
  assert.ok(text.includes("FlechasEn una lista, pasan de una fila a otra.") && text.includes("EscCierra lo que tengas abierto al lado de la lista."));
  // «Saltar al contenido» is the frame's own name for its first link.
  assert.ok(text.includes(`Lo primero que encuentras es «${T.frame.skip}»`) && /<a class="ok-skip[^"]*" href="#ok-main">/.test(await readFile(join(root, "src/render-layout.mjs"), "utf8")));

  // Without access: who gives it, as the page of «sin acceso» says, and where to see what one has.
  assert.ok(T.standIn.denied.text.startsWith("Los permisos los da quien administra {marca}.") && text.includes("los permisos los da quien administra {marca}."));
  assert.ok(text.includes(`está en Mi perfil, en «${T.permissions.title}».`));

  // The mobile app: a link to the written guide of Guías, by the title Guías gives it and at its address in the frame.
  const [, title] = WRITTEN_GUIDES.find(([id]) => id === "movil");
  assert.ok(html.includes(`<a class="ok-link" href="${PAGES["guia-movil"]}">${title}</a>.</p>`));
  assert.equal(PAGES["guia-movil"], "/next/guias/movil/");

  // Nothing the release does not have, and no word of the workshop.
  // Clientes is in this release: the guide names it, as an entry of the menu and among what changes.
  // Mi vista is named only in its own row, which is hidden until the session says Views are on.
  assert.doesNotMatch(always, /Mi vista|\bVistas?\b/, "pages that this delivery does not have");
  assert.doesNotMatch(text, /marco|puente|\.m?js|\.css|frame|shell|OikSys|Nexo/i, "no jargon, no files and no name written by hand");
  assert.ok(html.includes(`<p>Dínoslo en <a class="ok-link" href="${PAGES.guias}?ver=problemas">Ayuda, en «Problemas»</a>: cuéntanos`));
  // An installation without Incidencias: no row and no link to it.
  const bare = mainOf(interfaceGuidePage({ site: { ...site, issuesEnabled: false }, lockup: "", matrix }));
  assert.doesNotMatch(bare, /incidencias/i);
  assert.deepEqual(interfaceRows({ matrix, site: { ...site, issuesEnabled: false } }).map((r) => r.id).sort(), [...menuEntries(false).map((item) => item.id), "aplicaciones", "guias", "noticias", "conexiones"].sort());
  // Without the address of Plane the menu has no Plane, and neither has the guide.
  assert.equal(interfaceRows({ matrix, site: { issuesEnabled: true } }).some((r) => r.id === "plane"), false);
});

test("every «ahora» of the table exists: it is a page of the menu or of pages.js, and the earlier addresses with no page of their own have their row", () => {
  const html = mainOf(interfaceGuidePage({ site, lockup: "", matrix }));
  const table = html.slice(html.indexOf("<tbody>"), html.indexOf("</tbody>"));
  const rows = [...table.matchAll(/<tr><td>([^<]*)<\/td><td>([^<]*)<a class="ok-link" href="([^"]+)"(?: target="_blank" rel="noopener")?>([^<]+)<\/a>([^<]*)<\/td><\/tr>/g)].map((m) => ({ before: m[1], href: m[3], label: m[4] }));
  assert.equal(rows.length, (table.match(/<tr>/g) ?? []).length, "every row has its «antes» and its link");
  assert.equal(rows.length, interfaceRows({ matrix, site }).length + T.interfaceGuide.blocks.length + T.interfaceGuide.extra.length + Object.keys(ALIASES).length);
  // Every «now» that is a page of the frame is in pages.js; the rest are the modules of the menu, Plane, the mail and the passwords.
  const pages = new Set(Object.values(PAGES)), modules = new Set(matrix.sections.filter((s) => s.status === "module").map((s) => s.href));
  for (const { href, label } of rows) {
    assert.ok(href.startsWith("/next/") ? pages.has(href.split("?")[0]) : modules.has(href) || [installation(site).plane, `${INSTALLATION.correo}/`, `${INSTALLATION.vault}/`].includes(href), `${label}: ${href}`);
    assert.ok(label.trim().length > 0 && rows.every((other) => other.before.trim().length > 0));
  }
  // The addresses of before that are nobody's page: one row each, to the page the redirect leads to, by its menu name.
  const alias = aliasRows({ matrix });
  assert.deepEqual(alias.map((row) => [row.path, row.href]), Object.entries(ALIASES).map(([path, key]) => [path, PAGES[key]]));
  assert.deepEqual(alias.map((row) => [row.path, row.label]), [["/shell/", "Inicio"], ["/bienvenida/", "Guías"], ["/movil/", "Inicio"], ["/tu-proyecto/", "Inicio"]]);
  for (const row of alias) assert.ok(table.includes(`<tr><td>${row.before}</td><td><a class="ok-link" href="${row.href}">${row.label}</a></td></tr>`), row.path);
  assert.deepEqual(Object.keys(T.interfaceGuide.aliases).sort(), Object.keys(ALIASES).sort(), "no address without a row and no row without an address");
  // No address is shown as such to the reader: the table speaks of places, not of paths.
  assert.doesNotMatch(table.replace(/<[^>]+>/g, ""), /\/[a-z]+\//);
  // Every page of the menu that had a canonical address before is a row (the sheets, guides and connectors hang from those).
  const now = Object.fromEntries(interfaceRows({ matrix, site }).map((row) => [row.id, row.href]));
  for (const key of ["noticias", "guias", "aplicaciones", "conexiones", "incidencias", "home"]) assert.ok(rows.some((row) => row.href === now[key]) && Object.hasOwn(CANONICAL, key), key);
});

test("a new section comes out in the guide by itself", () => {
  const extra = { ...matrix, sections: [...matrix.sections, { id: "nueva", label: "Nueva", group: "equipo", status: "module", href: "/nueva/" }] };
  const row = interfaceRows({ matrix: extra, site }).find((r) => r.id === "nueva");
  assert.deepEqual(row && [row.place, row.label, row.href], ["Menú completo", "Nueva", "/nueva/"]);
});
