// What each role sees in the web: the frame's menu, the BFF's section APIs, its
// administration APIs and the module permissions a role template gives. The tables are written out on purpose: a
// change to content/roles.json, to the menu or to who administers by default that gives a role more fails here.
//
// What this does not claim: the matrix row is not the limit of a person's access. The role orders the view (menu and
// the BFF's own sections); what a person may read or do inside a module comes from the panel's permissions (templates
// and exceptions, oiksys.permisos.v1), which are independent of the row: a role whose row hides Anuncios can be
// granted anuncios/leer, and a role that shows it can have no grant. The BFF table below pins the 403 of the section
// and administration reads listed in it (not every route or method of /api/sections and /api/admin), and for an
// allowed read only that it is not refused: the fixture serves no Plane data.
//
// The roles are the ones of content/roles.json, the product's own matrix. An installation may bring another one
// (tests/installation-roles.test.mjs). «sin rol» is a person of the team with no role confirmed.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { bff, ANA, GUEST, OWNER } from "../test-support/tools.mjs";
import { testDb } from "../test-support/pg.mjs";
import { DEFAULT_ADMIN_ROLES } from "../src/admin-settings.mjs";
import { IDENTITY_MODULES } from "../src/identity/jwt.mjs";
import { PermissionsStore, APPS, ACTIONS, APP_ACTIONS } from "../src/permissions.mjs";
import { RoleStore, effectiveRole } from "../src/roles.mjs";
import { menuFor } from "../public/_frame/v1/menu-model.js";
import PAGES from "../public/_frame/v1/pages.js";

const matrix = JSON.parse(await readFile(new URL("../content/roles.json", import.meta.url), "utf8"));
const NONE = "(sin rol)", CLIENT_TEAM = "client (equipo)";

// The frame's menu of each role: above, each area with its entries (Plane where the installation has it), and the foot.
const MENU = {
  admin: { top: ["home", "tray", "plan", "clients"], studio: ["studio", "webs", "plane"], paid: ["paid", "ads", "boards", "results", "crm"], foot: ["administration"] },
  management: { top: ["home", "tray", "plan", "clients"], studio: ["studio", "webs", "plane"], paid: ["paid", "ads", "boards", "results", "crm"], foot: ["administration"] },
  studio: { top: ["home", "tray", "plan", "clients"], studio: ["studio", "webs", "plane"], paid: ["paid", "ads", "boards", "results", "crm"], foot: [] },
  paid: { top: ["home", "tray", "plan", "clients"], studio: ["studio", "webs", "plane"], paid: ["paid", "ads", "boards", "results", "crm"], foot: [] },
  accounts: { top: ["home", "tray", "plan", "clients"], studio: ["studio", "webs", "plane"], paid: ["paid", "ads", "boards", "results", "crm"], foot: [] },
  agile: { top: ["home", "tray", "clients"], studio: ["webs", "plane"], paid: ["results", "crm"], foot: [] },
  administration: { top: ["home", "tray", "clients"], studio: ["webs", "plane"], paid: ["crm"], foot: ["administration"] },
  client: { top: [], studio: [], paid: ["results"], foot: [] },
  // A stale client assignment on a team member cannot grant a section closed by the matrix.
  [CLIENT_TEAM]: { top: ["clients"], studio: [], paid: ["results"], foot: [] },
  [NONE]: { top: ["home", "tray", "clients"], studio: ["studio", "webs", "plane"], paid: ["paid", "results"], foot: [] },
};
// Who administers by default (setting administran.roles). Gerencia / CEO and Administración are in it: whoever gets one
// of those roles can change roles and permissions for everyone.
const ADMINISTER = ["admin", "management", "administration"];

// As /auth/session gives the person: can_manage_roles is the BFF's word on who administers.
const person = (role) => (role === NONE ? { id: "1", role: null, is_guest: false, can_manage_roles: false } : role === CLIENT_TEAM ? { id: "1", role: "client", is_guest: false, can_manage_roles: false }
  : { id: "1", role, is_guest: role === "client", can_manage_roles: ADMINISTER.includes(role) });
