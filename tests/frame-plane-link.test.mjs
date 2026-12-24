// «Without a Plane link» (oiksys-frame.v1): a session of the team whose account has no Plane link gets 409
// plane_link_required from every read of /api/sections/*. The blocks that read Plane then say what is missing and
// how to fix it, with no «Reintentar». The built script of Inicio runs against a fake page.
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import { join } from "node:path";
import test from "node:test";
import { build } from "../test-support/build.mjs";
import { tempDir } from "../test-support/tmp.mjs";
import { all, copyScripts, fakePage, settled } from "../test-support/frame-page.mjs";
import ES from "../public/_frame/v1/es.js";
import { planeLinkNeeded, planeLinkOfSession, planeProjectCount } from "../public/_frame/v1/plane-link.js";

const CONNECT = "/auth/plane/connect", T = ES.planeLink;
// The fake page is at /next/: the connection comes back to it.
const THERE = CONNECT + "?next=%2Fnext%2F";
const need = (connect) => ({ error: { code: "plane_link_required", ...(connect === undefined ? {} : { connect }) } });
// What is not a path of this site is never a link: the page then says to ask who administers.
const NOT_A_PATH = [undefined, null, 7, "", "https://evil.example/", "//evil.example/", "/\\evil.example", "auth/plane/connect", "javascript:alert(1)"];

test("planeLinkNeeded: solo el 409 con su código; connect solo si es una ruta de este sitio", () => {
  for (const error of [null, undefined, new Error("x"), { status: 409, code: "read_limit" }, { status: 409 }, { status: 503, code: "plane_link_required" }, { status: 403, code: "plane_link_required", connect: CONNECT }])
    assert.equal(planeLinkNeeded(error), null);
  assert.deepEqual(planeLinkNeeded({ status: 409, code: "plane_link_required", connect: CONNECT }), { connect: CONNECT });
  for (const connect of NOT_A_PATH) assert.deepEqual(planeLinkNeeded({ status: 409, code: "plane_link_required", connect }), { connect: null }, String(connect));
});

test("planeLinkOfSession: solo la sesión que dice que Plane no está conectado; el enlace, solo si la persona puede conectarlo", () => {
  for (const session of [null, undefined, {}, { plane_connected: true, plane_connectable: true }, { plane_connectable: true }]) assert.equal(planeLinkOfSession(session), null);
  assert.deepEqual(planeLinkOfSession({ plane_connected: false, plane_connectable: true }), { connect: CONNECT });
  for (const connectable of [false, undefined, "true", 1]) assert.deepEqual(planeLinkOfSession({ plane_connected: false, plane_connectable: connectable }), { connect: null });
});

test("planeProjectCount only counts the projects confirmed by a connected Plane session", () => {
  const connected = { plane_connected: true };
  assert.equal(planeProjectCount({ ...connected, user: { plane_role: 15, projects: [{ id: "project" }] } }), 1);
  assert.equal(planeProjectCount({ ...connected, user: { plane_role: 15, projects: [] } }), 0);
  assert.equal(planeProjectCount({ ...connected, user: { plane_role: null, projects: [] } }), null);
  assert.equal(planeProjectCount({ ...connected, user: { plane_role: 15 } }), null);
  assert.equal(planeProjectCount({ plane_connected: false, user: { plane_role: 15, projects: [] } }), null);
});

