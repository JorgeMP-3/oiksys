// Inicio → «Tus clientes» (oiksys-frame.v1): the totals of every client in one read
// (GET /api/anuncios/v1/clients/totals, oiksys-ads.clients-totals.v1), with one read per client only when the
// Anuncios image has no batch read (404 or 405). The built script runs against a fake page.
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import { join } from "node:path";
import test from "node:test";
import { build } from "../test-support/build.mjs";
import { tempDir } from "../test-support/tmp.mjs";
import { all, copyScripts, fakePage, settled } from "../test-support/frame-page.mjs";
import ES from "../public/_frame/v1/es.js";
import { adsBlock, batchAnswers, batchMissing } from "../public/_frame/v1/inicio-model.js";

const T = ES.inicio, API = "/api/anuncios/v1", BATCH = `${API}/clients/totals?period=last_30_days`;
const CLIENTS = [{ id: "a", name: "Cliente A", wall_enabled: true }, { id: "b", name: "Cliente B", wall_enabled: true }, { id: "c", name: "Cliente C", wall_enabled: true }, { id: "off", name: "Sin muro", wall_enabled: false }];
const totals = (spend, leads) => ({ schema: "oiksys-ads.totals.v1", groups: [{ currency: "EUR", definition_id: "d1", data_origin: "real", current: { spend, leads }, previous: { spend: spend / 2, leads: leads / 2 }, change: { leads_percent: 100 } }] });
const TOTALS = { a: totals(100, 10), b: totals(50, 5), c: totals(30, 2) };
const batch = (...clients) => ({ schema: "oiksys-ads.clients-totals.v1", clients });
const entry = (id) => ({ client_id: id, totals: TOTALS[id] });

test("the batch as loose answers: an error is a failed client, an omitted one is not there, and what is not the contract fails", () => {
  const [A, B, C] = CLIENTS;
  const answer = batchAnswers([A, B, C], batch(entry("a"), { client_id: "b", error: { code: "unavailable" } }, { client_id: "x", totals: TOTALS.a }));
  assert.deepEqual(answer.open, [A, B]);
  assert.deepEqual(answer.settled.map((s) => [s.status, s.value ?? s.reason.status]), [["fulfilled", TOTALS.a], ["rejected", 503]]);
  assert.equal(batchAnswers([A], batch({ client_id: "a", error: { code: "not_found" } })).settled[0].reason.status, 404);
  // The same block as the loose reads over the same answers.
  assert.deepEqual(adsBlock(answer.open, answer.settled), adsBlock([A, B], [{ status: "fulfilled", value: TOTALS.a }, { status: "rejected", reason: { status: 503 } }]));
  // Every client omitted is what a 403 per client says; an answer of another shape is a failure, never «no clients».
  assert.throws(() => batchAnswers([A, B], batch()), { status: 403 });
  for (const body of [null, {}, { clients: [] }, { schema: "oiksys-ads.clients-totals.v1" }, { schema: "oiksys-ads.totals.v1", clients: [] }]) assert.throws(() => batchAnswers([A], body), { status: 502 });
  assert.deepEqual([404, 405, 400, 401, 403, 500, 503, undefined].map((status) => batchMissing({ status })), [true, true, false, false, false, false, false, false]);
});

