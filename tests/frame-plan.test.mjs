import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { join } from "node:path";
import test from "node:test";
import { build } from "../test-support/build.mjs";
import { tempDir } from "../test-support/tmp.mjs";
import { all, copyScripts, fakePage, settled } from "../test-support/frame-page.mjs";
import ES from "../public/_frame/v1/es.js";

const fixture = JSON.parse(await readFile(new URL("./fixtures/planificador/noviembre.json", import.meta.url)));
const nodes = (root, tag) => all(root, (node) => node.tagName === tag.toUpperCase());

test("Plan renders only the existing read, preserves the address and keeps incomplete counts explicit", async (t) => {
  const dist = await tempDir(t, "frame-plan-dist-");
  await build(dist);
  t.after(() => { for (const name of ["document", "matchMedia", "addEventListener", "localStorage", "location", "fetch", "history"]) delete globalThis[name]; });
  async function open(query = "") {
    const copy = await tempDir(t, "frame-plan-page-");
    await copyScripts(dist, copy);
    const page = fakePage({ session: { user: { id: "1", role: "accounts", display_name: "Ana", is_guest: false }, capabilities: {}, workspace: { slug: "ejemplo" } } });
    location.href = "https://app.test/next/planificador/?month=2026-11" + query;
    // An address pushed or replaced becomes the page's, as in a browser; `page.history` says which it was.
    page.history = [];
    const write = (how) => (_, __, url) => { page.history.push(how); location.href = new URL(url, location.href).href; };
    globalThis.history = { replaceState: write("replace"), pushState: write("push") };
    location.reload = () => page.went.push("reload");
    const host = document.querySelector("[data-ok-plan]");
    host.dataset.okPlane = "https://plane.oiksys.example";
    page.part = (name) => host.querySelector(`[data-ok-plan-${name}]`);
    page.pending = () => page.asked.filter((r) => r.url.startsWith("/api/sections/planner")).at(-1);
    page.answer = async (body) => { page.pending().answer(200, body); await settled(); };
    await import(pathToFileURL(join(copy, "_frame/v1/plan.js")).href);
    await settled();
    return page;
  }

  await t.test("month cards present the chain in order, words for the stopped step and every metric group", async () => {
    const page = await open();
    const body = structuredClone(fixture);
    body.current[0].results.push({ ...body.current[0].results[0], currency: "USD", definition_id: "other", spend: "4.00", leads: 1 });
    await page.answer(body);
    const chains = all(page.part("board"), (n) => n.classes.has("ok-plan-chain"));
    assert.ok(chains.length);
    assert.deepEqual(chains[0].children.map((n) => n.children[0].textContent), Object.values(ES.plan.chain.steps));
    assert.ok(page.part("board").textContent.includes(ES.plan.chain.stopped));
    assert.match(page.part("board").textContent, /USD · grupo 2/);
    assert.ok(!page.asked.some((r) => r.url.startsWith("/api/sections/") && !r.url.startsWith("/api/sections/planner")));
  });

  await t.test("area lists keep client and reason; their month links keep all filters and target the correct card", async () => {
    const page = await open("&vista=areas&brand=Aldora&type=vn&show=all&theme=dark");
    await page.answer(fixture);
    const sections = page.part("board").children;
    assert.deepEqual(sections.map((s) => s.children[0].children[0].textContent), Object.values(ES.plan.areas));
    const links = nodes(page.part("board"), "a");
    assert.ok(links.length);
    assert.ok(page.part("board").textContent.includes("Prueba Hermanos"));
    assert.ok(page.part("board").textContent.includes(ES.plan.reasons.reviewPieces));
    const url = new URL(links[0].getAttribute("href"), location.href);
    assert.equal(url.searchParams.get("month"), "2026-11");
    assert.equal(url.searchParams.get("type"), "vn");
    assert.equal(url.searchParams.get("brand"), "Aldora");
    assert.equal(url.searchParams.get("theme"), "dark");
    assert.equal(url.searchParams.get("vista"), null);
    assert.match(url.hash, /^#campaign-/);
    const switcher = nodes(page.part("views"), "a");
    assert.deepEqual(switcher.map((a) => a.textContent), ["Mes", "Por área"]);
    assert.equal(switcher[1].getAttribute("aria-current"), "page");
  });

  await t.test("what the person chooses adds an entry to the history and Back returns to it; what the page settles replaces", async () => {
    const page = await open();
    await page.answer(fixture);
    // The page settled the first brand of the month by itself: the entry it is on, replaced.
    assert.ok(page.history.length > 0 && page.history.every((how) => how === "replace"), page.history.join());
    const settledAt = location.href, pressed = (part, text) => nodes(page.part(part), "button").find((b) => b.textContent === text);
    assert.match(settledAt, /brand=/);
    page.history.length = 0;
    // A filter the person chooses: one entry more, and the address says it.
    pressed("type", ES.plan.types.vn).fire("click");
    assert.deepEqual(page.history, ["push"]);
    assert.equal(new URL(location.href).searchParams.get("type"), "vn");
    // The same choice again changes nothing.
    pressed("type", ES.plan.types.vn).fire("click");
    assert.deepEqual(page.history, ["push"]);
    // Back: the address of before, the filter as it was, no new read and no new entry.
    const reads = page.asked.length;
    location.href = settledAt;
    page.window.popstate({ type: "popstate" });
    await settled();
    assert.equal(pressed("type", ES.plan.types.all).getAttribute("aria-pressed"), "true");
    assert.deepEqual([page.history, page.asked.length, location.href], [["push"], reads, settledAt]);
    // Back to another month reads it; back to the other view reads the page whole.
    location.href = settledAt.replace("month=2026-11", "month=2026-10");
    page.window.popstate({ type: "popstate" });
    await settled();
    assert.match(page.pending().url, /month=2026-10/);
    location.href = settledAt + "&vista=areas";
    page.window.popstate({ type: "popstate" });
    assert.deepEqual(page.went, ["reload"]);
  });

  // A filter chosen while another month is being read is a step of the person's: it has to reach the address at once
  // and add an entry, not when the answer arrives, as something the page settled.
  await t.test("a filter chosen while a month is being read is a step of the history at once; the answer only settles on it", async () => {
    const page = await open();
    await page.answer(fixture);
    const pressed = (part, text) => nodes(page.part(part), "button").find((b) => b.textContent === text);
    page.history.length = 0;
    // Another month: one entry, and its read pending.
    nodes(page.part("months"), "button").find((b) => b.getAttribute("aria-pressed") === "false").fire("click");
    assert.deepEqual(page.history, ["push"]);
    const month = new URL(location.href).searchParams.get("month");
    assert.notEqual(month, "2026-11");
    const unfiltered = location.href;
    // VN, with nothing of that month on the page yet: the address says it now, as one more entry.
    pressed("type", ES.plan.types.vn).fire("click");
    assert.deepEqual(page.history, ["push", "push"]);
    assert.deepEqual([new URL(location.href).searchParams.get("type"), new URL(location.href).searchParams.get("month")], ["vn", month]);
    assert.equal(pressed("type", ES.plan.types.vn).getAttribute("aria-pressed"), "true");
    // The same with the dealer's selector.
    const select = page.part("dealer");
    select.value = "all"; select.fire("change", { target: select });
    assert.deepEqual(page.history, ["push", "push"]);
    // The month arrives: whatever the page settles replaces the entry it is on; none is added.
    await page.answer({ ...fixture, month });
    assert.deepEqual(page.history.slice(0, 2), ["push", "push"]);
    assert.ok(page.history.slice(2).every((how) => how === "replace"), page.history.join());
    assert.equal(new URL(location.href).searchParams.get("type"), "vn");
    // Back returns to the month without the filter, with no new read.
    const reads = page.asked.length;
    location.href = unfiltered;
    page.window.popstate({ type: "popstate" });
    await settled();
    assert.equal(pressed("type", ES.plan.types.all).getAttribute("aria-pressed"), "true");
    assert.equal(page.asked.length, reads);
  });

  await t.test("a client in the address who is not in the list is «Todos»: in the selector, on the board and in the address", async () => {
    const shown = (page) => [page.part("dealer").value, new URL(location.href).searchParams.get("dealer"), nodes(page.part("board"), "article").length];
    let page = await open();
    await page.answer(fixture);
    const whole = shown(page);
    assert.ok(whole[2] > 0);
    page = await open("&dealer=00000000-0000-4000-8000-00000000dead");
    await page.answer(fixture);
    assert.deepEqual(shown(page), whole);
    assert.ok(page.history.every((how) => how === "replace"), "the page settles it: no entry of the person's");
    // One who is in the list still filters.
    const { id } = fixture.projects.find(({ project }) => project.identifier === "CARH").project;
    page = await open("&dealer=" + id);
    await page.answer(fixture);
    const own = shown(page);
    assert.deepEqual(own.slice(0, 2), [id, id]);
    assert.ok(own[2] > 0 && own[2] < whole[2]);
  });

  await t.test("all three empty areas say there is no matching work", async () => {
    const page = await open("&vista=areas");
    await page.answer({ ...fixture, current: [], previous: [] });
    assert.equal(page.part("board").children.length, 3);
    assert.equal(page.part("board").textContent.split(ES.plan.areaEmpty).length - 1, 3);
  });

  await t.test("a requested people view explains the missing read and offers only implemented views", async () => {
    const page = await open("&vista=personas");
    await page.answer(fixture);
    assert.equal(page.part("people").hidden, false);
    assert.deepEqual(nodes(page.part("views"), "a").map((a) => a.textContent), ["Mes", "Por área"]);
  });

  await t.test("unequal cursors finish, deduplicate repeated roots and avoid reopening the shorter list", async () => {
    const page = await open("&vista=areas");
    await page.answer({ ...fixture, next_cursor: { current: "c1", previous: null } });
    assert.match(page.pending().url, /cursor_current=c1/);
    await page.answer({ ...fixture, next_cursor: { current: null, previous: "restarted" } });
    assert.equal(page.part("status").textContent, "");
    assert.equal(page.asked.filter((r) => r.url.startsWith("/api/sections/planner")).length, 2);
    assert.ok(!page.part("kpis").textContent.includes("Al menos"));
  });

  await t.test("at the page cap, counts are lower bounds and empty queues do not claim completeness", async () => {
    const page = await open("&vista=areas");
    for (let i = 0; i < 20; i++) await page.answer({ ...fixture, current: [], previous: [], next_cursor: { current: `c${i}`, previous: null } });
    assert.equal(page.asked.filter((r) => r.url.startsWith("/api/sections/planner")).length, 20);
    assert.ok(page.part("status").textContent.includes("Faltan campañas"));
    assert.equal(page.part("board").textContent.split("Al menos 0").length - 1, 3);
    assert.ok(!page.part("board").textContent.includes(ES.plan.areaEmpty));
  });
});
