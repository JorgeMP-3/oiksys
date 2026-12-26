import test from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { cp, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { tempDir } from "../test-support/tmp.mjs";
import { MATRIX, loadMatrix, publicRoles, validateMatrix } from "../src/installation-roles.mjs";
import { AccessStore } from "../src/access.mjs";
import { descriptor, SettingsStore } from "../src/admin-settings.mjs";

const matrix = {
  version: 1, departments: ["repair"], administrators: ["admin"],
  sections: [{ id: "home", label: "Inicio", group: "general", status: "ready", icon: "home" }],
  roles: [
    { id: "admin", label: "Dirección", access: { home: "full" } },
    { id: "repair", label: "Reparación", access: { home: "full" } },
    { id: "client", label: "Invitado", access: {} },
  ],
};

test("only an absent legacy matrix gets the example defaults", async t => {
  const file = join(await tempDir(t, "roles-"), "roles.json");
  assert.deepEqual(loadMatrix(file), MATRIX);
  await writeFile(file, "{");
  assert.throws(() => loadMatrix(file), SyntaxError);
  for (const change of [
    m => m.roles.push(m.roles[0]), m => m.roles.pop(), m => m.sections.push(m.sections[0]),
    m => m.roles[1].access.home = "yes", m => m.roles[1].access.studio = "full",
    m => m.roles[1].id = "constructor", m => m.administrators.push("client"),
    m => m.sections.push({ id: "bad", label: "X", status: "module", href: "//away.example" }),
  ]) {
    const value = structuredClone(matrix); change(value);
    assert.throws(() => validateMatrix(value), /roles.json/);
  }
});

test("removed sections cannot be revived by old overrides or new writes", async () => {
  const store = new AccessStore({ query: async () => [{ role: "repair", section: "paid", level: "full" }] }, matrix);
  assert.deepEqual((await store.matrix()).repair, { home: "full" });
  assert.equal((await store.update({ can_manage_roles: true }, { version: 0, changes: [{ role: "repair", section: "paid", level: "full" }] })).status, 400);
  const settings = new SettingsStore({ query: async () => [{ key: "administran.roles", value: '["removed"]' }] }, matrix);
  assert.deepEqual((await settings.values())["administran.roles"], []);
  assert.deepEqual(descriptor(matrix).find(s => s.key === "administran.roles").default, ["admin"]);
});

test("the server, browser, profile proposals and plugin lists share one installation", async t => {
  const dir = await tempDir(t, "roles-build-");
  await cp("deploy/example", dir, { recursive: true });
  const plugins = JSON.parse(await readFile(join(dir, "roles-plugins.json"), "utf8"));
  plugins.manifest.roles = Object.fromEntries(matrix.roles.map(({ id }) => [id, { install: [], pending: [] }]));
  await writeFile(join(dir, "roles-plugins.json"), JSON.stringify(plugins));
  await writeFile(join(dir, "roles.json"), JSON.stringify(matrix));
  await promisify(execFile)(process.execPath, ["--input-type=module", "-e", `
    import assert from "node:assert/strict";
    import { build } from "./src/build.mjs";
    import { validateProfile } from "./src/profile.mjs";
    assert.equal(validateProfile({ proposed_role: "repair" }).proposed_role, "repair");
    assert.throws(() => validateProfile({ proposed_role: "studio" }));
    await build(process.argv[1]);
  `, join(dir, "dist")], { env: { ...process.env, OIKSYS_INSTALLATION_DIR: dir } });
  assert.deepEqual(JSON.parse(await readFile(join(dir, "dist/roles.json"), "utf8")), matrix);
  const { ROLES, DEPARTMENTS } = await import(join(dir, "dist/profile-model.js"));
  assert.deepEqual(ROLES, { admin: "Dirección", repair: "Reparación" });
  assert.deepEqual(DEPARTMENTS, { repair: "Reparación" });
});

test("the tools in the menu of a role are told to nobody through /roles.json, and their order still counts", async t => {
  const { bff, publishTool, toolManifest, ANA, BEA, GUEST } = await import("../test-support/tools.mjs");
  const rolesMatrix = structuredClone(MATRIX);
  rolesMatrix.roles.find(r => r.id === "admin").menu = ["home", "tool:nominas", "clients"];
  const f = await bff(t, { rolesMatrix, buildPages: true });
  await writeFile(join(f.dist, "roles.json"), publicRoles(rolesMatrix));
  await f.server.db.run("DELETE FROM role_assignments WHERE user_id=$1", [BEA]);
  for (const who of [ANA, BEA, GUEST]) {
    const answer = await f.request("/roles.json", await f.signIn(who)), text = await answer.text();
    assert.equal(answer.status, 200);
    assert.doesNotMatch(text, /tool:|nominas/, who);
    assert.deepEqual(JSON.parse(text).roles.find(r => r.id === "admin").menu, ["home", "clients"]);
  }
  assert.deepEqual(rolesMatrix.roles.find(r => r.id === "admin").menu, ["home", "tool:nominas", "clients"], "the menu that the server writes keeps it");
});

test("Webs requires a current grant in the page, API, menu and views. A future section stays closed", async t => {
  const { bff, ANA, BEA } = await import("../test-support/tools.mjs");
  const { sectionVisible } = await import("../public/_frame/v1/menu-model.js");
  const { entryVisible } = await import("../src/views.mjs");
  const rolesMatrix = structuredClone(MATRIX), row = rolesMatrix.roles.find(r => r.id === "paid");
  row.access.webs = "none";
  rolesMatrix.sections.find(s => s.id === "studio").status = "soon";
  const f = await bff(t, { rolesMatrix, buildPages: true });
  const denied = await f.signIn(ANA), member = await f.signIn(BEA);
  await f.server.db.run("DELETE FROM role_assignments WHERE user_id=$1", [BEA]);
  const user = { role: "paid", is_guest: false };
  for (const id of ["webs", "studio"]) {
    assert.equal(f.server.roleStore.canSee(user, id), false);
    assert.equal(entryVisible(rolesMatrix, user, row.access, id), false);
    assert.equal(sectionVisible(rolesMatrix, user, user.role, id), false);
  }
  for (const path of ["/next/webs/", "/api/webs", "/api/sections/studio"])
    assert.equal((await f.request(path, denied)).status, 403, path);
  for (const path of ["/webs/", "/next/webs/", "/next/webs/index.html"]) {
    const response = await f.request(path, denied, { headers: { accept: "text/html" } });
    assert.equal(response.status, 403);
    assert.equal(response.headers.get("cache-control"), "private, no-store");
    assert.match(await response.text(), /No tienes permiso para entrar aquí/);
  }
  assert.equal((await f.request("/webs/", member)).headers.get("location"), "/next/webs/");
  assert.equal((await f.request("/api/webs", member)).status, 200);
  assert.equal((await f.request("/api/sections/studio", member)).status, 403);
});

test("old profile proposals can be read and replaced without losing preferences or accepting retired options", async t => {
  const { bff, ANA } = await import("../test-support/tools.mjs");
  const { handleProfile } = await import("../src/profile.mjs");
  const f = await bff(t), db = f.server.db, cookie = await f.signIn(ANA);
  const old = { proposed_role: "retired", proposed_department: "retired", theme: "dark", status: "complete" };
  await db.run("INSERT INTO profiles VALUES ($1,$2,0)", [ANA, JSON.stringify(old)]);
  const response = await f.request("/api/profile", cookie);
  assert.equal(response.status, 200);
  const { profile } = await response.json();
  assert.deepEqual([profile.proposed_role, profile.proposed_department, profile.theme], [null, null, "dark"]);
  const patch = body => handleProfile({ db, userId: ANA, method: "PATCH", body });
  assert.equal((await patch({ proposed_role: "retired" })).status, 400);
  const saved = await patch({ proposed_role: "paid" });
  assert.equal(saved.status, 200);
  assert.deepEqual([saved.body.profile.theme, saved.body.profile.proposed_department], ["dark", null]);
});

test("custom names, a new area and a module without a description are consistent across both written guides", async () => {
  const { SITE } = await import("../src/installation.mjs");
  const { menuFor } = await import("../public/_frame/v1/menu-model.js");
  const { firstDayGuidePage } = await import("../src/render-frame-first-day.mjs");
  const { interfaceGuidePage } = await import("../src/render-frame-guide.mjs");
  const custom = structuredClone(matrix);
  custom.sections.push({ id: "plan", label: "Agenda", status: "ready" },
    { id: "paid", label: "Publicidad", status: "ready" },
    { id: "parts", label: "Recambios", status: "module", href: "/parts/" });
  custom.areas = [{ id: "sales", label: "Ventas", entries: ["paid", "parts"] }];
  Object.assign(custom.roles[0].access, { plan: "full", paid: "full", parts: "full" });
  validateMatrix(custom);
  const menu = menuFor({ matrix: custom, user: { role: "admin" }, plane: SITE.installation.plane,
    labels: { plan: "old", paid: "old" } });
  assert.equal(menu.top[1].label, "Agenda");
  assert.deepEqual(menu.areas[0].items.map(item => item.label), ["Publicidad", "Recambios", "Plane"]);
  for (const render of [firstDayGuidePage, interfaceGuidePage]) {
    const html = render({ site: SITE, matrix: custom, lockup: "" });
    // The guide of the first day names the applications; the one that says where each thing was, every page. The menu a
    // person has now has no areas, and none of them names one.
    for (const name of ["Agenda", "Publicidad"]) assert.equal(html.includes(name), render === interfaceGuidePage, name);
    assert.doesNotMatch(html, /Ventas/);
    assert.match(html, /Recambios/);
    assert.doesNotMatch(html, /Estudio y Paid Media|undefined|\{(?:ads|boards|crm|administration|plan|paid|studio)\}/);
  }
  custom.areas = [];
  assert.ok(menuFor({ matrix: custom, user: { role: "admin" }, plane: SITE.installation.plane }).top.some(entry => entry.id === "plane"));
});
