// mcp/test.sh uses the actual bundles from the connector image. Locally, run after pnpm build in mcp/web.
import assert from "node:assert/strict";
import { dirname } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { inspectTree } from "../../test-support/previous-look.mjs";

const connect = process.env.CONNECT_WEB ?? fileURLToPath(new URL("./dist", import.meta.url));
const widgets = process.env.WIDGET_HTML ? dirname(process.env.WIDGET_HTML) : fileURLToPath(new URL("./dist-widgets", import.meta.url));

test("the built consent page and chat widgets have no retired artwork, type or colours", async () => {
  const consent = await inspectTree(connect), chat = await inspectTree(widgets);
  assert.ok(consent.files.has("index.html"));
  for (const widget of ["anuncios", "piezas", "resultados"]) assert.ok(chat.files.has(`${widget}.html`), widget);
  assert.deepEqual([...consent.problems, ...chat.problems], []);
});
