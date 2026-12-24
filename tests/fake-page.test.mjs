// The fake page prints small. A failed assertion on an element used to print the whole page at full depth, and Node
// spent gigabytes on the message (17-11-2026). assert ignores custom printing, so what links an element to the page
// is not enumerable; the label is for logs.
import assert from "node:assert/strict";
import { test } from "node:test";
import { inspect } from "node:util";
import { fakePage } from "../test-support/fake-page.mjs";

test("fake page: an element and the page print as a short label, whatever hangs from them", (t) => {
  const page = fakePage(t, { path: "/agentes/", respond: () => ({}) });
  const list = page.create("ul", { id: "people", class: "ag-list  wide" });
  for (let row = 0; row < 200; row++) {
    const item = page.create("li", {}, "Persona " + row);
    item.addEventListener("click", () => list);
    list.append(item);
  }
  page.body.append(list);
  assert.equal(inspect(list, { depth: 1000 }), "<ul#people.ag-list.wide>Persona 0Persona 1Persona 2Persona 3Pers…");
  assert.equal(inspect(page.create("p", {}, "Hola"), { depth: 1000 }), "<p>Hola");
  assert.equal(inspect(page, { depth: 1000 }), "[fake page /agentes/]");
  assert.ok(inspect({ node: list.children[199], page }, { depth: 1000 }).length < 120);
});

test("fake page: the message of a failed comparison of two elements does not print the page", (t) => {
  const page = fakePage(t, { path: "/", respond: () => ({}) });
  const lists = ["one", "other"].map((id) => {
    const list = page.create("ul", { id });
    for (let row = 0; row < 200; row++) {
      const item = page.create("li", {}, "Persona " + row);
      item.addEventListener("click", () => page);
      list.append(item);
    }
    return list;
  });
  page.body.append(...lists);
  for (let request = 0; request < 50; request++) fetch("/api/people?page=" + request);
  // assert prints with custom printing off, at full depth: only what is enumerable counts.
  for (const compare of [assert.equal, assert.deepEqual]) {
    let message = "";
    try { compare(lists[0], lists[1]); } catch (error) { message = error.message; }
    assert.ok(message.includes("'id' => 'one'") && message.includes("'id' => 'other'"), message.slice(0, 200));
    assert.ok(!message.includes("Persona") && !message.includes("/api/people"), "the message reaches the children or the requests");
    assert.ok(message.length < 1500, "the message has " + message.length + " characters");
  }
  assert.deepEqual(Object.keys(lists[0]).sort(), ["attrs", "customValidity", "dataset", "files", "style", "tag", "value"]);
});

test("fake page: parentNode is the parent element, as in a browser", (t) => {
  const page = fakePage(t, { path: "/", respond: () => ({}) });
  const child = page.create("span");
  const parent = page.create("p", {}, child);
  assert.ok(child.parentNode === parent && parent.parentNode === null);
  child.remove();
  assert.ok(child.parentNode === null);
});
