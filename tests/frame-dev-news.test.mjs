// The synthetic news of the preview harness (deploy/example/news-preview.mjs): the items have the shape the build
// reads from content/news.json, and they reach the served page through newsPage(), in its <main> and nowhere else.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { NEWS_MODES, withNews } from "../deploy/example/news-preview.mjs";

const PAGE = '<!doctype html><html><head><title>Noticias · OikSys</title></head><body class="ok"><div class="ok-main"><div class="ok-top">bar</div>\n<main class="ok-sheet" id="ok-main">\n<div class="ok-state"><b>empty</b></div>\n</main>\n</div><script src="/x.js?v=1"></script></body></html>';

test("las noticias sintéticas tienen la forma de content/news.json", async () => {
  const example = JSON.parse(await readFile(new URL("../deploy/example/news.json", import.meta.url), "utf8")).items[0];
  for (const [mode, items] of Object.entries(NEWS_MODES)) for (const item of items) {
    assert.deepEqual(Object.keys(item).sort(), Object.keys(example).sort(), mode);
    assert.ok(!Number.isNaN(Date.parse(item.date)) && /^https:\/\/github\.com\//.test(item.url) && item.title, `${mode}: ${item.tag}`);
  }
  assert.deepEqual([NEWS_MODES.ok.length, NEWS_MODES.muchas.length], [7, 40]);
  // What the page has to stand: several months, both kinds, a long title, a body with a list, a link and none.
  const months = (items) => new Set(items.map((item) => item.date.slice(0, 7))).size;
  assert.deepEqual([months(NEWS_MODES.ok), months(NEWS_MODES.muchas)], [3, 8]);
  assert.ok(NEWS_MODES.ok.some((item) => item.app === null) && NEWS_MODES.ok.some((item) => item.app) && NEWS_MODES.ok.some((item) => item.title.length > 100));
  assert.ok(NEWS_MODES.ok.some((item) => /^- /m.test(item.body) && /\]\(https:/.test(item.body)) && NEWS_MODES.ok.some((item) => item.body === ""));
});

test("withNews cambia solo el <main> de la página servida; un modo sin noticias la deja como está", async () => {
  assert.equal(await withNews(PAGE, "vacio", "OikSys"), PAGE);
  assert.equal(await withNews(PAGE, "otra-cosa", "OikSys"), PAGE);
  const page = await withNews(PAGE, "ok", "OikSys");
  const [before, rest] = page.split('<main class="ok-sheet"'), [main, after] = rest.split("</main>");
  assert.deepEqual([before, after], [PAGE.split('<main class="ok-sheet"')[0], PAGE.split("</main>")[1]]);
  assert.equal(main.split('<li class="ok-item"').length - 1, 7);
  assert.deepEqual([...main.matchAll(/<h2 class="ok-h2" id="ok-n-[\d-]+">([^<]+)<\/h2>/g)].map((m) => m[1]), ["Noviembre de 2026", "Octubre de 2026", "Septiembre de 2026"]);
  assert.match(main, /data-ok-filter-value="all"/);
  assert.match(main, /<a href="https:\/\/oiksys\.example\/next\/incidencias\/" rel="noopener">Incidencias<\/a>/);
  assert.doesNotMatch(main, /\{marca\}|\{MARCA\}|ok-state/);
  assert.equal((await withNews(PAGE, "muchas", "OikSys")).split('<li class="ok-item"').length - 1, 40);
  // A page that is not the frame's (the guest gets «Tu proyecto» at every address) is served as the BFF answered it.
  const other = "<html><body><main>no frame</main></body></html>";
  assert.equal(await withNews(other, "ok", "OikSys"), other);
});
