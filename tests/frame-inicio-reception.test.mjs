// Inicio → «Por clasificar» tries the Reception module first. On a first-page 403 or 404 it reads Plane's
// intake, also for «Más antiguos». A 503 or 3 s without an answer says «no disponible»
// and never asks Plane. The built script runs against a fake page.
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import { join } from "node:path";
import test from "node:test";
import { build } from "../test-support/build.mjs";
import { tempDir } from "../test-support/tmp.mjs";
import { all, copyScripts, fakePage, settled } from "../test-support/frame-page.mjs";
import ES from "../public/_frame/v1/es.js";

const T = ES.inicio.inbox, SUMMARY = "/api/reception/v1/summary", PLANE = "/api/sections/inbox";
const ID = "rcp_" + "a".repeat(26);
const reception = (next = null) => ({ schema_version: "oiksys.reception.summary.v1", pending_total: 1, next_cursor: next, items: [
  { id: ID, channel: "mail", last_message_at: "2026-11-10T09:30:00+00:00", title: "Oferta del módulo", sender_display: "Ventas", forwarded: false, client_name: null, unassigned: true, href: `/reception/#${ID}` }] });
const plane = (title, next = null) => ({ schema_version: "nexo-recepcion.v1", total: 2, next_cursor: next ? { items: next } : null, items: [
  { channel: "email", last_message_at: "2026-11-10T09:30:00+00:00", title, sender: "Ventas", project: { name: "Recepción" }, unassigned: true, href: "/demo/projects/p/intake/" }] });

test("Por clasificar in a page: the module, or Plane's tray with 403 or 404", async (t) => {
  const dist = await tempDir(t, "frame-inbox-dist-");
  await build(dist, { marca: "OikSys" });
  t.after(() => { for (const name of ["document", "matchMedia", "addEventListener", "localStorage", "location", "fetch"]) delete globalThis[name]; });
  async function opened() {
    const copy = await tempDir(t, "frame-inbox-");
    await copyScripts(dist, copy);
    const page = fakePage();
    const { mountInbox } = await import(pathToFileURL(join(copy, "_frame/v1/inicio.js")).href);
    page.host = document.createElement("div");
    page.host.dataset.okPlane = "https://plane.example";
    page.section = document.createElement("section");
    page.count = document.createElement("span");
    page.urls = () => page.asked.map((request) => request.url);
    page.pending = (url) => page.asked.findLast((request) => request.url === url);
    page.buttons = () => all(page.host, (node) => node.tagName === "BUTTON");
    page.links = () => all(page.host, (node) => node.tagName === "A");
    mountInbox({ host: page.host, section: page.section, count: page.count, session: { workspace: { slug: "demo" } } }).load();
    await settled();
    return page;
  }

  await t.test("the module answers: its list, its link in the same tab and its cursor; never Plane", async () => {
    const page = await opened();
    assert.deepEqual(page.urls(), [SUMMARY]);
    page.pending(SUMMARY).answer(200, reception("c2"));
    await settled();
    assert.match(page.host.textContent, /Oferta del módulo/);
    const [link] = page.links();
    assert.deepEqual([link.getAttribute("href"), link.getAttribute("target"), link.textContent], [`/reception/#${ID}`, null, T.decide]);
    assert.equal(page.count.textContent, "1");
    page.buttons().find((button) => button.textContent === T.older).fire("click");
    await settled();
    assert.deepEqual(page.urls(), [SUMMARY, `${SUMMARY}?cursor=c2`]);
  });

  await t.test("404: the module is not there; it asks for Plane's tray and paints it, and «Más antiguos» stays in Plane", async () => {
    const page = await opened();
    page.pending(SUMMARY).answer(404, { error: { code: "not_found" } });
    await settled();
    assert.deepEqual(page.urls(), [SUMMARY, PLANE]);
    page.pending(PLANE).answer(200, plane("De la bandeja de Plane", "c2"));
    await settled();
    assert.match(page.host.textContent, /De la bandeja de Plane/);
    const [link] = page.links();
    assert.deepEqual([link.getAttribute("href"), link.getAttribute("target"), link.textContent], ["https://plane.example/demo/projects/p/intake/", "_blank", T.take]);
    page.buttons().find((button) => button.textContent === T.older).fire("click");
    await settled();
    assert.deepEqual(page.urls(), [SUMMARY, PLANE, `${PLANE}?cursor_items=c2`], "the next page does not ask the module again");
    page.pending(`${PLANE}?cursor_items=c2`).answer(200, plane("Más antigua de Plane"));
    await settled();
    assert.match(page.host.textContent, /Más antigua de Plane/);
  });

  await t.test("403 from Reception: shows the tray Plane authorizes", async () => {
    const page = await opened();
    page.pending(SUMMARY).answer(403, { error: { code: "forbidden" } });
    await settled();
    assert.deepEqual(page.urls(), [SUMMARY, PLANE]);
    page.pending(PLANE).answer(200, plane("De la bandeja de Plane"));
    await settled();
    assert.equal(page.section.hidden, false);
    assert.match(page.host.textContent, /De la bandeja de Plane/);
    assert.equal(page.count.textContent, "2");
  });

  await t.test("503: «no disponible» with a retry, without asking for Plane's tray; the retry goes back to the module", async () => {
    const page = await opened();
    page.pending(SUMMARY).answer(503, { error: { code: "module_unavailable" } });
    await settled();
    assert.equal(page.section.hidden, false);
    assert.match(page.host.textContent, new RegExp(T.down));
    assert.deepEqual(page.urls(), [SUMMARY]);
    page.buttons()[0].fire("click");
    await settled();
    assert.deepEqual(page.urls(), [SUMMARY, SUMMARY]);
  });

  await t.test("3 s with no answer: it is cut, «no disponible» and never Plane", async () => {
    const page = await opened();
    assert.ok(page.pending(SUMMARY).signal, "the read of the module carries its time limit");
    await new Promise((resolve) => setTimeout(resolve, 2_500));
    await settled();
    assert.match(page.host.textContent, new RegExp(T.loading), "at 2.5 s it is still waiting");
    await new Promise((resolve) => setTimeout(resolve, 700));
    await settled();
    assert.match(page.host.textContent, new RegExp(T.down));
    assert.deepEqual(page.urls(), [SUMMARY]);
  });
});
