// The written guide «La interfaz nueva» (/next/guias/interfaz/): a native page of the new frame, whose table
// «Antes → Ahora» follows the menu of the frame. An entry of the menu that is not in the guide fails here.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import test from "node:test";
import { bff, ANA } from "../test-support/herramientas.mjs";
import { frameRoute, INTERFACE_GUIDE } from "../src/frame-entry.mjs";
import { installation } from "../src/render-frame.mjs";
import { aliasRows, interfaceGuidePage, interfaceRows } from "../src/render-frame-guide.mjs";
import { ALIASES, CANONICAL } from "../src/frame-pages.mjs";
import { WRITTEN_GUIDES } from "../src/pages.mjs";
import { menuFor } from "../public/_frame/v1/menu-model.js";
import PAGES from "../public/_frame/v1/pages.js";
import T from "../public/_frame/v1/es.js";

const root = new URL("..", import.meta.url).pathname;
const matrix = JSON.parse(await readFile(join(root, "content/roles.json"), "utf8"));
const site = { ...JSON.parse(await readFile(join(root, "deploy/example/site.json"), "utf8")), issuesEnabled: true };
const mainOf = (html) => html.slice(html.indexOf("<main"), html.indexOf("</main>"));
// Every entry any role gets in the frame's menu, with the name and the address the menu gives it.
function menuEntries(issues) {
  const seen = new Map();
  for (const role of matrix.roles) {
    const menu = menuFor({ matrix, user: { id: "1", role: role.id, can_manage_roles: ["admin", "management", "administration"].includes(role.id) }, issues, labels: { ...T.frame.entries, ...T.frame.help }, pages: PAGES, plane: installation(site).plane });
    for (const item of [...menu.top, ...menu.areas.flatMap((area) => area.items), ...menu.foot, ...menu.help]) seen.set(item.id, item);
  }
  return [...seen.values()];
}

test("la guía existe solo en el marco nuevo: con el marco encendido y con sesión, sin estar en pages.js", async (t) => {
  assert.equal(INTERFACE_GUIDE, "/next/guias/interfaz/");
  assert.ok(!Object.values(PAGES).includes(INTERFACE_GUIDE), "no es una entrada del menú ni entra en la tabla del cambio");
  assert.deepEqual(frameRoute(INTERFACE_GUIDE, { enabled: false, live: true }), { status: 404 });
  assert.deepEqual(frameRoute("/next/guias/interfaz", { enabled: true, live: true }), { location: INTERFACE_GUIDE });
  const on = await bff(t, { construir: true, newFrame: true }), off = await bff(t, { construir: true });
  const cookie = await on.sesion(ANA);
  assert.equal((await off.pedir(INTERFACE_GUIDE, await off.sesion(ANA))).status, 404);
  const noSession = await on.pedir(INTERFACE_GUIDE, undefined, { redirect: "manual" });
  assert.deepEqual([noSession.status, noSession.headers.get("location")], [302, "/next/?next=%2Fnext%2Fguias%2Finterfaz%2F"]);
  const served = await on.pedir(INTERFACE_GUIDE, cookie), html = await served.text();
  assert.equal(served.status, 200);
  // A native page of the frame: its rail in the markup, Guías as the menu entry, page.js, no v1 stylesheet.
  assert.match(html, /<body class="ok" data-ok-issues="[01]" data-ok-current="guias">\n<div class="ok-app">/);
  assert.match(html, /<title>La interfaz nueva · (OikSys|Nexo)<\/title>/);
  assert.deepEqual([...html.matchAll(/<script[^>]*src="([^"?]+)/g)].map((m) => m[1]), ["/_frame/v1/pre.js", "/_frame/v1/page.js"]);
  assert.doesNotMatch(html, /data-oiksys-shell|\/styles\.css|\/_shell\/v1\/|\sstyle=|<style|\son[a-z]+=|\{[a-zA-Z]+\}/, "ni puente, ni estilos en línea, ni marcadores sin poner");

  // The first of the written guides of the frame's Guías, and only there.
  const guides = await (await on.pedir("/next/guias/", cookie)).text();
  const written = [...guides.slice(guides.indexOf('id="escritas"')).matchAll(/<a class="ok-item-title" href="([^"]+)">([^<]+)<\/a>/g)].map((m) => [m[1], m[2]]);
  // «Tu primer día» goes first (tests/frame-first-day-guide.test.mjs), this one right after it.
  assert.deepEqual(written[1], [INTERFACE_GUIDE, "La interfaz nueva"]);
  assert.deepEqual(written.filter(([href]) => !href.startsWith("/next/")), [], "ninguna guía escrita lleva al marco de siempre");
  assert.doesNotMatch(await (await on.pedir("/guias/", cookie)).text(), /interfaz/i, "la página de Guías de siempre no la lista");
  // A video recorded with the interface of before (content/guides.json, old_interface) says so under its text and
  // leads to this guide: the tour of the app, Incidencias and the three of Webs. The others say nothing.
  const note = `<p class="ok-meta">Grabado con la interfaz anterior. Dónde está ahora cada cosa: <a class="ok-link" href="${INTERFACE_GUIDE}">La interfaz nueva</a>.</p>`;
  const cards = [...guides.matchAll(/<article class="ok-video[^"]*" id="v-([a-z-]+)"[\s\S]*?<\/article>/g)].map((m) => [m[1], m[0].includes(`</p>\n${note}\n`)]);
  assert.deepEqual(cards.filter(([, noted]) => noted).map(([id]) => id), ["nexo", "incidencias", "webs-publicar", "webs-comparar", "webs-aprobar"]);
  assert.equal(cards.length, JSON.parse(await readFile(join(root, "content/guides.json"), "utf8")).guides.length);
  assert.equal(guides.split(note).length - 1, 5);
});

