// The installable app with the frame (oiksys-frame.v1, «Installing»): the v1 pages link the web manifest, so
// the browser offers «Instalar aplicación». Once the usual addresses lead to the frame, its pages are the only ones
// a person sees: each must link the same manifest, or the app could no longer be installed.
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import test from "node:test";
import { bff, ANA } from "../test-support/herramientas.mjs";

const LINK = '<link rel="manifest" href="/manifest.webmanifest">';

test("every document of the frame links the manifest of the application, once, and the BFF serves it", async (t) => {
  const on = await bff(t, { construir: true, newFrame: true });
  const root = join(on.dist, "next"), documents = [];
  for (const entry of await readdir(root, { withFileTypes: true, recursive: true }))
    if (entry.isFile() && entry.name === "index.html") documents.push(join(entry.parentPath, entry.name));
  assert.ok(documents.length >= 25, `documents of the frame: ${documents.length}`);
  for (const file of documents) {
    const html = await readFile(file, "utf8"), head = html.slice(0, html.indexOf("</head>"));
    assert.equal(head.split(LINK).length - 1, 1, file.slice(on.dist.length));
  }
  // The same file the v1 pages link: it opens with and without a session, as the entry page needs it.
  for (const cookie of [undefined, await on.sesion(ANA)]) {
    const served = await on.pedir("/manifest.webmanifest", cookie);
    assert.equal(served.status, 200);
    assert.match(served.headers.get("content-type"), /^application\/manifest\+json/);
    const manifest = await served.json();
    assert.equal(manifest.display, "standalone");
    assert.equal(manifest.scope, "./");
  }
});
