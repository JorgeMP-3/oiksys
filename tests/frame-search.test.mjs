// The search box of the top bar: what it decides (search-model.js) and what the built
// scripts do in a page: hidden until the session says search is on, nothing asked until it is used, the wait
// after the last key, the request taken back, the states it names and the keyboard.
import assert from "node:assert/strict";
import { cp, readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { join } from "node:path";
import test from "node:test";
import { build } from "../test-support/build.mjs";
import { frameChrome } from "../src/render-frame.mjs";
import { tempDir } from "../test-support/tmp.mjs";
import { fakePage, settled, signIn } from "../test-support/frame-page.mjs";
import ES from "../public/_frame/v1/es.js";
import WORK from "../public/_frame/v1/es-work.js";
import HELP from "../public/_frame/v1/es-help.js";
import { VIEWS } from "../public/_frame/v1/help-model.js";
import { personMenu } from "../src/person-menu.mjs";
import { MIN, PAGES_GROUP, PAGES_MAX, RATE_PER_SECOND, RETRY_DEFAULT, RETRY_MAX, WAIT, fold, noteOf, pagesFor, pagesOf, queryOf, resultsOf, retryDelay, searchUrl, step, withMore, withoutPages } from "../public/_frame/v1/search-model.js";
import { menuFor } from "../public/_frame/v1/menu-model.js";
import PAGES from "../public/_frame/v1/pages.js";

const T = ES.search;
const client = (id, title, extra = {}) => ({ tipo: "cliente", id, titulo: title, url: `/anuncios/?cliente=${id}`, ...extra });
const tool = (id, title, extra = {}) => ({ tipo: "herramienta", id, titulo: title, url: `/m/${id}/`, ...extra });
const answer = (clients, tools, states = ["ok", "ok"]) => ({ schema_version: "oiksys-busqueda.v1", fuentes: [
  { fuente: "clientes", estado: states[0], resultados: clients }, { fuente: "herramientas", estado: states[1], resultados: tools }] });

test("pages: the menu of the person and the sheets and guides with a name, by the start of a word without accents or capitals, five at most", async () => {
  const matrix = JSON.parse(await readFile(new URL("../content/roles.json", import.meta.url), "utf8"));
  const labels = { ...ES.frame.entries, ...ES.frame.help }, groups = ES.frame.groups;
  const menuOf = (user, tools = []) => menuFor({ matrix, user, tools, labels, pages: PAGES, plane: "https://plane.example/" });
  const paid = pagesOf(menuOf({ role: "paid" }, [{ nombre: "cuotas", ruta: "/m/cuotas/", titulo: "Motor de cuotas" }]), PAGES, T, groups);
  const titles = (pages) => pages.map((page) => page.title);
  // The menu in its order, each entry under the title of its group; then the sheets, then the guides.
  // Clientes is the frame's own entry, after Plan: the box finds it under «Ir a» like any entry of the menu.
  assert.deepEqual(paid.slice(0, 5), [{ title: "Inicio", url: "/next/", context: "" }, { title: "Bandeja", url: "/next/bandeja/", context: "" }, { title: "Plan", url: "/next/planificador/", context: "" }, { title: "Clientes", url: "/next/clientes/", context: "" }, { title: "Piezas", url: "/next/estudio/", context: "Estudio" }]);
  assert.deepEqual(pagesFor(paid, "client").map((page) => page.url), ["/next/clientes/"]);
  assert.deepEqual(paid.find((page) => page.url === "/m/cuotas/"), { title: "Motor de cuotas", url: "/m/cuotas/", context: "Herramientas" });
  assert.deepEqual(paid.find((page) => page.url === PAGES.guias), { title: "Guías", url: "/next/guias/", context: "Ayuda" });
  assert.deepEqual(paid.find((page) => page.url === PAGES["app-crm"]), { title: "CRM", url: "/next/apps/crm/", context: T.sheet });
  assert.deepEqual(paid.find((page) => page.url === PAGES["guia-webs"]), { title: "Administrar Webs", url: "/next/guias/webs/", context: T.guide });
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
  assert.deepEqual(pagesFor(paid, "perf"), [{ title: "Mi perfil", url: PAGES.perfil, context: "" }]);
  assert.ok(paid.findIndex((page) => page.url === PAGES.perfil) < paid.findIndex((page) => page.url === PAGES.guias));

  assert.deepEqual(["Guías", "CÓMO se Conecta", "móvil", "ñandú"].map(fold), ["guias", "como se conecta", "movil", "nandu"]);
  const found = (text) => titles(pagesFor(paid, text));
  assert.deepEqual([found("GUÍAS"), found("guias"), found("  guí ")], [["Guías"], ["Guías"], ["Guías"]]);
  // The start of any word of the title, never its middle; every word of the query has to find one.
  assert.deepEqual([found("plan"), found("Plan"), found("mes"), found("lan"), found("plan xx")], [["Plan", "Plane"], ["Plan", "Plane"], [], [], []]);
  assert.deepEqual(found("co"), ["Cómo se conecta", "Conectar el MCP de {marca}", "Conectar Correo para agentes", "Consultar datos de ClickUp", "Correo para agentes"]);
  assert.deepEqual([found("movil"), found("cuo")], [["{marca} en el móvil"], ["Motor de cuotas"]]);
  // The guides of Guías, by their title and after everything else, each at its place in the page, with a recording or
  // only in writing; none until they are known.
  const guides = pagesOf(null, PAGES, T, {}, { plane: { title: "Encuentra tu proyecto", video: true }, avisos: { title: "Abre tus notificaciones", video: false }, roto: null });
  assert.deepEqual(guides.slice(-2), [{ title: "Encuentra tu proyecto", url: "/next/guias/#v-plane", context: "Vídeo" }, { title: "Abre tus notificaciones", url: "/next/guias/#v-avisos", context: "Guía" }]);
  assert.equal(guides.length, bridged.length + 3);
  // From two letters, and never more than five, in the order of the menu.
  assert.deepEqual([found(""), found("p"), found(" p ")], [[], [], []]);
  const many = Array.from({ length: 8 }, (_, i) => ({ title: `Página ${i}`, url: `/p/${i}/`, context: "" }));
  assert.deepEqual([PAGES_MAX, PAGES_GROUP, titles(pagesFor(many, "pag"))], [5, "pages", ["Página 0", "Página 1", "Página 2", "Página 3", "Página 4"]]);
  assert.equal(T.groups[PAGES_GROUP], "Ir a");

  // A tool of the menu that the BFF also finds is one result; the count is of everything on screen.
  const both = withoutPages(resultsOf(answer([client("cl_sur", "Grupo Sur")], [tool("cuotas", "Motor de cuotas"), tool("otra", "Otra")])), [{ title: "Motor de cuotas", url: "/m/cuotas/", context: "" }]);
  assert.deepEqual([both.groups.map((group) => [group.id, group.items.map((item) => item.url)]), both.total], [[["clientes", ["/anuncios/?cliente=cl_sur"]], ["herramientas", ["/m/otra/"]]], 3]);
  const only = withoutPages(resultsOf(answer([], [tool("cuotas", "Motor de cuotas")])), [{ title: "Motor de cuotas", url: "/m/cuotas/", context: "" }]);
  assert.deepEqual([only.groups, only.total, noteOf(only, T)], [[], 1, { text: T.one, quiet: true }]);
  assert.deepEqual(noteOf(withoutPages(resultsOf(answer([], [])), []), T), { text: T.empty, quiet: false });
  // With more of them than the box shows, as when an application sends hundreds of rows, it says so.
  assert.equal(pagesFor(Array.from({ length: 9 }, (_, i) => ({ title: "Visita " + i })), "visita", PAGES_MAX + 1).length, PAGES_MAX + 1);
  assert.deepEqual(noteOf(withoutPages(resultsOf(answer([], [])), [{ title: "Visita 1", url: "/" }], true), T), { text: `${T.one}. ${T.more} «${T.groups.pages}».`, quiet: false });
});

test("a page is found by the name it had before, and each view of Ayuda by its own, only for who has them", async () => {
  const matrix = JSON.parse(await readFile(new URL("../content/roles.json", import.meta.url), "utf8")), user = { id: "1", is_guest: false, role: "admin" };
  const of = (sees) => pagesOf({ catalogue: personMenu({ matrix, user, see: (id) => sees.includes(id), readable: new Set(), connected: true, workspace: "demo", tools: [] }).data.catalogue }, PAGES, T, WORK.all.groups);
  const all = of(["home", "plan", "studio", "paid", "webs"]), leads = (text) => pagesFor(all, text).map((page) => [page.title, page.url, page.context]);
  for (const [before, ...found] of [["Bandeja", "Inicio", PAGES.home, ""], ["planificador", "Plan", PAGES.plan, ""], ["estudio", "Piezas", PAGES.studio, ""], ["paid media", "Resumen", PAGES.paid, ""],
    ["guías", HELP.title, PAGES.guias, ""], ["noticias", HELP.views.news, `${PAGES.guias}?ver=${VIEWS.news}`, HELP.title], ["incidencias", HELP.views.problems, `${PAGES.guias}?ver=${VIEWS.problems}`, HELP.title],
    ["aplicaciones", WORK.frame.all, PAGES.all, ""], ["galería", WORK.frame.all, PAGES.all, ""], ["cómo se conecta", T.connections, `${PAGES.guias}?abrir=conexiones`, HELP.title]]) assert.deepEqual(leads(before)[0], found, before);
  // By the name they have now as well, and the page keeps its own: the one of before is never what is read.
  assert.deepEqual([leads("novedades")[0]?.[0], leads("problemas")[0]?.[0], leads("menú")[0]?.[0]], [HELP.views.news, HELP.views.problems, WORK.frame.all]);
  assert.ok(!all.some((page) => /bandeja|estudio|planificador|noticias|incidencias|galería/i.test(page.title)));
  // In a company without guides the box knows two addresses by itself: the views of Ayuda and the whole menu are still found, and no sheet nor guide.
  const { data } = personMenu({ matrix, user, see: () => true, readable: new Set(), connected: false, workspace: null, tools: [] });
  const without = pagesOf({ catalogue: data.catalogue }, { perfil: PAGES.perfil, all: PAGES.all }, T, WORK.all.groups), first = (text) => pagesFor(without, text)[0]?.url;
  assert.deepEqual([first("noticias"), first("aplicaciones"), first("cómo se conecta"), first("plane")], [`${PAGES.guias}?ver=${VIEWS.news}`, PAGES.all, undefined, undefined]);
  // The former name of a page this person does not have finds nothing.
  const few = of(["home"]);
  assert.deepEqual(["estudio", "planificador", "paid media"].map((text) => pagesFor(few, text)), [[], [], []]);
});

test("what is asked: never with fewer than two letters, trimmed, and to the two sources of the contract", () => {
  assert.deepEqual([MIN, WAIT], [2, 200]);
  assert.deepEqual(["", " ", "a", " a ", "ab", "  Sur  ", "x".repeat(140)].map(queryOf), ["", "", "", "", "ab", "Sur", "x".repeat(100)]);
  assert.equal(searchUrl("grupo sur & cía"), "/api/bff/v1/buscar?q=grupo%20sur%20%26%20c%C3%ADa&fuentes=clientes,herramientas");
});

test("the answer: groups in their order, the address of the contract, and what fails is named instead of staying empty", () => {
  const found = resultsOf(answer([client("cl_1", " Grupo Sur ")], [tool("ejemplo", "Ejemplo", { contexto: "Herramienta" })]));
  assert.deepEqual(found, { groups: [{ id: "clientes", items: [{ title: "Grupo Sur", url: "/anuncios/?cliente=cl_1", context: "" }] },
    { id: "herramientas", items: [{ title: "Ejemplo", url: "/m/ejemplo/", context: "Herramienta" }] }], failed: [], more: [], total: 2, down: false });
  // The answer's order does not matter; a group with nothing is not drawn.
  const swapped = answer([], []);
  swapped.fuentes.reverse();
  assert.deepEqual([resultsOf(swapped).groups, resultsOf(swapped).total], [[], 0]);
  // Only a path of this origin is a link; a result without a title is not shown.
  const odd = resultsOf(answer([client("a", "Fuera", { url: "https://example.invalid/" }), client("b", "Doble", { url: "//example.invalid/" }), client("c", "Barra", { url: "/\\example.invalid" }),
    client("d", "Guion", { url: "javascript:alert(1)" }), client("e", ""), client("f", "Sin dirección", { url: undefined }), client("g", "Vale")], []));
  assert.deepEqual(odd.groups, [{ id: "clientes", items: [{ title: "Vale", url: "/anuncios/?cliente=g", context: "" }] }]);
  // A source that failed, or that the answer does not bring, is failed; `sin_permiso` is silent; `parcial` has more.
  assert.deepEqual(resultsOf(answer([client("a", "A")], [], ["parcial", "error"])), { groups: [{ id: "clientes", items: [{ title: "A", url: "/anuncios/?cliente=a", context: "" }] }], failed: ["herramientas"], more: ["clientes"], total: 1, down: false });
  assert.deepEqual(resultsOf({ fuentes: [{ fuente: "clientes", estado: "ok", resultados: [] }] }).failed, ["herramientas"]);
  assert.deepEqual(resultsOf(answer([], [], ["ok", "sin_permiso"])).failed, []);
  assert.deepEqual([resultsOf(answer([], [], ["error", "error"])).down, resultsOf(answer([], [], ["ok", "error"])).down], [true, false]);
  for (const body of [null, {}, { fuentes: "no" }]) assert.throws(() => resultsOf(body), /search_answer/);
});

test("in the frame, a client with an OikSys ID leads to their page in Clientes; any other result keeps its address", () => {
  const urls = (body, o) => resultsOf(body, o).groups.flatMap((group) => group.items.map((item) => item.url));
  const body = answer([client("cl_sur", "Grupo Sur"), client("11111111-1111-4111-8111-111111111111", "Por proyecto"), client("CL_X", "Mayúsculas"), client("cl_<b>", "Raro"),
    client("cl_fuera", "Fuera", { url: "https://example.invalid/" }), client(undefined, "Sin ID")], [tool("cl_herr", "Herramienta con ID de cliente")]);
  assert.deepEqual(urls(body, { clients: PAGES.clients }), ["/next/clientes/?cliente=cl_sur", "/anuncios/?cliente=11111111-1111-4111-8111-111111111111", "/anuncios/?cliente=CL_X",
    "/anuncios/?cliente=cl_<b>", "/next/clientes/?cliente=cl_fuera", "/anuncios/?cliente=undefined", "/m/cl_herr/"]);
  // Without the page of Clientes (the v1 shell, or a build without it) every result keeps the BFF's address.
  assert.deepEqual(urls(body).slice(0, 1), ["/anuncios/?cliente=cl_sur"]);
});

test("the line of state: no results, the search could not be made and what is missing are different things", () => {
  const line = (...args) => noteOf(resultsOf(answer(...args)), T);
  assert.deepEqual(line([], []), { text: "Sin resultados", quiet: false });
  assert.deepEqual(line([], [], ["error", "error"]), { text: "No se pudo buscar", quiet: false });
  assert.deepEqual(line([client("a", "A")], []), { text: "1 resultado", quiet: true });
  assert.deepEqual(line([client("a", "A")], [tool("b", "B")]), { text: "2 resultados", quiet: true });
  // An empty list beside a source that failed does not read as «nothing exists».
  assert.deepEqual(line([], [], ["ok", "error"]), { text: "Sin resultados. No se pudo buscar en Herramientas.", quiet: false });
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

test("the bar has the search box hidden, as a combobox, and with nothing inline", () => {
  const { top } = frameChrome({ site: {}, lockup: "" });
  assert.match(top, /<div class="ok-search-box" data-ok-search hidden>/);
  const [input] = top.match(/<input[^>]*data-ok-search-input>/);
  for (const attr of ['role="combobox"', 'aria-expanded="false"', 'aria-controls="ok-search-list"', 'aria-autocomplete="list"', `placeholder="${T.hint}"`, `aria-label="${T.hint}"`, 'maxlength="100"']) assert.ok(input.includes(attr), attr);
  assert.match(top, /<div class="ok-search-list" role="listbox" id="ok-search-list"/);
  assert.match(top, /<kbd aria-hidden="true" data-ok-search-keys>Ctrl K<\/kbd>/);
  assert.match(top, /<p class="ok-search-note" role="status" data-ok-search-note><\/p>/);
  assert.doesNotMatch(top, /\sstyle=|<style|\son[a-z]+=|<script/i);
});

test("the search box in a page: hidden without the signal, nothing asked until it is used, wait, cancelling, states and keyboard", async (t) => {
  const dist = await tempDir(t, "frame-search-dist-");
  await build(dist);
  t.after(() => { for (const name of ["document", "matchMedia", "addEventListener", "localStorage", "location", "fetch"]) delete globalThis[name]; });
  t.mock.timers.enable({ apis: ["setTimeout"] });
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
      for (let i = 0; i < 100 && !page.input.listeners.has("input"); i++) await settled();
      assert.ok(page.input.listeners.has("input"), "search.js did not arrive");
    }
    return page;
  }

  await t.test("without `search: true` in the session the search box stays hidden and the shortcut does nothing", async () => {
    for (const session of [{}, { search: false }, { search: "true" }, { search: 1 }, { capabilities: { search: true } }]) {
      const page = await started(session);
      assert.equal(page.box.hidden, true, JSON.stringify(session));
      const slash = page.key("/"), k = page.key("k", { ctrlKey: true });
      assert.deepEqual([slash.prevented, k.prevented, page.active, page.box.hasAttribute("data-open"), [...page.input.listeners.keys()], page.asked], [false, false, null, false, [], []]);
    }
  });

  await t.test("with the signal it is shown, and it neither asks for anything nor loads its script until the first use", async () => {
    const page = await started({ search: true });
    assert.deepEqual([page.box.hidden, page.asked, [...page.input.listeners.keys()], page.panel.hidden], [false, [], ["focus"], true]);
    // The built shell asks for search.js only with import(), with its hash; search.js brings its model the same way.
    const shell = await readFile(join(dist, "_frame/v1/shell.js"), "utf8"), search = await readFile(join(dist, "_frame/v1/search.js"), "utf8");
    assert.match(shell, /import\("\.\/search\.js\?v=[0-9a-f]{16}"\)/);
    assert.equal(shell.split("./search").length - 1, 1, "shell.js only names search.js in that import()");
    assert.match(search, /from "\.\/search-model\.js\?v=[0-9a-f]{16}"/);
    // The button of narrow screens opens the box over the bar and puts the focus in it; that asks for the script.
    page.open.fire("click");
    assert.deepEqual([page.active === page.input, page.box.hasAttribute("data-open")], [true, true]);
    for (let i = 0; i < 100 && !page.input.listeners.has("input"); i++) await settled();
    assert.deepEqual([page.input.listeners.has("input"), page.panel.hidden, page.note.textContent, page.input.getAttribute("aria-expanded"), page.asked], [true, false, T.short, "true", []]);
  });

  await t.test("«/» and Ctrl or ⌘+K lead to the search box, except when typing in another field, with the drawer open or with no bar in sight", async () => {
    const page = await started({ search: true });
    const tried = (key, extra, setup = () => {}) => {
      page.active = null;
      page.box.removeAttribute("data-open");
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
    // In the box itself «/» is a character, and Ctrl+K stays in the box instead of going to the browser's bar.
    page.input.focus();
    const slash = page.key("/"), again = page.key("k", { ctrlKey: true });
    assert.deepEqual([slash.prevented, again.prevented, page.active === page.input], [false, true, true]);
    const rail = page.parts.get("#ok-rail");
    assert.deepEqual(tried("/", {}, () => rail.setAttribute("data-open", "")), [false, false]);
    rail.removeAttribute("data-open");
    assert.deepEqual(tried("/", {}, () => { page.box.shown = false; }), [false, false]);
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
    assert.deepEqual(page.asked.map((request) => request.url), ["/api/bff/v1/buscar?q=gru&fuentes=clientes,herramientas"]);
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
    assert.deepEqual(page.list.children.map((group) => [group.getAttribute("role"), group.children[0].textContent, group.getAttribute("aria-labelledby") === group.children[0].id]), [["group", "Clientes", true], ["group", "Herramientas", true]]);
    assert.deepEqual(page.options().map((option) => [option.tagName, option.getAttribute("href"), option.textContent, option.getAttribute("aria-selected")]),
      [["A", "/next/clientes/?cliente=cl_sur", "Hotel Cala Surna", "false"], ["A", "/m/ejemplo/", "EjemploHerramienta del equipo", "false"]]);
    assert.deepEqual([page.note.textContent, page.note.classList.contains("ok-sr"), page.list.hasAttribute("aria-busy")], ["2 resultados", true, false]);
    // A request taken back that comes late with a 401 is not the end of the session either: nobody is waiting for it.
    page.type("grupo");
    t.mock.timers.tick(200);
    page.asked[2].deaf = true;
    page.type("grupos");
    page.asked[2].answer(401, { error: { code: "invalid_token" } });
    await settled();
    assert.deepEqual([page.ended(), page.panel.hidden, page.options().length], [null, false, 2]);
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
    assert.deepEqual(page.options().map((option) => option.textContent), ["Hotel Cala Surna", "EjemploHerramienta del equipo"]);
    // Back under two letters: the list goes and nothing is asked.
    page.type("g");
    t.mock.timers.tick(1000);
    assert.deepEqual([page.options().length, page.note.textContent, page.note.classList.contains("ok-sr"), page.asked.length], [0, T.short, false, 4]);
  });

  await t.test("the same results again are the same links: a finger that was already on one of them opens it", async () => {
    const page = await started({ search: true }, { use: true });
    const ask = async (text, clients) => { page.type(text); t.mock.timers.tick(200); page.asked.at(-1).answer(200, answer(clients, [])); await settled(); return page.options(); };
    const [first] = await ask("su", [client("a", "Sur")]);
    assert.equal((await ask("sur", [client("a", "Sur")]))[0], first);
    const [changed] = await ask("sur", [client("a", "Sur nuevo")]);
    assert.ok(changed !== first && changed.textContent === "Sur nuevo");
  });

  await t.test("no results, the search could not be made and the ended session are different states; the list is never empty with no reason", async () => {
    const page = await started({ search: true }, { use: true });
    const ask = async (text, respond) => { page.type(text); t.mock.timers.tick(200); respond(page.asked.at(-1)); await settled(); return [page.options().length, page.note.textContent, page.note.classList.contains("ok-sr"), page.panel.hidden]; };
    assert.deepEqual(await ask("zz", (request) => request.answer(200, answer([], []))), [0, T.empty, false, false]);
    assert.deepEqual(await ask("su", (request) => request.answer(200, answer([client("a", "Sur")], []))), [1, T.one, true, false]);
    // A failure takes the old results away: they are not the answer to what is now in the box.
    assert.deepEqual(await ask("sur", (request) => request.answer(503, { error: { code: "request_failed" } })), [0, T.failed, false, false]);
    assert.deepEqual(await ask("su", (request) => request.answer(200, answer([client("a", "Sur")], []))), [1, T.one, true, false]);
    assert.deepEqual(await ask("sur", (request) => request.fail()), [0, T.failed, false, false]);
    assert.deepEqual(await ask("surm", (request) => request.answer(404, { error: { code: "not_found" } })), [0, T.failed, false, false]);
    assert.deepEqual(await ask("surmo", (request) => request.answer(200, { nada: true })), [0, T.failed, false, false]);
    assert.deepEqual(await ask("sur", (request) => request.answer(200, answer([], [], ["ok", "error"]))), [0, "Sin resultados. No se pudo buscar en Herramientas.", false, false]);
    assert.deepEqual(await ask("su", (request) => request.answer(200, answer([client("a", "Sur")], [], ["parcial", "error"]))), [1, "1 resultado. No se pudo buscar en Herramientas. Afina la búsqueda: hay más en Clientes.", false, false]);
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

  await t.test("keyboard: ↓ and ↑ move, Enter goes, Escape closes and gives the focus back; leaving the search box closes it", async () => {
    const page = await started({ search: true });
    // The person comes from a link of the page with the shortcut: that is where Escape takes them back.
    page.outside.focus();
    page.key("/");
    for (let i = 0; i < 100 && !page.input.listeners.has("input"); i++) await settled();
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
    assert.deepEqual(hand(), [null, "false,false,false"]);
    assert.deepEqual([press("ArrowDown").prevented, hand()], [true, ["ok-search-o-0", "true,false,false"]]);
    press("ArrowDown");
    press("ArrowDown");
    assert.deepEqual(hand(), ["ok-search-o-2", "false,false,true"]);
    press("ArrowDown");
    assert.deepEqual(hand(), ["ok-search-o-0", "true,false,false"]);
    press("ArrowUp");
    assert.deepEqual(hand(), ["ok-search-o-2", "false,false,true"]);
    assert.equal(page.active, page.input, "the focus does not leave the field");
    assert.deepEqual([press("Enter").prevented, page.went], [true, ["/m/motor/"]]);
    // A new text leaves no result in hand; with none in hand, Enter goes to the first one.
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
    // Escape closes, keeps the text and gives the focus back; a second Escape is not the box's.
    press("ArrowDown");
    const escape = press("Escape");
    assert.deepEqual([escape.prevented, page.panel.hidden, page.input.getAttribute("aria-expanded"), page.open.getAttribute("aria-expanded"), page.box.hasAttribute("data-open"), page.input.hasAttribute("aria-activedescendant"), page.active === page.outside, page.input.value],
      [true, true, "false", "false", false, false, true, "mot"]);
    assert.equal(press("Escape").prevented, false);
    // Coming back shows the same list without asking again; ↓ opens a closed list.
    page.input.focus();
    assert.deepEqual([page.panel.hidden, page.options().length, page.asked.length], [false, 1, 2]);
    // The mouse on the list does not take the focus; leaving the box closes it, and takes back what was being asked.
    assert.equal(page.panel.fire("mousedown").prevented, true);
    page.type("moto");
    t.mock.timers.tick(200);
    page.outside.focus();
    assert.deepEqual([page.panel.hidden, page.asked[2].signal.aborted, page.box.hasAttribute("data-open")], [true, true, false]);
    // What was left half-way is asked again on the way back.
    page.input.focus();
    t.mock.timers.tick(200);
    assert.deepEqual([page.panel.hidden, page.asked.length, page.asked[3].url], [false, 4, "/api/bff/v1/buscar?q=moto&fuentes=clientes,herramientas"]);
    // The button of narrow screens closes it too, and the focus goes back to where it came from.
    page.close.fire("click");
    assert.deepEqual([page.panel.hidden, page.active === page.outside], [true, true]);
  });

  await t.test("the titles of Guías arrive after the person typed: the open list gets them, and what was in hand stays in hand", async () => {
    let arrive;
    const late = () => new Promise((resolve) => { arrive = resolve; }), list = { avisos: { title: "Abre tus notificaciones de Plane", video: false } };
    const seen = (page) => [page.options().map((option) => option.textContent), page.note.textContent, page.note.classes.has("ok-sr")];
    const GUIDE = "Abre tus notificaciones de PlaneGuía";
    // The BFF had already answered that there is nothing: the guide appears and the line counts it.
    let page = await started({ search: true }, { use: true, titles: late() });
    page.type("Abre tus notificaciones de Plane");
    t.mock.timers.tick(200);
    page.asked[0].answer(200, answer([], []));
    await settled();
    assert.deepEqual(seen(page), [[], T.empty, false]);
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
    assert.deepEqual(seen(page), [[GUIDE, "Abrera Teatro"], "2 resultados", true]);

    // A result chosen with the arrows is still the one in hand after the list grew above it.
    page = await started({ search: true }, { use: true, titles: late() });
    page.type("abre");
    t.mock.timers.tick(200);
    page.asked[0].answer(200, answer([client("a", "Abrera Teatro")], []));
    await settled();
    page.input.fire("keydown", { key: "ArrowDown" });
    arrive(list);
    await settled();
    assert.deepEqual(page.options().map((option) => option.getAttribute("aria-selected")), ["false", "true"]);
    page.input.fire("keydown", { key: "Enter" });
    assert.deepEqual(page.went, ["/anuncios/?cliente=a"]);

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
    const seen = () => [page.options().map((option) => option.textContent), page.note.textContent, page.list.getAttribute("aria-busy"), page.asked.length];
    const sur = answer([client("a", "Sur")], []), URL = (q) => `/api/bff/v1/buscar?q=${q}&fuentes=clientes,herramientas`;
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
    assert.deepEqual([urls(), page.options().map((option) => option.textContent), page.note.textContent], [["nr", "nort"], ["Norte"], T.one]);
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
    // Closing the box while a retry waits takes it back, and coming back asks again.
    limited(page.asked[4], "1");
    await settled();
    assert.equal(page.note.textContent, T.busy);
    page.type("norte mo");
    t.mock.timers.tick(200);
    limited(page.asked[5], "3");
    await settled();
    page.input.fire("keydown", { key: "Escape" });
    t.mock.timers.tick(10_000);
    assert.deepEqual([page.asked.length, page.panel.hidden], [6, true]);
    page.input.focus();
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

  await t.test("pages: they come out on typing under «Ir a», without waiting for the network; what the BFF answers goes below and its failures do not remove them", async () => {
    const matrix = { sections: [{ id: "home", label: "Inicio", icon: "home" }, { id: "plan", label: "Plan", icon: "plan" }, { id: "administration", label: "Administración", status: "module", href: "/equipo/", icon: "team" }],
      roles: [{ id: "paid", label: "Paid Media", access: { home: "full", plan: "full", administration: "none" } }, { id: "admin", label: "Administración", access: { home: "full", plan: "full", administration: "full" } }] };
    const page = await started({ search: true }, { use: true, matrix });
    const press = (key) => page.input.fire("keydown", { key });
    // Each group as its title and the addresses under it, top to bottom.
    const shown = () => page.list.children.map((group) => [group.children[0].textContent, ...group.children.slice(1).map((option) => option.getAttribute("href"))]);
    const limited = (request) => request.answer(429, { error: { code: "rate_limited" } }, { "retry-after": "1" });
    page.type("p");
    assert.deepEqual([shown(), page.note.textContent], [[], T.short]);
    // Two letters: the pages are there before any wait, and nothing has been asked.
    page.type("PL");
    assert.deepEqual([shown(), page.asked.length, page.list.getAttribute("aria-busy")], [[["Ir a", "/next/planificador/", "/next/apps/plane/"]], 0, "true"]);
    assert.deepEqual(page.options().map((option) => [option.id, option.getAttribute("role"), ...option.children.map((child) => child.textContent)]),
      [["ok-search-o-0", "option", "Plan"], ["ok-search-o-1", "option", "Plane", T.sheet]]);
    assert.deepEqual([page.list.children[0].getAttribute("role"), page.list.children[0].getAttribute("aria-labelledby"), page.list.children[0].children[0].id], ["group", "ok-search-g-pages", "ok-search-g-pages"]);
    // They answer what the box holds: Enter goes to the first one while the BFF is still being asked, and ↓ chooses.
    press("Enter");
    press("ArrowDown"); press("ArrowDown");
    assert.equal(page.input.getAttribute("aria-activedescendant"), "ok-search-o-1");
    press("Enter");
    assert.deepEqual(page.went, ["/next/planificador/", "/next/apps/plane/"]);
    // The BFF answers: its groups go under the pages, which keep their place. A result the pages already show
    // (here a tool with the address of a menu entry) is not shown twice, and the line counts what is on screen.
    t.mock.timers.tick(200);
    assert.equal(page.asked.length, 1);
    page.asked[0].answer(200, answer([client("cl_pl", "Plaza Textil")], [{ tipo: "herramienta", id: "plan", titulo: "Plan", url: "/next/planificador/" }]));
    await settled();
    assert.deepEqual(shown(), [["Ir a", "/next/planificador/", "/next/apps/plane/"], ["Clientes", "/next/clientes/?cliente=cl_pl"]]);
    assert.deepEqual([page.options()[0].id, page.note.textContent, page.note.classList.contains("ok-sr")], ["ok-search-o-0", `3 ${T.many}`, true]);
    // A new key: the pages for the new text at once, over what the BFF had answered, and the old line gives way.
    page.type("plane");
    assert.deepEqual([shown(), page.note.textContent, page.note.classList.contains("ok-sr")], [[["Ir a", "/next/apps/plane/"], ["Clientes", "/next/clientes/?cliente=cl_pl"]], T.searching, true]);
    // Enter does not go to a result of the BFF that is being replaced, even chosen.
    press("ArrowDown"); press("ArrowDown");
    assert.equal(page.input.getAttribute("aria-activedescendant"), "ok-search-o-1");
    press("Enter");
    assert.equal(page.went.length, 2);
    // The BFF fails: the pages stay, with the line that says the search could not be made.
    t.mock.timers.tick(200);
    page.asked[1].answer(503, { error: { code: "request_failed" } });
    await settled();
    assert.deepEqual([shown(), page.note.textContent], [[["Ir a", "/next/apps/plane/"]], T.failed]);
    press("Enter");
    assert.equal(page.went.at(-1), "/next/apps/plane/");
    // Too many searches, twice: the pages stay too, under the quiet line.
    page.type("guí");
    assert.deepEqual(shown(), [["Ir a", "/next/guias/"]]);
    t.mock.timers.tick(200);
    limited(page.asked[2]);
    await settled();
    t.mock.timers.tick(1000);
    limited(page.asked[3]);
    await settled();
    assert.deepEqual([shown(), page.note.textContent], [[["Ir a", "/next/guias/"]], T.busy]);
    press("Enter");
    assert.equal(page.went.at(-1), "/next/guias/");
    // A text that finds no page is the search of before: «Buscando…» and nothing in hand.
    page.type("zz");
    assert.deepEqual([shown(), page.note.textContent, page.note.classList.contains("ok-sr")], [[], T.searching, false]);
    press("Enter");
    assert.equal(page.went.length, 4);
    // Only what this person's menu has: Paid Media finds the sheet of Administración (and the guide «Administrar Webs»); who has the entry, that too, first.
    page.type("adm");
    assert.deepEqual(shown(), [["Ir a", "/next/apps/administracion/", "/next/guias/webs/"]]);
    const admin = await started({ search: true, user: { id: "2", role: "admin", display_name: "Eva Admin", is_guest: false, can_manage_roles: true } }, { use: true, matrix });
    admin.type("adm");
    assert.deepEqual(admin.list.children.map((group) => group.children.slice(1).map((option) => option.getAttribute("href"))), [["/equipo/", "/next/apps/administracion/", "/next/guias/webs/"]]);
  });
});

test("the pieces and the people of this person join the answer, and what could not be read is said after them", async () => {
  const { moreOf, piecesOf } = await import("../public/_frame/v1/search-more.js"), ID = "00000000-0000-4000-8000-000000000001", catalogue = (...ids) => [{ id: "pages", items: ids.map((id) => ({ id })) }];
  const studio = { schema_version: "nexo-estudio.v1", to_review: [{ work_item: { id: "p1", name: "Vídeo de la terraza" }, approval: { execution_id: ID }, client: { name: "Hotel" } }], pending: { items: [{ work_item: { id: "p1", name: "Vídeo de la terraza" } }, { work_item: { id: "p2", name: "Cartel" } }] } };
  assert.deepEqual(piecesOf(studio, "/p/"), [{ title: "Vídeo de la terraza", url: `/p/?abre=${ID}`, context: "Hotel" }, { title: "Cartel", url: "/p/?abre=p2", context: "" }]);
  // In a company with Piezas one read says both, and who has a piece leads to theirs. Whoever only reviews has none.
  const asked = [], get = (answer) => async (url) => { asked.push(url); if (!answer) throw Object.assign(new Error(), { status: 503 }); return answer; }, rowsOf = (all) => Promise.all(all.map((one) => one.rows()));
  const named = { ...studio, pending: { items: [{ work_item: { id: "p2", name: "Cartel" }, assignees: [{ id: ID, display_name: "Álvaro Gil" }], reviewers: [{ id: ID.replace("1", "2"), display_name: "Olga" }] }, { work_item: { id: "p3", name: "Banner" }, assignees: [{ id: ID, display_name: "Álvaro Gil" }, { id: "x", display_name: "Nadie" }] }] }, next_cursor: { pending: "más", to_review: null } };
  const [pieces, { rows, cut }] = await rowsOf(moreOf(catalogue("studio", "administration"), ES.search, { get: get(named) }));
  assert.deepEqual([asked, pieces.rows.length, cut], [["/api/sections/studio"], 3, true]);
  assert.deepEqual(rows, [{ title: "Álvaro Gil", url: `${PAGES.studio}?persona=${ID}`, context: ES.search.theirs }]);
  for (const one of moreOf(catalogue("studio"), ES.search, { get: get(null) })) await assert.rejects(one.rows());
  // In one without them, the people of its own team, who have a record.
  const own = moreOf(catalogue("administration"), ES.search, { get: get({ people: [{ id: ID, name: "Álvaro Gil" }, { id: "x", name: "Nadie" }] }) });
  assert.deepEqual([own.map(({ id }) => id), await own[0].rows(), asked.at(-1)], [["personas"], { rows: [{ title: "Álvaro Gil", url: `/equipo/?abre=${ID}`, context: ES.search.record }] }, "/api/work/v1/people"]);
  const absent = moreOf(catalogue("studio"), ES.search, { get: async () => { throw Object.assign(new Error(), { status: 404 }); } });
  assert.deepEqual([moreOf(catalogue("home"), ES.search), await rowsOf(absent)], [[], [null, null]], "whoever has no such list is not told about it");
  const none = { groups: [], failed: [], more: [], total: 0, down: false }, found = withMore(none, [{ id: "piezas", failed: true }, { id: "personas", rows }], "alvaro");
  assert.deepEqual([found.groups.map((group) => group.id), noteOf(found, ES.search).text], [["personas"], `${ES.search.one}. ${ES.search.failedIn} ${ES.search.groups.piezas}.`]);
  assert.equal(withMore(none, [{ id: "personas", rows }], "alvaro", [{ title: "Álvaro Gil" }]).total, 0, "what the page already says is not said twice");
  // A list longer than what was read says so when there are pieces, or nothing: not under the clients of somebody.
  const said = (text, base = none) => noteOf(withMore(base, [{ id: "piezas", rows: [{ title: "Cartel", url: "/" }], cut: true }], text), ES.search).text;
  assert.deepEqual([said("cartel"), said("zzz"), said("cala", { ...none, groups: [{ id: "clientes", items: [{}] }] })], [`${ES.search.one}. ${ES.search.cut}.`, `${ES.search.empty}. ${ES.search.cut}.`, ES.search.one]);
});
