// Mi perfil (oiksys-frame.v1): what a person can see of what OikSys keeps about them, and delete it; and «Quién ve
// qué», the sections of each role for anybody of the team to read. The page runs in a browser over the real BFF.
import assert from "node:assert/strict";
import test from "node:test";
import { build } from "../test-support/build.mjs";
import { tempDir } from "../test-support/tmp.mjs";
import { ANA, bff } from "../test-support/tools.mjs";
import { PUBLIC_ORIGIN } from "../src/oauth-client.mjs";
import { profilePage } from "../src/render-frame.mjs";
import { MATRIX } from "../src/installation-roles.mjs";
import { menuFor, sectionName } from "../public/_frame/v1/menu-model.js";
import { storedOf } from "../public/_frame/v1/profile-model.js";
import { emptyProfile } from "../public/profile-model.js";
import T from "../public/_frame/v1/es.js";

const browserModule = process.env.PROFILE_BROWSER_MODULE;
const site = { installation: { name: "Empresa Ejemplo", theme: "company", plane: "https://plane.example" } };
const PROFILE = { ...emptyProfile(), status: "complete", proposed_role: "studio", proposed_department: "paid", theme: "dark", background: "warm", apps: ["plane", "crm"], interests: ["clientes"], block_order: ["alerts", "today"], dismissed: ["app:mcp", "news:0123456789abcdef"] };

test("what is stored, whole and in words: nothing of it is left out, and an unknown choice is shown as it is", () => {
  assert.deepEqual(storedOf(PROFILE), [["role", ["Estudio"]], ["department", ["Paid Media"]], ["theme", ["Oscuro"]], ["background", ["Gris cálido"]], ["apps", ["Plane", "CRM"]],
    ["interests", ["Clientes y ventas"]], ["blocks", ["Alertas de los anuncios", "Hoy"]], ["dismissed", ["2"]]].map(([id, values]) => ({ id, values })));
  for (const nothing of [null, undefined, "x"]) assert.equal(storedOf(nothing), null);
  assert.deepEqual(storedOf({ ...emptyProfile(), proposed_role: "retired", apps: ["gone"] }).filter(({ values }) => values.length).map(({ id, values }) => [id, values]), [["role", ["retired"]], ["theme", ["Claro"]], ["background", ["Gris neutro"]], ["apps", ["gone"]]]);
  // Every field of the document has its row, except the two that say nothing of the person.
  const named = { proposed_role: "role", proposed_department: "department", theme: "theme", background: "background", apps: "apps", interests: "interests", block_order: "blocks", dismissed: "dismissed" };
  assert.deepEqual(Object.keys(emptyProfile()).filter((key) => !Object.hasOwn(named, key)), ["version", "status"]);
  assert.deepEqual(Object.values(named).sort(), Object.keys(T.stored.rows).sort());
});

// The table as the page has it: { role label: { section: text } }.
const tableOf = (html) => {
  const text = (cell) => cell.replace(/<[^>]*>/g, ""), part = html.slice(html.indexOf("data-ok-who-sees")), rows = [...part.slice(0, part.indexOf("</table>")).matchAll(/<tr role="row">(.*?)<\/tr>/gs)].map(([, row]) => [...row.matchAll(/<t[hd][^>]*>(.*?)<\/t[hd]>/gs)].map(([, cell]) => text(cell)));
  const [head, ...body] = rows;
  return Object.fromEntries(body.map(([role, ...cells]) => [role, Object.fromEntries(cells.map((cell, i) => [head[i + 1], cell]))]));
};

test("«Quién ve qué» says of each role what its menu has, with what a partial access means", () => {
  const table = tableOf(profilePage({ site, lockup: "", matrix: MATRIX }));
  const team = MATRIX.roles.filter((role) => role.id !== "client"), open = MATRIX.sections.filter((section) => section.id !== "home" && section.status !== "soon");
  assert.deepEqual(Object.keys(table), team.map((role) => role.label), "every role of the team; a client has a page of their own");
  for (const role of team) {
    const menu = menuFor({ matrix: MATRIX, user: { role: role.id, is_guest: false, can_manage_roles: MATRIX.administrators.includes(role.id) } });
    const seen = [menu.top, menu.foot, ...menu.areas.map((area) => area.items)].flat().map((item) => item.id);
    assert.deepEqual(Object.keys(table[role.label]), open.map((section) => sectionName(MATRIX, section)));
    for (const section of open) assert.equal(table[role.label][sectionName(MATRIX, section)] !== T.whoSees.levels.none, seen.includes(section.id), `${role.id} · ${section.id}`);
  }
  // An installation of its own: the meaning of a partial access, a level it does not say, and text that is only text.
  const own = { version: 1, administrators: [], sections: [{ id: "home", label: "Inicio", status: "ready" }, { id: "results", label: "Resultados", status: "ready" }, { id: "team", label: "Equipo", status: "soon" }, { id: "administration", label: "Administración", status: "module", href: "/equipo/" }],
    roles: [{ id: "a", label: "Uno <b>", access: { results: "partial", administration: "full" }, partial: { results: "Solo <los suyos>" } }, { id: "b", label: "Dos", access: { results: "todo" } }, { id: "client", label: "Cliente", access: { results: "full" } }] };
  const html = profilePage({ site, lockup: "", matrix: own });
  assert.deepEqual(tableOf(html), { "Uno &lt;b&gt;": { Resultados: "En parte: Solo &lt;los suyos&gt;", "Administración": "No" }, Dos: { Resultados: "No", "Administración": "No" } });
  assert.doesNotMatch(profilePage({ site, lockup: "" }), /data-ok-who-sees/, "without a matrix there is nothing to compare");
});

