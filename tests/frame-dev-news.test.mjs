// The synthetic news of the preview harness (deploy/example/news-preview.mjs): the items have the shape the build
// reads from content/news.json, and they reach the served page of Ayuda through src/render-help.mjs, in its <main> and nowhere else.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { NEWS_MODES, withNews } from "../deploy/example/news-preview.mjs";

const PAGE = '<!doctype html><html><head><title>Ayuda · OikSys</title></head><body class="ok"><main id="ok-main">\n<div class="ok-app-root" data-ok-help="{}" data-ok-news-list="[]"></div>\n<template data-ok-news="old"><p>old</p></template>\n</main><p>after</p></body></html>';

test("the synthetic news have the shape of content/news.json", async () => {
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

test("withNews changes only the news of the served page; a mode with no news leaves it as it is", async () => {
  assert.equal(await withNews(PAGE, "vacio"), PAGE);
  assert.equal(await withNews(PAGE, "otra-cosa"), PAGE);
  const page = await withNews(PAGE, "ok"), list = (html) => JSON.parse(/data-ok-news-list="([^"]*)"/.exec(html)[1].replaceAll("&quot;", '"').replaceAll("&amp;", "&"));
  assert.deepEqual([page.split(" data-ok-news-list=")[0], page.split("</main>")[1]], [PAGE.split(" data-ok-news-list=")[0], PAGE.split("</main>")[1]]);
  assert.deepEqual([list(page).length, page.split("<template data-ok-news=").length - 1], [7, NEWS_MODES.ok.filter((item) => item.body).length]);
  assert.match(page, /<a href="https:\/\/oiksys\.example\/next\/guias\/\?ver=problemas" rel="noopener">Ayuda<\/a>/);
  assert.doesNotMatch(page, /\{marca\}|\{MARCA\}/);
  assert.equal(list(await withNews(PAGE, "muchas")).length, 40);
  // A page that is not the frame's (the guest gets «Tu proyecto» at every address) is served as the BFF answered it.
  const other = "<html><body><main>no frame</main></body></html>";
  assert.equal(await withNews(other, "ok"), other);
});
