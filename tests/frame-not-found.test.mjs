// «No encontrado»: what the BFF answers to a navigation that leads nowhere is a page in the frame's look, with the
// way back to Inicio; a script, a stylesheet or a fetch that is not there gets the plain text.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import test from "node:test";
import { bff, ANA } from "../test-support/tools.mjs";

const navigate = { headers: { accept: "text/html,application/xhtml+xml", "sec-fetch-mode": "navigate" } };

test("a navigation to what does not exist gets the page «no encontrado»; everything else, the plain text", async (t) => {
  const on = await bff(t, { buildPages: true });
  const cookie = await on.signIn(ANA);
  for (const [path, who] of [["/next/no-portada/", cookie], ["/no-existe/", cookie], ["/next/noticias/x", undefined]]) {
    const answer = await on.request(path, who, navigate), html = await answer.text();
    assert.deepEqual([answer.status, answer.headers.get("content-type"), answer.headers.get("cache-control")], [404, "text/html; charset=utf-8", "private, no-store"], path);
    assert.match(answer.headers.get("content-security-policy") ?? "", /script-src 'self'; style-src 'self'/, path);
    // The frame's look with no rail, the product's mark, what happened, what to do and the way back.
    assert.match(html, /<body class="ok">\n<main class="ok-outside">/, path);
    assert.match(html, /<h1 class="ok-outside-title">Esta página no existe<\/h1>/);
    assert.match(html, /<p>Vuelve a Inicio y entra desde el menú\.<\/p>\n<a class="ok-btn is-primary" href="\/">Ir a Inicio<\/a>/);
    assert.match(html, /<title>No encontrado · OikSys<\/title>/);
    assert.doesNotMatch(html, /data-ok-menu|ok-rail|\sstyle=|<style|\son[a-z]+=|\{marca\}/i, path);
    assert.deepEqual([...html.matchAll(/<script[^>]*src="([^"?]+)/g)].map((m) => m[1]), ["/_frame/v1/pre.js"]);
    // Nothing of the person, with or without a session: it is the same static page.
    assert.equal(html, await readFile(join(on.dist, "404.html"), "utf8"), path);
  }
  const head = await on.request("/next/no-portada/", cookie, { ...navigate, method: "HEAD" });
  assert.deepEqual([head.status, await head.text()], [404, ""]);
  // Not a navigation: a missing script, and a fetch from a page.
  for (const [path, options] of [["/_frame/v1/no-existe.js", {}], ["/next/no-portada/", { headers: { accept: "application/json" } }], ["/no-existe/", { ...navigate, method: "POST" }]]) {
    const answer = await on.request(path, cookie, options);
    if (answer.status === 404) assert.equal(await answer.text(), "No encontrado", path);
    assert.doesNotMatch(answer.headers.get("content-type") ?? "", /text\/html/, path);
  }
});
