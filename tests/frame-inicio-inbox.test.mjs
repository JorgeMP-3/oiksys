// «Por clasificar» on Inicio (mountInbox of /_frame/v1/inicio.js): Plane returns up to fifty conversations a page;
// Inicio shows the first six and keeps the rest of that page behind one button. Run on the built script.
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import { join } from "node:path";
import test from "node:test";
import { build } from "../test-support/build.mjs";
import { tempDir } from "../test-support/tmp.mjs";
import { all, copyScripts, fakePage, settled } from "../test-support/frame-page.mjs";
import ES from "../public/_frame/v1/es.js";

const B = ES.inicio?.inbox ?? ES.inbox, URL_ = "/api/sections/inbox";
const conversation = (n) => ({ id: `i${n}`, channel: "email", received_at: "2026-11-10T10:00:00Z", title: `Conversación ${n}`, summary: "", sender: "cliente@ejemplo.invalid", project: { name: "Recepción" }, unassigned: true, href: `/demo/projects/p/intake/?inboxIssueId=i${n}` });
const tray = (count, next = null, from = 1) => ({ schema_version: "nexo-recepcion.v1", workspace_slug: "demo", total: 120, next_cursor: { items: next }, items: Array.from({ length: count }, (_, i) => conversation(from + i)) });

test("Por clasificar: seis conversaciones a la vista y el resto de la página tras un botón", async (t) => {
  const dist = await tempDir(t, "frame-inbox-dist-");
  await build(dist, { marca: "OikSys" });
  t.after(() => { for (const name of ["document", "matchMedia", "addEventListener", "localStorage", "location", "fetch"]) delete globalThis[name]; });
  async function opened() {
    const copy = await tempDir(t, "frame-inbox-");
    await copyScripts(dist, copy);
    const page = fakePage();
    location.pathname = "/next/";
    const inicio = await import(pathToFileURL(join(copy, "_frame/v1/inicio.js")).href);
    page.host = document.createElement("div");
    page.host.dataset.okPlane = "https://plane.example";
    page.section = document.createElement("section");
    page.count = document.createElement("span");
    inicio.mountInbox({ host: page.host, section: page.section, count: page.count, session: { workspace: { slug: "demo" } } }).load();
    await settled();
    // Where the Reception module is not routed (404), «Por clasificar» reads Plane's tray (#1105): these cases are that one.
    page.asked.find((request) => request.url.startsWith("/api/reception/v1/summary")).answer(404, { error: { code: "not_found" } });
    await settled();
    page.answer = async (body) => { page.asked.findLast((request) => request.url.startsWith(URL_)).answer(200, body); await settled(); };
    page.rows = () => all(page.host, (node) => node.tagName === "LI");
    page.seen = () => page.rows().filter((row) => !row.hidden).map((row) => row.textContent.match(/Conversación \d+/)[0]);
    page.buttons = () => all(page.host, (node) => node.tagName === "BUTTON").map((button) => button.textContent);
    page.button = (text) => all(page.host, (node) => node.tagName === "BUTTON" && node.textContent === text)[0];
    return page;
  }

  await t.test("cincuenta: seis, «Ver 44 más», y «Más antiguos» solo cuando están todas a la vista", async () => {
    const page = await opened();
    await page.answer(tray(50, "c2"));
    assert.equal(page.rows().length, 50, "the whole page is in the list: the button reveals it, it does not ask again");
    assert.deepEqual(page.seen(), [1, 2, 3, 4, 5, 6].map((n) => `Conversación ${n}`));
    assert.deepEqual(page.buttons(), [B.rest(44)]);
    assert.equal(B.rest(44), "Ver 44 más");
    const asked = page.asked.length;
    page.button(B.rest(44)).fire("click");
    await settled();
    assert.equal(page.seen().length, 50);
    assert.deepEqual(page.buttons(), [B.older]);
    assert.equal(page.asked.length, asked, "revealing asks for nothing");
    assert.equal(document.activeElement, page.rows()[6], "the focus goes to the first conversation that appeared");
    // The next page was asked for: it is shown whole.
    page.button(B.older).fire("click");
    await settled();
    assert.match(page.asked.at(-1).url, /cursor_items=c2/);
    await page.answer(tray(50, null, 51));
    assert.equal(page.seen().length, 50);
    assert.equal(page.seen()[0], "Conversación 51");
    assert.deepEqual(page.buttons(), []);
  });

  await t.test("sin página siguiente, el botón deja la lista entera y nada más", async () => {
    const page = await opened();
    await page.answer(tray(20));
    assert.deepEqual([page.seen().length, page.buttons()], [6, [B.rest(14)]]);
    page.button(B.rest(14)).fire("click");
    await settled();
    assert.deepEqual([page.seen().length, page.buttons()], [20, []]);
  });

  await t.test("hasta siete caben enteras: una conversación no se queda sola tras el botón", async () => {
    for (const count of [1, 6, 7]) {
      const page = await opened();
      await page.answer(tray(count, "c2"));
      assert.deepEqual([page.seen().length, page.buttons()], [count, [B.older]], String(count));
    }
    const eight = await opened();
    await eight.answer(tray(8));
    assert.deepEqual([eight.seen().length, eight.buttons()], [6, [B.rest(2)]]);
  });
});
