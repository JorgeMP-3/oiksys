// First day (#952): the frame for a person who has nothing set up yet. Each page says once what is missing and
// how to fix it, and hides what cannot help: filters with nothing to filter, a «Actualizar» that brings the same
// answer, a form with no project to choose, a sentence that blames filters nobody chose, a link to a page that
// says the same. The built scripts run against the fake page.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { join } from "node:path";
import test from "node:test";
import { build } from "../test-support/build.mjs";
import { tempDir } from "../test-support/tmp.mjs";
import { all, copyScripts, fakePage, settled } from "../test-support/frame-page.mjs";
import ES from "../public/_frame/v1/es.js";
import { filtersChosen } from "../public/_frame/v1/dept-model.js";
import { monthName, shiftMonth } from "../public/planner-model.js";

const LINK = ES.planeLink, NEED = { error: { code: "plane_link_required", connect: "/auth/plane/connect" } };
const PLANNER = JSON.parse(await readFile(new URL("./fixtures/planificador/noviembre.json", import.meta.url), "utf8"));
const GLOBALS = ["document", "matchMedia", "addEventListener", "localStorage", "location", "fetch", "FormData"];

test("filtersChosen: los filtros tal como empiezan y la página siguiente de una lista no son filtros elegidos", () => {
  for (const query of ["", "mine=0", "mine=0&kind=all", "kind=all&cursor_ready_to_publish=c2", "cursor_to_review=c2"]) assert.equal(filtersChosen(query), false, query);
  for (const query of ["mine=1", "kind=video", "project_id=p1", "from=2026-11-01", "mine=0&to=2026-11-30", "mine=1&cursor_pending=c2"]) assert.equal(filtersChosen(query), true, query);
});

