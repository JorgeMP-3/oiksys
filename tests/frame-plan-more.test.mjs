// Plan del mes (/_frame/v1/plan.js): a cell of the board (one dealer in one month) shows its first three pieces and
// keeps the rest behind «Ver N más» (oiksys-frame.v1). The built script runs on the fake page; what paper prints is
// frame.css (tests/frame-css.test.mjs).
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { join } from "node:path";
import test from "node:test";
import { build } from "../test-support/build.mjs";
import { tempDir } from "../test-support/tmp.mjs";
import { all, copyScripts, fakePage, settled } from "../test-support/frame-page.mjs";
import ES from "../public/_frame/v1/es.js";
import { shiftMonth } from "../public/planner-model.js";

const P = ES.plan, GLOBALS = ["document", "matchMedia", "addEventListener", "localStorage", "location", "fetch"];
const PLANNER = JSON.parse(await readFile(new URL("./fixtures/planificador/noviembre.json", import.meta.url), "utf8"));
// What the example company answers with ?datos=muchos (deploy/example/server.mjs): every row of the fixture eight
// times.
const eight = (rows) => Array.from({ length: rows.length * 8 }, (_, i) => {
  const row = structuredClone(rows[i % rows.length]), n = Math.floor(i / rows.length);
  if (n) { row.work_item.id = row.work_item.id.slice(0, -4) + String(1000 + i); row.work_item.key = `${row.work_item.key}-${n}`; row.work_item.name = `${row.work_item.name} · ${n + 1}`; }
  return row;
});
const MANY = { ...PLANNER, current: eight(PLANNER.current), previous: eight(PLANNER.previous) };

test("Plan del mes: three pieces per cell and the rest behind «Ver N más»", async (t) => {
  const dist = await tempDir(t, "frame-plan-more-dist-");
  await build(dist, { marca: "OikSys" });
  t.after(() => { for (const name of GLOBALS) delete globalThis[name]; });
  const session = { user: { id: "1", role: "accounts", display_name: "Ana", is_guest: false, projects: [] }, capabilities: {}, csrf_token: "csrf", workspace: { slug: "demo" } };
  async function opened(value) {
    const copy = await tempDir(t, "frame-plan-more-");
    await copyScripts(dist, copy);
    const page = fakePage({ session });
    page.host = document.querySelector("[data-ok-plan]");
    page.part = (name) => page.host.querySelector(`[data-ok-plan-${name}]`);
    await import(pathToFileURL(join(copy, "_frame/v1/plan.js")).href);
    for (let i = 0; i < 4; i++) await settled();
    page.answer = async (body) => {
      const request = page.asked.findLast((one) => one.url.startsWith("/api/sections/planner"));
      const month = new URLSearchParams(request.url.split("?")[1]).get("month");
      request.answer(200, { ...body, month, previous_month: shiftMonth(month, -1) });
      for (let i = 0; i < 4; i++) await settled();
    };
    await page.answer(value);
    page.cells = () => all(page.part("board"), (node) => node.getAttribute("role") === "group");
    page.pieces = (cell) => cell.children.filter((node) => node.tagName === "ARTICLE");
    page.shown = (cell) => page.pieces(cell).filter((piece) => piece.getAttribute("data-ok-held") === null);
    page.rest = (cell) => cell.children.filter((node) => node.tagName === "BUTTON");
    page.click = (root, text) => all(root, (node) => node.tagName === "BUTTON" && node.textContent.startsWith(text))[0].fire("click");
    // A cell of the board as it should be: up to four pieces whole; more, three and a button with what it holds.
    page.check = (open = new Set()) => {
      for (const [i, cell] of page.cells().entries()) {
        const n = page.pieces(cell).length;
        const expected = open.has(i) || n <= 4 ? [n, []] : [3, [ES.frame.rest(n - 3)]];
        assert.deepEqual([page.shown(cell).length, page.rest(cell).map((button) => button.textContent)], expected, `cell ${i}`);
      }
    };
    return page;
  }

  await t.test("a month of the usual size has no button at all", async () => {
    const page = await opened(PLANNER);
    assert.ok(page.cells().length > 0);
    page.check();
    assert.deepEqual(page.cells().flatMap(page.rest), []);
  });

  await t.test("many pieces: three per cell, the button counts what is left and shows it without asking for anything", async () => {
    const page = await opened(MANY);
    page.check();
    // Lumen, Pruebah, the month before: sixteen pieces, three in view.
    const [first] = page.cells();
    assert.deepEqual([page.pieces(first).length, page.rest(first).map((button) => button.textContent)], [16, ["Ver 13 más"]]);
    assert.equal(first.getAttribute("aria-label"), first.children[0].textContent, "the cell is the group the button belongs to");
    const asked = page.asked.length;
    page.rest(first)[0].fire("click");
    assert.equal(page.asked.length, asked, "showing the rest asks for nothing");
    assert.deepEqual([page.shown(first).length, page.rest(first)], [16, []]);
    const fourth = page.pieces(first)[3];
    assert.deepEqual([document.activeElement, fourth.getAttribute("tabindex")], [fourth, "-1"], "the focus goes to the first piece that appeared");
    page.check(new Set([0]));
  });

  await t.test("the filters: the button counts what the filter leaves, and what was opened stays open until the month is read again", async () => {
    const page = await opened(MANY);
    const before = page.cells().map((cell) => page.pieces(cell).length);
    page.rest(page.cells()[0])[0].fire("click");
    // Only what has no decision yet: fewer pieces in some cells, and each button counts what its own cell holds.
    page.click(page.part("shows"), "Sin decidir");
    const after = page.cells().map((cell) => page.pieces(cell).length);
    assert.notDeepEqual(after, before, "the filter leaves fewer pieces");
    page.check(new Set([0]));
    // Another brand and back: the cell shown stays shown.
    const brands = all(page.part("brands"), (node) => node.tagName === "BUTTON");
    brands[1].fire("click");
    page.check();
    brands[0].fire("click");
    page.check(new Set([0]));
    // Every piece again: the cell shown is whole with all sixteen.
    page.click(page.part("shows"), "Todo");
    page.check(new Set([0]));
    assert.equal(page.shown(page.cells()[0]).length, 16);
    // «Actualizar» reads the month again: everything folds as it starts.
    page.part("refresh").fire("click");
    await page.answer(MANY);
    page.check();
    assert.deepEqual(page.rest(page.cells()[0]).map((button) => button.textContent), ["Ver 13 más"]);
  });
});
