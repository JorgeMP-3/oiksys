// The frame as the default one (oiksys-frame.v1, «When the frame is the default»): once the usual addresses lead
// to the new frame the session says `frame_default: true`, and nothing in the frame points at «el de siempre».
import assert from "node:assert/strict";
import { cp } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { join } from "node:path";
import test from "node:test";
import { build } from "../test-support/build.mjs";
import { frameChrome, profilePage } from "../src/render-frame.mjs";
import { tempDir } from "../test-support/tmp.mjs";
import { fakePage, settled } from "../test-support/frame-page.mjs";
import ES from "../public/_frame/v1/es.js";

test("what speaks of the usual one comes out hidden in the markup: no flash in the default state", () => {
  const site = { installation: { name: "Empresa Ejemplo", theme: "company" } }, lockup = "<svg></svg>";
  const { top } = frameChrome({ site, lockup, back: "/noticias/" });
  assert.match(top, /<p class="ok-meta ok-top-grow" data-ok-old hidden>[^<]*<a class="ok-link" data-ok-back href="\/noticias\/">Volver al de siempre<\/a><\/p>/);
  // The person is in the bar too (#850): a link to Mi perfil that says so to a screen reader, at the end of its row, on
  // the frame's pages and on a module's (frame.json has the same bar). Only the preview line, a row of its own, follows.
  for (const bar of [top, frameChrome({ site, lockup }).top]) {
    assert.match(bar, /<a class="ok-top-me" href="\/next\/perfil\/" title="Mi perfil" data-ok-top-me><span class="ok-avatar" aria-hidden="true" data-ok-top-initials><\/span><span class="ok-sr">Mi perfil<\/span><\/a>\n(?:<p class="ok-meta ok-top-grow" data-ok-old hidden>.*<\/p>)?\n<\/div>$/);
    assert.equal(bar.split("data-ok-top-me").length, 2);
  }
  // A module's page has no page «de siempre»: its bar never had the line.
  assert.doesNotMatch(frameChrome({ site, lockup }).top, /data-ok-old|data-ok-back/);
  const profile = profilePage({ site, lockup });
  assert.match(profile, /<section class="ok-section" aria-labelledby="ok-s-prefs" data-ok-old hidden>\s*<h2[^>]*>Preferencias<\/h2>\s*<p class="ok-meta">[^<]*de siempre\.<\/p>\s*<p><a class="ok-btn" href="\/#perfil">/);
  // Nothing else of the page leads to a v1 address of the shell, and every «de siempre» left is inside what is hidden.
  const shown = profile.replace(/<section[^>]*data-ok-old hidden>[\s\S]*?<\/section>/, "").replace(/<p[^>]*data-ok-old hidden>[\s\S]*?<\/p>/, "");
  assert.doesNotMatch(shown, /de siempre|href="\/#|data-ok-back/);
});

test("with frame_default in the session nothing that leads to the usual one is shown; without that signal, as until now", async (t) => {
  const dist = await tempDir(t, "frame-default-dist-");
  await build(dist);
  t.after(() => { for (const name of ["document", "matchMedia", "addEventListener", "localStorage", "location", "fetch"]) delete globalThis[name]; });
  async function started(session, options) {
    const copy = await tempDir(t, "frame-default-");
    await cp(join(dist, "_frame/v1"), join(copy, "v1"), { recursive: true, filter: (source) => !/\.(woff2?|css|svg|json)$/.test(source) });
    const page = fakePage(options);
    const shell = await import(pathToFileURL(join(copy, "v1/shell.js")).href);
    assert.ok(await shell.startFrame({ session: { user: { id: "1", role: "paid", display_name: "Ana Paid", is_guest: false }, capabilities: {}, ...session } }));
    await settled();
    return page;
  }
  // The person's initials go to the rail and to the bar; in Mi perfil both links are the current page.
  const person = (page) => ["[data-ok-initials]", "[data-ok-top-initials]", "[data-ok-me]", "[data-ok-top-me]"].map((selector) => { const node = page.parts.get(selector); return node ? node.textContent || node.getAttribute("aria-current") : undefined; });
  assert.deepEqual(person(await started({})), ["AP", "AP", undefined, undefined]);
  {
    const copy = await tempDir(t, "frame-default-");
    await cp(join(dist, "_frame/v1"), join(copy, "v1"), { recursive: true, filter: (source) => !/\.(woff2?|css|svg|json)$/.test(source) });
    const page = fakePage();
    document.body.dataset.okCurrent = "perfil";
    const shell = await import(pathToFileURL(join(copy, "v1/shell.js")).href);
    assert.ok(await shell.startFrame({ session: { user: { id: "1", role: "paid", display_name: "ana maría paid", is_guest: false }, capabilities: {} } }));
    await settled();
    assert.deepEqual(person(page), ["AM", "AM", "page", "page"]);
  }
  const hidden = (page) => page.old.map((node) => node.hidden);
  // Only `true` is the signal: absent, false or anything else leaves the preview as it is today.
  for (const session of [{}, { frame_default: false }, { frame_default: "true" }, { frame_default: 1 }, { capabilities: { frame_default: true } }]) {
    assert.deepEqual(hidden(await started(session)), [false, false], JSON.stringify(session));
  }
  assert.deepEqual(hidden(await started({ frame_default: true })), [true, true]);
  // What a page says only where something is on (the written guide's rows about the search box and Mi vista) is
  // shown by the same signal the frame itself uses, and only by `true`.
  const rows = async (session) => { const { when } = await started(session); return [when.search[0].hidden, when.views[0].hidden]; };
  assert.deepEqual(await rows({}), [true, true]);
  assert.deepEqual(await rows({ search: true }), [false, true]);
  assert.deepEqual(await rows({ views: true }), [true, false]);
  assert.deepEqual(await rows({ search: true, views: true, frame_default: true }), [false, false]);
  assert.deepEqual(await rows({ search: "true", views: 1 }), [true, true]);
  // The menu that cannot be read: the retry always, and the way to today's Inicio only while that page is there.
  const menuDown = async (session) => {
    const [state] = (await started(session, { rolesDown: true })).parts.get("[data-ok-menu]").children;
    return state.children.map((child) => [child.tagName, child.textContent, child.getAttribute("href")]);
  };
  const said = ["P", ES.frame.menuDown, null], retry = ["BUTTON", ES.frame.retry, null];
  assert.deepEqual(await menuDown({}), [said, retry, ["A", "Ir al Inicio de siempre", "/"]]);
  assert.deepEqual(await menuDown({ frame_default: true }), [said, retry]);
});
