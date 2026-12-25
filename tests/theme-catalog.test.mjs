import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { build } from "../test-support/build.mjs";
import { assertCspSafeCss } from "../src/csp.mjs";
import { recommendations, INTERESTS } from "../public/profile-model.js";
import { tempDir } from "../test-support/tmp.mjs";

const apps = JSON.parse(await readFile(new URL("../content/apps.json", import.meta.url)));
const matrix = JSON.parse(await readFile(new URL("../content/roles.json", import.meta.url)));
test("catalogue: recommendations in force, closed roles and interests, and missing destinations noted", () => {
  const entries = apps.flatMap(app => app.recommendations ?? []);
  assert.deepEqual(entries.map(item => item.id).sort(), ["nexo", "reception-mail", "reception-whatsapp", "crm-report", "mcp-claude", "mcp-chatgpt"].sort());
  for (const item of entries) {
    assert.ok(item.audience.roles.length && item.audience.interests.length);
    assert.ok(item.audience.roles.every(role => matrix.roles.some(r => r.id === role)));
    assert.ok(item.audience.interests.every(interest => Object.hasOwn(INTERESTS, interest)));
    for (const field of ["activation_url", "help_url"]) {
      assert.ok(Object.hasOwn(item, field));
      if (item[field] === null) assert.ok(item.availability_note?.length, item.id);
      else assert.match(item[field], /^(?:\/|https:\/\/|\{)/);
    }
  }
  const items = recommendations({ proposed_role: "management", interests: Object.keys(INTERESTS) }, apps, [], { limit: 100 });
  assert.ok(items.some(item => item.id === "app:crm-report" && item.href === null && item.help === null && item.availability_note));
  assert.ok(items.some(item => item.id === "app:mcp-claude" && item.href.endsWith("#claude")));
  assert.ok(items.some(item => item.id === "app:mcp-chatgpt" && item.href.endsWith("#chatgpt")));
  assert.ok(!recommendations({ proposed_role: "studio", dismissed: ["app:mcp"] }, apps, [], { limit: 100 }).some(item => item.app === "mcp"));
});

test("build: its own Rubik and CSS at the root and at /nexo/, with no CDN; null stays null", async t => {
  for (const basePath of ["/", "/nexo/"]) {
    const directory = await tempDir(t, "n5-theme-");    await build(directory, { basePath });
    const css = await readFile(join(directory, "nexo-theme.css"), "utf8");
    assertCspSafeCss(css);
    assert.match(css, /--shell-font: "Rubik"/);
    // The shell uses the portal's local Rubik (styles.css), the same as the other pages.
    assert.ok((await readFile(join(directory, "styles.css"), "utf8")).includes(`url("${basePath}brand/rubik-latin-variable.woff2")`));
    const font = await readFile(join(directory, "brand/rubik-latin-variable.woff2"));
    assert.equal(font.subarray(0, 4).toString(), "wOF2");
    const shell = await readFile(join(directory, "shell/index.html"), "utf8");
    assert.ok(shell.includes(`href="${basePath}brand/rubik-latin-variable.woff2"`));
    assert.match(shell, new RegExp(`href="${basePath}nexo-theme\\.css\\?v=[a-f0-9]{16}"`));
    assert.ok(shell.indexOf("nexo-theme.css") > shell.indexOf("styles.css"));
    const client = await readFile(join(directory, "tu-proyecto/index.html"), "utf8");
    assert.match(client, /<h1>Tu proyecto<\/h1>/);
    assert.match(client, new RegExp(`src="${basePath}client\\.js\\?v=[a-f0-9]{16}"`));
    assert.ok(client.includes("Encuentra tu proyecto"));
    assert.doesNotMatch(client, /Departamentos|Aplicaciones|Noticias|Resultados|profile\.js|shell\.js|nexo-ui\.js|Lee los resultados de una campaña|Conecta Claude/);
    const catalog = JSON.parse(await readFile(join(directory, "profile-catalog.json"), "utf8"));
    const entries = catalog.apps.flatMap(app => app.recommendations ?? []);
    assert.equal(entries.find(item => item.id === "crm-report").activation_url, null);
    assert.equal(entries.find(item => item.id === "reception-whatsapp").help_url, null);
    assert.ok(entries.every(item => !String(item.activation_url).includes("{")));
    // The two destinations of connection exist in the HTML; they are not invented installation links.
    const guide = await readFile(join(directory, "conectar/plane/index.html"), "utf8");
    for (const anchor of ["claude", "chatgpt"]) assert.ok(guide.includes(`id="${anchor}"`));
  }
});