const menuOf = (role, readable) => {
  const menu = menuFor({ matrix, user: person(role), issues: true, pages: PAGES, plane: "https://plane.example", readable });
  const area = (id) => menu.areas.find((a) => a.id === id)?.items.map((item) => item.id) ?? [];
  return { top: menu.top.map((item) => item.id), studio: area("studio"), paid: area("paid"), foot: menu.foot.map((item) => item.id) };
};
const menuOfUser = (user) => {
  const menu = menuFor({ matrix, user, issues: true, pages: PAGES, plane: "https://plane.example" });
  const area = (id) => menu.areas.find((a) => a.id === id)?.items.map((item) => item.id) ?? [];
  return { top: menu.top.map((item) => item.id), studio: area("studio"), paid: area("paid"), foot: menu.foot.map((item) => item.id) };
};
const shown = (menu) => new Set(Object.values(menu).flat());

test("each role has its row, and there is no row too many", () => {
  assert.deepEqual(Object.keys(MENU).filter((id) => id !== NONE && id !== CLIENT_TEAM).sort(), matrix.roles.map((role) => role.id).sort());
});

test("the menu of each role, entry by entry", () => {
  for (const [role, expected] of Object.entries(MENU)) assert.deepEqual(menuOf(role), expected, role);
  // Every person of the team has Ayuda; a guest too, without Incidencias' team pages being any different.
  for (const role of Object.keys(MENU)) assert.ok(menuFor({ matrix, user: person(role), issues: true, pages: PAGES }).help.length > 0, role);
});

test("nobody sees in the menu a section their role has as «none», and «Sin acceso» exists for each module", () => {
  const modules = matrix.sections.filter((s) => s.status === "module");
  for (const role of matrix.roles) {
    const menu = shown(menuOf(role.id));
    for (const section of matrix.sections) {
      if (section.status === "soon") { assert.ok(!menu.has(section.id), `${role.id} · ${section.id}: in preparation`); continue; }
      // Administración is for who administers, whatever level the row gives («partial» for Cuentas and Agile Coach).
      if (section.id === "administration") assert.equal(menu.has("administration"), ADMINISTER.includes(role.id), `${role.id} · administration`);
      else assert.equal(menu.has(section.id), ["full", "partial"].includes(role.access[section.id]), `${role.id} · ${section.id} (${role.access[section.id]})`);
    }
  }
  // Each module the menu can open has its «Sin acceso» page, where the BFF sends a navigation without the permission.
  for (const section of modules) assert.ok(Object.hasOwn(IDENTITY_MODULES, section.href.slice(1, -1)), section.id);
  // The modules sign an identity only for the team: a guest never reaches a module, whatever the matrix says.
  for (const [module, kinds] of Object.entries(IDENTITY_MODULES)) assert.deepEqual([...kinds], ["team"], module);
});

test("without a role, the menu only grows with what their permissions let them read; with a role or as a guest, nothing", () => {
  const all = new Set(["anuncios", "crm", "tableros"]);
  assert.deepEqual(menuOf(NONE, all), { ...MENU[NONE], paid: ["paid", "ads", "boards", "results", "crm"] });
  assert.deepEqual(menuOf(NONE, new Set(["crm"])), { ...MENU[NONE], paid: ["paid", "results", "crm"] });
  for (const role of matrix.roles.map((r) => r.id)) assert.deepEqual(menuOf(role, all), MENU[role], role);
});

