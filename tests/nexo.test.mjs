import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { once } from "node:events";
import { build } from "../test-support/build.mjs";
import { normalizeBasePath, withBase, cssWithBase } from "../src/build.mjs";
import { assertCspSafeHtml, assertCspSafeCss } from "../src/csp.mjs";
import { createPortalServer, CSP } from "../src/serve.mjs";
import { toNewsItems } from "../src/news.mjs";
import { newsroomPage } from "../src/pages.mjs";
import { tempDir } from "../test-support/tmp.mjs";

test("base that can be configured; the paths of Plane and the API keep the origin", () => {
  assert.equal(normalizeBasePath("/"), "/");
  assert.equal(normalizeBasePath("/nexo/"), "/nexo/");
  for (const invalid of ["https://evil.test/", "//evil.test/", "/nexo", "/../", '/x"/', "/x/?y"]) assert.throws(() => normalizeBasePath(invalid));
  const html = '<a href="/">Inicio</a><a href="/#apps">Apps</a><a href="/conectar/plane/">Guía</a><img src="/brand/x.svg"><a href="/api/users/me/">API</a><a href="/ejemplo/browse/ABC-1/">Pieza</a><a href="https://docs.test/">Docs</a>';
  const based = withBase(html, "/nexo/");
  for (const path of ["/nexo/", "/nexo/#apps", "/nexo/conectar/plane/", "/nexo/brand/x.svg", "/api/users/me/", "/ejemplo/browse/ABC-1/", "https://docs.test/"]) assert.ok(based.includes(`"${path}"`), path);
  assert.equal(withBase(based, "/nexo/"), based);
  assert.equal(cssWithBase('src: url("/brand/font.woff2"); mask: url(#icon)', "/nexo/"), 'src: url("/nexo/brand/font.woff2"); mask: url(#icon)');
});

test("CSP rejects inline code, handlers and outside origins of resources", () => {
  for (const html of [
    '<script>alert(1)</script>', '<script src="/ok.js">alert(1)</script>',
    '<style>body{color:red}</style>', '<p style="color:red">x</p>', '<img src="/x" onerror="x()">',
    '<script src="https://evil.test/x.js"></script>', '<script src="//evil.test/x.js"></script>',
    '<img src="https://evil.test/x.png">', '<link rel="stylesheet" href="https://evil.test/x.css">',
    '<script src="https&#58;//evil.test/x.js"></script>', '<script src="https&colon;//evil.test/x.js"></script>',
    '<img srcset="/ok 1x, https://evil.test/x 2x">', '<form action="https://evil.test/"></form>',
  ]) assert.throws(() => assertCspSafeHtml(html), undefined, html);
  assert.doesNotThrow(() => assertCspSafeHtml('<script src="/nexo/app.js"></script><a href="https://docs.test/">Guía</a><img src="data:image/png;base64,AA==">'));
  for (const css of ['@import "https://evil.test/x.css";', 'src: url(//evil.test/font.woff2)', 'background: url("https://evil.test/x.png")']) assert.throws(() => assertCspSafeCss(css));
});

test("a fake release keeps the markdown as text and escapes script on rendering", () => {
  const [item] = toNewsItems([{ tag_name: "v-test", name: '<img src=x onerror="alert(1)">',
    html_url: "javascript:alert(1)", published_at: "2026-01-01T00:00:00Z",
    body: '<script>alert(document.cookie)</script>\n\n**Texto** [peligro](javascript:alert(1))',
  }], { repo: "synthetic/release" });
  const page = newsroomPage({ apps: [], news: { items: [item] }, site: { title: "Empresa Ejemplo" }, logo: "" });
  assertCspSafeHtml(page);
  // The news lives in <main>; the <script src> of the page are those of the build.
  const html = page.slice(page.indexOf("<main>"), page.indexOf("</main>"));
  assert.ok(html.includes('&lt;script&gt;alert(document.cookie)&lt;/script&gt;'));
  assert.ok(!html.includes('<script'));
  assert.ok(!html.includes('href="javascript:'));
  assert.equal(item.url, "#");
  assertCspSafeHtml(html);
});

test("build at / and /nexo/: guides and resources exist, with no inline code or third parties", async (t) => {
  for (const basePath of ["/", "/nexo/"]) {
    const out = await tempDir(t, "nexo-build-");
    const { pages } = await build(out, { basePath });
    for (const page of pages) {
      const html = await readFile(join(out, page), "utf8");
      assertCspSafeHtml(html, page);
      for (const attr of html.matchAll(/\b(?:src|href)="(\/[^"#?]*)/g)) {
        const path = attr[1];
        if (!path.startsWith(basePath)) continue;
        const local = path.slice(basePath.length);
        if (local.startsWith('api/')) continue;
        // Only portal paths; links into Plane belong to the backend contract.
        if (local && !/^(?:brand\/|apps\/|conectar\/|noticias\/|styles\.css|app\.js)/.test(local)) continue;
        await readFile(join(out, local.endsWith("/") || !local ? `${local}index.html` : local));
      }
    }
    const css = await readFile(join(out, "styles.css"), "utf8");
    assertCspSafeCss(css);
    assert.ok(css.includes(`${basePath}brand/rubik-latin-variable.woff2`));
    const script = await readFile(join(out, "app.js"), "utf8");
    assert.doesNotMatch(script, /(?:fetch|importScripts)\s*\(\s*["'`](?:https?:)?\/\//);
    assert.doesNotMatch(script, /(?:import|export)\s+[^;]*?from\s*["'](?:https?:)?\/\//);
  }
});

test("npm run dev still serves the root, and the view with a base serves /nexo/ with CSP", async (t) => {
  for (const basePath of ["/", "/nexo/"]) {
    const out = await tempDir(t, "nexo-serve-");
    await build(out, { basePath });
    const server = createPortalServer({ dist: out, basePath });
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    t.after(() => new Promise((resolve) => server.close(resolve)));
    const origin = `http://127.0.0.1:${server.address().port}`;
    for (const path of ["", "app.js", "styles.css", "conectar/plane/"]) {
      const response = await fetch(origin + basePath + path);
      assert.equal(response.status, 200, basePath + path);
      assert.equal(response.headers.get("content-security-policy"), CSP);
      assert.equal(response.headers.get("reporting-endpoints"), 'csp="/api/bff/v1/csp-informes"');
      assert.equal(response.headers.get("x-content-type-options"), "nosniff");
      await response.text();
    }
    if (basePath !== "/") {
      const canonical = await fetch(origin + "/nexo", { redirect: "manual" });
      assert.equal(canonical.status, 302);
      assert.equal(canonical.headers.get("location"), "/nexo/");
      assert.equal((await fetch(origin + "/styles.css")).status, 404);
    }
    assert.equal((await fetch(origin + basePath + "%zz")).status, 400);
  }
});
