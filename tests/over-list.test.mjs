// Closing what a page has open over its list is going back (over-list.js), without a browser: the entries of the history,
// and an address that changes a moment after it is asked to go back. In the pages themselves: tests/over-list-ui.test.mjs.
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { test } from "node:test";
import { overList } from "../public/_frame/v1/over-list.js";
import { planAddress, planState } from "../public/_frame/v1/plan-model.js";

const PAGE = "http://oiksys.example/lista/", tick = () => new Promise((done) => setTimeout(done, 5));

/** A tab: where it was before, and then the page at `start`. `deaf`: it never goes back when the page asks. */
function tab(start = "", names = ["abre"], { bare, deaf = false } = {}) {
  const entries = [{ to: "http://oiksys.example/antes/", state: null }, { to: PAGE + start, state: null }], told = [], stage = { scrollTop: 0 }, page = { scrollTop: 0 };
  let at = 1, back;
  const go = (steps) => setTimeout(() => { if (deaf || !entries[at + steps]) return; at += steps; back?.(); });
  Object.assign(globalThis, {
    document: { scrollingElement: page, querySelector: () => stage, activeElement: null }, innerHeight: 800, requestAnimationFrame: (run) => setTimeout(run),
    addEventListener: (on, run) => { if (on === "popstate") back = run; },
    history: { get state() { return entries[at].state; }, go,
      pushState(state, _, to) { entries.splice(++at, Infinity, { to: new URL(to, entries[at - 1].to).href, state: structuredClone(state) }); },
      replaceState(state, _, to) { entries[at] = { to: new URL(to, entries[at].to).href, state: structuredClone(state) }; } },
  });
  Object.defineProperty(globalThis, "location", { configurable: true, get: () => new URL(entries[at].to) });
  const address = overList(names, () => told.push(address.search() + address.hash()), bare);
  const short = ({ to }) => to.replace(PAGE, "").replace("http://oiksys.example/", "/");
  return { address, told, stage, page, short: () => entries.slice(0, at + 1).map(short), whole: () => entries.map(short), swipe: async (steps = -1) => { go(steps); await tick(); },
    link: (hash) => { entries.splice(++at, Infinity, { to: new URL(hash, entries[at - 1].to).href, state: null }); back(); } };
}

test("whoever opens something and closes it is as if they had not opened it", async () => {
  const { address, short, swipe, told } = tab();
  address.push("?abre=a");
  assert.deepEqual(short(), ["/antes/", "", "?abre=a"]);
  address.push("");
  assert.equal(address.search(), "", "the page is already in its list, though the browser is still on its way");
  await tick();
  assert.deepEqual(short(), ["/antes/", ""]);
  assert.deepEqual(told, [], "and it is not told what it has just done");
  await swipe();
  assert.deepEqual(short(), ["/antes/"]);
});

test("the ones opened one after another are closed at once, and Back goes through them until then", async () => {
  const { address, short, swipe, told } = tab("?ver=avisos");
  for (const one of ["a", "b", "c"]) address.push(`?ver=avisos&abre=${one}`);
  await swipe();
  assert.deepEqual(told, ["?ver=avisos&abre=b"]);
  address.push("?ver=avisos");
  await tick();
  assert.deepEqual(short(), ["/antes/", "?ver=avisos"]);
});

test("the next one in the place of the one that is open is not a step, and closing it leads to the list too", async () => {
  const { address, short } = tab();
  address.push("?abre=a");
  address.replace("?abre=b");
  address.replace("");
  await tick();
  assert.deepEqual(short(), ["/antes/", ""]);
});

test("whoever arrived by a link to something open sees the list on closing, and is still in the application", async () => {
  const { address, short } = tab("?abre=a");
  address.push("");
  assert.deepEqual(short(), ["/antes/", ""]);
  const other = tab("?abre=a");
  other.address.push("?abre=b");
  other.address.push("");
  await tick();
  assert.deepEqual(other.short(), ["/antes/", ""], "also after opening another one from there");
});

test("something open over another open thing goes back to that one", async () => {
  const names = ["abre", "aprobar"], { address, short } = tab("", names);
  for (const to of ["?aprobar=1", "?aprobar=1&abre=a", "?aprobar=1&abre=b", "?aprobar=1"]) address.push(to);
  await tick();
  assert.deepEqual(short(), ["/antes/", "", "?aprobar=1"]);
  address.push("");
  await tick();
  assert.deepEqual(short(), ["/antes/", ""]);
  const linked = tab("?aprobar=1&abre=a", names);
  linked.address.push("?aprobar=1");
  linked.address.push("");
  assert.deepEqual(linked.short(), ["/antes/", ""]);
});

