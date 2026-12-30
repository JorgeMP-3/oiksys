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

const LINK = ES.planeLink;
const GLOBALS = ["document", "matchMedia", "addEventListener", "localStorage", "location", "fetch", "FormData"];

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
