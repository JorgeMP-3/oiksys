// The menu of a team member without a role: besides the entries everybody has, Anuncios, CRM and Tableros when their
// own grants (GET /api/bff/v1/my-permissions, oiksys.bff-my-permissions.v1) let them read that app. With a role, or
// for a guest, nothing changes and nothing more is asked. The rule is checked on menu-model.js; the built shell.js
// runs against a fake page for the request it makes and the menu it draws.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import { dirname, join } from "node:path";
import test from "node:test";
import { build } from "../test-support/build.mjs";
import { tempDir } from "../test-support/tmp.mjs";
import { all, copyScripts, fakePage, settled } from "../test-support/frame-page.mjs";
import { APP_OF, menuFor, readableApps, sectionVisible } from "../public/_frame/v1/menu-model.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const matrix = JSON.parse(await readFile(join(root, "content/roles.json"), "utf8"));
const MINE = "/api/bff/v1/my-permissions";
const grant = (all, clients = []) => ({ all, clients }), none = grant(false);
const answer = (apps) => ({ schema_version: "oiksys.bff-my-permissions.v1", apps });
const app = (id, read, per_client = true) => ({ id, per_client, actions: { leer: read, editar: none, borrar: none } });
const ALL_THREE = answer([app("plane", none), app("anuncios", grant(false, ["cl_a"])), app("crm", grant(true)), app("tableros", grant(true), false), app("mcp", none, false)]);
const TODAY = ["home", "results", "studio", "paid", "webs"];
const ids = (menu) => [...menu.top, ...menu.areas.flatMap((area) => area.items), ...menu.foot].map((item) => item.id).filter((id) => id !== "clients");

test("readableApps: only reading, for every client or for at least one; anything else is nothing", () => {
  assert.deepEqual([...readableApps(ALL_THREE)].sort(), ["anuncios", "crm", "tableros"]);
  // Editing or deleting without reading, a global grant that is off without clients, and the other apps: nothing.
  assert.deepEqual([...readableApps(answer([{ id: "anuncios", per_client: true, actions: { leer: none, editar: grant(true), borrar: grant(true) } },
    app("crm", grant(false, [])), app("tableros", grant(false), false), app("plane", grant(true)), app("mcp", grant(true), false)]))], []);
  assert.deepEqual([...readableApps(answer([app("crm", grant(false, ["cl_b", "cl_c"]))]))], ["crm"]);
  // Not the contract's answer: nothing is guessed.
  for (const body of [null, undefined, {}, "x", { apps: ALL_THREE.apps }, { schema_version: "oiksys.bff-my-tools.v1", apps: ALL_THREE.apps }, answer("no"),
    answer([null, { id: "anuncios" }, { id: "crm", actions: { leer: { all: "true", clients: "cl_a" } } }])]) assert.deepEqual([...readableApps(body)], [], JSON.stringify(body));
});

test("without a role: the entries everybody has, plus each app the person may read; with a role or as a guest, those of the role", () => {
  const user = { role: null, is_guest: false };
  assert.deepEqual(ids(menuFor({ matrix, user })).sort(), [...TODAY].sort());
  assert.deepEqual(ids(menuFor({ matrix, user, readable: new Set() })).sort(), [...TODAY].sort());
  for (const [section, appId] of Object.entries(APP_OF)) {
    assert.deepEqual(ids(menuFor({ matrix, user, readable: new Set([appId]) })).sort(), [...TODAY, section].sort(), appId);
    assert.equal(sectionVisible(matrix, user, null, section, new Set([appId])), true, section);
    assert.equal(sectionVisible(matrix, user, null, section), false, section);
  }
  // In the area of their department, in the menu's order.
  const paid = menuFor({ matrix, user, readable: readableApps(ALL_THREE) }).areas.find((area) => area.id === "paid");
  assert.deepEqual(paid.items.map((item) => [item.id, item.href]), [["paid", "/#paid"], ["ads", "/anuncios/"], ["boards", "/tableros/"], ["results", "/#results"], ["crm", "/crm/"]]);
  // A grant does not open what is not an app of the menu, nor what the matrix says is coming.
  assert.equal(sectionVisible(matrix, user, null, "plan", new Set(["anuncios", "crm", "tableros", "plane"])), false);
  const soon = { ...matrix, sections: matrix.sections.map((s) => (s.id === "crm" ? { ...s, status: "soon" } : s)) };
  assert.equal(sectionVisible(soon, user, null, "crm", new Set(["crm"])), false);
  // A role, or a guest: exactly as without grants.
  const readable = readableApps(ALL_THREE);
  const people = [...matrix.roles.map((r) => ({ role: r.id, is_guest: r.id === "client" })), { role: undefined, is_guest: true }, { role: null, is_guest: true }];
  for (const person of people) assert.deepEqual(ids(menuFor({ matrix, user: person, readable })), ids(menuFor({ matrix, user: person })), `${person.role} ${person.is_guest}`);
  assert.deepEqual(ids(menuFor({ matrix, user: { role: "agile" }, readable })).filter((id) => Object.hasOwn(APP_OF, id)), ["crm"]);
});