test("Primer día en una página: qué se ve y qué se quita", async (t) => {
  const dist = await tempDir(t, "frame-first-day-dist-");
  await build(dist, { marca: "OikSys" });
  t.after(() => { for (const name of GLOBALS) delete globalThis[name]; });
  const person = (extra = {}) => ({ user: { id: "1", role: "paid", display_name: "Ana Nueva", is_guest: false, projects: [], ...extra.user }, capabilities: {}, csrf_token: "csrf", workspace: { slug: "demo" }, ...extra.session });
  // A page with its own copy of the scripts; `prepare` sets up its parts before its script is imported.
  async function opened(script, session, prepare = () => {}) {
    const copy = await tempDir(t, "frame-first-day-");
    await copyScripts(dist, copy);
    const page = fakePage({ session });
    prepare(page);
    await import(pathToFileURL(join(copy, "_frame/v1", script)).href);
    for (let i = 0; i < 4; i++) await settled();
    page.pending = (start) => page.asked.findLast((request) => request.url.startsWith(start));
    page.answer = async (start, status, body) => { page.pending(start).answer(status, body); for (let i = 0; i < 4; i++) await settled(); };
    return page;
  }

  await t.test("Inicio sin clientes: ni la entradilla ni «Abrir Anuncios» repiten lo que dice el bloque", async () => {
    const copy = await tempDir(t, "frame-first-day-");
    await copyScripts(dist, copy);
    async function inicio(clients) {
      const page = fakePage();
      const { mountInicio } = await import(pathToFileURL(join(copy, "_frame/v1/inicio.js")).href + "?" + clients.length);
      const parts = { host: document.createElement("div"), lede: document.createElement("p"), fresh: Object.assign(document.createElement("p"), { lastElementChild: document.createElement("span") }), toAds: document.createElement("a") };
      mountInicio(parts).load();
      await settled();
      page.asked.find((request) => request.url === "/api/anuncios/v1/clients").answer(200, { clients });
      await settled();
      return parts;
    }
    const none = await inicio([]);
    assert.deepEqual([none.lede.textContent, none.toAds.hidden, none.host.textContent], ["", true, ES.inicio.states.empty.join("")]);
    // With a client to follow, the link is there and the lede says how many (the totals are still in the air).
    const some = await inicio([{ id: "a", name: "Cliente A", wall_enabled: true }]);
    assert.deepEqual([some.toAds.hidden, some.lede.textContent], [false, ES.inicio.lede.loading]);
  });

  // «Te toca hoy» with its two neighbours: the role notice and the row that holds the block.
  async function work() {
    const copy = await tempDir(t, "frame-first-day-");
    await copyScripts(dist, copy);
    const page = fakePage();
    const { mountWork } = await import(pathToFileURL(join(copy, "_frame/v1/inicio.js")).href);
    page.host = document.createElement("div");
    page.notice = document.createElement("div");
    page.row = document.createElement("div");
    mountWork({ host: page.host, session: { workspace: { slug: "demo" } }, seesPaid: async () => true, roleNotice: page.notice, row: page.row }).load();
    await settled();
    page.answer = async (start, status, body) => { page.asked.findLast((request) => request.url.startsWith(start)).answer(status, body); for (let i = 0; i < 4; i++) await settled(); };
    page.admins = () => page.asked.filter((request) => request.url === "/api/bff/v1/administrators");
    return page;
  }
  const ASK = LINK.ask.replace("{marca}", "OikSys"), NAMES = (...names) => ({ schema_version: "oiksys.bff-administrators.v1", administrators: names.map((name) => ({ name })) });

  await t.test("sin enlace para conectarse: el estado nombra a quien administra; sin nombres, la frase de hoy", async () => {
    const named = await work();
    await named.answer("/api/sections/plan", 409, { error: { code: "plane_link_required" } });
    assert.equal(named.host.textContent, LINK.title + ASK);
    assert.equal(named.admins().length, 1);
    await named.answer("/api/bff/v1/administrators", 200, NAMES("Ana Ruiz", "Luis Pardo"));
    assert.equal(named.host.textContent, LINK.title + LINK.askNamed.replace("{who}", "Ana Ruiz o Luis Pardo"));
    for (const [status, body] of [[200, NAMES()], [404, { error: { code: "not_found" } }], [503, {}]]) {
      const page = await work();
      await page.answer("/api/sections/plan", 409, { error: { code: "plane_link_required" } });
      await page.answer("/api/bff/v1/administrators", status, body);
      assert.equal(page.host.textContent, LINK.title + ASK, String(status));
    }
    // Who can connect alone is not told to ask anybody: nothing is read.
    const self = await work();
    await self.answer("/api/sections/plan", 409, NEED);
    assert.deepEqual([self.host.textContent, self.admins().length], [LINK.title + LINK.self + LINK.connect, 0]);
  });

  await t.test("Inicio: sin vínculo, el aviso del rol pasa debajo de «Te toca hoy»; con vínculo, se queda donde está", async () => {
    const unlinked = await work();
    await unlinked.answer("/api/sections/plan", 409, NEED);
    assert.deepEqual(unlinked.after, [unlinked.notice]);
    const linked = await work();
    await linked.answer("/api/sections/plan", 200, { schema_version: "nexo-plan.v1", state: "available", sources: {}, items: [] });
    assert.deepEqual(linked.after, []);
  });

  await t.test("Inicio entero (frame.js): el aviso del rol, debajo de la fila de «Te toca hoy» cuando falta el vínculo", async () => {
    const page = await opened("frame.js", person({ user: { role: null } }));
    for (let i = 0; i < 10; i++) await settled();
    await page.answer("/api/sections/plan", 409, NEED);
    assert.deepEqual(page.after, [document.querySelector("[data-ok-role-notice]")]);
  });

  await t.test("Mi perfil sin herramientas: dice quién las da y desde dónde", () => {
    assert.match(ES.permissions.tools.none, /^Todavía no tienes herramientas: te las da quien administra \{marca\}, desde Administración → Permisos\.$/);
  });

  // Paid Media as the build renders it, as far as dept.js reaches.
  const paid = (page) => {
    page.host = document.querySelector("[data-ok-dept]");
    page.host.dataset.okDept = "paid";
    page.form = document.querySelector("[data-ok-dept-filters]");
    page.form.elements = { project_id: document.createElement("select") };
    page.scope = document.querySelector("[data-ok-dept-scope]");
    page.content = (key) => page.host.querySelector(`[data-ok-block="${key}"] [data-ok-block-content]`).textContent;
  };
  const EMPTY_PAID = { schema_version: "nexo-paid.v1", ready_to_publish: { items: [] }, stats: { items: [] }, alerts: { items: [] }, offer_alerts: { items: [] }, next_cursor: {} };

  await t.test("Paid Media sin vínculo de Plane: el estado una vez, sin filtros, sin la nota de alcance y sin las listas", async () => {
    const page = await opened("dept.js", person(), paid);
    await page.answer("/api/sections/paid", 409, NEED);
    assert.deepEqual(page.before.map((node) => node.textContent), [LINK.title + LINK.self + LINK.connect]);
    assert.deepEqual([page.form.hidden, page.scope.hidden, page.host.hidden], [true, true, true]);
  });

  await t.test("Paid Media vacío: sin filtros elegidos no se culpa a los filtros; con uno elegido, sí", async () => {
    const page = await opened("dept.js", person(), paid);
    await page.answer("/api/sections/paid", 200, EMPTY_PAID);
    assert.deepEqual(["ready", "stats", "alerts", "offer_alerts"].map(page.content), Array(4).fill(ES.dept.blockNone));
    assert.deepEqual([page.form.hidden, page.scope.hidden, page.host.hidden, page.before], [false, false, false, []]);
    // The person chooses «Solo las mías»: what the form sends, read through a FormData of the fake form.
    globalThis.FormData = class { constructor(form) { this.entries = form.entries; } [Symbol.iterator]() { return this.entries[Symbol.iterator](); } };
    page.form.entries = [["project_id", ""], ["mine", "1"]];
    page.form.fire("submit");
    await settled();
    assert.equal(page.pending("/api/sections/paid").url, "/api/sections/paid?mine=1");
    await page.answer("/api/sections/paid", 200, EMPTY_PAID);
    assert.deepEqual(["ready", "stats", "alerts", "offer_alerts"].map(page.content), Array(4).fill(ES.dept.blockEmpty));
  });

  // The Plan del mes as the build renders it, as far as plan.js reaches.
  const planner = (page) => { page.host = document.querySelector("[data-ok-plan]"); page.part = (name) => page.host.querySelector(`[data-ok-plan-${name}]`); };
  const P = ES.plan;

  await t.test("Plan del mes sin vínculo de Plane: ni meses, ni «Actualizar», ni filtros; solo lo que falta", async () => {
    const page = await opened("plan.js", person(), planner);
    await page.answer("/api/sections/planner", 409, NEED);
    assert.equal(page.part("board").textContent, LINK.title + LINK.self + LINK.connect);
    assert.deepEqual([page.part("nav").hidden, page.part("filters").hidden], [true, true]);
  });

  await t.test("Plan del mes vacío: con los filtros como empiezan, sin cifras a cero ni «con estos filtros»; con un filtro, las dos cosas", async () => {
    const page = await opened("plan.js", person(), planner);
    const month = new URLSearchParams(page.pending("/api/sections/planner").url.split("?")[1]).get("month");
    await page.answer("/api/sections/planner", 200, { ...PLANNER, month, previous_month: shiftMonth(month, -1), current: [], previous: [], next_cursor: {} });
    const [current, before] = [monthName(month), monthName(shiftMonth(month, -1))];
    assert.equal(page.part("board").textContent, P.emptyAll(current, before) + P.emptyNote);
    assert.deepEqual([page.part("kpis").hidden, page.part("filters").hidden, page.part("nav").hidden], [true, true, false]);
    // Only VN: now a filter is chosen, and the figures say what it leaves.
    all(page.part("type"), (node) => node.tagName === "BUTTON" && node.textContent === P.types.vn)[0].fire("click");
    assert.equal(page.part("board").textContent, P.empty(current, before) + P.emptyNote);
    assert.deepEqual([page.part("kpis").hidden, page.part("filters").hidden], [false, false]);
  });

  // Resultados as the build renders it, as far as report.js reaches.
  const results = (page) => {
    page.form = document.querySelector("[data-ok-report-form]");
    page.form.elements = Object.fromEntries(["project_id", "from", "to", "compare_from", "compare_to"].map((name) => [name, document.createElement(name === "project_id" ? "select" : "input")]));
    page.host = document.querySelector("[data-ok-report]");
  };

  await t.test("Resultados sin proyectos: el estado, y sin el formulario, que no tiene nada que elegir", async () => {
    const unlinked = await opened("report.js", person({ session: { plane_connected: false, plane_connectable: true } }), results);
    assert.equal(unlinked.host.textContent, LINK.title + LINK.self + LINK.connect);
    assert.equal(unlinked.form.hidden, true);
    const linked = await opened("report.js", person(), results);
    assert.equal(linked.host.textContent, ES.results.noProjects.join(""));
    assert.equal(linked.form.hidden, true);
    const projects = await opened("report.js", person({ user: { projects: [{ id: "p1", name: "Grupo Ejemplo Sur" }] } }), results);
    assert.equal(projects.form.hidden, false);
  });
});