test("in a browser: somebody of the team reads who sees what, and sees and deletes what is stored about them", { skip: "the page of before; the one of the proposal is tested in profile-state, profile-rows and frame-entry" }, async (t) => {
  const { chromium } = await import(browserModule), browser = await chromium.launch({ headless: true });
  t.after(() => browser.close());
  const dist = await tempDir(t, "frame-profile-stored-");
  await build(dist);
  const f = await bff(t, { dist }), cookie = await f.signIn(ANA);
  const { csrf_token: csrf } = await (await f.request("/auth/session", cookie)).json();
  const write = { origin: PUBLIC_ORIGIN, "x-csrf-token": csrf, "content-type": "application/json" };
  const stored = async () => (await (await f.request("/api/profile", cookie)).json()).profile;
  for (const width of [1280, 360]) {
    assert.equal((await f.request("/api/profile", cookie, { method: "PUT", headers: write, body: JSON.stringify(PROFILE) })).status, 200);
    const context = await browser.newContext({ viewport: { width, height: 860 }, locale: "es-ES" }), page = await context.newPage(), asked = [], errors = [];
    let failing = 0;
    page.on("pageerror", (error) => errors.push(error.message));
    await context.route(f.base + "/**", async (route) => {
      const request = route.request(), url = new URL(request.url()), method = request.method();
      asked.push(`${method} ${url.pathname}`);
      if (method === "DELETE" && failing) return route.fulfill({ status: failing, json: { error: { code: "x" } } });
      const response = await f.request(url.pathname + url.search, failing === 401 ? "" : cookie, method === "GET" ? {} : { method, body: request.postData() ?? undefined, headers: { ...write, "x-csrf-token": await request.headerValue("x-csrf-token") } });
      return route.fulfill({ status: response.status, headers: Object.fromEntries(response.headers), body: Buffer.from(await response.arrayBuffer()) });
    });
    await page.goto(f.base + "/next/perfil/");
    const box = page.locator("[data-ok-stored]"), role = page.getByLabel(T.role.role, { exact: true }), button = (name) => box.getByRole("button", { name, exact: true });
    await button(T.stored.remove).waitFor();
    assert.deepEqual(await box.locator("dt").allTextContents(), Object.values(T.stored.rows));
    assert.deepEqual(await box.locator("dd").allTextContents(), ["Estudio", "Paid Media", "Oscuro", "Gris cálido", "Plane, CRM", "Clientes y ventas", "Alertas de los anuncios, Hoy", "2"]);
    assert.equal(asked.filter((one) => one === "GET /api/profile").length, 1, "one read for «Tu rol» and for what is stored");

    // Who sees what: folded, for somebody who administers nothing, and without asking Administración.
    const who = page.locator("[data-ok-who-sees]");
    assert.equal(await who.locator("table").isVisible(), false);
    await who.locator("summary").click();
    assert.equal(await who.getByRole("rowheader").count(), MATRIX.roles.length - 1);
    assert.equal(await who.getByRole("rowheader", { name: "Agile Coach" }).isVisible(), true);
    assert.deepEqual(asked.filter((one) => /admin\//.test(one)), []);
    assert.equal(await page.locator("[data-ok-view-as-section]").isVisible(), false);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${width}: no sideways scroll`);

    // Deleting asks first; «Cancelar» leaves everything as it was, with the focus where it came from.
    await button(T.stored.remove).click();
    assert.equal(await button(T.stored.confirm).evaluate((node) => node === document.activeElement), true);
    await button(T.stored.cancel).click();
    assert.equal(await button(T.stored.remove).evaluate((node) => node === document.activeElement), true);
    assert.deepEqual(await stored(), PROFILE);
    // A failure says so, keeps what is there and can be tried again.
    failing = 503;
    await button(T.stored.remove).click();
    await button(T.stored.confirm).click();
    await box.getByRole("alert").waitFor();
    assert.equal(await box.getByRole("alert").textContent(), T.stored.failed);
    failing = 0;
    await button(T.stored.confirm).click();
    await box.getByRole("status").waitFor();
    assert.equal(await box.innerText().then((text) => text.replace(/\s+/g, " ")), `${T.stored.removed} ${T.stored.nothing}`);
    assert.equal(await stored(), null);
    // «Tu rol» goes with it: no proposal, and the role who administers confirmed is as it was.
    assert.equal(await role.inputValue(), "");
    assert.match(await page.locator("[data-ok-role-form]").innerText(), /Confirmado\s+Paid Media/);
    // A new proposal is stored again, and it is seen here at once.
    await role.selectOption("agile");
    await page.getByRole("button", { name: T.role.save }).click();
    await button(T.stored.remove).waitFor();
    assert.equal(await box.locator("dd").first().textContent(), "Agile Coach");
    // The session ends while deleting: the sign-in takes the place of the page, and nothing of the person stays in it.
    failing = 401;
    await button(T.stored.remove).click();
    await button(T.stored.confirm).click();
    await page.locator("[data-ok-login-plane]").waitFor();
    assert.equal(new URL(page.url()).search, "?next=%2Fnext%2Fperfil%2F");
    assert.deepEqual([await box.count(), await page.locator("[data-ok-role-form]").count(), await page.locator(".ok-who, [data-ok-name]").count()], [0, 0, 0]);
    assert.deepEqual(errors, []);
    await context.close();
  }
});