test("la tabla «Antes → Ahora» lleva cada entrada del menú del marco, con su nombre y su dirección", () => {
  const html = mainOf(interfaceGuidePage({ site, lockup: "", matrix }));
  const entries = menuEntries(true);
  assert.deepEqual(entries.map((item) => item.id).sort(), ["administration", "ads", "aplicaciones", "boards", "clients", "conexiones", "crm", "guias", "home", "incidencias", "noticias", "paid", "plan", "plane", "results", "studio", "tray", "webs"]);
  // A row that opens outside (Plane) opens beside, as the menu opens it, and says so.
  for (const item of entries) assert.ok(html.includes(`<a class="ok-link" href="${item.href}"${item.out ? ' target="_blank" rel="noopener"' : ""}>${item.label}</a>${item.out ? " (se abre en otra pestaña)" : ""}</td></tr>`), `falta en la guía: ${item.id} (${item.label})`);
  assert.deepEqual(entries.filter((item) => item.out).map((item) => item.id), ["plane"]);
  // Nothing else is a row of the menu, and each says where the v1 rail had it.
  const rows = interfaceRows({ matrix, site });
  assert.deepEqual(rows.map((row) => row.id).sort(), entries.map((item) => item.id).sort());
  const row = (id) => rows.find((r) => r.id === id);
  // Clientes is new: the frame's own entry, and the guide says it did not exist before.
  assert.deepEqual(row("clients"), { id: "clients", before: ["No existía"], place: "Arriba del menú", label: "Clientes", href: "/next/clientes/" });
  // So is Bandeja, right after Inicio.
  assert.deepEqual(row("tray"), { id: "tray", before: ["No existía"], place: "Arriba del menú", label: "Bandeja", href: "/next/bandeja/" });
  assert.deepEqual(rows.map((r) => r.id).slice(0, 4), ["home", "tray", "plan", "clients"]);
  assert.deepEqual(row("plan"), { id: "plan", before: ["General", "Planificador"], place: "Arriba del menú", label: "Plan", href: "/next/planificador/" });
  assert.deepEqual(row("studio"), { id: "studio", before: ["Departamentos", "Estudio"], place: "Estudio", label: "Piezas", href: "/next/estudio/" });
  assert.deepEqual(row("crm"), { id: "crm", before: ["General", "CRM"], place: "Paid Media", label: "CRM", href: "/crm/" });
  assert.deepEqual(row("administration"), { id: "administration", before: ["Departamentos", "Administración"], place: "Al pie del menú", label: "Administración", href: "/equipo/" });
  assert.deepEqual(row("conexiones"), { id: "conexiones", before: ["Portal", "Cómo se conecta"], place: "Ayuda", label: "Cómo se conecta", href: "/next/conexiones/" });
  assert.ok(html.includes("<tr><td>General › Planificador</td><td>Arriba del menú › <a"));
  // A section «en preparación» is not in the menu, so it is not in the guide.
  assert.ok(matrix.sections.some((s) => s.status === "soon"));
  for (const soon of matrix.sections.filter((s) => s.status === "soon")) assert.equal(row(soon.id), undefined, soon.id);
  // The table is the frame's, inside its scrolling wrapper, so it does not break a narrow screen.
  assert.match(html, /<div class="ok-table-wrap" tabindex="0" role="group" aria-labelledby="ok-s-where">\n<table class="ok-table" aria-labelledby="ok-s-where">\n<thead><tr><th scope="col">Antes<\/th><th scope="col">Ahora<\/th><\/tr><\/thead>/);
  // Mi perfil, the look and signing out: not entries of the menu, three more rows that lead to Mi perfil.
  assert.equal(html.split(`<a class="ok-link" href="${PAGES.perfil}">Mi perfil</a>`).length - 1, 3);
  assert.ok(html.includes("› «Aspecto»</td>") && html.includes("› «Sesión»</td>"));
});

