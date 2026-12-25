import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { renderMarkdown, resolveUrl } from "../src/render.mjs";
import { newsPage } from "../src/render-frame.mjs";
import { assertCspSafeHtml } from "../src/csp.mjs";
import { toNewsItems } from "../src/news.mjs";

const site = JSON.parse(await readFile(new URL("../deploy/example/site.json", import.meta.url), "utf8"));
const apps = JSON.parse(await readFile(new URL("../content/apps.json", import.meta.url), "utf8"));

test("every app resolves to an absolute URL of oiksys.example or to a page of the portal", () => {
  for (const app of apps) {
    const url = resolveUrl(app.url, site);
    assert.match(url, /^(https:\/\/[a-z]+\.oiksys\.example(\/|$)|(\/[a-z]+)+\/$)/, `${app.id}: ${url}`);
    assert.ok(!url.includes("{"), `${app.id} leaves a gap unresolved: ${url}`);
  }
});

test("without the slug of a workspace, the deep links fall back to the root of Plane", () => {
  assert.equal(resolveUrl("{planeUrl}/{workspace}/grapheus", { ...site, workspaceSlug: null }), site.planeUrl);
  assert.equal(
    resolveUrl("{planeUrl}/{workspace}/grapheus", { ...site, workspaceSlug: "ejemplo" }),
    `${site.planeUrl}/ejemplo/grapheus`,
  );
});

test("the markdown of a release cannot inject HTML nor links that are not http", () => {
  const html = renderMarkdown('<script>alert(1)</script>\n\n[x](javascript:alert(1)) [ok](https://a.b/?q="x")\n- **uno**\n- `dos`');
  assert.ok(!html.includes("<script>"));
  assert.ok(!html.includes('href="javascript:'));
  assert.ok(html.includes('<a href="https://a.b/?q=&quot;x&quot;" rel="noopener">ok</a>'));
  assert.ok(html.includes("<ul><li><strong>uno</strong></li><li><code>dos</code></li></ul>"));
});

test("an https address alone in a release is a link; everything else is still text", () => {
  const link = (address) => `<a href="${address}" rel="noopener">${address}</a>`;
  // Up to the first space, without the punctuation that ends the sentence; «&» is escaped once, in both places.
  assert.equal(renderMarkdown("Ver https://a.test/x?a=1&b=2. Y (https://b.test/y), fin"), `<p>Ver ${link("https://a.test/x?a=1&amp;b=2")}. Y (${link("https://b.test/y")}), fin</p>`);
  assert.equal(renderMarkdown("- en lista https://l.test/z"), `<ul><li>en lista ${link("https://l.test/z")}</li></ul>`);
  // Only https; code and a written link are left as they were, also when their text is an address.
  assert.equal(renderMarkdown("http://plano.test ftp://f.test javascript:alert(1)"), "<p>http://plano.test ftp://f.test javascript:alert(1)</p>");
  assert.equal(renderMarkdown("`https://c.test` [t](https://w.test/p) [https://u.test](https://u.test)"), '<p><code>https://c.test</code> <a href="https://w.test/p" rel="noopener">t</a> <a href="https://u.test" rel="noopener">https://u.test</a></p>');
  // An address never carries markup or a quote into the attribute: it ends at the first escaped one.
  assert.equal(renderMarkdown('https://q.test/"onmouseover="x <b>'), `<p>${link("https://q.test/")}&quot;onmouseover=&quot;x &lt;b&gt;</p>`);
  assert.equal(renderMarkdown("https://t.test/a<script>"), `<p>${link("https://t.test/a")}&lt;script&gt;</p>`);
  assert.equal(renderMarkdown("https://s.test/it's"), `<p>${link("https://s.test/it")}&#39;s</p>`);
  assert.equal(renderMarkdown("**https://n.test**"), `<p><strong>${link("https://n.test")}</strong></p>`);
});

test("the releases become news, without drafts and with the most recent first", () => {
  const items = toNewsItems(
    [
      { tag_name: "v1", name: "", published_at: "2026-10-01T00:00:00Z", html_url: "https://github.com/x/v1", body: "a" },
      { tag_name: "v2", name: "Dos", published_at: "2026-10-02T00:00:00Z", html_url: "https://github.com/x/v2", body: null },
      { tag_name: "v3", draft: true, published_at: null, html_url: "https://github.com/x/v3" },
    ],
    { repo: "x/y", app: "plane" },
  );
  assert.deepEqual(items.map((i) => i.title), ["v1", "Dos"]);
  const page = news => newsPage({ apps, news, site, lockup: "" });
  const html = page({ items });
  assert.ok(html.indexOf(">Dos<") < html.indexOf(">v1<"), "the most recent goes first");
  assert.match(page({ items: [] }), /Todavía no hay noticias publicadas/);
});

test("a release keeps its markdown as text: its markup is escaped and an address that is not https is dropped", () => {
  const [item] = toNewsItems([{ tag_name: "v-test", name: '<img src=x onerror="alert(1)">',
    html_url: "javascript:alert(1)", published_at: "2026-01-01T00:00:00Z",
    body: '<script>alert(document.cookie)</script>\n\n**Texto** [peligro](javascript:alert(1))',
  }], { repo: "synthetic/release" });
  assert.equal(item.url, "#");
  const html = newsPage({ apps: [], news: { items: [item] }, site, lockup: "" });
  assertCspSafeHtml(html);
  assert.ok(html.includes("&lt;script&gt;alert(document.cookie)&lt;/script&gt;"));
  assert.ok(html.includes("&lt;img src=x onerror="));
  assert.ok(!html.includes('href="javascript:'));
});