test("Tus clientes in a page: one read with the batch; 404 and 405, client by client; 503, 401 and 403, the failure of the block", async (t) => {
  const dist = await tempDir(t, "frame-inicio-dist-");
  await build(dist, { marca: "OikSys" });
  t.after(() => { for (const name of ["document", "matchMedia", "addEventListener", "localStorage", "location", "fetch"]) delete globalThis[name]; });
  // Inicio's block on a page of its own: each page has its own copy of the script, as each page load has.
  async function opened() {
    const copy = await tempDir(t, "frame-inicio-");
    await copyScripts(dist, copy);
    const page = fakePage();
    const { mountInicio } = await import(pathToFileURL(join(copy, "_frame/v1/inicio.js")).href);
    page.host = document.createElement("div");
    page.lede = document.createElement("p");
    page.fresh = Object.assign(document.createElement("p"), { lastElementChild: document.createElement("span") });
    page.urls = () => page.asked.map((request) => request.url);
    page.pending = (url) => page.asked.findLast((request) => request.url === url);
    // The time of the reading is the only thing that differs between two pages.
    page.seen = () => [page.lede.textContent, page.host.textContent, page.fresh.hidden, page.fresh.classList.contains("is-stale"), page.host.getAttribute("aria-busy")];
    page.retry = () => all(page.host, (node) => node.tagName === "BUTTON")[0];
    page.load = async () => { mountInicio(page).load(); await settled(); page.pending(`${API}/clients`).answer(200, { clients: CLIENTS }); await settled(); };
    // One read per client, each answered with [status, body].
    page.loose = async (answers) => { for (const [id, [status, body]] of Object.entries(answers)) page.pending(`${API}/clients/${id}/totals?period=last_30_days`).answer(status, body); await settled(); };
    await page.load();
    return page;
  }
  const whole = { a: [200, TOTALS.a], b: [200, TOTALS.b], c: [200, TOTALS.c] }, partial = { ...whole, b: [503, { error: "unavailable" }] };

  await t.test("with the batch: two requests for three clients, and the same summary as the loose reads", async () => {
    const page = await opened();
    assert.deepEqual(page.urls(), [`${API}/clients`, BATCH]);
    assert.deepEqual([page.asked[1].options.credentials, page.asked[1].options.cache, page.asked[1].options.method ?? "GET"], ["same-origin", "no-store", "GET"]);
    page.pending(BATCH).answer(200, batch(entry("a"), entry("b"), entry("c")));
    await settled();
    assert.deepEqual(page.urls(), [`${API}/clients`, BATCH], "no loose read after a batch that answers");
    assert.equal(page.lede.textContent, T.lede.clients(3));
    assert.match(page.host.textContent, /Leads17.*Inversión180,00\s€.*Cliente A.*Cliente B.*Cliente C/);
    // The last column: seen as a short heading (the whole one took four lines on a phone), heard whole and once.
    const heads = all(page.host, (node) => node.tagName === "TH" && node.getAttribute("scope") === "col");
    assert.deepEqual(heads.map((th) => th.textContent).slice(0, 4), [T.cols.client, T.cols.spend, T.cols.leads, T.cols.cpl]);
    assert.deepEqual(heads.at(-1).children.map((span) => [span.textContent, span.getAttribute("aria-hidden"), span.getAttribute("class")]), [[T.cols.changeShort, "true", null], [T.cols.change, null, "ok-sr"]]);
    assert.ok(T.cols.changeShort.length < T.cols.change.length / 2);
    const old = await opened();
    old.pending(BATCH).answer(405, { error: "method_not_allowed" });
    await settled();
    await old.loose(whole);
    assert.deepEqual(page.seen(), old.seen());
  });

  await t.test("a client with an error is named as failed, the same as a loose read that fails; an omitted one is not there", async () => {
    const page = await opened();
    page.pending(BATCH).answer(200, batch(entry("a"), { client_id: "b", error: { code: "unavailable" } }, entry("c")));
    await settled();
    assert.ok(page.host.textContent.startsWith(T.failed(["Cliente B"])), page.host.textContent);
    assert.deepEqual([page.lede.textContent, page.fresh.classList.contains("is-stale")], [T.lede.some(2, 3), true]);
    const old = await opened();
    old.pending(BATCH).answer(404, { error: "not_found" });
    await settled();
    await old.loose(partial);
    assert.deepEqual(page.seen(), old.seen());
    // Omitted: a client the person may not see. Not in the figures, not named, and nothing is incomplete.
    const fewer = await opened();
    fewer.pending(BATCH).answer(200, batch(entry("a"), entry("c")));
    await settled();
    assert.deepEqual([fewer.lede.textContent, fewer.fresh.classList.contains("is-stale"), fewer.host.textContent.includes("Cliente B"), fewer.host.textContent.includes("Sin datos")], [T.lede.clients(2), false, false, false]);
    assert.match(fewer.host.textContent, /Leads12/);
  });

  for (const status of [404, 405]) await t.test(`${status} in the batch: client by client, and it is not tried again in this page load`, async () => {
    const page = await opened();
    page.pending(BATCH).answer(status, {});
    await settled();
    assert.deepEqual(page.urls().slice(2), ["a", "b", "c"].map((id) => `${API}/clients/${id}/totals?period=last_30_days`));
    await page.loose(whole);
    assert.equal(page.lede.textContent, T.lede.clients(3));
    // A second load of the same page (the block's own «Reintentar», a refresh of the block) skips the batch read.
    await page.load();
    assert.equal(page.urls().filter((url) => url === BATCH).length, 1);
    assert.equal(page.urls().length, 9);
  });

  for (const [status, said] of [[503, T.states.down], [500, T.states.down], [400, T.states.down], [401, T.states.down], [403, T.states.denied]]) await t.test(`${status} in the batch: the failure of the block, with no loose reads or figures`, async () => {
    const page = await opened();
    page.pending(BATCH).answer(status, { error: { code: "unavailable" } });
    await settled();
    assert.equal(page.urls().length, 2, "a failure that is not 404 or 405 is not covered up with loose reads");
    assert.equal(page.host.textContent, said.join("") + (status === 403 ? "" : T.states.retry));
    assert.deepEqual([page.lede.textContent, page.fresh.hidden, page.host.getAttribute("aria-busy"), /\d/.test(page.host.textContent)], ["", true, "false", false]);
    if (status === 403) return assert.equal(page.retry(), undefined);
    // «Reintentar» asks the batch read again: the image has it, it only failed.
    page.retry().fire("click");
    await settled();
    page.pending(`${API}/clients`).answer(200, { clients: CLIENTS });
    await settled();
    assert.deepEqual(page.urls().slice(2), [`${API}/clients`, BATCH]);
  });

  await t.test("an answer that is not the contract or a network that is down are the failure of the block, never «sin clientes»", async () => {
    const page = await opened();
    page.pending(BATCH).answer(200, { clients: [] });
    await settled();
    assert.equal(page.host.textContent, T.states.down.join("") + T.states.retry);
    const cut = await opened();
    cut.pending(BATCH).fail();
    await settled();
    assert.deepEqual([cut.host.textContent, cut.urls().length], [T.states.down.join("") + T.states.retry, 2]);
  });
});
