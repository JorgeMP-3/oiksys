// The search: what it decides (search-model.js) and what the built scripts do in a page: its button hidden until the session says
// search is on, nothing asked until it is used, the layer that it opens, the wait after the last key, the request taken back, the
// states it names and the keyboard. What the browser does by itself with a layer is in tests/search-work-page.test.mjs.
import assert from "node:assert/strict";
import { cp, readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { join } from "node:path";
import test from "node:test";
import { build } from "../test-support/build.mjs";
import { frameChrome } from "../src/render-frame.mjs";
import { tempDir } from "../test-support/tmp.mjs";
import { fakePage, settled, signIn } from "../test-support/frame-page.mjs";
import { FakeElement } from "../test-support/fake-page.mjs";
import ES from "../public/_frame/v1/es.js";
import WORK from "../public/_frame/v1/es-work.js";
import HELP from "../public/_frame/v1/es-help.js";
import { VIEWS } from "../public/_frame/v1/help-model.js";
import { personMenu } from "../src/person-menu.mjs";
import { MIN, MOST, PAGES_GROUP, PAGES_MAX, RATE_PER_SECOND, RETRY_DEFAULT, RETRY_MAX, WAIT, clientsOf, fold, inHelp, noteOf, pagesFor, pagesOf, placesOf, queryOf, resultsOf, retryDelay, searchUrl, step, together, withoutPages } from "../public/_frame/v1/search-model.js";
import { menuFor } from "../public/_frame/v1/menu-model.js";
import PAGES from "../public/_frame/v1/pages.js";

const T = ES.search;
const client = (id, title, extra = {}) => ({ tipo: "cliente", id, titulo: title, url: `/anuncios/?cliente=${id}`, ...extra });
const tool = (id, title, extra = {}) => ({ tipo: "herramienta", id, titulo: title, url: `/m/${id}/`, ...extra });
const answer = (clients, tools, states = ["ok", "ok"]) => ({ schema_version: "oiksys-busqueda.v1", fuentes: [
  { fuente: "clientes", estado: states[0], resultados: clients }, { fuente: "herramientas", estado: states[1], resultados: tools }] });
const results = (body, o = {}) => resultsOf(body, o, T);
// A page as the search says it, and what is read of each one.
const paged = (title, url, context, icon) => ({ title, url, context, look: { icon } }), OFFER = (text) => `${T.inHelp.replace("{text}", text)} | ${T.said.help}`;

test("pages: the menu of the person and the sheets and guides with a name, by the start of a word without accents or capitals, five at most", async () => {
  const matrix = JSON.parse(await readFile(new URL("../content/roles.json", import.meta.url), "utf8"));
  const labels = { ...ES.frame.entries, ...ES.frame.help }, groups = ES.frame.groups;
  const menuOf = (user, tools = []) => menuFor({ matrix, user, tools, labels, pages: PAGES, plane: "https://plane.example/" });
  const paid = pagesOf(menuOf({ role: "paid" }, [{ nombre: "cuotas", ruta: "/m/cuotas/", titulo: "Motor de cuotas" }]), PAGES, T, groups);
  const titles = (pages) => pages.map((page) => page.title);
  // The menu in its order, each entry under the title of its group; then the sheets, then the guides.
  // Clientes is the frame's own entry, after Inicio: it is found like any entry of the menu.
  assert.deepEqual(paid.slice(0, 2).map(({ title, url, context }) => [title, url, context]), [["Inicio", "/next/", ""], ["Clientes", "/next/clientes/", ""]]);
  assert.ok(paid.every((page) => page.look.icon), "each one has its icon");
  for (const id of ["estudio", "planificador", "resultados"]) assert.ok(!paid.some(item => item.url === "/next/" + id + "/"));
  assert.deepEqual(pagesFor(paid, "client").map((page) => page.url), ["/next/clientes/"]);
  assert.deepEqual(paid.find((page) => page.url === "/m/cuotas/"), paged("Motor de cuotas", "/m/cuotas/", "Herramientas", "tool"));
  assert.deepEqual(paid.find((page) => page.url === PAGES.guias), paged("Guías", "/next/guias/", "Ayuda", "help"));
  assert.deepEqual(paid.find((page) => page.url === PAGES["app-crm"]), paged("CRM", "/next/apps/crm/", T.sheet, "help"));
  assert.ok(paid.findIndex((page) => page.url === PAGES.conexiones) < paid.findIndex((page) => page.context === T.sheet), "the menu goes before the sheets");
  // Plane opens outside the portal: the box only leads to addresses of this origin. No address twice.
  assert.ok(paid.every((page) => page.url.startsWith("/") && !page.url.startsWith("//")));
  assert.equal(new Set(paid.map((page) => page.url)).size, paid.length);
  // Only what the menu of this person has: Administración is an entry for the admin role, not for Paid Media.
  const owner = pagesOf(menuOf({ role: "admin", can_manage_roles: true }), PAGES, T, groups);
  const admin = menuOf({ role: "admin", can_manage_roles: true }).foot[0];
  assert.ok(admin && !paid.some((page) => page.url === admin.href) && owner.some((page) => page.url === admin.href));
  // Every sheet and guide of pages.js has a name today; one without a name is not found, and the rest of pages.js is not a result.
  const bridged = Object.keys(PAGES).filter((key) => /^(app|guia|conectar)-/.test(key));
  assert.deepEqual(bridged.filter((key) => !T.pages[key]), []);
  const unnamed = pagesOf(null, { ...PAGES, "app-nueva": "/next/apps/nueva/" }, T, groups);
  assert.deepEqual([unnamed.length, unnamed.some((page) => page.url === "/next/apps/nueva/")], [bridged.length + 1, false]);
  // Without a menu yet: Mi perfil, which every person has, then the sheets and the guides.
  assert.deepEqual(titles(pagesOf(null, PAGES, T)), ["Mi perfil", ...bridged.map((key) => T.pages[key])]);
  // Mi perfil is not an entry of the menu and is found all the same, once, after the menu's own entries.
  assert.deepEqual(pagesFor(paid, "perf"), [paged("Mi perfil", PAGES.perfil, "", "profile")]);
  assert.ok(paid.findIndex((page) => page.url === PAGES.perfil) < paid.findIndex((page) => page.url === PAGES.guias));

  assert.deepEqual(["Guías", "CÓMO se Conecta", "móvil", "ñandú"].map(fold), ["guias", "como se conecta", "movil", "nandu"]);
  const found = (text) => titles(pagesFor(paid, text));
  assert.deepEqual([found("GUÍAS"), found("guias"), found("  guí ")], [["Guías"], ["Guías"], ["Guías"]]);
  // The start of any word of the title, never its middle; every word of the query has to find one.
  assert.deepEqual([found("plan"), found("Plan"), found("mes"), found("lan"), found("plan xx")], [["Plane"], ["Plane"], [], [], []]);
  assert.deepEqual(found("co"), ["Cómo se conecta", "Conectar el MCP de {marca}", "Conectar Correo para agentes", "Consultar datos de ClickUp", "Correo para agentes"]);
  assert.deepEqual([found("movil"), found("cuo")], [["{marca} en el móvil"], ["Motor de cuotas"]]);
  // The guides of Guías, by their title and after everything else, each at its place in the page, with a recording or
  // only in writing; none until they are known.
  const guides = pagesOf(null, PAGES, T, {}, { plane: { title: "Encuentra tu proyecto", video: true }, avisos: { title: "Abre tus notificaciones", video: false }, roto: null });
  assert.deepEqual(guides.slice(-2), [paged("Encuentra tu proyecto", "/next/guias/#v-plane", "Vídeo", "help"), paged("Abre tus notificaciones", "/next/guias/#v-avisos", "Guía", "help")]);
  assert.equal(guides.length, bridged.length + 3);
  // From two letters, and never more than five, in the order of the menu.
  assert.deepEqual([found(""), found("p"), found(" p ")], [[], [], []]);
  const many = Array.from({ length: 8 }, (_, i) => ({ title: `Página ${i}`, url: `/p/${i}/`, context: "" }));
  assert.deepEqual([PAGES_MAX, PAGES_GROUP, titles(pagesFor(many, "pag"))], [5, "pages", ["Página 0", "Página 1", "Página 2", "Página 3", "Página 4"]]);

  // A tool of the menu that the BFF also finds is one result; the count is of everything on screen.
  const both = withoutPages(results(answer([client("cl_sur", "Grupo Sur")], [tool("cuotas", "Motor de cuotas"), tool("otra", "Otra")])), [{ title: "Motor de cuotas", url: "/m/cuotas/", context: "" }]);
  assert.deepEqual([both.groups.map((group) => [group.id, group.items.map((item) => item.url)]), both.total], [[["clientes", ["/anuncios/?cliente=cl_sur"]], ["herramientas", ["/m/otra/"]]], 3]);
  const only = withoutPages(results(answer([], [tool("cuotas", "Motor de cuotas")])), [{ title: "Motor de cuotas", url: "/m/cuotas/", context: "" }]);
  assert.deepEqual([only.groups, only.total, noteOf(only, T)], [[], 1, { text: T.one, quiet: true }]);
  assert.deepEqual(noteOf(withoutPages(results(answer([], [])), []), T), { text: T.empty, quiet: false });
});

test("a page that is now in Ayuda or in Menú completo is found by the name it had, only for who has it", async () => {
  const matrix = JSON.parse(await readFile(new URL("../content/roles.json", import.meta.url), "utf8")), user = { id: "1", is_guest: false, role: "admin" };
  const { catalogue } = personMenu({ matrix, user, see: () => true, readable: new Set(), connected: true, workspace: "demo", tools: [] }).data;
  const all = pagesOf({ catalogue, news: true }, PAGES, T, WORK.all.groups), leads = (text) => pagesFor(all, text).map((page) => [page.title, page.url, page.context]);
  for (const [before, ...found] of [["guías", HELP.title, PAGES.guias, ""], ["noticias", HELP.views.news, `${PAGES.guias}?ver=${VIEWS.news}`, HELP.title], ["incidencias", HELP.views.problems, `${PAGES.guias}?ver=${VIEWS.problems}`, HELP.title],
    ["aplicaciones", WORK.frame.all, PAGES.all, ""], ["galería", WORK.frame.all, PAGES.all, ""], ["cómo se conecta", T.connections, `${PAGES.guias}?abrir=conexiones`, HELP.title]]) assert.deepEqual(leads(before)[0]?.slice(0, 2), found.slice(0, 2), before);
  // By the name they have now as well, and the page keeps its own: the one of before is never what is read.
  assert.deepEqual([leads("novedades")[0]?.[0], leads("problemas")[0]?.[0], leads("menú")[0]?.[0]], [HELP.views.news, HELP.views.problems, WORK.frame.all]);
  assert.ok(!all.some((page) => /noticias|incidencias|galería/i.test(page.title)));
  // A company without Plane nor Incidencias (search.js gives it no more addresses) has Ayuda, and none of the sheets.
  const without = pagesOf({ catalogue: catalogue.map((group) => ({ ...group, items: group.items.filter(({ id }) => ["guias", "perfil"].includes(id)) })) }, { perfil: PAGES.perfil, all: PAGES.all }, T, WORK.all.groups);
  assert.deepEqual(without.map((page) => page.url), [PAGES.guias, PAGES.perfil, PAGES.all], "nor the news, where there are none");
});

test("what is asked: never with fewer than two letters, trimmed, and to all the sources the server knows", () => {
  assert.deepEqual([MIN, WAIT], [2, 200]);
  assert.deepEqual(["", " ", "a", " a ", "ab", "  Sur  ", "x".repeat(140)].map(queryOf), ["", "", "", "", "ab", "Sur", "x".repeat(100)]);
  assert.equal(queryOf("\u202a677 123 987\u202c"), "677 123 987", "without what a list of contacts puts round a telephone");
  assert.equal(searchUrl("grupo sur & cía"), "/api/bff/v1/buscar?q=grupo%20sur%20%26%20c%C3%ADa");
  assert.equal(searchUrl("sur", "¿dónde está Sur?"), "/api/bff/v1/buscar?q=sur&pregunta=%C2%BFd%C3%B3nde%20est%C3%A1%20Sur%3F");
});

test("the answer: groups in their order, the address of the contract, and what fails is named instead of staying empty", () => {
  const found = results(answer([client("cl_1", " Grupo Sur ")], [tool("ejemplo", "Ejemplo", { contexto: "Herramienta" })]));
  assert.deepEqual(found, { groups: [{ id: "clientes", items: [{ title: "Grupo Sur", url: "/anuncios/?cliente=cl_1", context: "Cliente", look: { client: { nombre: "Grupo Sur" } } }] },
    { id: "herramientas", items: [{ title: "Ejemplo", url: "/m/ejemplo/", context: T.said.tool, look: { icon: "tool" } }] }], failed: [], more: [], total: 2, down: false });
  // The answer's order does not matter; a group with nothing is not drawn.
  const swapped = answer([], []);
  swapped.fuentes.reverse();
  assert.deepEqual([results(swapped).groups, results(swapped).total], [[], 0]);
  // Only a path of this origin is a link; a result without a title is not shown.
  const odd = results(answer([client("a", "Fuera", { url: "https://example.invalid/" }), client("b", "Doble", { url: "//example.invalid/" }), client("c", "Barra", { url: "/\\example.invalid" }),
    client("d", "Guion", { url: "javascript:alert(1)" }), client("e", ""), client("f", "Sin dirección", { url: undefined }), client("g", "Vale")], []));
  assert.deepEqual(odd.groups.map(({ id, items }) => [id, items.map(({ title, url }) => [title, url])]), [["clientes", [["Vale", "/anuncios/?cliente=g"]]]]);
  // A source that failed, or that the answer does not bring, is failed; `sin_permiso` is silent; `parcial` has more.
  const { groups: some, ...rest } = results(answer([client("a", "A")], [], ["parcial", "error"]));
  assert.deepEqual([some.map(({ id, items }) => [id, items.length]), rest], [[["clientes", 1]], { failed: ["herramientas"], more: ["clientes"], total: 1, down: false }]);
  // Of each source, only the first ones are drawn, and it says that there are more.
  const many = results(answer(Array.from({ length: 10 }, (_, i) => client("c" + i, "C" + i)), []));
  assert.deepEqual([many.groups[0].items.length, many.more], [MOST, ["clientes"]]);
  assert.deepEqual(results({ fuentes: [{ fuente: "clientes", estado: "ok", resultados: [] }] }).failed, ["herramientas"]);
  assert.deepEqual(results(answer([], [], ["ok", "sin_permiso"])).failed, []);
  assert.deepEqual([results(answer([], [], ["error", "error"])).down, results(answer([], [], ["ok", "error"])).down], [true, false]);
  for (const body of [null, {}, { fuentes: "no" }]) assert.throws(() => results(body), /search_answer/);
});

test("each thing says what it is and of whom, with what it looks like: a client, who to call there, what is known, a person", () => {
  const logo = { src: "/api/bff/v1/clients/cl_1/logo/one.png", width: 320, height: 320, on: "any" }, bakery = { id: "cl_1", nombre: "Obrador Lumbre", logo };
  const url = "/next/clientes/?cliente=cl_1", body = { fuentes: [
    { fuente: "personas", estado: "ok", resultados: [{ tipo: "persona", id: "1", titulo: "Nora Vidal", contexto: "Equipo", foto: "/api/bff/v1/people/1/photo/one.png", url: "/equipo/?abre=1" }, { tipo: "persona", id: "2", titulo: "Bea Soto", administra: true, foto: "//out.example/a.png", url: "/next/guias/?abrir=falta" }, { tipo: "persona", id: "3", titulo: "Hugo Olmo", fuera: true, url: "/equipo/?abre=3" }] },
    { fuente: "respuestas", estado: "ok", resultados: [{ tipo: "respuesta", id: "t", titulo: "Obrador Lumbre · Encargos.", asunto: "Encargos de roscón.", contexto: "Se cierran el 4 de enero.", cliente: bakery, url }, { tipo: "respuesta", id: "u", titulo: "Obrador Lumbre · Horno", asunto: "Horno", contexto: "Se enciende a las 4.", anterior: true, cliente: bakery, url }] },
    { fuente: "contactos", estado: "ok", resultados: [{ tipo: "contacto", id: "i", titulo: "Inés Lumbre", contexto: "Dueña", telefono: "600 000 000", cliente: bakery, url }, { tipo: "contacto", id: "j", titulo: "Joan Mas", cliente: bakery, url }] },
    { fuente: "clientes", estado: "ok", resultados: [client("cl_1", "Obrador Lumbre", { contexto: "Panadería con tres tiendas", cliente: bakery })] }, { fuente: "herramientas", estado: "ok", resultados: [] }] };
  const { groups, failed } = results(body);
  assert.deepEqual(groups.map(({ id, items }) => [id, ...items.map(({ title, context }) => `${title} | ${context}`)]), [
    ["clientes", "Obrador Lumbre | Cliente. Panadería con tres tiendas"],
    ["contactos", "Inés Lumbre | 600 000 000. Dueña de Obrador Lumbre", "Joan Mas | Contacto de Obrador Lumbre"],
    ["respuestas", "Encargos de roscón. Se cierran el 4 de enero. | Lo que sabemos de Obrador Lumbre", "Horno. Se enciende a las 4. | Lo último confirmado de Obrador Lumbre"],
    ["personas", "Nora Vidal | Equipo", "Bea Soto | Administra {marca}", "Hugo Olmo | Sin acceso"]]);
  assert.deepEqual([groups[0].items[0].look, groups[1].items[0].look, groups[2].items[0].look], Array(3).fill({ client: bakery }));
  // A face is only of this site.
  assert.deepEqual(groups[3].items.map(({ look }) => look.person), [{ name: "Nora Vidal", photo: "/api/bff/v1/people/1/photo/one.png" }, { name: "Bea Soto", photo: null }, { name: "Hugo Olmo", photo: null }]);
  // A server of before has only its two sources, and that is not a failure. One that says so, is.
  assert.deepEqual([failed, results(answer([], [])).failed, results({ fuentes: [...answer([], []).fuentes, { fuente: "personas", estado: "error", resultados: [] }] }).failed], [[], [], ["personas"]]);
  // First the client and who to call, then what waits, then the rest, and the help at the end.
  const own = { groups: [{ id: "app:campaigns", items: [] }], failed: [], partial: [], more: [], pending: [] }, help = { found: [{ id: "falta", title: "Falta algo", about: "Una ficha" }], pending: false, failed: false };
  const whole = together(results(body), own, help, { page: PAGES.guias, t: T });
  assert.deepEqual([whole.groups.map(({ id }) => id), whole.groups.at(-1).items[0].url, whole.total], [["clientes", "contactos", "app:campaigns", "respuestas", "personas", "ayuda"], `${PAGES.guias}?abrir=falta`, 9]);
});

test("the office goes before clients by its exact name, and namesakes keep their references when asking", () => {
  const body = { schema_version: "oiksys.bff-my-clients.v1", clients: [
    { id: "cl_abc1234", name: "Río" }, { id: "cl_def1234", name: "Río" },
    { id: "cl_other", name: "La Oficina" }, { id: "cl_work", name: "La oficina" },
  ] };
  const places = placesOf(body, PAGES.clients);
  assert.deepEqual(places.map(({ office }) => office), [true, false, false, false]);
  assert.deepEqual(places.slice(1, 3).map(({ ref }) => ref), ["c1234", "f1234"]);
  assert.equal(placesOf(null, PAGES.clients), null);
  assert.equal(placesOf({ ...body, clients: [{ id: "../bad", name: "La oficina" }] }, PAGES.clients), null);
  assert.deepEqual(placesOf({ ...body, clients: [] }, PAGES.clients), []);
  const found = results(answer(body.clients.map(({ id, name }) => client(id, name)), []));
  for (const [first, other] of [clientsOf(body, PAGES.clients, T), found.groups[0].items]) {
    assert.equal(first.context, "Cómo hacemos las cosas aquí");
    assert.equal(other.context, "Cliente");
  }
  // What is found inside it says whose it is.
  const note = (anterior) => ({ tipo: "respuesta", id: "n" + anterior, titulo: "La oficina · Vacaciones", asunto: "Vacaciones", contexto: "Se piden en marzo.", anterior, cliente: { id: "cl_work", nombre: "La oficina" }, url: "/next/clientes/?cliente=cl_work" });
  const notes = results({ ...answer([], []), fuentes: [...answer([], []).fuentes, { fuente: "respuestas", estado: "ok", resultados: [note(false), note(true)] }] }).groups.find(({ id }) => id === "respuestas").items;
  assert.deepEqual(notes.map(({ context }) => context), ["Es de la oficina", "Es de la oficina. Lo último confirmado"]);
  const all = { complete: true, office: true, count: 4, known: true, pieces: true, visits: true, apps: true };
  assert.equal(T.noMatch.where(all), "Buscado en la oficina, en tus cuatro clientes, sus piezas, sus citas y lo que sabemos de ellos, y en las aplicaciones.");
  assert.doesNotMatch(T.noMatch.where({ ...all, office: false, visits: false, known: false }), /oficina|citas|sabemos/);
  assert.equal(T.noMatch.where({ ...all, count: 0 }), "Buscado en la oficina y en las aplicaciones. Aún no tienes clientes.");
  assert.doesNotMatch(T.noMatch.where({ ...all, complete: false, count: 0 }), /no tienes/);
});

test("with nothing found, the same words are offered to Ayuda; never while somebody has not answered", () => {
  const none = { ...results(answer([], [])), pending: [] };
  assert.deepEqual(inHelp(none, "hacer una factura", PAGES.guias, T), { title: "Buscar «hacer una factura» en la ayuda", context: "Ayuda", url: `${PAGES.guias}?buscar=hacer%20una%20factura`, look: { icon: "help" } });
  assert.deepEqual([inHelp({ ...none, pending: ["Citas"] }, "x", PAGES.guias, T), inHelp({ ...none, total: 1 }, "x", PAGES.guias, T)], [null, null]);
});

test("in the frame, a client with an OikSys ID leads to their page in Clientes; any other result keeps its address", () => {
  const urls = (body, o) => results(body, o).groups.flatMap((group) => group.items.map((item) => item.url));
  const body = answer([client("cl_sur", "Grupo Sur"), client("11111111-1111-4111-8111-111111111111", "Por proyecto"), client("CL_X", "Mayúsculas"), client("cl_<b>", "Raro"),
    client("cl_fuera", "Fuera", { url: "https://example.invalid/" }), client(undefined, "Sin ID")], [tool("cl_herr", "Herramienta con ID de cliente")]);
  assert.deepEqual(urls(body, { clients: PAGES.clients }), ["/next/clientes/?cliente=cl_sur", "/anuncios/?cliente=11111111-1111-4111-8111-111111111111", "/anuncios/?cliente=CL_X",
    "/anuncios/?cliente=cl_<b>", "/next/clientes/?cliente=cl_fuera", "/anuncios/?cliente=undefined", "/m/cl_herr/"]);
  // Without the page of Clientes (the v1 shell, or a build without it) every result keeps the BFF's address.
  assert.deepEqual(urls(body).slice(0, 1), ["/anuncios/?cliente=cl_sur"]);
});

test("the line of state: no results, the search could not be made and what is missing are different things", () => {
  const line = (...args) => noteOf(results(answer(...args)), T);
  assert.deepEqual(line([], []), { text: "Nada con ese nombre", quiet: false });
  assert.deepEqual(line([], [], ["error", "error"]), { text: "No se pudo buscar", quiet: false });
  assert.deepEqual(line([client("a", "A")], []), { text: "1 resultado", quiet: true });
  assert.deepEqual(line([client("a", "A")], [tool("b", "B")]), { text: "2 resultados", quiet: true });
  // An empty list beside a source that failed does not read as «nothing exists».
  assert.deepEqual(line([], [], ["ok", "error"]), { text: "No se pudo buscar en Herramientas. En lo demás no hay nada.", quiet: false });
  assert.deepEqual(line([client("a", "A")], [], ["parcial", "error"]), { text: "1 resultado. No se pudo buscar en Herramientas. Afina la búsqueda: hay más en Clientes.", quiet: false });
});

test("↓ and ↑ go through the results and come back round", () => {
  assert.deepEqual([step(-1, 3, 1), step(0, 3, 1), step(2, 3, 1), step(-1, 3, -1), step(0, 3, -1), step(1, 3, -1), step(-1, 0, 1), step(2, 0, -1)], [0, 1, 0, 2, 2, 0, -1, -1]);
});

test("the limit of requests: the wait after the last key does not pass 5 a second, and the retry waits what Retry-After says", () => {
  // One request at most every WAIT ms: within the BFF's refill by itself, so only several tabs can meet a 429.
  assert.ok(1000 / WAIT <= RATE_PER_SECOND, `${1000 / WAIT} requests a second`);
  assert.deepEqual([RETRY_DEFAULT, RETRY_MAX], [1000, 3000]);
  assert.deepEqual(["1", "2", " 3 ", "0.5", "4", "120"].map(retryDelay), [1000, 2000, 3000, 500, 3000, 3000]);
  // Without the header, or with one that is not a number of seconds: one second, never «now» and never unbounded.
  assert.deepEqual([null, undefined, "", "0", "-1", "pronto", "Wed, 21 Oct 2026 07:28:00 GMT", "1e9", 2].map(retryDelay), Array(9).fill(1000));
});

test("the bar has the button of the search, hidden, and beside it the layer with a combobox and nothing inline", () => {
  const { top } = frameChrome({ site: {}, lockup: "" });
  assert.match(top, /<div class="ok-search-box" data-ok-search data-ok-piece="\/_frame\/v1\/layer\.js" hidden>\s*<button class="ok-search-open" type="button" aria-label="Buscar" aria-haspopup="dialog" aria-expanded="false"[^>]* data-ok-search-open>.*<span>Buscar<\/span><kbd aria-hidden="true">\/<\/kbd><\/button>\s*<dialog class="ok-search-layer"/s);
  const [input] = top.match(/<input[^>]*data-ok-search-input>/);
  for (const attr of ['role="combobox"', 'aria-expanded="false"', 'aria-controls="ok-search-list"', 'aria-autocomplete="list"', `placeholder="${T.ask}"`, `aria-label="${T.hint}"`, 'maxlength="100"']) assert.ok(input.includes(attr), attr);
  assert.match(top, /<div class="ok-search-list" role="listbox" id="ok-search-list"/);
  assert.match(top, /<p class="ok-search-note" role="status" data-ok-search-note><\/p>/);
  assert.match(top, /<p class="ok-search-note" role="status" data-ok-search-lead><\/p>\s*<div class="ok-search-list"/, "what is said before the results goes before them");
  assert.doesNotMatch(top, /\sstyle=|<style|\son[a-z]+=|<script/i);
});

test("the search box in a page: hidden without the signal, nothing asked until it is used, wait, cancelling, states and keyboard", async (t) => {
  const dist = await tempDir(t, "frame-search-dist-");
  await build(dist);
  t.after(() => { for (const name of ["document", "matchMedia", "addEventListener", "localStorage", "location", "fetch"]) delete globalThis[name]; });
  t.mock.timers.enable({ apis: ["setTimeout"] });
  // search.js has arrived: it is the one that answers the arrows.
  const arrived = async (page) => { for (let i = 0; i < 100 && !page.input.listeners.has("keydown"); i++) await settled(); assert.ok(page.input.listeners.has("keydown"), "search.js did not arrive"); await settled(); };
  // A page with the frame started for this session; with `use`, the person is already in the box and its script is there.
  async function started(session, { use = false, matrix = null, titles } = {}) {
    const copy = await tempDir(t, "frame-search-");
    await cp(join(dist, "_frame/v1"), join(copy, "v1"), { recursive: true, filter: (source) => !/\.(woff2?|css|svg|json)$/.test(source) });
    const page = fakePage({ matrix, titles });
    const shell = await import(pathToFileURL(join(copy, "v1/shell.js")).href);
    assert.ok(await shell.startFrame({ session: { user: { id: "1", role: "paid", display_name: "Ana Paid", is_guest: false }, capabilities: {}, ...session } }));
    await settled();
    if (use) {
      page.key("/");
      await arrived(page);
    }
    return page;
  }

  await t.test("without `search: true` in the session the search box stays hidden and the shortcut does nothing", async () => {
    for (const session of [{}, { search: false }, { search: "true" }, { search: 1 }, { capabilities: { search: true } }]) {
      const page = await started(session);
      assert.equal(page.box.hidden, true, JSON.stringify(session));
      const slash = page.key("/"), k = page.key("k", { ctrlKey: true });
      assert.deepEqual([slash.prevented, k.prevented, page.active, page.layer.open, [...page.input.listeners.keys()], page.asked], [false, false, null, false, [], []]);
    }
  });

  await t.test("with the signal it is shown, and it neither asks for anything nor loads its script until the first use", async () => {
    const page = await started({ search: true });
    assert.deepEqual([page.box.hidden, page.asked, page.input.listeners.has("keydown"), page.layer.open], [false, [], false, false]);
    // Whoever opens it asks for search.js only with import(), with its hash; search.js brings its model the same way.
    const [shell, opens, search] = await Promise.all(["shell", "search-open", "search"].map((name) => readFile(join(dist, `_frame/v1/${name}.js`), "utf8")));
    assert.match(opens, /import\("\.\/search\.js\?v=[0-9a-f]{16}"\)/);
    assert.deepEqual([shell.split("./search").length - 1, opens.split("./search").length - 1], [1, 1], "nothing else of it is asked for before");
    assert.match(search, /from "\.\/search-model\.js\?v=[0-9a-f]{16}"/);
    // The button opens the layer and puts the focus in its field; that asks for the script.
    page.open.fire("click");
    assert.deepEqual([page.active === page.input, page.layer.open, page.open.getAttribute("aria-expanded")], [true, true, "true"]);
    await arrived(page);
    // Before anything is written, the first pages of this person, and nobody is asked for anything.
    assert.deepEqual([page.said()[0], page.options().length <= MOST, page.input.getAttribute("aria-expanded"), page.note.textContent, page.asked], ["Inicio", true, "true", "", []]);
    // Closed, nothing stays of what it had.
    page.layer.close();
    assert.deepEqual([page.options().length, page.input.value, page.open.getAttribute("aria-expanded"), page.input.getAttribute("aria-expanded")], [0, "", "false", "false"]);
  });

  await t.test("«/» and Ctrl or ⌘+K lead to the search box, except when typing in another field, with the drawer open or with no bar in sight", async () => {
    const page = await started({ search: true });
    const tried = (key, extra, setup = () => {}) => {
      page.layer.close();
      page.active = null;
      setup();
      return [page.key(key, extra).prevented, page.active === page.input];
    };
    assert.deepEqual(tried("/"), [true, true]);
    assert.deepEqual(tried("k", { ctrlKey: true }), [true, true]);
    assert.deepEqual(tried("K", { metaKey: true }), [true, true]);
    assert.deepEqual([tried("k"), tried("/", { ctrlKey: true }), tried("/", { altKey: true }), tried("k", { ctrlKey: true, altKey: true }), tried("/", { defaultPrevented: true })], Array(5).fill([false, false]));
    // In another field the keys are the person's text, or that field's own shortcut.
    for (const field of [page.field, Object.assign(page.outside, { isContentEditable: true })]) {
      assert.deepEqual([tried("/", { target: field }), tried("k", { ctrlKey: true, target: field })], [[false, false], [false, false]]);
    }
    // In the search itself «/» is a character, and Ctrl+K stays in it instead of going to the browser's bar.
    page.key("/");
    const slash = page.key("/"), again = page.key("k", { ctrlKey: true });
    assert.deepEqual([slash.prevented, again.prevented, page.active === page.input], [false, true, true]);
    const rail = page.parts.get("#ok-rail");
    assert.deepEqual(tried("/", {}, () => rail.setAttribute("data-open", "")), [false, false]);
    rail.removeAttribute("data-open");
    assert.deepEqual(tried("/", {}, () => { page.open.shown = false; }), [false, false]);
    page.open.shown = true;
    // The field of a layer that has just closed may keep the focus for a moment, and nobody writes in it.
    const closed = Object.assign(page.field, { closest: (selector) => (selector === "dialog:not([open])" ? page.layer : null) });
    assert.deepEqual(tried("/", { target: closed }), [true, true]);
  });

  await t.test("it asks 200 ms after the last key, never with fewer than two letters, and takes back the earlier request", async () => {
    const page = await started({ search: true }, { use: true });
    page.type("g");
    t.mock.timers.tick(1000);
    assert.deepEqual([page.note.textContent, page.asked.length], [T.short, 0]);
    page.type("gr");
    assert.deepEqual([page.note.textContent, page.list.getAttribute("aria-busy")], [T.searching, "true"]);
    t.mock.timers.tick(199);
    page.type("gru");
    t.mock.timers.tick(199);
    assert.equal(page.asked.length, 0);
    t.mock.timers.tick(1);
    assert.deepEqual(page.asked.map((request) => request.url), ["/api/bff/v1/buscar?q=gru"]);
    assert.deepEqual([page.asked[0].options.credentials, page.asked[0].options.cache], ["same-origin", "no-store"]);
    // Another key while the answer is in the air: that request is taken back and its answer, if it comes, is not shown.
    page.asked[0].deaf = true;
    page.type("grup");
    assert.equal(page.asked[0].signal.aborted, true);
    page.asked[0].answer(200, answer([client("viejo", "Respuesta vieja")], []));
    await settled();
    assert.deepEqual([page.options().length, page.note.textContent], [0, T.searching]);
    t.mock.timers.tick(200);
    assert.equal(page.asked.length, 2);
    page.asked[1].answer(200, answer([client("cl_sur", "Hotel Cala Surna")], [tool("ejemplo", "Ejemplo", { contexto: "Herramienta del equipo" })]));
    await settled();
    // One list, without titles: each one says what it is. The first is the one in hand.
    assert.deepEqual(page.list.children.map((group) => group.getAttribute("role")), ["presentation", "presentation"]);
    assert.deepEqual(page.options().map((option, i) => [option.tagName, option.getAttribute("href"), page.said()[i], option.children[0].getAttribute("aria-hidden"), option.getAttribute("aria-selected")]),
      [["A", "/next/clientes/?cliente=cl_sur", "Hotel Cala Surna | Cliente", "true", "true"], ["A", "/m/ejemplo/", "Ejemplo | Herramienta del equipo", "true", "false"]]);
    assert.deepEqual([page.note.textContent, page.note.classList.contains("ok-sr"), page.list.hasAttribute("aria-busy")], ["2 resultados", true, false]);
    // A request taken back that comes late with a 401 is not the end of the session either: nobody is waiting for it.
    page.type("grupo");
    t.mock.timers.tick(200);
    page.asked[2].deaf = true;
    page.type("grupos");
    page.asked[2].answer(401, { error: { code: "invalid_token" } });
    await settled();
    assert.deepEqual([page.ended(), page.layer.open, page.options().length], [null, true, 2]);
    // Nor is one whose answer had started to arrive when the next key came.
    t.mock.timers.tick(200);
    let arrive;
    page.asked[3].held = new Promise((resolve) => { arrive = resolve; });
    page.asked[3].deaf = true;
    page.asked[3].answer(200, answer([client("tarde", "Llega tarde")], []));
    await settled();
    page.type("grupos m");
    arrive();
    await settled();
    assert.deepEqual(page.said(), ["Hotel Cala Surna | Cliente", "Ejemplo | Herramienta del equipo"]);
    // Back under two letters: the first pages again, and nothing is asked.
    page.type("g");
    t.mock.timers.tick(1000);
    assert.deepEqual([page.said()[0], page.note.textContent, page.note.classList.contains("ok-sr"), page.asked.length], ["Inicio", T.short, false, 4]);
  });

  await t.test("an answer leaves the layer when it closes, and opening it again starts from nothing", async () => {
    const page = await started({ search: true }, { use: true });
    const reply = async (state, results = []) => {
      t.mock.timers.tick(200);
      const body = answer([], []);
      body.fuentes.push({ fuente: "respuestas", estado: state, resultados: results });
      page.asked.at(-1).answer(200, body);
      await settled();
    };
    page.type("wifi");
    const url = "/next/clientes/?cliente=cl_sur&texto=one&version=1";
    await reply("parcial", [{ tipo: "respuesta", id: "one", titulo: "Sur · Red", asunto: "Red", contexto: "La clave del wifi", cliente: { id: "cl_sur", nombre: "Sur" }, url, anterior: true }]);
    assert.deepEqual([page.said(), page.options()[0].getAttribute("href")], [["Red. La clave del wifi | Lo último confirmado de Sur"], url]);
    assert.match(page.note.textContent, /hay más en Lo que sabemos/);
    page.layer.close();
    assert.deepEqual([page.options().length, page.note.textContent, page.input.value], [0, "", ""]);
    page.key("/");
    await settled();
    page.type("wifi");
    await reply("ok");
    assert.deepEqual([page.asked.length, page.said(), page.note.textContent], [2, [OFFER("wifi")], T.empty]);
    page.type("wifi2");
    await reply("error");
    assert.match(page.note.textContent, /No se pudo buscar en Lo que sabemos/);
  });

  await t.test("the same results again are the same links: a finger that was already on one of them opens it", async () => {
    const page = await started({ search: true }, { use: true });
    const ask = async (text, clients) => { page.type(text); t.mock.timers.tick(200); page.asked.at(-1).answer(200, answer(clients, [])); await settled(); return page.options(); };
    const [first] = await ask("su", [client("a", "Sur")]);
    assert.equal((await ask("sur", [client("a", "Sur")]))[0], first);
    const [changed] = await ask("sur", [client("a", "Sur nuevo")]);
    assert.ok(changed !== first && page.said()[0] === "Sur nuevo | Cliente");
  });

  await t.test("nothing found, that offers the help, the search could not be made and the ended session are different states; the list is never empty with no reason", async () => {
    const page = await started({ search: true }, { use: true });
    const ask = async (text, respond) => { page.type(text); t.mock.timers.tick(200); respond(page.asked.at(-1)); await settled(); return [page.options().length, page.note.textContent, page.note.classList.contains("ok-sr"), page.layer.open]; };
    assert.deepEqual(await ask("zz", (request) => request.answer(200, answer([], []))), [1, T.empty, false, true]);
    assert.deepEqual(await ask("su", (request) => request.answer(200, answer([client("a", "Sur")], []))), [1, T.one, true, true]);
    // A failure takes the old results away: they are not the answer to what is now in the box.
    assert.deepEqual(await ask("sur", (request) => request.answer(503, { error: { code: "request_failed" } })), [0, T.failed, false, true]);
    assert.deepEqual(await ask("su", (request) => request.answer(200, answer([client("a", "Sur")], []))), [1, T.one, true, true]);
    assert.deepEqual(await ask("sur", (request) => request.fail()), [0, T.failed, false, true]);
    assert.deepEqual(await ask("surm", (request) => request.answer(404, { error: { code: "not_found" } })), [0, T.failed, false, true]);
    assert.deepEqual(await ask("surmo", (request) => request.answer(200, { nada: true })), [0, T.failed, false, true]);
    assert.deepEqual(await ask("sur", (request) => request.answer(200, answer([], [], ["ok", "error"]))), [1, "No se pudo buscar en Herramientas. En lo demás no hay nada.", false, true]);
    assert.deepEqual(await ask("su", (request) => request.answer(200, answer([client("a", "Sur")], [], ["parcial", "error"]))), [1, "1 resultado. No se pudo buscar en Herramientas. Afina la búsqueda: hay más en Clientes.", false, true]);
    // A request nobody answers is given up after ten seconds.
    page.type("lento");
    t.mock.timers.tick(200);
    t.mock.timers.tick(10_000);
    await settled();
    assert.deepEqual([page.asked.at(-1).signal.aborted, page.options().length, page.note.textContent], [true, 0, T.failed]);
    // 401 is the end of the session, as the frame says it everywhere, and what was typed leaves the document with the box.
    assert.equal(page.ended(), null);
    await ask("sur", (request) => request.answer(401, { error: { code: "invalid_token" } }));
    assert.deepEqual([page.ended(), page.box.isConnected], [signIn(), false]);
  });

  await t.test("a whole question that nothing answers is looked for once more, with the word that says most, and it is said before the results", async () => {
    const page = await started({ search: true }, { use: true }), lead = page.box.querySelector("[data-ok-search-lead]"), said = (name) => new URL(page.asked.at(-1).url, "http://portal").searchParams.get(name), last = () => said("q");
    const ask = async (text) => { page.type(text); t.mock.timers.tick(200); return page.asked.length; }, says = async (...body) => { page.asked.at(-1).answer(200, answer(...body)); await settled(); };
    const QUESTION = "qué zapatos le gustan a zutano", SAID = T.fewer.replace("{word}", "zapatos");
    let count = await ask(QUESTION);
    assert.deepEqual([last(), said("pregunta")], [QUESTION, null]);
    // Enter waits for what was asked for, and not for this.
    page.input.fire("keydown", { key: "Enter" });
    await says([], []);
    // The portal is told the whole question too: of what is known of a client, that word alone does not say what they want.
    assert.deepEqual([page.asked.length, last(), said("pregunta"), page.note.textContent, lead.textContent, page.list.getAttribute("aria-busy")], [count + 1, "zapatos", QUESTION, T.searching, "", "true"]);
    await says([client("a", "Zapatos Sur")], []);
    assert.deepEqual([page.said(), lead.textContent, page.note.textContent, page.went, page.list.hasAttribute("aria-busy")], [["Zapatos Sur | Cliente"], SAID, T.one, [], false]);
    page.input.fire("keydown", { key: "Enter" });
    assert.deepEqual(page.went, ["/anuncios/?cliente=a"]);
    // What has more of the question goes first, whatever it is and also when there are more than are shown, and with as much, the one that has it in its name.
    await ask(QUESTION);
    await says([], []);
    const plain = Array.from({ length: 7 }, (_, i) => client("c" + i, "Zapatos " + i)), body = answer(plain.concat(client("z", "Zapatos Zutano")), [tool("t", "Zapatos que gustan")]);
    body.fuentes.push({ fuente: "respuestas", estado: "ok", resultados: [{ tipo: "respuesta", id: "r", titulo: "Sur · Colores", asunto: "Colores", contexto: "Los zapatos de Zutano, en rojo.", cliente: { id: "cl_sur", nombre: "Sur" }, url: "/next/clientes/?cliente=cl_sur" }] });
    page.asked.at(-1).answer(200, body);
    // Enter while it looks again does not open what comes either.
    page.input.fire("keydown", { key: "Enter" });
    await settled();
    assert.deepEqual([page.said().slice(0, 4), page.said().length, lead.textContent, page.went.length], [["Zapatos Zutano | Cliente", "Zapatos que gustan | Herramienta del equipo", "Colores. Los zapatos de Zutano, en rojo. | Lo que sabemos de Sur", "Zapatos 0 | Cliente"], 8, SAID, 1]);
    await ask(QUESTION);
    await says([], []);
    await says([client("a", "Zapatos Sur")], []);
    // Another key takes the line away, and what is there stays meanwhile.
    page.type(QUESTION + "s");
    assert.deepEqual([lead.textContent, page.options().length], ["", 1]);
    // Nor with that word is there anything: it says so once, and offers it to Ayuda.
    count = await ask(QUESTION);
    await says([], []);
    await says([], []);
    assert.deepEqual([page.asked.length, page.said(), lead.textContent, page.note.textContent], [count + 1, [OFFER("zapatos")], "", T.empty]);
    t.mock.timers.tick(60_000);
    assert.equal(page.asked.length, count + 1);
    // Somebody could not look: nobody knows that there is nothing, and nothing else is asked. Nor with one word that counts, nor when there is something.
    for (const [text, ...body] of [[QUESTION, [], [], ["ok", "error"]], ["los zapatos", [], []], ["zapatos zutano", [client("a", "Sur")], []]]) {
      count = await ask(text);
      await says(...body);
      assert.deepEqual([page.asked.length, lead.textContent], [count, ""], text);
    }
    // Too many searches: the second look is not asked again.
    count = await ask(QUESTION);
    await says([], []);
    page.asked.at(-1).answer(429, { error: { code: "rate_limited" } });
    await settled();
    t.mock.timers.tick(5000);
    assert.deepEqual([page.asked.length, page.note.textContent], [count + 1, T.busy]);
    // Another text while it looks: its answer is not shown. And closed, nothing is left.
    count = await ask(QUESTION);
    await says([], []);
    const second = page.asked.at(-1);
    second.deaf = true;
    page.type("sur");
    assert.equal(second.signal.aborted, true);
    second.answer(200, answer([client("a", "Zapatos Sur")], []));
    await settled();
    assert.deepEqual([page.asked.length, lead.textContent], [count + 1, ""]);
    page.layer.close();
    assert.deepEqual([page.options().length, lead.textContent, page.note.textContent], [0, "", ""]);
  });

  await t.test("keyboard: the first is in hand, ↓ and ↑ move, Enter goes; closing takes back what was being asked and gives the focus back", async () => {
    const page = await started({ search: true });
    // The person comes from a link of the page with the shortcut: that is where they go back to.
    page.outside.focus();
    page.key("/");
    await arrived(page);
    const press = (key, extra = {}) => page.input.fire("keydown", { key, ...extra });
    const hand = () => [page.input.getAttribute("aria-activedescendant"), page.options().map((option) => option.getAttribute("aria-selected")).join()];
    // A text that finds no page: this test is about the BFF's results («mo» would find the guide of the mobile).
    page.type("mt");
    // Enter while the list is still being asked waits for it, and opens its first result when it comes.
    press("Enter");
    t.mock.timers.tick(200);
    press("Enter");
    assert.deepEqual(page.went, []);
    page.asked[0].answer(200, answer([client("cl_sur", "Hotel Cala Surna"), client("cl_levante", "Panadería Calamiga")], [tool("motor", "Motor de cuotas")]));
    await settled();
    assert.deepEqual(page.went.splice(0), ["/next/clientes/?cliente=cl_sur"]);
    assert.deepEqual(hand(), ["ok-search-o-0", "true,false,false"]);
    assert.deepEqual([press("ArrowDown").prevented, hand()], [true, ["ok-search-o-1", "false,true,false"]]);
    press("ArrowDown");
    assert.deepEqual(hand(), ["ok-search-o-2", "false,false,true"]);
    press("ArrowDown");
    assert.deepEqual(hand(), ["ok-search-o-0", "true,false,false"]);
    press("ArrowUp");
    assert.deepEqual(hand(), ["ok-search-o-2", "false,false,true"]);
    assert.equal(page.active, page.input, "the focus does not leave the field");
    assert.deepEqual([press("Enter").prevented, page.went], [true, ["/m/motor/"]]);
    // A new text leaves nothing in hand while it is being asked; then, the first one.
    page.type("mot");
    assert.deepEqual(hand(), [null, "false,false,false"]);
    // The old list is still on screen while the new one comes: Enter does not go to it, but to the first of the new one.
    press("Enter");
    t.mock.timers.tick(200);
    press("Enter");
    assert.deepEqual(page.went, ["/m/motor/"]);
    page.asked[1].answer(200, answer([client("cl_levante", "Panadería Calamiga")], []));
    await settled();
    assert.deepEqual(page.went, ["/m/motor/", "/next/clientes/?cliente=cl_levante"]);
    press("Enter", { isComposing: true });
    assert.equal(page.went.length, 2);
    // Closed, nothing of what was found stays: a client may not be theirs any more when they come back.
    page.layer.close();
    assert.deepEqual([page.input.getAttribute("aria-expanded"), page.open.getAttribute("aria-expanded"), page.input.hasAttribute("aria-activedescendant"), page.active === page.outside, page.input.value, page.options().length, page.note.textContent],
      ["false", "false", false, true, "", 0, ""]);
    // The mouse on the list does not take the focus; closing takes back what was being asked.
    page.key("/");
    assert.equal(page.panel.fire("mousedown", { target: new FakeElement("a", page) }).prevented, true);
    // Inside the form for a missing answer a click must be free to focus its field.
    const empty = new FakeElement("div", page), question = new FakeElement("textarea", page);
    empty.className = "ok-search-empty";
    empty.append(question);
    assert.equal(page.panel.fire("mousedown", { target: question }).prevented, false);
    page.type("moto");
    t.mock.timers.tick(200);
    assert.deepEqual([page.asked.length, page.asked[2].url], [3, "/api/bff/v1/buscar?q=moto"]);
    // Its own button closes it, and so does a press outside; not a text that is selected from inside and ends there.
    page.layer.fire("pointerdown", { target: page.input });
    page.layer.fire("click");
    assert.equal(page.layer.open, true);
    page.close.fire("click");
    assert.deepEqual([page.layer.open, page.asked[2].signal.aborted, page.active === page.outside], [false, true, true]);
    page.key("/");
    page.layer.fire("pointerdown");
    page.layer.fire("click");
    assert.equal(page.layer.open, false);
  });

  await t.test("the titles of Guías arrive after the person typed: the open list gets them, and what was in hand stays in hand", async () => {
    let arrive;
    const late = () => new Promise((resolve) => { arrive = resolve; }), list = { avisos: { title: "Abre tus notificaciones de Plane", video: false } };
    const seen = (page) => [page.said(), page.note.textContent, page.note.classes.has("ok-sr")];
    const GUIDE = "Abre tus notificaciones de Plane | Guía", ABRERA = "Abrera Teatro | Cliente";
    // The BFF had already answered that there is nothing: the guide appears and the line counts it.
    let page = await started({ search: true }, { use: true, titles: late() });
    page.type("Abre tus notificaciones de Plane");
    t.mock.timers.tick(200);
    page.asked[0].answer(200, answer([], []));
    await settled();
    assert.deepEqual(seen(page), [[OFFER("Abre tus notificaciones de Plane")], T.empty, false]);
    arrive(list);
    await settled();
    assert.deepEqual(seen(page), [[GUIDE], T.one, true]);
    page.input.fire("keydown", { key: "Enter" });
    assert.deepEqual(page.went, ["/next/guias/#v-avisos"]);

    // While the BFF is still being asked: it is there at once, and stays when the answer comes under it.
    page = await started({ search: true }, { use: true, titles: late() });
    page.type("abre");
    assert.deepEqual(seen(page), [[], T.searching, false]);
    arrive(list);
    await settled();
    assert.deepEqual(seen(page), [[GUIDE], T.searching, true]);
    t.mock.timers.tick(200);
    page.asked[0].answer(200, answer([client("a", "Abrera Teatro")], []));
    await settled();
    assert.deepEqual(seen(page), [[GUIDE, ABRERA], "2 resultados", true]);

    // A result chosen with the arrows is still the one in hand after the list grew above it.
    page = await started({ search: true }, { use: true, titles: late() });
    page.type("abre");
    t.mock.timers.tick(200);
    page.asked[0].answer(200, answer([client("a", "Abrera Teatro"), client("b", "Abrevadero")], []));
    await settled();
    page.input.fire("keydown", { key: "ArrowDown" });
    arrive(list);
    await settled();
    assert.deepEqual(page.options().map((option) => option.getAttribute("aria-selected")), ["false", "false", "true"]);
    page.input.fire("keydown", { key: "Enter" });
    assert.deepEqual(page.went, ["/anuncios/?cliente=b"]);

    // The search failed and the titles came later: they are shown, and the line still says that it failed.
    page = await started({ search: true }, { use: true, titles: late() });
    page.type("abre");
    t.mock.timers.tick(200);
    page.asked[0].fail();
    await settled();
    arrive(list);
    await settled();
    assert.deepEqual(seen(page), [[GUIDE], T.failed, false]);
  });

  await t.test("429: it is not a failure in sight; one retry after Retry-After with the results in their place, and one line only if it happens again", async () => {
    const page = await started({ search: true }, { use: true });
    const limited = (request, after) => request.answer(429, { error: { code: "rate_limited" } }, after === undefined ? {} : { "retry-after": after });
    const seen = () => [page.said().map((said) => said.split(" | ")[0]), page.note.textContent, page.list.getAttribute("aria-busy"), page.asked.length];
    const sur = answer([client("a", "Sur")], []), URL = (q) => `/api/bff/v1/buscar?q=${q}`;
    page.type("su");
    t.mock.timers.tick(200);
    page.asked[0].answer(200, sur);
    await settled();
    // The limit on the next query: the results stay, nothing is said, and the list is still on its way.
    page.type("sur");
    t.mock.timers.tick(200);
    limited(page.asked[1], "2");
    await settled();
    assert.deepEqual(seen(), [["Sur"], T.one, "true", 2]);
    // Enter does not go to a list that is being replaced, but to the first of the new one when it comes.
    page.input.fire("keydown", { key: "Enter" });
    assert.deepEqual(page.went, []);
    // The retry comes after what Retry-After says, not before, and once.
    t.mock.timers.tick(1999);
    assert.equal(page.asked.length, 2);
    t.mock.timers.tick(1);
    assert.deepEqual([page.asked.length, page.asked[2].url, page.asked[2].options.credentials], [3, URL("sur"), "same-origin"]);
    page.asked[2].answer(200, answer([client("a", "Sur"), client("b", "Surtidor")], []));
    await settled();
    assert.deepEqual(page.went.splice(0), ["/anuncios/?cliente=a"]);
    assert.deepEqual(seen(), [["Sur", "Surtidor"], "2 resultados", null, 3]);
    t.mock.timers.tick(10_000);
    assert.equal(page.asked.length, 3, "a retry that answers leaves no other in the queue");

    // Without the header the wait is one second; with a long one, three at most.
    page.type("surt");
    t.mock.timers.tick(200);
    limited(page.asked[3]);
    await settled();
    t.mock.timers.tick(999);
    assert.equal(page.asked.length, 4);
    t.mock.timers.tick(1);
    assert.equal(page.asked.length, 5);
    limited(page.asked[4], "60");
    await settled();
    // 429 on the retry too: one line, the list that was there, and no third request by itself.
    assert.deepEqual(seen(), [["Sur", "Surtidor"], T.busy, null, 5]);
    assert.equal(page.note.classList.contains("ok-sr"), false);
    t.mock.timers.tick(60_000);
    assert.equal(page.asked.length, 5, "only one retry");
    // That list is not the answer to «surt»: Enter has no «first one», only a result chosen with the arrows.
    page.input.fire("keydown", { key: "Enter" });
    assert.deepEqual(page.went, []);
    page.input.fire("keydown", { key: "ArrowDown" });
    page.input.fire("keydown", { key: "Enter" });
    assert.deepEqual(page.went, ["/anuncios/?cliente=a"]);
    // The next key asks again, and its answer is a list like any other: Enter goes to the first one.
    page.type("surti");
    t.mock.timers.tick(200);
    assert.deepEqual([page.asked.length, page.asked[5].url], [6, URL("surti")]);
    page.asked[5].answer(200, answer([client("b", "Surtidor")], []));
    await settled();
    assert.deepEqual(seen(), [["Surtidor"], T.one, null, 6]);
    page.input.fire("keydown", { key: "Enter" });
    assert.deepEqual(page.went.at(-1), "/anuncios/?cliente=b");
  });

  await t.test("429: a query typed during the wait replaces the pending one; never two timers, and closing takes it back", async () => {
    const page = await started({ search: true }, { use: true });
    const limited = (request, after = "3") => request.answer(429, { error: { code: "rate_limited" } }, { "retry-after": after });
    const urls = () => page.asked.map((request) => new URL(request.url, "http://x").searchParams.get("q"));
    // «nr» finds no page («no» would find Noticias), so nothing is on screen.
    page.type("nr");
    t.mock.timers.tick(200);
    limited(page.asked[0]);
    await settled();
    // With nothing on screen the line is still «Buscando…»: the limit is not said on the first 429.
    assert.deepEqual([page.options().length, page.note.textContent, page.list.getAttribute("aria-busy")], [0, T.searching, "true"]);
    // A new query while the retry waits: it is the only one asked, 200 ms after its last key.
    t.mock.timers.tick(1000);
    page.type("nor");
    t.mock.timers.tick(100);
    page.type("nort");
    t.mock.timers.tick(200);
    assert.deepEqual(urls(), ["nr", "nort"]);
    page.asked[1].answer(200, answer([client("n", "Norte")], []));
    await settled();
    // The wait of «no» was taken back: nothing else is ever asked.
    t.mock.timers.tick(10_000);
    assert.deepEqual([urls(), page.said(), page.note.textContent], [["nr", "nort"], ["Norte | Cliente"], T.one]);
    // The retry of a query answers after the person typed another: that retry was the old query's and is not sent.
    page.type("norte");
    t.mock.timers.tick(200);
    limited(page.asked[2], "1");
    await settled();
    page.type("norte m");
    t.mock.timers.tick(1000);
    assert.deepEqual(urls(), ["nr", "nort", "norte", "norte m"]);
    // A new query is a new query: it has its own retry after a 429.
    limited(page.asked[3], "1");
    await settled();
    t.mock.timers.tick(1000);
    assert.deepEqual(urls().slice(4), ["norte m"]);
    // Closing while a retry waits takes it back, and what is written when it opens again is asked.
    limited(page.asked[4], "1");
    await settled();
    assert.equal(page.note.textContent, T.busy);
    page.type("norte mo");
    t.mock.timers.tick(200);
    limited(page.asked[5], "3");
    await settled();
    page.layer.close();
    t.mock.timers.tick(10_000);
    assert.deepEqual([page.asked.length, page.layer.open], [6, false]);
    page.key("/");
    await settled();
    page.type("norte mo");
    t.mock.timers.tick(200);
    assert.deepEqual(urls().slice(6), ["norte mo"]);
    // Other failures are still failures, and a 401 after a 429 is still the end of the session.
    page.asked[6].answer(503, { error: { code: "request_failed" } });
    await settled();
    assert.deepEqual([page.options().length, page.note.textContent], [0, T.failed]);
    page.type("sur");
    t.mock.timers.tick(200);
    limited(page.asked[7], "1");
    await settled();
    t.mock.timers.tick(1000);
    page.asked[8].answer(401, { error: { code: "invalid_token" } });
    await settled();
    assert.deepEqual(page.ended(), signIn());
  });

  await t.test("pages: they come out on typing, the first of all, without waiting for the network; what the BFF answers goes below and its failures do not remove them", async () => {
    const matrix = { sections: [{ id: "home", label: "Plaza", icon: "home" }, { id: "administration", label: "Administración", status: "module", href: "/equipo/", icon: "team" }],
      roles: [{ id: "paid", label: "Paid Media", access: { home: "full", plan: "full", administration: "none" } }, { id: "admin", label: "Administración", access: { home: "full", plan: "full", administration: "full" } }] };
    const page = await started({ search: true }, { use: true, matrix });
    const press = (key) => page.input.fire("keydown", { key });
    // The addresses of each group, top to bottom.
    const shown = (one = page) => one.list.children.map((group) => group.children.map((option) => option.getAttribute("href")));
    const limited = (request) => request.answer(429, { error: { code: "rate_limited" } }, { "retry-after": "1" });
    page.type("p");
    assert.equal(page.note.textContent, T.short);
    // Two letters: the pages are there before any wait, and nothing has been asked.
    page.type("PL");
    assert.deepEqual([shown(), page.asked.length, page.list.getAttribute("aria-busy")], [[["/next/", "/next/apps/plane/"]], 0, "true"]);
    assert.deepEqual([page.options().map((option) => [option.id, option.getAttribute("role")]), page.said()], [[["ok-search-o-0", "option"], ["ok-search-o-1", "option"]], ["Plaza", `Plane | ${T.sheet}`]]);
    // They answer what the field holds: Enter goes to the first one while the BFF is still being asked, and ↓ chooses.
    press("Enter");
    press("ArrowDown");
    assert.equal(page.input.getAttribute("aria-activedescendant"), "ok-search-o-1");
    press("Enter");
    assert.deepEqual(page.went, ["/next/", "/next/apps/plane/"]);
    // The BFF answers: its groups go under the pages, which keep their place. A result the pages already show
    // (here a tool with the address of a menu entry) is not shown twice, and the line counts what is on screen.
    t.mock.timers.tick(200);
    assert.equal(page.asked.length, 1);
    page.asked[0].answer(200, answer([client("cl_pl", "Plaza Textil")], [{ tipo: "herramienta", id: "home", titulo: "Plaza", url: "/next/" }]));
    await settled();
    assert.deepEqual(shown(), [["/next/", "/next/apps/plane/"], ["/next/clientes/?cliente=cl_pl"]]);
    assert.deepEqual([page.options()[0].id, page.note.textContent, page.note.classList.contains("ok-sr")], ["ok-search-o-0", `3 ${T.many}`, true]);
    // A new key: the pages for the new text at once, over what the BFF had answered, and the old line gives way.
    page.type("plane");
    assert.deepEqual([shown(), page.note.textContent, page.note.classList.contains("ok-sr")], [[["/next/apps/plane/"], ["/next/clientes/?cliente=cl_pl"]], T.searching, true]);
    // Enter does not go to a result of the BFF that is being replaced, even chosen.
    press("ArrowDown");
    assert.equal(page.input.getAttribute("aria-activedescendant"), "ok-search-o-1");
    press("Enter");
    assert.equal(page.went.length, 2);
    // The BFF fails: the pages stay, with the line that says the search could not be made.
    t.mock.timers.tick(200);
    page.asked[1].answer(503, { error: { code: "request_failed" } });
    await settled();
    assert.deepEqual([shown(), page.note.textContent], [[["/next/apps/plane/"]], T.failed]);
    press("Enter");
    assert.equal(page.went.at(-1), "/next/apps/plane/");
    // Too many searches, twice: the pages stay too, under the quiet line.
    page.type("guí");
    assert.deepEqual(shown(), [["/next/guias/"]]);
    t.mock.timers.tick(200);
    limited(page.asked[2]);
    await settled();
    t.mock.timers.tick(1000);
    limited(page.asked[3]);
    await settled();
    assert.deepEqual([shown(), page.note.textContent], [[["/next/guias/"]], T.busy]);
    press("Enter");
    assert.equal(page.went.at(-1), "/next/guias/");
    // A text that finds no page is the search of before: «Buscando…» and nothing in hand.
    page.type("zz");
    assert.deepEqual([shown(), page.note.textContent, page.note.classList.contains("ok-sr")], [[], T.searching, false]);
    press("Enter");
    assert.equal(page.went.length, 4);
    // Only what this person's menu has: Paid Media finds the sheet of Administración; who has the entry, that too, first.
    page.type("adm");
    assert.deepEqual(shown(), [["/next/apps/administracion/"]]);
    const admin = await started({ search: true, user: { id: "2", role: "admin", display_name: "Eva Admin", is_guest: false, can_manage_roles: true } }, { use: true, matrix });
    admin.type("adm");
    assert.deepEqual(shown(admin), [["/equipo/", "/next/apps/administracion/"]]);
  });
});