test("Inicio sin vínculo de Plane: cada bloque dice qué falta y cómo se arregla, sin «Reintentar»", async (t) => {
  const dist = await tempDir(t, "frame-plane-link-dist-");
  await build(dist, { marca: "OikSys" });
  t.after(() => { for (const name of ["document", "matchMedia", "addEventListener", "localStorage", "location", "fetch"]) delete globalThis[name]; });
  const session = { workspace: { slug: "demo" } };
  // Each block on a page of its own: each page has its own copy of the script, as each page load has.
  async function opened(mount, url, pathname = "/next/") {
    const copy = await tempDir(t, "frame-plane-link-");
    await copyScripts(dist, copy);
    const page = fakePage();
    location.pathname = pathname;
    const inicio = await import(pathToFileURL(join(copy, "_frame/v1/inicio.js")).href);
    page.host = document.createElement("div");
    page.host.dataset.okPlane = "https://plane.example";
    page.section = document.createElement("section");
    page.count = document.createElement("span");
    page.all = document.createElement("a");
    inicio[mount]({ host: page.host, section: page.section, count: page.count, all: page.all, session, seesPaid: async () => true }).load();
    await settled();
    // «Por clasificar» asks the Reception module first; where it is not routed (404) it reads Plane's tray (#1105).
    if (mount === "mountInbox") { page.asked.find((request) => request.url.startsWith("/api/reception/v1/summary")).answer(404, { error: { code: "not_found" } }); await settled(); }
    page.answer = async (status, body) => { page.asked.findLast((request) => request.url === url).answer(status, body); await settled(); };
    page.links = () => all(page.host, (node) => node.tagName === "A").map((link) => [link.getAttribute("href"), link.textContent]);
    page.buttons = () => all(page.host, (node) => node.tagName === "BUTTON").length;
    return page;
  }
  const ask = T.ask.replace("{marca}", "OikSys");

  await t.test("«Te toca hoy»: el estado entero, con el enlace solo cuando la persona puede conectarse sola", async () => {
    const self = await opened("mountWork", "/api/sections/plan");
    await self.answer(409, need(CONNECT));
    assert.equal(self.host.textContent, T.title + T.self + T.connect);
    assert.deepEqual([self.links(), self.buttons(), self.host.getAttribute("aria-busy")], [[[THERE, T.connect]], 0, "false"]);
    // From an address the BFF would not come back to (its safeNext), the link carries no `next`.
    for (const pathname of ["/", "/next/Perfil/", "/next/a b/", "/" + "a".repeat(200)]) {
      const odd = await opened("mountWork", "/api/sections/plan", pathname);
      await odd.answer(409, need(CONNECT));
      assert.deepEqual(odd.links(), [[CONNECT, T.connect]], pathname);
    }
    for (const connect of NOT_A_PATH) {
      const other = await opened("mountWork", "/api/sections/plan");
      await other.answer(409, need(connect));
      assert.equal(other.host.textContent, T.title + ask, String(connect));
      assert.deepEqual([other.links(), other.buttons()], [[], 0], String(connect));
    }
  });

  await t.test("lo que no es ese 409 sigue siendo una caída, con «Reintentar»", async () => {
    for (const [status, body] of [[503, { error: { code: "request_failed" } }], [409, { error: { code: "read_limit" } }], [409, {}], [500, need(CONNECT)]]) {
      const page = await opened("mountWork", "/api/sections/plan");
      await page.answer(status, body);
      assert.deepEqual([page.host.textContent.includes(T.title), page.links(), page.buttons()], [false, [], 1], `${status} ${JSON.stringify(body)}`);
    }
  });

  // The button is only in the main block («Te toca hoy»): every read shares the permission, so it is always there.
  await t.test("Notificaciones y Por clasificar: una línea, sin enlace; Por clasificar muestra la denegación de Plane", async () => {
    for (const [mount, url] of [["mountNotifications", "/api/sections/notifications"], ["mountInbox", "/api/sections/inbox"]]) {
      const self = await opened(mount, url);
      await self.answer(409, need(CONNECT));
      assert.equal(self.host.textContent, T.line, mount);
      assert.deepEqual([self.links(), self.buttons(), self.section.hidden, self.host.getAttribute("aria-busy")], [[], 0, false, "false"], mount);
      const admin = await opened(mount, url);
      await admin.answer(409, need());
      assert.deepEqual([admin.host.textContent, admin.links(), admin.buttons()], [T.line, [], 0], mount);
      const denied = await opened(mount, url);
      await denied.answer(403, { error: { code: "forbidden" } });
      assert.equal(denied.section.hidden, mount === "mountNotifications", mount);
      if (mount === "mountInbox") {
        assert.deepEqual([denied.host.textContent, denied.count.textContent, denied.links(), denied.buttons()],
          [ES.inicio.inbox.denied, "", [], 0]);
      }
      const down = await opened(mount, url);
      await down.answer(503, { error: { code: "request_failed" } });
      assert.deepEqual([down.host.textContent.includes(T.line), down.buttons()], [false, 1], mount);
    }
  });
});
