// The line of Inicio for the first days of the new interface: one
// sentence and the link to the written guide, until the day the installation names and until the person closes it.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { INTERFACE_GUIDE } from "../src/frame-entry.mjs";
import { framePage, installation } from "../src/render-frame.mjs";
import { homePage } from "../src/render-layout.mjs";
import { close, closedBy, mountNewInterface, stillNew } from "../public/_frame/v1/new-interface.js";
import W from "../public/_frame/v1/es-work.js";
import T from "../public/_frame/v1/es.js";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");
const at = (text) => new Date(text); // a local time, as the browser's
// The line as the page serves it (hidden) with its button, a store, and what takes the focus.
function page({ until = "2026-11-23", stored = {}, broken = false } = {}) {
  const button = { on: {}, addEventListener(type, fn) { this.on[type] = fn; } };
  const line = { hidden: true, getAttribute: (name) => (name === "data-ok-until" ? until : null), querySelector: (selector) => (selector === "[data-ok-new-interface-close]" ? button : null) };
  const store = { data: { ...stored }, getItem(key) { if (broken) throw new Error("denied"); return this.data[key] ?? null; }, setItem(key, value) { if (broken) throw new Error("denied"); this.data[key] = value; } };
  const main = { focused: 0, focus() { this.focused += 1; } };
  return { line, button, store, main };
}
const ANA = { id: "7f3c" }, LUIS = { id: "a901" };

test("the line is shown until its day, and to whoever closes it it does not come back", () => {
  // Through the last day, in the browser's own time; the day after, never again.
  assert.equal(stillNew("2026-11-23", at("2026-11-16T09:00:00")), true);
  assert.equal(stillNew("2026-11-23", at("2026-11-23T23:59:59")), true);
  assert.equal(stillNew("2026-11-23", at("2026-11-24T00:00:00")), false);
  for (const none of [undefined, null, "", "23-11-2026", "2026-11-23T00:00", "pronto"]) assert.equal(stillNew(none, at("2026-11-16T09:00:00")), false, String(none));

  const first = page();
  assert.equal(mountNewInterface({ line: first.line, user: ANA, now: at("2026-11-16T09:00:00"), store: first.store, focus: first.main }), true);
  assert.equal(first.line.hidden, false);
  // Closing hides it, remembers it for this person and gives the focus to the page.
  first.button.on.click();
  assert.deepEqual([first.line.hidden, first.store.data, first.main.focused], [true, { "ok:new-interface:7f3c": "1" }, 1]);
  // The next visit: nothing for her; another person on the same browser still gets it.
  const again = page({ stored: first.store.data });
  assert.equal(mountNewInterface({ line: again.line, user: ANA, now: at("2026-11-17T09:00:00"), store: again.store }), false);
  assert.equal(again.line.hidden, true);
  const other = page({ stored: first.store.data });
  assert.equal(mountNewInterface({ line: other.line, user: LUIS, now: at("2026-11-17T09:00:00"), store: other.store }), true);
  assert.equal(other.line.hidden, false);

  // Past the day it is not shown, closed or not; and without a day, or without a person, there is nothing to show.
  for (const [options, user, now] of [[{}, ANA, "2026-11-24T08:00:00"], [{ until: null }, ANA, "2026-11-16T09:00:00"], [{ until: "" }, ANA, "2026-11-16T09:00:00"], [{}, {}, "2026-11-16T09:00:00"], [{}, null, "2026-11-16T09:00:00"]]) {
    const late = page(options);
    assert.equal(mountNewInterface({ line: late.line, user, now: at(now), store: late.store }), false);
    assert.equal(late.line.hidden, true);
  }
  assert.equal(mountNewInterface({ line: null, user: ANA, now: at("2026-11-16T09:00:00"), store: page().store }), false);

  // A browser that keeps nothing (private mode): it shows, and closing still hides it for the visit.
  const bare = page({ broken: true });
  assert.equal(mountNewInterface({ line: bare.line, user: ANA, now: at("2026-11-16T09:00:00"), store: bare.store, focus: bare.main }), true);
  bare.button.on.click();
  assert.deepEqual([bare.line.hidden, bare.main.focused], [true, 1]);
});

