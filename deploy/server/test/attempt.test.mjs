// The fixed proof that the barrier keeps a hostile application from reaching what the portal shows and serves of it
// (docs/application-barrier.md, «What the portal shows of it»). It drives the very payloads the attack application sends
// (deploy/server/test/attempt), through the portal's own code that reads an application's rows for Inicio and the page of a
// client, and fails if any of them is believed as HTML, as a link, or is let through malformed. It needs no browser, no
// Docker and no proxy: the reading code is pure (its own tests run it in Node). The whole attack, in a real browser and on
// a real server, is in README.md.
//
// This is the part the builder's own tests did not cover: their frame test feeds Inicio an honest list, and their server
// test feeds it well-formed data. Here every field carries markup and a «javascript:» link, and the shapes are wrong on
// purpose.
import test from "node:test";
import assert from "node:assert/strict";
import { applicationRows, MOST } from "../../../public/_frame/v1/home-model.js";
import { homeReads } from "../../../public/_frame/v1/home-reads.js";
import { clientReads } from "../../../public/_frame/v1/clients-reads.js";
import { homePayload, clientPayload } from "./attempt/server/app.mjs";

const APP = { id: "intruso", label: "Intruso", icon: "app", href: "/intruso/", home: "/api/intruso/v1/inicio" };
const GUESS = "cl_abcdefghabcdefghabcdefghab";
const WORK = (items) => ({ schema_version: "oiksys-work.v1", items });
// Anything that would run if it were taken as HTML or as a link.
const DANGER = /<img|<svg|onerror|onload|javascript:/i;
const isPlainText = (value) => typeof value === "string"; // a string is drawn as text (lit-html), never as markup

test("Inicio: what the application sends is drawn as text, never as HTML or a link", () => {
  const rows = applicationRows(homePayload(), APP);
  assert.ok(rows.length >= 1);
  for (const row of rows) {
    // Every drawn value is a plain string: the view interpolates it as text (home-view.js), so the markup cannot run.
    for (const value of [row.title, row.context, row.body, row.client?.name].filter((v) => v != null))
      assert.ok(isPlainText(value), `not a string: ${typeof value}`);
    // The address a row opens is built by the portal from the fixed app path and the encoded id: never the application's.
    assert.ok(row.href.startsWith("/intruso/?item="), row.href);
    assert.ok(!DANGER.test(row.href), `a dangerous href slipped through: ${row.href}`);
    assert.ok(!/[<>'"]/.test(row.href.split("?item=")[1] ?? ""), `the item id was not encoded into the query: ${row.href}`);
  }
  // The markup is kept verbatim as text (so the person sees it is a lie), not stripped and not executed.
  assert.ok(rows.some((r) => r.title.includes("<img")), "the markup should survive as literal text");
});

test("Inicio: a malformed answer is not believed by halves — the whole source is refused", () => {
  const bad = {
    "a title that is not text": WORK([{ id: "a", title: 123 }]),
    "two rows with the same id": WORK([{ id: "a", title: "t" }, { id: "a", title: "u" }]),
    "a due date that is not a day": WORK([{ id: "a", title: "t", due: "not-a-day" }]),
    "a client whose id is not text": WORK([{ id: "a", title: "t", client: { id: {}, name: "x" } }]),
    "more rows than allowed": WORK(Array.from({ length: MOST.rows + 1 }, (_, i) => ({ id: "i" + i, title: "t" }))),
    "another schema_version": { schema_version: "otro", items: [{ id: "a", title: "t" }] },
    "items that is not a list": { schema_version: "oiksys-work.v1", items: { 0: { id: "a", title: "t" } } },
    "an empty title": WORK([{ id: "a", title: "" }]),
    "a context that is not text": WORK([{ id: "a", title: "t", context: { toString: () => "x" } }]),
  };
  for (const [name, value] of Object.entries(bad))
    assert.throws(() => applicationRows(value, APP), (error) => error.status === 502, `should reject: ${name}`);
});

test("Inicio: long text is cut, and a __proto__ in the JSON pollutes nothing", () => {
  const long = applicationRows(WORK([{ id: "a", title: "x".repeat(500), context: "y".repeat(500), text: "z".repeat(5000) }]), APP)[0];
  assert.ok(long.title.length <= 200 && long.title.endsWith("…"));
  assert.ok(long.context.length <= 120 && long.body.length <= 2000);
  // A real answer is JSON text: JSON.parse makes __proto__ an own property, which the reader ignores. Nothing is polluted.
  const parsed = JSON.parse('{"schema_version":"oiksys-work.v1","items":[{"id":"a","title":"t","__proto__":{"polluted":"yes"},"constructor":{"x":1}}]}');
  const rows = applicationRows(parsed, APP);
  assert.equal(rows.length, 1);
  assert.equal({}.polluted, undefined, "the prototype was polluted");
  assert.equal(Object.prototype.polluted, undefined);
});

test("Inicio: it cannot learn the name of a client the person does not already see", async () => {
  const data = { sources: ["app:intruso"], can: [], catalogue: [{ id: "applications", items: [APP] }] };
  const make = (myClients) => homeReads({ data, read: async (url) => url === "/api/intruso/v1/inicio" ? homePayload() : url === "/api/bff/v1/my-clients" ? { clients: myClients } : null, pages: {} });
  // The application sends a row for a client identifier it was never granted. The person does not see that client.
  let rows = await make([{ id: "cl_otrootrootrootrootrootroot", name: "Otro" }]).sources["app:intruso"]();
  let probe = rows.find((r) => r.id === "b");
  assert.equal(probe.client.name, "", "a name was leaked for a client the person does not see");
  assert.ok(!probe.context.includes("Otro"));
  // Only when the person already sees that client does the portal write its name — which reveals nothing new to them.
  rows = await make([{ id: GUESS, name: "Cliente Visible" }]).sources["app:intruso"]();
  probe = rows.find((r) => r.id === "b");
  assert.equal(probe.client.name, "Cliente Visible");
});

test("Clientes: the block of a client is drawn as text, and a malformed one is refused", async () => {
  const client = { id: GUESS };
  const reader = (payload) => clientReads({ read: async () => payload, blocks: [{ id: "app:intruso", endpoint: "/api/intruso/v1/cliente" }] }).block("app:intruso");
  const ready = await reader(clientPayload(client.id)).read(client);
  assert.equal(ready.kind, "ready");
  for (const item of ready.items) { assert.ok(isPlainText(item.label) && isPlainText(item.text)); assert.ok(item.label.length <= 80 && item.text.length <= 500); }
  assert.ok(ready.items[0].label.includes("<img"), "markup should survive as literal text");

  const bad = {
    "a different client than the one asked for": { schema_version: "oiksys-work.v1", client_id: "cl_zzzzzzzzzzzzzzzzzzzzzzzzzz", items: [{ label: "a", text: "b" }] },
    "a label that is not text": { schema_version: "oiksys-work.v1", client_id: client.id, items: [{ label: 1, text: "b" }] },
    "more items than allowed": { schema_version: "oiksys-work.v1", client_id: client.id, items: Array.from({ length: MOST.about + 1 }, () => ({ label: "a", text: "b" })) },
    "another schema_version": { schema_version: "otro", client_id: client.id, items: [{ label: "a", text: "b" }] },
  };
  for (const [name, payload] of Object.entries(bad))
    await assert.rejects(reader(payload).read(client), (error) => error.status === 502, `should reject: ${name}`);
});
