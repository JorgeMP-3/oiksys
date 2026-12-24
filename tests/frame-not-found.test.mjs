// «No encontrado»: what the BFF answers to a navigation that leads nowhere is a page in the frame's look, with the
// way back to Inicio; a script, a stylesheet or a fetch that is not there gets the plain text as always.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import { dirname, join } from "node:path";
import test from "node:test";
import { bff, ANA } from "../test-support/herramientas.mjs";
import { fakePage } from "../test-support/fake-page.mjs";
import PAGES from "../public/_frame/v1/pages.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const navigate = { headers: { accept: "text/html,application/xhtml+xml", "sec-fetch-mode": "navigate" } };

test("una navegación a lo que no existe recibe la página «no encontrado»; lo demás, el texto de siempre", async (t) => {
  const on = await bff(t, { construir: true, newFrame: true }), off = await bff(t, { construir: true });
  const cookie = await on.sesion(ANA);
  const pages = [[on, "/next/no-portada/", cookie], [on, "/no-existe/", cookie], [on, "/next/noticias/x", undefined], [off, "/next/", await off.sesion(ANA)], [off, "/next/incidencias/", undefined]];
  for (const [f, path, who] of pages) {
    const answer = await f.pedir(path, who, navigate), html = await answer.text();
    assert.deepEqual([answer.status, answer.headers.get("content-type"), answer.headers.get("cache-control")], [404, "text/html; charset=utf-8", "private, no-store"], path);
    assert.match(answer.headers.get("content-security-policy") ?? "", /script-src 'self'; style-src 'self'/, path);
    // The frame's look with no rail, the product's mark, what happened, what to do and the way back.
    assert.match(html, /<body class="ok">\n<main class="ok-outside">/, path);
    assert.match(html, /<h1 class="ok-outside-title">Esta página no existe<\/h1>/);
    assert.match(html, /<p>Vuelve a Inicio y entra desde el menú\.<\/p>\n<a class="ok-btn is-primary" href="\/" data-ok-home>Ir a Inicio<\/a>/);
    assert.match(html, /<title>No encontrado · (OikSys|Nexo)<\/title>/);
    assert.doesNotMatch(html, /data-ok-menu|ok-rail|\sstyle=|<style|\son[a-z]+=|\{marca\}/i, path);
    assert.deepEqual([...html.matchAll(/<script[^>]*src="([^"?]+)/g)].map((m) => m[1]), ["/_frame/v1/pre.js", "/_frame/v1/outside.js"]);
    // Nothing of the person, with or without a session: it is the same static page.
    assert.equal(html, await readFile(join(f.dist, "404.html"), "utf8"), path);
  }
  const head = await on.pedir("/next/no-portada/", cookie, { ...navigate, method: "HEAD" });
  assert.deepEqual([head.status, await head.text()], [404, ""]);
  // Not a navigation: a missing script, and a fetch from a page.
  for (const [path, options] of [["/_frame/v1/no-existe.js", {}], ["/next/no-portada/", { headers: { accept: "application/json" } }], ["/no-existe/", { ...navigate, method: "POST" }]]) {
    const answer = await on.pedir(path, cookie, options);
    if (answer.status === 404) assert.equal(await answer.text(), "No encontrado", path);
    assert.doesNotMatch(answer.headers.get("content-type") ?? "", /text\/html/, path);
  }
});

test("outside.js: «Ir a Inicio» lleva al Inicio del marco solo con la marca y con el marco encendido", async (t) => {
  assert.equal(PAGES.home, "/next/");
  assert.match(await readFile(join(root, "public/_frame/v1/shell.js"), "utf8"), /export const FRAME_MARK = "ok:frame";/);
  const script = pathToFileURL(join(root, "public/_frame/v1/outside.js")).href;
  let run = 0;
  async function open({ mark, frame }) {
    const page = fakePage(t, { path: "/no-existe/", respond: () => (frame === "red" ? Promise.reject(new TypeError("fetch failed")) : { status: frame }) });
    const link = page.create("a", { href: "/", "data-ok-home": "" });
    page.body.append(link);
    const before = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
    Object.defineProperty(globalThis, "localStorage", { configurable: true, value: { getItem: (key) => { if (mark === "blocked") throw new Error("blocked"); return key === "ok:frame" ? mark : null; } } });
    try { await import(script + "?run=" + ++run); await page.settle(); }
    finally { if (before) Object.defineProperty(globalThis, "localStorage", before); else delete globalThis.localStorage; }
    return [link.getAttribute("href"), page.requests.map((r) => r.method + " " + r.path)];
  }
  assert.deepEqual(await open({ mark: null, frame: 200 }), ["/", []], "sin marca no pregunta nada");
  assert.deepEqual(await open({ mark: "blocked", frame: 200 }), ["/", []]);
  assert.deepEqual(await open({ mark: "next", frame: 200 }), ["/next/", ["HEAD /next/"]]);
  assert.deepEqual(await open({ mark: "next", frame: 404 }), ["/", ["HEAD /next/"]], "marca vieja con el marco apagado");
  assert.deepEqual(await open({ mark: "next", frame: "red" }), ["/", ["HEAD /next/"]]);
});