test("Inicio carries the line only where the installation says until which day, hidden and before the notice of the role", async () => {
  const example = JSON.parse(await read("deploy/example/site.json"));
  // The example says it, so that whoever tries this interface is told what the one before had: with a day, never for good.
  assert.match(installation(example).newInterfaceUntil, /^20\d\d-\d\d-\d\d$/);
  // An installation that names no day has no line.
  assert.ok(!framePage({ site: { ...example, installation: { ...example.installation, newInterfaceUntil: "" } }, lockup: "" }).includes("data-ok-new-interface"));
  // One that changes to it says until which day.
  const site = { ...example, installation: { ...example.installation, newInterfaceUntil: "2026-11-21" } };
  assert.equal(installation(site).newInterfaceUntil, "2026-11-21");
  const html = framePage({ site, lockup: "" });
  const line = `<p class="ok-alert ok-new" data-ok-new-interface data-ok-until="2026-11-21" hidden><span>{marca} estrena interfaz. El menú ya no se agrupa por áreas y en Inicio ya no se eligen los bloques. Lo elegido se guarda, pero no se ve. <a class="ok-link" href="${INTERFACE_GUIDE}">Mira qué cambia y dónde está ahora cada cosa</a>.</span><button class="ok-btn is-sm" type="button" data-ok-new-interface-close>Entendido</button></p>`;
  assert.ok(html.includes(`</header>\n${line}\n<div data-ok-role-notice hidden></div>`));
  assert.equal(html.split("data-ok-new-interface ").length, 2);
  assert.deepEqual(Object.values(T.inicio.newInterface), ["{marca} estrena interfaz. El menú ya no se agrupa por áreas y en Inicio ya no se eligen los bloques. Lo elegido se guarda, pero no se ve.", "Mira qué cambia y dónde está ahora cada cosa", "Entendido"]);
  // No day, or something that is no day: no line at all, and the rest of the page is the same.
  for (const until of [undefined, "", "2026-02-30", "2026-13-01", "mañana", 20261123]) {
    const given = { ...site, installation: { ...site.installation, newInterfaceUntil: until } };
    if (until === undefined) delete given.installation.newInterfaceUntil;
    assert.equal(installation(given).newInterfaceUntil, "", String(until));
    assert.equal(framePage({ site: given, lockup: "" }), html.replace(line + "\n", ""), String(until));
  }
  // Inicio asks for the script only where the line is, it is the frame's own file, and paper does not carry it.
  const [frame, css] = await Promise.all([read("public/_frame/v1/frame.js"), read("public/_frame/v1/frame.css")]);
  assert.match(frame, /const fresh = \$\("\[data-ok-new-interface\]"\);\n  if \(fresh\) import\("\.\/new-interface\.js"\)\.then\(\(module\) => module\.mountNewInterface\(\{ line: fresh, user: session\.user, focus: \$\("#ok-main"\) \}\)/);
  assert.doesNotMatch(await read("public/_frame/v1/new-interface.js"), /^import /m);
  const print = css.slice(css.indexOf("@media print {"));
  assert.match(print.slice(0, print.indexOf("{ display: none; }")), /, \.ok \.ok-new $/);
  assert.match(css, /^\.ok \.ok-new \{ align-items: center; margin: 0 0 var\(--ok-sp-5\); \}$/m);
});

test("the Inicio that is built has the line, with its day and its guide, and only where there is one", async () => {
  const example = JSON.parse(await read("deploy/example/site.json")), site = (newInterfaceUntil) => ({ ...example, installation: { ...example.installation, newInterfaceUntil } }), page = (until, more) => homePage({ site: site(until), lockup: "", ...more });
  assert.ok(page("2026-11-21").includes(`<div class="ok-app-root" data-ok-home data-ok-new-interface="2026-11-21" data-ok-new-guide="${INTERFACE_GUIDE}"></div>`));
  for (const html of [page(""), page("2026-02-30"), page("2026-11-21", { guide: null })]) assert.ok(html.includes('<div class="ok-app-root" data-ok-home></div>'));
  assert.match(await read("src/build.mjs"), /"next\/index\.html": homePage\(\{ \.\.\.common, \.\.\.\(complete \? \{\} : \{ guide: null \}\) \}\)/);
  assert.deepEqual(W.home.notes.new_interface, Object.values(T.inicio.newInterface), "the same words");
  const store = { data: {}, getItem(key) { return this.data[key] ?? null; }, setItem(key, value) { this.data[key] = value; } }, none = { getItem() { throw new Error("denied"); }, setItem() { throw new Error("denied"); } };
  assert.equal(closedBy(ANA, store), false);
  close(ANA, store);
  close(ANA, none);
  assert.deepEqual([closedBy(ANA, store), closedBy(LUIS, store), closedBy(ANA, none)], [true, false, false]);
});
