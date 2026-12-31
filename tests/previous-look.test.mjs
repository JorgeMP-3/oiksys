import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { once } from "node:events";
import { existsSync } from "node:fs";
import { glob, readFile } from "node:fs/promises";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { companyRules, inspectTree, previousLook, retired } from "../test-support/previous-look.mjs";
import { tempDir } from "../test-support/tmp.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));

test("the retired look is recognised independently of the file name, case and opacity", () => {
  const company = ':root[data-ok-theme="company"] { --ok-action: #fbbe0a; }';
  const check = text => previousLook("screen.css", Buffer.from(text), companyRules("/* theme */ " + company));
  for (const colour of ["#fbbe0a", "#FCBE09", "#FDD86B", "#FAD569", "#f0b100", "#d19200", "#f2b200", "#fa0", "#fbbe0a33",
    "rgb(251 190 10 / 0.18)", "rgba(251,190,10,.5)", "hsl(45deg 95% 50%)", "orange", "#a04000", "#ffb070",
    "#f7f4ed", "#382519", "#98431f", "#fff0e5"])
    assert.ok(check(`.button { background: ${colour}; }`).length, colour);
  for (const text of ['<path d="M213.2 0 227.3 -0.1"/>', "M789.5,0,842,-.5", "font: 16px RUBIK", "data:image/webp;base64,AAAA",
    "--other--ok-warn:#ffb070;", company.replace("company", "oiksys"), company.replace("action", "bg"), ":root, " + company])
    assert.ok(check(text).length, text);
  for (const text of [company, "--ok-warn: #a04000;", "--ok-warn:#ffb070;", "--ok-warn-soft:#fff0e5;",
    "/nexo/me", "nexo-avisos.v1", "--nexo: #0047ff;"])
    assert.deepEqual(check(text), [], text);
  // A picture written in the code needs review. One that the code receives when it runs is not there to be looked at.
  for (const text of ['"data:image/png;base64,iVBORw0K"', '"data:image/png;base64," + "iVBORw0K"', "`data:image/png;base64,iVBORw0K${rest}`", "`url(data:font/woff2;base64,d09GMg${rest})`", '"data:image/svg+xml;base64," + one.svg'])
    assert.deepEqual(previousLook("view.js", Buffer.from(text)), ["unreviewed inline media"], text);
  for (const text of ['"data:image/png;base64," + one.png', "`data:image/png;base64,${bytes}`", '`src:url(data:font/woff2;base64,${face}) format("woff2")`'])
    assert.deepEqual(previousLook("view.js", Buffer.from(text)), [], text);
  for (const file of ["brand/new.png", "video/cover.webp", "brand/new.woff2"])
    assert.ok(previousLook(file, Buffer.from("changed")).length, file);
  assert.deepEqual(previousLook("doc.md", Buffer.from("Example (#982), also #850.")), []);
  assert.deepEqual(previousLook("screen.html", Buffer.from('<a href="/nexo/me">nexo-avisos.v1</a>')), []);
  assert.deepEqual(previousLook("screen.html", Buffer.from("<title>Entrar en Nexo</title>")), ["visible Nexo"]);
  const email = 'message.add_alternative("""<html><strong>Nexo</strong></html>""", subtype="html")';
  assert.deepEqual(previousLook("invitations.py", Buffer.from(email)), ["visible Nexo"]);
  const nav = JSON.stringify({ rail: '<aside aria-label="Navegación de Nexo"></aside>' });
  assert.deepEqual(previousLook("nav.json", Buffer.from(nav)), ["visible Nexo"]);
});

// Expand each pattern separately. A hit in another directory must never hide a renamed source tree.
async function requiredFiles(pattern) {
  const files = [];
  const exclude = ["**/node_modules/**", "**/dist/**", "**/dist-widgets/**", "**/__pycache__/**"];
  for await (const file of glob(pattern, { cwd: root, exclude, withFileTypes: true })) {
    if (file.isFile()) files.push(join(file.parentPath, file.name).slice(root.length));
  }
  assert.ok(files.length, `No files matched ${pattern}`);
  return files;
}

async function checkSources(patterns) {
  const files = new Set(), problems = [];
  for (const pattern of patterns) for (const name of await requiredFiles(pattern)) files.add(name);
  for (const name of files) {
    const found = previousLook(name, await readFile(join(root, name)));
    if (found.length) problems.push(`${name}: ${found.join(", ")}`);
  }
  assert.deepEqual(problems, []);
}

