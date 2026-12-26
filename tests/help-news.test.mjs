// The news in Ayuda, and the addresses that lead there: what the page of the news did, without a screen.
import { test } from "node:test";
import assert from "node:assert/strict";
import { newsBodies, newsOf } from "../src/render-help.mjs";
import { frameRoute, FIRST_DAY_GUIDE, INTERFACE_GUIDE } from "../src/frame-entry.mjs";
import { having, kindName, placeOf } from "../public/_frame/v1/help-model.js";
import T from "../public/_frame/v1/es-help.js";

const ITEMS = [
  { tag: "v1.0.0", app: "crm", title: "El CRM", date: "2026-12-20T10:00:00Z", body: "Del CRM." },
  { tag: "v1.0.0", app: "boards", title: "Los tableros", date: "2026-12-19T10:00:00Z", body: "De los tableros." },
  { tag: "v1.0.0", title: "La casa", date: "2026-12-18T10:00:00Z", body: "De la casa." },
  { tag: "v2.0.0", app: "crm", title: "Otra del CRM", date: "2026-12-17T10:00:00Z", body: "Otra." },
  { title: "Sin versión", date: "2026-12-16T10:00:00Z", body: "Sin nada." },
];

test("two applications with the same version are two news, each with its own text", () => {
  const list = newsOf(ITEMS), texts = new Map([...newsBodies(ITEMS).matchAll(/<template data-ok-news="([^"]+)">([\s\S]*?)<\/template>/g)].map(([, id, html]) => [id, html]));
  assert.equal(new Set(list.map((item) => item.id)).size, ITEMS.length);
  assert.deepEqual(list.map((item) => /Del CRM|De los tableros|De la casa|Otra\.|Sin nada/.exec(texts.get(item.id))[0]), ["Del CRM", "De los tableros", "De la casa", "Otra.", "Sin nada"]);
  assert.equal(list[3].id, "v2.0.0", "one that nobody shares keeps its address");
});

test("the kind of an address is only said where there is something of it", () => {
  const groups = [{ id: "plane", name: "Plane", items: [] }], news = newsOf(ITEMS, [{ id: "crm", name: "CRM" }]);
  assert.deepEqual(["nexo", "plane", "crm", "house"].map((kind) => kindName(kind, groups, [])), ["OikSys", "Plane", null, null]);
  assert.deepEqual(["nexo", "plane", "crm", "house"].map((kind) => kindName(kind, [], news)), [null, null, "CRM", T.news.house], "«OikSys» was a kind of the guides, never of the news");
});

test("the news are found by their words and by their application, as with the buttons of before", () => {
  const news = newsOf(ITEMS, [{ id: "crm", name: "CRM" }, { id: "boards", name: "Tableros" }]), found = (text) => having(news, text, (item) => `${item.title} ${item.name ?? T.news.house}`).map((item) => item.title);
  assert.deepEqual([found("crm"), found("TABLÉROS"), found("otra crm"), found("nada"), found("").length], [["El CRM", "Otra del CRM"], ["Los tableros"], ["Otra del CRM"], [], ITEMS.length]);
});

test("the address of the news, with none published, says so instead of showing something else", () => {
  assert.deepEqual([placeOf("?ver=novedades", ["guides", "problems"]).view, placeOf("?ver=novedades", ["guides", "problems"]).without], ["guides", "news"]);
  assert.equal(placeOf("?ver=novedades").without, null);
  assert.equal(placeOf("?ver=otra", ["guides", "problems"]).without, null);
  assert.match(T.news.none, /novedades/);
});

test("the two written guides of the menu of before lead to the answer of today", () => {
  for (const [address, id] of [[INTERFACE_GUIDE, "interfaz"], [FIRST_DAY_GUIDE, "primer-dia"]]) {
    assert.ok(Object.hasOwn(T.answers, id));
    assert.deepEqual(frameRoute(address, { live: true }), { location: `/next/guias/?abrir=${id}` });
    assert.deepEqual(frameRoute(address, { live: false }), { location: "/next/?" + new URLSearchParams({ next: address }) }, "and without a session it comes back here first");
  }
});
