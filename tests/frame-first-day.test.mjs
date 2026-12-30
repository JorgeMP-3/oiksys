// First day: the frame for a person who has nothing set up yet. Each page says once what is missing and
// how to fix it, and hides what cannot help: filters with nothing to filter, a «Actualizar» that brings the same
// answer, a form with no project to choose, a sentence that blames filters nobody chose, a link to a page that
// says the same. The built scripts run against the fake page.
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import { join } from "node:path";
import test from "node:test";
import { build } from "../test-support/build.mjs";
import { tempDir } from "../test-support/tmp.mjs";
import { copyScripts, fakePage, settled } from "../test-support/frame-page.mjs";
import ES from "../public/_frame/v1/es.js";
import { filtersChosen } from "../public/_frame/v1/dept-model.js";

const LINK = ES.planeLink, NEED = { error: { code: "plane_link_required", connect: "/auth/plane/connect" } };
const GLOBALS = ["document", "matchMedia", "addEventListener", "localStorage", "location", "fetch", "FormData"];

test("filtersChosen: the filters as they start and the next page of a list are not chosen filters", () => {
  for (const query of ["", "mine=0", "mine=0&kind=all", "kind=all&cursor_ready_to_publish=c2", "cursor_to_review=c2"]) assert.equal(filtersChosen(query), false, query);
  for (const query of ["mine=1", "kind=video", "project_id=p1", "from=2026-11-01", "mine=0&to=2026-11-30", "mine=1&cursor_pending=c2"]) assert.equal(filtersChosen(query), true, query);
});

test("First day in a page: what is seen and what is removed", async (t) => {
  const dist = await tempDir(t, "frame-first-day-dist-");
  await build(dist);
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

  await t.test("Paid Media with no Plane link: the state once, with no filters, no note of scope and no lists", async () => {
    const page = await opened("dept.js", person(), paid);
    await page.answer("/api/sections/paid", 409, NEED);
    assert.deepEqual(page.before.map((node) => node.textContent), [LINK.title + LINK.self + LINK.connect]);
    assert.deepEqual([page.form.hidden, page.scope.hidden, page.host.hidden], [true, true, true]);
  });

  await t.test("Paid Media empty: with no chosen filters the filters are not blamed; with one chosen, yes", async () => {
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

  // Plan has the same two cases in frame-plan.test.mjs.
  // Resultados as the build renders it, as far as report.js reaches.
  const results = (page) => {
    page.form = document.querySelector("[data-ok-report-form]");
    page.form.elements = Object.fromEntries(["project_id", "from", "to", "compare_from", "compare_to"].map((name) => [name, document.createElement(name === "project_id" ? "select" : "input")]));
    page.host = document.querySelector("[data-ok-report]");
  };

  await t.test("Resultados with no projects: the state, and without the form, which has nothing to choose", async () => {
    const unlinked = await opened("report.js", person({ session: { plane_connected: false, plane_connectable: true } }), results);
    assert.equal(unlinked.host.textContent, LINK.title + LINK.self + LINK.connect);
    assert.equal(unlinked.form.hidden, true);
    const linked = await opened("report.js", person(), results);
    assert.equal(linked.host.textContent, ES.results.noProjects.join(""));
    assert.equal(linked.form.hidden, true);
    const projects = await opened("report.js", person({ user: { projects: [{ id: "p1", name: "Hotel Cala Surna" }] } }), results);
    assert.equal(projects.form.hidden, false);
  });
});