test("another view, a filter or a period go on being steps, and what was changed with something open stays in the list", async () => {
  const { address, short } = tab();
  address.push("?ver=avisos");
  address.push("?ver=avisos&abre=a");
  address.push("?ver=luego");
  assert.deepEqual(short(), ["/antes/", "", "?ver=avisos", "?ver=avisos&abre=a", "?ver=luego"]);
  const client = tab("", ["cliente"]);
  client.address.push("?cliente=a");
  client.address.replace("?cliente=a&buscar=cal");
  client.address.push("?cliente=a&buscar=cal&periodo=month");
  client.address.push("?buscar=cal&periodo=month");
  await tick();
  assert.deepEqual(client.short(), ["/antes/", "?buscar=cal&periodo=month"]);
  assert.deepEqual(client.told, []);
});

test("what opens over another view gives that view back when it is closed, and what it saves stays where it is", async () => {
  const { address, short, told } = tab("?ver=avisos", ["nuevo"]);
  address.push("?nuevo=1");
  address.push("");
  assert.equal(address.search(), "?ver=avisos", "the page knows at once where it goes");
  await tick();
  assert.deepEqual([short(), told], [["/antes/", "?ver=avisos"], ["?ver=avisos"]]);
  address.push("?nuevo=1");
  address.replace("");
  await tick();
  assert.deepEqual(short(), ["/antes/", "?ver=avisos", ""]);
});

test("what is opened before the browser has gone back is opened over the list", async () => {
  const { address, short } = tab();
  address.push("?abre=a");
  address.push("");
  address.push("?abre=b");
  assert.equal(address.search(), "?abre=b");
  await tick();
  assert.deepEqual(short(), ["/antes/", "", "?abre=b"]);
  address.push("");
  await tick();
  assert.deepEqual(short(), ["/antes/", ""]);
});

test("a browser that does not go back leaves the list in its place", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { address, short } = tab("", ["abre"], { deaf: true });
  address.push("?abre=a");
  address.push("");
  t.mock.timers.tick(1000);
  assert.deepEqual(short(), ["/antes/", "", ""]);
  address.push("?abre=b");
  assert.deepEqual(short(), ["/antes/", "", "", "?abre=b"]);
});

test("a link to a place of what is open is closed with it", async () => {
  const { address, short, link, swipe } = tab();
  address.push("?abre=mapa");
  link("#app-crm");
  address.push("");
  await tick();
  assert.deepEqual(short(), ["/antes/", ""]);
  address.push("?abre=mapa");
  link("#app-crm");
  await swipe();
  assert.deepEqual(short(), ["/antes/", "", "?abre=mapa"], "and Back returns to its beginning");
  address.push("");
  await tick();
  assert.deepEqual(short(), ["/antes/", ""]);
});

test("the address it is at already is not a step", () => {
  const { address, short } = tab("?abre=a");
  address.push("?abre=a");
  assert.deepEqual(short(), ["/antes/", "?abre=a"]);
});

test("the list comes back where it was, closing it and going back, and a row opened further down is in sight", async () => {
  const { address, stage, page, swipe } = tab();
  for (const close of [() => address.push(""), swipe]) {
    Object.assign(stage, { scrollTop: 400 });
    Object.assign(page, { scrollTop: 90 });
    address.push("?abre=a");
    stage.scrollTop = page.scrollTop = 0;
    address.push("?abre=b");
    if (close === swipe) await swipe();
    await close();
    await tick();
    assert.deepEqual([stage.scrollTop, page.scrollTop], [400, 90]);
  }
  let seen = 0;
  document.activeElement = { closest: () => ({ getBoundingClientRect: () => ({ top: 1200, bottom: 1260 }), scrollIntoView: () => seen++ }) };
  address.push("?abre=c");
  address.push("");
  await tick();
  assert.ok(seen > 0);
});

test("a campaign of Plan is in the fragment, and its address says the month that its list does not need", async () => {
  const plan = tab("", ["#"], { bare: (to) => planAddress(to, { ...planState(to), open: null }) }), to = (change) => planAddress(location.href, { ...planState(location.href), ...change });
  plan.address.push(to({ open: "one" }));
  assert.match(plan.short().at(-1), /^\?month=\d{4}-\d{2}#campaign-one$/);
  plan.address.push(to({ open: null }));
  await tick();
  assert.deepEqual(plan.short(), ["/antes/", ""]);
  const linked = tab(plan.whole().at(-1), ["#"], { bare: (to) => planAddress(to, { ...planState(to), open: null }) });
  linked.address.push(planAddress(location.href, { ...planState(location.href), open: null }));
  assert.deepEqual(linked.short(), ["/antes/", ""]);
});

test("no other page of the frame writes its own steps", async () => {
  const at = new URL("../public/_frame/v1/", import.meta.url), own = [];
  for (const name of await readdir(at)) if (name.endsWith(".js") && /\.pushState/.test(await readFile(new URL(name, at), "utf8"))) own.push(name);
  // Nothing opens over a list in these: they only have views, filters or periods.
  assert.deepEqual(own.sort(), ["company.js", "page.js", "results.js", "tray.js"]);
});