test("who administers by default: «Administrador», «Gerencia / CEO» and «Administración», and nobody else", () => {
  assert.deepEqual([...DEFAULT_ADMIN_ROLES].sort(), [...ADMINISTER].sort());
  for (const role of [...matrix.roles.map((r) => r.id), null]) {
    const team = effectiveRole({ id: "x", is_guest: false }, role, new Set());
    assert.equal(team.can_manage_roles, ADMINISTER.includes(role), String(role));
  }
  // A guest never administers, whatever role a row gives them; the owner always does.
  assert.equal(effectiveRole({ id: "x", is_guest: true }, "admin", new Set()).can_manage_roles, false);
  assert.equal(effectiveRole({ id: "x", is_guest: false }, null, new Set(["x"])).can_manage_roles, true);
  // The menu shows Administración to exactly those who administer: nobody gets an entry that answers «Sin acceso».
  // It follows the session (can_manage_roles), not the row: who administers is a setting (administran.roles).
  for (const role of Object.keys(MENU)) assert.equal(MENU[role].foot.includes("administration"), ADMINISTER.includes(role), role);
  const foot = (user) => menuFor({ matrix, user, pages: PAGES }).foot.map((item) => item.id);
  assert.deepEqual(foot({ id: "1", role: "studio", is_guest: false, can_manage_roles: true }), ["administration"], "a role the settings give the administration to");
  assert.deepEqual(foot({ id: "1", role: "management", is_guest: false, can_manage_roles: false }), [], "a role the settings take it from");
  assert.deepEqual(foot({ id: "1", role: "admin", is_guest: false }), [], "without the word of the BFF, it is not shown");
});

test("the BFF: each role gets from the sections and the administration what its row says, and nothing more", async (t) => {
  const { server, signIn, request } = await bff(t);
  // A section of the API is gated by the matrix section it serves.
  const API = { results: "results", studio: "studio", paid: "paid", today: "home", notices: "home", plan: "home", planner: "plan" };
  const ADMIN_API = ["/api/admin/permisos", "/api/admin/access", "/api/admin/roles", "/api/admin/people", "/api/admin/audit", "/api/admin/config"];
  const cases = [...matrix.roles.filter((r) => r.id !== "client").map((r) => [r.id, ANA]), [NONE, ANA], [CLIENT_TEAM, ANA], ["client", GUEST]];
  for (const [role, id] of cases) {
    if (id === ANA) {
      await server.db.run("DELETE FROM role_assignments WHERE user_id=$1", [ANA]);
      if (role !== NONE) await server.db.run("INSERT INTO role_assignments VALUES ($1, $2, $3, 0)", [ANA, role === CLIENT_TEAM ? "client" : role, OWNER]);
    }
    const cookie = await signIn(id);
    const me = await (await request("/auth/session", cookie)).json();
    assert.equal(me.user.role ?? NONE, role === CLIENT_TEAM ? "client" : role, `${role}: the session says its role`);
    assert.equal(me.user.is_guest === true, id === GUEST, `${role}: guest`);
    // The session's own person gives the menu of the table: what the frame draws is what this role may open.
    if (id === ANA) assert.deepEqual(menuOfUser(me.user), MENU[role], `${role}: the menu of its session`);
    assert.equal(me.user.can_manage_roles === true, ADMINISTER.includes(role), `${role}: administers`);
    const menu = shown(MENU[role]);
    for (const [path, section] of Object.entries(API)) {
      const status = (await request(`/api/sections/${path}`, cookie)).status;
      // Allowed: the BFF goes on to Plane (which the fixture does not serve); denied: 403 before asking anyone.
      const allowed = section === "home" ? menu.has("home") : menu.has(section);
      assert.equal(status === 403, !allowed, `${role} · /api/sections/${path} → ${status}`);
    }
    for (const path of ADMIN_API) {
      const status = (await request(path, cookie)).status;
      assert.equal(status === 200, ADMINISTER.includes(role), `${role} · ${path} → ${status}`);
      if (!ADMINISTER.includes(role)) assert.equal(status, 403, `${role} · ${path}`);
    }
  }
});