test("the product documentation, kit, modules and assets hidden by the example installation", async () => {
  const web = "css,svg,html,png,webp,avif,ico,gif,jpg,jpeg,mp4,webm,woff,woff2,otf,ttf,tsx,jsx,js,ts";
  await checkSources([
    "docs/**/*", "public/**/*", "test-support/recording/*",
    // Both demos must still be found by the portal build below. The workshop has no alternate theme.
    "deploy/example/site.json", "deploy/workshop/site.json", "deploy/workshop/**/*", "deploy/workshop/cut/**/*",
    // The connector also sends short HTML responses directly from Python after consent.
    "mcp/plane_mcp/**/*.py", "src/**/*.{css,mjs}",
    // Include .mjs in the UI directories only. The kit and connector tests contain retired colour samples.
    `devkit/**/*.{${web}}`, `mcp/web/**/*.{${web}}`,
    "devkit/simulator/**/*.mjs", "devkit/simulator/shell/*.css", "devkit/ui/**/*.mjs",
    ...["example", "example/src", "modulos", "mcp/web/src"].map(dir => `${dir}/**/*.{${web},mjs}`),
  ]);
});

// Once the installer ships, require both the sign-in theme and the HTML invitation in addition to its other assets.
if (existsSync(join(root, "deploy/server"))) {
  test("the installer sign-in page and invitation email", async () => {
    const pages = ["deploy/server/iam/theme.css", "deploy/server/iam/invitations.py"];
    await checkSources([...pages, "deploy/server/iam/**/*"]);
    for (const page of pages) {
      const source = await readFile(join(root, page), "utf8");
      assert.match(source, /#0047ff\b/i, `${page} lost the OikSys blue`);
      for (const family of ["Archivo", "JetBrains Mono"])
        assert.ok(source.includes(family), `${page} lost ${family}`);
    }
  });
}

// Installation settings are read when the modules load. Each build gets a fresh process, just as each
// example does at startup. The workshop serves only the OikSys build.
for (const site of await requiredFiles("deploy/*/site.json")) {
  const installation = join(root, site, "..");
  test(`${site}: the portal build and every address served from it`, async t => {
    const dist = await tempDir(t, "previous-look-");
    const { stdout } = await promisify(execFile)(process.execPath, ["--input-type=module", "-e", `
      import * as portal from "./src/build.mjs";
      const results = process.argv[2] === "deploy/workshop/site.json" || !portal.buildAll
        ? [await portal.build(process.argv[1], { marca: "OikSys" })]
        : await portal.buildAll(process.argv[1]);
      console.log(JSON.stringify(results.map(result => result.outDir)));
    `, dist, site], { cwd: root, env: { ...process.env, OIKSYS_INSTALLATION_DIR: installation } });
    const outputs = JSON.parse(stdout);
    assert.ok(outputs.length);
    // An example with a theme.css has its own palette. The workshop has none.
    const theme = join(installation, "theme.css");
    const withoutCompany = existsSync(theme) ? companyRules(await readFile(theme, "utf8")) : undefined;
    for (const outDir of outputs) await checkOutput(t, outDir, outDir.slice(dist.length + 1) || "workshop", withoutCompany);
  });
}

async function checkOutput(t, outDir, output, withoutCompany) {
  const { files, problems } = await inspectTree(outDir, withoutCompany);
  await t.test(`${output} pages, navigation data, styles and media`, () => {
    assert.ok(files.has("next/index.html") || files.has("index.html"));
    assert.ok(files.has("_shell/v1/shell.css") && files.has("_frame/v1/frame.json"));
    assert.deepEqual(problems, []);
  });
  await t.test(`${output} HTTP responses match the inspected bytes, retired addresses are gone`, async t => {
    const { createPortalServer } = await import("../src/serve.mjs");
    const server = createPortalServer({ dist: outDir });
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    t.after(() => new Promise(resolve => server.close(resolve)));
    const base = `http://127.0.0.1:${server.address().port}`;
    const wrong = [];
    // Include unlinked files. Also ask the old addresses when they no longer exist on disk.
    const paths = new Set([...files.keys(), "_shell/v1/nav.json", ...retired.map(url => url.slice(1))]);
    async function check(file) {
      const path = "/" + file.replace(/(^|\/)index\.html$/, "$1");
      const response = await fetch(base + path, { redirect: "manual" });
      const body = await response.bytes();
      if (retired.includes(path) || !files.has(file)) {
        if (response.status !== 404) wrong.push(`${path} returned ${response.status}, expected 404`);
      } else if (response.status !== 200 || !files.get(file).equals(body)) {
        wrong.push(`${path} returned ${response.status}, expected the built file`);
      }
    }
    const entries = Array.from(paths);
    for (let i = 0; i < entries.length; i += 6) await Promise.all(entries.slice(i, i + 6).map(check));
    assert.deepEqual(wrong, []);
  });
}
