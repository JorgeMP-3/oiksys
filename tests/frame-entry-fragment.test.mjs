// The entry page of the frame and an old link to a section (oiksys-frame.v1, «Addresses»):
// /#results reaches the entry with its fragment, and the sign-in must come back to
// that section's page. The built entry.js runs here on a fake page.
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import { join } from "node:path";
import test from "node:test";
import { build } from "../test-support/build.mjs";
import { tempDir } from "../test-support/tmp.mjs";
import { copyScripts, fakePage, settled } from "../test-support/frame-page.mjs";
import { safeNext } from "../src/session-store.mjs";
import PAGES from "../public/_frame/v1/pages.js";

test("the sign-in returns to the page of the section that the old link asked for; a next asked for on purpose wins", async (t) => {
  const dist = await tempDir(t, "frame-entry-fragment-dist-");
  await build(dist);
  t.after(() => { for (const name of ["document", "matchMedia", "addEventListener", "localStorage", "location", "fetch"]) delete globalThis[name]; });
  // The entry page opened at `address` (search and fragment); `own`: what /auth/metodos answers.
  async function entry({ search = "", hash = "" }, own = true) {
    const copy = await tempDir(t, "frame-entry-fragment-");
    await copyScripts(dist, copy);
    const page = fakePage();
    Object.assign(globalThis.location, { search, hash });
    await import(pathToFileURL(join(copy, "_frame/v1/entry.js")).href);
    await settled();
    const methods = page.asked.find((request) => request.url === "/auth/metodos");
    methods.answer(200, { propio: own });
    await settled();
    return { plane: document.querySelector("[data-ok-login-plane]").href, own: document.querySelector("[data-ok-login]").href };
  }
  const to = (path) => ({ plane: "/auth/login?" + new URLSearchParams({ next: path }), own: "/auth/oidc/login?" + new URLSearchParams({ next: path }) });
  // Every section of the v1 home that has a page: the sign-in comes back to it.
  for (const id of ["perfil"]) assert.deepEqual(await entry({ hash: "#" + id }), to(PAGES[id]), id);
  // No fragment, Inicio's own, one that is no page, or something that is not an id: Inicio.
  for (const hash of ["#webs", "#plan", "#results", "#studio", "#paid", "", "#", "#home", "#nada", "#__proto__", "#/next/resultados/", "#results/x"]) assert.deepEqual(await entry({ hash }), to("/next/"), hash);
  // A `next` asked on purpose comes first; one the entry would not accept leaves the fragment to decide.
  assert.deepEqual(await entry({ search: "?next=%2Fnext%2Fnoticias%2F", hash: "#results" }), to("/next/noticias/"));
  assert.deepEqual(await entry({ search: "?next=https%3A%2F%2Fevil.example%2F", hash: "#results" }), to("/next/"));
  assert.deepEqual(await entry({ search: "?next=%2F%2Fevil.example%2F" }), to("/next/"));
  const draft = "/m/~draft-00000000-0000-4000-8000-000000000001/";
  for (const next of [draft, draft + "index.html", draft + "?x=y", "//elsewhere.test" + draft, "/m/~draft-1/"]) {
    assert.equal(safeNext(next), next === draft ? draft : null);
    assert.deepEqual(await entry({ search: "?" + new URLSearchParams({ next }) }), to(next === draft ? draft : "/next/"));
  }
  // Without the installation's own login only Plane's link exists, with the same way back.
  assert.equal((await entry({ hash: "#studio" }, false)).plane, "/auth/login?next=%2Fnext%2F");
});