test("la guía dice lo que hay: apartados, nombres del menú y de Mi perfil, el buscador y a quién avisar", async () => {
  const html = mainOf(interfaceGuidePage({ site, lockup: "", matrix })), text = html.replace(/<[^>]+>/g, "");
  assert.equal([...html.matchAll(/<h2 class="ok-h2" id="ok-s-[a-z]+">([^<]+)<\/h2>/g)].map((m) => m[1]).join(" | "),
    "Qué cambia | Qué hay en Mi perfil | Dónde está cada cosa | Si no puedes entrar en algo | En el móvil | Con el teclado | Si algo no está donde esperas");
  const all = [...T.interfaceGuide.changes, ...T.interfaceGuide.profile, ...T.interfaceGuide.keys];
  assert.equal((html.match(/<li class="ok-item"[ >]/g) ?? []).length, all.length);
  // A row that is true only for some sessions comes hidden, with the mark shell.js shows it by: the search box and
  // its key only where the session has the search, Mi vista only where Views are on, Preferencias only beside
  // today's shell. The rest is always there.
  const marked = (mark) => [...html.matchAll(new RegExp(`<li class="ok-item"${mark} hidden><div><b class="ok-item-title">([^<]+)</b>`, "g"))].map((m) => m[1]);
  assert.deepEqual(marked(' data-ok-if="search"'), ["Hay un buscador arriba", "/"]);
  assert.deepEqual(marked(' data-ok-if="views"'), ["Mi vista"]);
  assert.deepEqual(marked(" data-ok-old"), ["Preferencias"]);
  assert.equal((html.match(/<li class="ok-item">/g) ?? []).length, all.length - 4);
  assert.deepEqual(all.filter((row) => row[2]).map((row) => row[2]), ["search", "views", "old", "search"]);
  // Nothing outside those rows names the search box or the old interface as if it were there.
  const always = html.replace(/<li class="ok-item" data-ok-[^>]* hidden>[\s\S]*?<\/li>/g, "").replace(/<[^>]+>/g, "");
  assert.doesNotMatch(always, /buscador|lupa|conviven/);
  // The menu: Administración only for whoever has it, and the group of the team's tools by the menu's own name.
  assert.ok(html.includes("Estudio y Paid Media agrupan sus aplicaciones. Arriba quedan Inicio, Bandeja, Plan y Clientes; al pie, Administración, si administras. Si tienes herramientas del equipo, salen en «Herramientas»."));
  assert.equal(T.frame.groups.tools, "Herramientas");
  const withFoot = matrix.roles.filter((role) => menuFor({ matrix, user: { id: "1", role: role.id, can_manage_roles: ["admin", "management", "administration"].includes(role.id) }, issues: true, labels: { ...T.frame.entries, ...T.frame.help }, pages: PAGES, plane: "" }).foot.length > 0);
  assert.ok(withFoot.length > 0 && withFoot.length < matrix.roles.length, "Administración está al pie solo para algunos roles");
  assert.ok(html.includes("En tu menú solo sale lo que tu rol incluye."));
  assert.ok(html.includes("Anuncios, CRM, Tableros y Administración llevan ahora el mismo menú"));
  assert.doesNotMatch(html, /\{(?!marca\})[a-z]+\}/, "ningún nombre sin poner ({marca} lo pone el build)");

  // Mi perfil: the guide names its sections as the page does, and in the page's order.
  const profile = await readFile(join(root, "src/render-frame.mjs"), "utf8");
  const order = ["ok-s-role", "ok-s-permissions", "whoSeesWhat(matrix, {", "ok-s-look", "ok-s-app-prefs", "ok-s-views", "ok-s-agent", "ok-s-view-as", "ok-s-prefs", "ok-s-second", "ok-s-stored", "ok-s-session"].map((id) => profile.indexOf(id.startsWith("ok-") ? `id="${id}"` : `\n\${${id}`));
  assert.ok(order.every((at, i) => at > 0 && (i === 0 || at > order[i - 1])), "el orden de los apartados de Mi perfil");
  const section = html.slice(html.indexOf('id="ok-s-profile"'), html.indexOf('id="ok-s-where"'));
  const sections = [T.role.title, T.permissions.title, T.whoSees.title, T.profile.look, T.profile.apps, T.views.title, T.agent.title, T.profile.viewAs.title, T.profile.prefs, T.profile.secondFactor.title, T.stored.title, T.profile.session];
  assert.deepEqual([...section.matchAll(/<b class="ok-item-title">([^<]+)<\/b>/g)].map((m) => m[1]), sections);
  assert.deepEqual(sections, ["Tu rol", "Lo que puedes ver y hacer", "Quién ve qué", "Aspecto", "Preferencias de las aplicaciones", "Mi vista", "Mi agente", "Ver como", "Preferencias", "Segundo factor", "Lo que {marca} guarda de tu perfil", "Sesión"]);
  // Every section of the page is in the guide: a new one there fails here.
  assert.equal((profile.slice(profile.indexOf('id="ok-s-role"'), profile.indexOf('id="ok-s-session"')).match(/<h2 class="ok-h2" id="ok-s-/g) ?? []).length + 3, sections.length, "el primero y el último quedan fuera del corte, y «Quién ve qué» lo escribe whoSeesWhat");
  // Mi vista is in the page only where Views are on (OIKSYS_BFF_VIEWS; the page keeps it hidden until then), and
  // the guide's row follows the same signal of the session; what it says is what the section says.
  assert.match(profile, /id="mi-vista" aria-labelledby="ok-s-views" data-ok-views-section hidden>/);
  assert.match(section, /<li class="ok-item" data-ok-if="views" hidden><div><b class="ok-item-title">Mi vista<\/b><p>Ordenas tu menú y eliges qué ves en Inicio\. No da ni quita acceso: lo que puedes ver sigue en su área\.<\/p>/);
  assert.ok(T.views.lede.startsWith("Ordena tu menú y elige qué ves en Inicio.") && T.views.lede.includes("no da ni quita acceso"));
  // Preferencias is shown only beside today's shell (the page marks it data-ok-old), and so is the guide's row.
  assert.match(profile, /aria-labelledby="ok-s-prefs" data-ok-old hidden>/);
  assert.match(section, /<li class="ok-item" data-ok-old hidden><div><b class="ok-item-title">Preferencias<\/b><p>Solo mientras conviven las dos interfaces/);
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

  // Inicio: the blocks it names are the blocks of the page, in its order.
  const blocks = ["ok-s-notices", "ok-s-work", "ok-s-notifications", "ok-s-org", "ok-s-clients", "ok-s-inbox"].map((id) => profile.indexOf(`id="${id}"`));
  assert.ok(blocks.every((at, i) => at > 0 && (i === 0 || at > blocks[i - 1])));
  const said = ["los avisos de lo que espera", "lo que te toca hoy", "tus notificaciones", "el trabajo abierto de tu organización", "cómo van tus clientes en los últimos 30 días", "por correo y WhatsApp y está por clasificar"].map((words) => text.indexOf(words));
  assert.ok(said.every((at, i) => at > 0 && (i === 0 || at > said[i - 1])), "Inicio, en el orden de la página");
  assert.match(T.inicio.period, /^últimos 30 días/);
  // Two names for mail (Plane says email, the Reception module mail, #1105): the guide names the channels, not the keys.
  assert.deepEqual([...new Set(Object.values(T.inicio.inbox.labels.channels))], ["Correo", "WhatsApp"]);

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
  assert.ok(search.includes('event.key === "Escape"') && /rail\.hasAttribute\("data-open"\)\) return void \(event\.key === "Escape" && drawer\(false\)\)/.test(shell) && text.includes("⌘+K en un Mac. Esc lo cierra.") && text.includes("EscEn el móvil, cierra el menú."));
  // «Saltar al contenido» is the frame's own name for its first link.
  assert.ok(text.includes(`Lo primero que encuentras es «${T.frame.skip}»`) && /<a class="ok-skip[^"]*" href="#ok-main" data-ok-skip>/.test(profile));

  // Without access: who gives it, as the page of «sin acceso» says, and where to see what one has.
  assert.ok(T.standIn.denied.text[0].startsWith("Los permisos los da quien administra {marca}.") && text.includes("los permisos los da quien administra {marca}."));
  assert.ok(text.includes(`está en Mi perfil, en «${T.permissions.title}».`));

  // The mobile app: a link to the written guide of Guías, by the title Guías gives it and at its address in the frame.
  const [, title] = WRITTEN_GUIDES.find(([id]) => id === "movil");
  assert.ok(html.includes(`<a class="ok-link" href="${PAGES["guia-movil"]}">${title}</a>.</p>`));
  assert.equal(PAGES["guia-movil"], "/next/guias/movil/");

  // Nothing the release does not have, and no word of the workshop.
  // Clientes is in this release (#948): the guide names it, as an entry of the menu and among what changes.
  // Mi vista is named only in its own row, which is hidden until the session says Views are on.
  assert.doesNotMatch(always, /Mi vista|\bVistas?\b/, "páginas que esta entrega no lleva");
  assert.doesNotMatch(text, /marco|puente|\.m?js|\.css|frame|shell|OikSys|Nexo/i, "ni jerga, ni ficheros, ni el nombre escrito a mano");
  assert.ok(html.includes(`<p>Dínoslo en <a class="ok-link" href="${PAGES.incidencias}">Incidencias</a>: cuéntanos`));
  // An installation without Incidencias: no row and no link to it.
  const bare = mainOf(interfaceGuidePage({ site: { ...site, issuesEnabled: false }, lockup: "", matrix }));
  assert.doesNotMatch(bare, /incidencias/i);
  assert.deepEqual(interfaceRows({ matrix, site: { ...site, issuesEnabled: false } }).map((r) => r.id).sort(), menuEntries(false).map((item) => item.id).sort());
  // Without the address of Plane the menu has no Plane, and neither has the guide.
  assert.equal(interfaceRows({ matrix, site: { issuesEnabled: true } }).some((r) => r.id === "plane"), false);
});

test("cada «ahora» de la tabla existe: es una página del menú o de pages.js, y las direcciones de antes sin página propia tienen su fila", () => {
  const html = mainOf(interfaceGuidePage({ site, lockup: "", matrix }));
  const table = html.slice(html.indexOf("<tbody>"), html.indexOf("</tbody>"));
  const rows = [...table.matchAll(/<tr><td>([^<]*)<\/td><td>([^<]*)<a class="ok-link" href="([^"]+)"(?: target="_blank" rel="noopener")?>([^<]+)<\/a>([^<]*)<\/td><\/tr>/g)].map((m) => ({ before: m[1], href: m[3], label: m[4] }));
  assert.equal(rows.length, (table.match(/<tr>/g) ?? []).length, "cada fila tiene su «antes» y su enlace");
  assert.equal(rows.length, interfaceRows({ matrix, site }).length + T.interfaceGuide.extra.length + Object.keys(ALIASES).length);
  // Every «now» that is a page of the frame is in pages.js; the rest are the modules of the menu and Plane.
  const pages = new Set(Object.values(PAGES)), modules = new Set(matrix.sections.filter((s) => s.status === "module").map((s) => s.href));
  for (const { href, label } of rows) {
    assert.ok(href.startsWith("/next/") ? pages.has(href) : modules.has(href) || href === installation(site).plane, `${label}: ${href}`);
    assert.ok(label.trim().length > 0 && rows.every((other) => other.before.trim().length > 0));
  }
  // The addresses of before that are nobody's page: one row each, to the page the redirect leads to, by its menu name.
  const alias = aliasRows({ matrix });
  assert.deepEqual(alias.map((row) => [row.path, row.href]), Object.entries(ALIASES).map(([path, key]) => [path, PAGES[key]]));
  assert.deepEqual(alias.map((row) => [row.path, row.label]), [["/shell/", "Inicio"], ["/bienvenida/", "Guías"], ["/movil/", "Inicio"], ["/tu-proyecto/", "Inicio"]]);
  for (const row of alias) assert.ok(table.includes(`<tr><td>${row.before}</td><td><a class="ok-link" href="${row.href}">${row.label}</a></td></tr>`), row.path);
  assert.deepEqual(Object.keys(T.interfaceGuide.aliases).sort(), Object.keys(ALIASES).sort(), "ni una dirección sin fila ni una fila sin dirección");
  // No address is shown as such to the reader: the table speaks of places, not of paths.
  assert.doesNotMatch(table.replace(/<[^>]+>/g, ""), /\/[a-z]+\//);
  // Every page of the menu that had a canonical address before is a row (the sheets, guides and connectors hang from those).
  for (const key of ["noticias", "guias", "aplicaciones", "conexiones", "incidencias", "home"]) assert.ok(rows.some((row) => row.href === PAGES[key]) && Object.hasOwn(CANONICAL, key), key);
});

test("una sección nueva que el menú aún no coloca sale en la guía donde el menú la pone: arriba", () => {
  const extra = { ...matrix, sections: [...matrix.sections, { id: "nueva", label: "Nueva", group: "equipo", status: "module", href: "/nueva/" }] };
  const row = interfaceRows({ matrix: extra, site }).find((r) => r.id === "nueva");
  assert.deepEqual(row && [row.place, row.label, row.href], [T.interfaceGuide.top, "Nueva", "/nueva/"]);
});