test("the permission templates: from the factory the team may only connect an agent to read; with templates, each role only its own", async (t) => {
  const db = await testDb(t), roles = new RoleStore(db, matrix, ["00000000-0000-4000-8000-0000000000aa"]);
  const OWN = "00000000-0000-4000-8000-0000000000aa", id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
  const team = matrix.roles.filter((r) => r.id !== "client").map((r, n) => ({ role: r.id, user: id(n + 1) }));
  const none = id(90), guest = id(91);
  await roles.seen({ id: OWN, display_name: "Dueña", is_guest: false });
  for (const { user } of team) await roles.seen({ id: user, display_name: "Persona", is_guest: false });
  await roles.seen({ id: none, display_name: "Sin rol", is_guest: false });
  await roles.seen({ id: guest, display_name: "Cliente", is_guest: true });
  for (const { role, user } of team) await db.run("INSERT INTO role_assignments VALUES ($1, $2, $3, 0)", [user, role, OWN]);
  const store = new PermissionsStore(db, matrix, roles, () => 1000);
  const everyone = [...team.map(({ user }) => user), none, guest];
  // As a new installation starts (permisos.v1: deny by default). What the team has opens no data by itself.
  const start = (user, app, action) => user !== guest && app === "mcp" && action === "leer";
  for (const user of everyone) for (const app of APPS) for (const action of (APP_ACTIONS[app.id] ?? ACTIONS))
    assert.equal((await store.check(user, app.id, action)).permitido, start(user, app.id, action), `${user} · ${app.id} · ${action}`);
  // A template per role, each on its own pair of app and action (no two roles share one): nobody gets another role's,
  // nor the person without a role or the guest anyone's. All of them with the list «Clientes», which is the limit of
  // the applications by client.
  const list = (user, app, action) => app === "clientes" && action === "leer" && team.some((one) => one.user === user);
  const pairs = APPS.flatMap(app => (APP_ACTIONS[app.id] ?? ACTIONS).map(action => ({ app: app.id, action })))
    .filter(({ app, action }) => app !== "clientes" || action !== "leer");
  const grants = team.map(({ role }, n) => ({ kind: "rol", role, ...pairs[n], clients: "*" }));
  assert.equal(new Set(grants.map((g) => `${g.app}:${g.action}`)).size, grants.length, "each role, a different grant");
  const owner = { id: OWN, is_owner: true, role: "admin", can_manage_roles: true };
  const as = (tx) => roles.effective({ id: OWN, is_guest: false }, tx);
  const lists = team.map(({ role }) => ({ kind: "rol", role, app: "clientes", action: "leer", clients: "*" }));
  assert.equal((await store.update(owner, { version: 0, changes: [...lists, ...grants] }, as)).status, 200);
  for (const { role, user } of team) {
    for (const app of APPS) for (const action of (APP_ACTIONS[app.id] ?? ACTIONS)) {
      const given = start(user, app.id, action) || list(user, app.id, action) || grants.some((g) => g.role === role && g.app === app.id && g.action === action);
      const answer = await store.check(user, app.id, action);
      assert.equal(answer.permitido, given, `${role} · ${app.id} · ${action}`);
    }
  }
  for (const user of [none, guest]) for (const app of APPS) for (const action of (APP_ACTIONS[app.id] ?? ACTIONS))
    assert.equal((await store.check(user, app.id, action)).permitido, start(user, app.id, action), `${user === none ? NONE : "client"} · ${app.id} · ${action}`);
});

test("the role «client» is not assigned to a person of the team: it is that of the guests", async (t) => {
  const OWN = "00000000-0000-4000-8000-0000000000aa", ana = "00000000-0000-4000-8000-000000000001";
  const db = await testDb(t), roles = new RoleStore(db, matrix, [OWN]);
  await roles.seen({ id: OWN, display_name: "Dueña", is_guest: false });
  await roles.seen({ id: ana, display_name: "Ana", is_guest: false });
  const owner = { id: OWN, is_owner: true, role: "admin", can_manage_roles: true };
  assert.deepEqual(await roles.confirm(owner, ana, "client"), { status: 400, body: { error: "invalid_role_assignment" } });
  assert.deepEqual(await db.query("SELECT role FROM role_assignments WHERE user_id=$1", [ana]), []);
  assert.equal((await roles.confirm(owner, ana, "studio")).status, 200, "a role of the team, yes");
  // And it does not replace a team role already given.
  assert.equal((await roles.confirm(owner, ana, "client")).status, 400);
  assert.deepEqual(await db.query("SELECT role FROM role_assignments WHERE user_id=$1", [ana]), [{ role: "studio" }]);
});
