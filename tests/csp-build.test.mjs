// What the build refuses to publish (src/csp.mjs) and the headers of the server of the built files (src/serve.mjs).
import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { build } from "../test-support/build.mjs";
import { assertCspSafeHtml, assertCspSafeCss } from "../src/csp.mjs";
import { createPortalServer, CSP } from "../src/serve.mjs";
import { tempDir } from "../test-support/tmp.mjs";

test("inline code, handlers and resources from another site are refused", () => {
  for (const html of [
    '<script>alert(1)</script>', '<script src="/ok.js">alert(1)</script>',
    '<style>body{color:red}</style>', '<p style="color:red">x</p>', '<img src="/x" onerror="x()">',
    '<script src="https://evil.test/x.js"></script>', '<script src="//evil.test/x.js"></script>',
    '<img src="https://evil.test/x.png">', '<link rel="stylesheet" href="https://evil.test/x.css">',
    '<script src="https&#58;//evil.test/x.js"></script>', '<script src="https&colon;//evil.test/x.js"></script>',
    '<img srcset="/ok 1x, https://evil.test/x 2x">', '<form action="https://evil.test/"></form>',
  ]) assert.throws(() => assertCspSafeHtml(html), undefined, html);
  assert.doesNotThrow(() => assertCspSafeHtml('<script src="/app.js"></script><a href="https://docs.test/">Guía</a><img src="data:image/png;base64,AA==">'));
  for (const css of ['@import "https://evil.test/x.css";', 'src: url(//evil.test/font.woff2)', 'background: url("https://evil.test/x.png")']) assert.throws(() => assertCspSafeCss(css));
});

test("the server of the built files sends the CSP with each one, and refuses an address it cannot read", async (t) => {
  const out = await tempDir(t, "csp-serve-");
  await build(out);
  const server = createPortalServer({ dist: out });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const origin = `http://127.0.0.1:${server.address().port}`;
  for (const path of ["/next/entrada/", "/_frame/v1/frame.css", "/_shell/v1/shell.js", "/next/conectar/plane/"]) {
    const response = await fetch(origin + path);
    assert.equal(response.status, 200, path);
    assert.equal(response.headers.get("content-security-policy"), CSP);
    assert.equal(response.headers.get("reporting-endpoints"), 'csp="/api/bff/v1/csp-informes"');
    assert.equal(response.headers.get("x-content-type-options"), "nosniff");
    await response.text();
  }
  assert.equal((await fetch(origin + "/%zz")).status, 400);
});