// ── The built shell.js on a fake page ────────────────────────────────────────────────────────────────────────
test("the frame without a role asks for the person's grants once, with a short limit, and the menu follows them", async (t) => {
  const dist = await tempDir(t, "frame-no-role-dist-");
  await build(dist);
  const saved = AbortSignal.timeout;
  t.after(() => { AbortSignal.timeout = saved; for (const name of ["document", "matchMedia", "addEventListener", "localStorage", "location", "fetch"]) delete globalThis[name]; });
  // The limit of each read, and a way to make it run out now.
  const limits = [];
  AbortSignal.timeout = (ms) => { const control = new AbortController(); limits.push({ ms, out: () => control.abort(new DOMException("timeout", "TimeoutError")) }); return control.signal; };
  async function started(user) {
    const copy = await tempDir(t, "frame-no-role-");
    await copyScripts(dist, copy);
    limits.length = 0;
    const page = fakePage({ matrix });
    const shell = await import(pathToFileURL(join(copy, "_frame/v1/shell.js")).href);
    assert.ok(await shell.startFrame({ session: { user: { id: "1", display_name: "Ana Sinrol", is_guest: false, ...user }, capabilities: {} } }));
    await settled();
    page.mine = () => page.asked.filter((request) => request.url === MINE);
    page.links = () => all(page.parts.get("[data-ok-menu]"), (node) => node.tagName === "A").map((a) => a.getAttribute("href"));
    page.menuReady = shell.menuReady;
    return page;
  }
  const drawn = async (page) => (await page.menuReady, page.links());

  await t.test("with grants to read the three apps: their entries, and Inicio gets the same menu", async () => {
    const page = await started({ role: null });
    assert.equal(page.mine().length, 1);
    const limit = limits.find((one) => one.ms <= 5_000);
    assert.ok(limit, `a short limit, got ${limits.map((one) => one.ms)}`);
    // The menu waits for the answer: nothing drawn yet.
    assert.equal(page.links().length, 0);
    page.mine()[0].answer(200, ALL_THREE);
    await settled();
    const links = await drawn(page);
    for (const href of ["/anuncios/", "/crm/", "/tableros/"]) assert.ok(links.includes(href), `${href} in ${links}`);
    const menu = await page.menuReady;
    assert.deepEqual(menu.areas.find((area) => area.id === "paid").items.map((item) => item.id), ["paid", "ads", "boards", "results", "crm"]);
  });

  await t.test("with only one app readable: only that entry", async () => {
    const page = await started({ role: null });
    page.mine()[0].answer(200, answer([app("anuncios", none), app("crm", grant(false, [])), app("tableros", grant(false, ["cl_a"]), false)]));
    await settled();
    const links = await drawn(page);
    assert.deepEqual(["/anuncios/", "/crm/", "/tableros/"].filter((href) => links.includes(href)), ["/tableros/"]);
  });

  for (const [what, fail] of [["a 503", (request) => request.answer(503, { error: { code: "unavailable" } })], ["a network failure", (request) => request.fail()],
    ["an answer that is late", () => limits.find((one) => one.ms <= 5_000).out()], ["an answer that is not the contract's", (request) => request.answer(200, { apps: ALL_THREE.apps })]]) {
    await t.test(`${what}: the menu without the grants, never a broken one`, async () => {
      const page = await started({ role: null });
      fail(page.mine()[0]);
      await settled();
      const links = await drawn(page);
      assert.ok(links.length >= 4, `drawn: ${links}`);
      for (const href of ["/anuncios/", "/crm/", "/tableros/"]) assert.ok(!links.includes(href), href);
      assert.equal(page.parts.get("[data-ok-menu]").getAttribute("aria-busy"), null);
    });
  }

  await t.test("with a role: no new request, the menu of the role", async () => {
    const page = await started({ role: "paid" });
    assert.equal(page.mine().length, 0);
    const links = await drawn(page);
    for (const href of ["/anuncios/", "/crm/", "/tableros/"]) assert.ok(links.includes(href), href);
    const agile = await started({ role: "agile" });
    assert.equal(agile.mine().length, 0);
    assert.deepEqual(["/anuncios/", "/crm/", "/tableros/"].filter((href) => agile.links().includes(href)), ["/crm/"]);
  });
});
