// The pages that the build writes, and what they may show: content of the repository (content/), real releases and the
// recordings of the installation, never something invented.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { readFile, readdir, stat } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { build, installationWithRecordings } from "../test-support/build.mjs";
import { videosManifest } from "../src/guides.mjs";
import { assertCspSafeCss, assertCspSafeHtml } from "../src/csp.mjs";
import { GROUPS } from "../src/render.mjs";
import { IDENTITY_MODULES } from "../src/identity/jwt.mjs";
import { tempDir } from "../test-support/tmp.mjs";
import PAGES from "../public/_frame/v1/pages.js";

const read = (dir, path) => readFile(join(dir, path), "utf8");
const content = async (file) => JSON.parse(await readFile(new URL(`../content/${file}`, import.meta.url), "utf8"));
const apps = await content("apps.json"), guides = await content("guides.json");

test("the build writes one interface: the pages of pages.js, those with no address of their own and the ones that stand in for a module", async (t) => {
  const out = await tempDir(t, "pages-"), { pages } = await build(out);
  // Noticias and Incidencias are addresses that lead to Ayuda (src/frame-entry.mjs).
  const own = Object.values(PAGES).filter((address) => ![PAGES.noticias, PAGES.incidencias].includes(address)).map((address) => address.slice(1) + "index.html");
  const outside = ["403.html", "404.html", "_frame/v1/module.html", "_frame/v1/tool.html", "equipo/index.html", "next/entrada/index.html", "next/invitado/index.html", "next/guias/interfaz/index.html", "next/guias/primer-dia/index.html"];
  const standIn = pages.filter((page) => /^_shell\/|^next\/invitado\/sin-acceso\//.test(page));
  assert.deepEqual(pages.filter((page) => !standIn.includes(page)).sort(), [...own, ...outside].sort());
  for (const id of Object.keys(IDENTITY_MODULES)) assert.ok(standIn.includes(`_shell/sin-acceso/${id}/index.html`), id);
  for (const page of pages) {
    const html = await read(out, page);
    assertCspSafeHtml(html, page);
    // Everything a page asks the portal for is in the build: styles, scripts, icons, the manifest.
    for (const [, path] of html.matchAll(/<(?:link|script|img|source|use)\b[^>]*?(?:href|src)="(\/[^"?#]+)/g))
      if (!/^\/(?:api|auth)\//.test(path)) assert.ok(existsSync(join(out, path)), `${page}: ${path}`);
  }
  for (const file of (await readdir(out, { recursive: true })).filter((name) => /\.(?:css|js)$/.test(name))) {
    const text = await read(out, file);
    if (file.endsWith(".css")) assertCspSafeCss(text, file);
    else assert.doesNotMatch(text, /(?:fetch|importScripts)\s*\(\s*["'`](?:https?:)?\/\/|(?:import|export)\s+[^;]*?from\s*["'](?:https?:)?\/\//, file);
  }
});

test("Guías: the videos are there without their editing copies; the ones to record keep their script", async (t) => {
  const out = await tempDir(t, "pages-guides-"); await build(out);
  const manifest = JSON.parse(await read(out, "guias/videos.json"));
  const originals = await readdir(join(await installationWithRecordings(await tempDir(t, "pages-recordings-")), "guias/video"));
  assert.ok(originals.some((file) => file.endsWith("-sin-musica.mp4")), "an installation keeps its editing copies beside the videos");
  assert.deepEqual((await readdir(out, { recursive: true })).filter((file) => file.includes("sin-musica")), []);
  for (const guide of guides.guides) {
    if (guide.video) {
      for (const file of [manifest[guide.id].src, manifest[guide.id].poster, manifest[guide.id].track]) assert.ok((await stat(join(out, file))).size > 0, file);
      assert.match(await read(out, manifest[guide.id].track), /^WEBVTT/);
      assert.ok(guide.chapters.every((c, i, all) => c.at >= 0 && c.at < guide.duration && (!i || c.at > all[i - 1].at)), `${guide.id}: its chapters in order`);
    } else {
      assert.ok(guide.script?.length >= 3 && guide.length, `${guide.id}: its script and how long it will be`);
      assert.ok(!manifest[guide.id]);
    }
  }
});

test("Ayuda: an installation with no recordings names no video, and keeps the steps of each guide", async (t) => {
  const out = await tempDir(t, "pages-guides-none-"); await build(out, { installationPublic: fileURLToPath(new URL("../deploy/example/public", import.meta.url)) });
  const html = await read(out, "next/guias/index.html");
  assert.deepEqual(JSON.parse(await read(out, "guias/videos.json")), {});
  for (const guide of guides.guides) assert.equal(html.includes(`&quot;id&quot;:&quot;${guide.id}&quot;`), Boolean(guide.script?.length || guide.guide), guide.id);
  assert.doesNotMatch(html, /\/guias\/video\//);
});

test("Guías: captions_burned is optional and keeps the tracks of the older videos", () => {
  const legacy = videosManifest(guides);
  for (const id of ["nexo", "incidencias"]) {
    assert.ok(legacy[id].track.endsWith(`${id}.vtt`));
    assert.ok(!Object.hasOwn(legacy[id], "captions_burned"));
  }
  const nexo = guides.guides.find((guide) => guide.id === "nexo");
  assert.deepEqual(videosManifest({ guides: [{ ...nexo, captions_burned: true }] }).nexo, { ...legacy.nexo, captions_burned: true });
  for (const value of [false, undefined, "true"])
    assert.deepEqual(videosManifest({ guides: [{ ...nexo, captions_burned: value }] }).nexo, legacy.nexo);
});

test("the catalogue has no retired tool, and every application has its group", async () => {
  for (const id of ["analysis", "grapheus"]) {
    assert.ok(!apps.some((app) => app.id === id), id);
    assert.ok(!guides.guides.some((guide) => guide.tool === id), id);
    assert.doesNotMatch(JSON.stringify([apps, guides, await content("nexo-map.json")]), new RegExp(id, "i"));
  }
  for (const id of ["anuncios", "crm", "tableros", "administracion", "mcp", "correo"]) assert.ok(apps.some((app) => app.id === id), id);
  // Incidencias has a card in Aplicaciones, but it does not enter the closed catalogue of the profile.
  assert.ok(!apps.some((app) => app.id === "issues"));
  const groups = new Set(GROUPS.map((group) => group.id));
  for (const app of apps) assert.ok(groups.has(app.group), app.id);
});
