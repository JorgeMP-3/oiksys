// What each role sees in the new web, for the team's first day (16-11): the frame's menu, the BFF's section APIs, its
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
// The roles are the ones of content/roles.json. The names used when planning the first day map onto them like this:
// «Gerencia / CEO» = management, «Administración» = administration, «diseño» = studio, «comercial» = accounts
// (Cuentas) or agile (Agile Coach: «Ventas, leads, conversiones y actividad comercial»), «lectura» = client (the
// guest: Resultados, read only), and «sin rol» = a person of the team with no role confirmed. The four roles proposed
// for Monday (administración, diseño, comercial y lectura; ~/OIKSYS/borradores/estado-1311.md, 3.1) are not in the
// matrix yet: when they are, they get their row here.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { bff, ANA, GUEST, OWNER } from "../test-support/herramientas.mjs";
import { testDb } from "../test-support/pg.mjs";
import { DEFAULT_ADMIN_ROLES } from "../src/ajustes.mjs";
import { IDENTITY_MODULES } from "../src/identity/jwt.mjs";
import { PermisosStore, APPS, ACTIONS, APP_ACTIONS } from "../src/permisos.mjs";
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
  // The role «client» given to a person of the team (RoleStore.confirm allows it): the role and being a guest are two
  // things. The row gives Resultados; being of the team adds what every team member has (Clientes, Webs, Plane).
  // Administración refuses to assign it (test below); a row written before that still behaves like this.
  [CLIENT_TEAM]: { top: ["clients"], studio: ["webs", "plane"], paid: ["results"], foot: [] },
  [NONE]: { top: ["home", "tray", "clients"], studio: ["studio", "webs", "plane"], paid: ["paid", "results"], foot: [] },
};
// Who administers by default (ajustes: administran.roles). Gerencia / CEO and Administración are in it: flagged in the
// PR for the owner of the product, because whoever gets one of those roles on Monday can change roles and permissions for everyone.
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

test("cada rol tiene su fila, y ninguna fila de más", () => {
  assert.deepEqual(Object.keys(MENU).filter((id) => id !== NONE && id !== CLIENT_TEAM).sort(), matrix.roles.map((role) => role.id).sort());
});

test("el menú de cada rol, entrada por entrada", () => {
  for (const [role, expected] of Object.entries(MENU)) assert.deepEqual(menuOf(role), expected, role);
  // Every person of the team has Ayuda; a guest too, without Incidencias' team pages being any different.
  for (const role of Object.keys(MENU)) assert.ok(menuFor({ matrix, user: person(role), issues: true, pages: PAGES }).help.length > 0, role);
});

test("nadie ve en el menú una sección que su rol tiene en «none», y «Sin acceso» existe para cada módulo", () => {
  const modules = matrix.sections.filter((s) => s.status === "module");
  for (const role of matrix.roles) {
    const menu = shown(menuOf(role.id));
    for (const section of matrix.sections) {
      if (section.status === "soon") { assert.ok(!menu.has(section.id), `${role.id} · ${section.id}: en preparación`); continue; }
      // Webs is for the whole team, whatever the role says; anything else follows the role's level.
      if (section.id === "webs") assert.equal(menu.has("webs"), role.id !== "client", `${role.id} · webs`);
      // Administración is for who administers, whatever level the row gives («partial» for Cuentas and Agile Coach).
      else if (section.id === "administration") assert.equal(menu.has("administration"), ADMINISTER.includes(role.id), `${role.id} · administration`);
      else assert.equal(menu.has(section.id), ["full", "partial"].includes(role.access[section.id]), `${role.id} · ${section.id} (${role.access[section.id]})`);
    }
  }
  // Each module the menu can open has its «Sin acceso» page, where the BFF sends a navigation without the permission.
  for (const section of modules) assert.ok(Object.hasOwn(IDENTITY_MODULES, section.href.slice(1, -1)), section.id);
  // The modules sign an identity only for the team: a guest never reaches a module, whatever the matrix says.
  for (const [module, kinds] of Object.entries(IDENTITY_MODULES)) assert.deepEqual([...kinds], ["team"], module);
});

test("sin rol, el menú solo crece con lo que sus permisos le dejan leer; con rol o como invitado, nada", () => {
  const all = new Set(["anuncios", "crm", "tableros"]);
  assert.deepEqual(menuOf(NONE, all), { ...MENU[NONE], paid: ["paid", "ads", "boards", "results", "crm"] });
  assert.deepEqual(menuOf(NONE, new Set(["crm"])), { ...MENU[NONE], paid: ["paid", "results", "crm"] });
  for (const role of matrix.roles.map((r) => r.id)) assert.deepEqual(menuOf(role, all), MENU[role], role);
});

test("quién administra por defecto: Administrador, Gerencia / CEO y Administración, y nadie más", () => {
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
  assert.deepEqual(foot({ id: "1", role: "studio", is_guest: false, can_manage_roles: true }), ["administration"], "un rol al que los ajustes dan la administración");
  assert.deepEqual(foot({ id: "1", role: "management", is_guest: false, can_manage_roles: false }), [], "un rol al que los ajustes se la quitan");
  assert.deepEqual(foot({ id: "1", role: "admin", is_guest: false }), [], "sin la palabra del BFF, no se enseña");
});

test("el BFF: cada rol recibe de las secciones y de la administración lo que su fila dice, y nada más", async (t) => {
  const { server, sesion, pedir } = await bff(t);
  // A section of the API is gated by the matrix section it serves.
  const API = { results: "results", studio: "studio", paid: "paid", today: "home", notices: "home", plan: "home", planner: "plan" };
  const ADMIN_API = ["/api/admin/permisos", "/api/admin/access", "/api/admin/roles", "/api/admin/people", "/api/admin/audit", "/api/admin/config"];
  const cases = [...matrix.roles.filter((r) => r.id !== "client").map((r) => [r.id, ANA]), [NONE, ANA], [CLIENT_TEAM, ANA], ["client", GUEST]];
  for (const [role, id] of cases) {
    if (id === ANA) {
      await server.db.run("DELETE FROM role_assignments WHERE user_id=$1", [ANA]);
      if (role !== NONE) await server.db.run("INSERT INTO role_assignments VALUES ($1, $2, $3, 0)", [ANA, role === CLIENT_TEAM ? "client" : role, OWNER]);
    }
    const cookie = await sesion(id);
    const me = await (await pedir("/auth/session", cookie)).json();
    assert.equal(me.user.role ?? NONE, role === CLIENT_TEAM ? "client" : role, `${role}: la sesión dice su rol`);
    assert.equal(me.user.is_guest === true, id === GUEST, `${role}: invitado`);
    // The session's own person gives the menu of the table: what the frame draws is what this role may open.
    if (id === ANA) assert.deepEqual(menuOfUser(me.user), MENU[role], `${role}: el menú de su sesión`);
    assert.equal(me.user.can_manage_roles === true, ADMINISTER.includes(role), `${role}: administra`);
    const menu = shown(MENU[role]);
    for (const [path, section] of Object.entries(API)) {
      const status = (await pedir(`/api/sections/${path}`, cookie)).status;
      // Allowed: the BFF goes on to Plane (which the fixture does not serve); denied: 403 before asking anyone.
      const allowed = section === "home" ? menu.has("home") : menu.has(section);
      assert.equal(status === 403, !allowed, `${role} · /api/sections/${path} → ${status}`);
    }
    for (const path of ADMIN_API) {
      const status = (await pedir(path, cookie)).status;
      assert.equal(status === 200, ADMINISTER.includes(role), `${role} · ${path} → ${status}`);
      if (!ADMINISTER.includes(role)) assert.equal(status, 403, `${role} · ${path}`);
    }
  }
});

test("las plantillas de permisos: de fábrica nadie tiene nada; con plantillas, cada rol solo la suya", async (t) => {
  const db = await testDb(t), roles = new RoleStore(db, matrix, ["00000000-0000-4000-8000-0000000000aa"]);
  const OWN = "00000000-0000-4000-8000-0000000000aa", id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
  const team = matrix.roles.filter((r) => r.id !== "client").map((r, n) => ({ role: r.id, user: id(n + 1) }));
  const none = id(90), guest = id(91);
  await roles.seen({ id: OWN, display_name: "Dueña", is_guest: false });
  for (const { user } of team) await roles.seen({ id: user, display_name: "Persona", is_guest: false });
  await roles.seen({ id: none, display_name: "Sin rol", is_guest: false });
  await roles.seen({ id: guest, display_name: "Cliente", is_guest: true });
  for (const { role, user } of team) await db.run("INSERT INTO role_assignments VALUES ($1, $2, $3, 0)", [user, role, OWN]);
  const store = new PermisosStore(db, matrix, roles, () => 1000);
  const everyone = [...team.map(({ user }) => user), none, guest];
  const nothing = async () => {
    for (const user of everyone) for (const app of APPS) for (const action of (APP_ACTIONS[app.id] ?? ACTIONS))
      assert.equal((await store.check(user, app.id, action)).permitido, false, `${user} · ${app.id} · ${action}`);
  };
  // As production starts on Monday: the templates are empty, so everything is denied (permisos.v1: deny by default).
  await nothing();
  // A template per role, each on its own pair of app and action (no two roles share one): nobody gets another role's,
  // nor the person without a role or the guest anyone's.
  const pairs = APPS.flatMap(app => (APP_ACTIONS[app.id] ?? ACTIONS).map(action => ({ app: app.id, action })));
  const grants = team.map(({ role }, n) => ({ kind: "rol", role, ...pairs[n], clients: "*" }));
  assert.equal(new Set(grants.map((g) => `${g.app}:${g.action}`)).size, grants.length, "cada rol, una concesión distinta");
  const owner = { id: OWN, is_owner: true, role: "admin", can_manage_roles: true };
  const as = (tx) => roles.effective({ id: OWN, is_guest: false }, tx);
  assert.equal((await store.update(owner, { version: 0, changes: grants }, as)).status, 200);
  for (const { role, user } of team) {
    for (const app of APPS) for (const action of (APP_ACTIONS[app.id] ?? ACTIONS)) {
      const given = grants.some((g) => g.role === role && g.app === app.id && g.action === action);
      const answer = await store.check(user, app.id, action);
      assert.equal(answer.permitido, given, `${role} · ${app.id} · ${action}`);
    }
  }
  for (const user of [none, guest]) for (const app of APPS) for (const action of (APP_ACTIONS[app.id] ?? ACTIONS))
    assert.equal((await store.check(user, app.id, action)).permitido, false, `${user === none ? NONE : "client"} · ${app.id} · ${action}`);
});

test("el rol «client» no se asigna a una persona del equipo: es el de los invitados", async (t) => {
  const OWN = "00000000-0000-4000-8000-0000000000aa", ana = "00000000-0000-4000-8000-000000000001";
  const db = await testDb(t), roles = new RoleStore(db, matrix, [OWN]);
  await roles.seen({ id: OWN, display_name: "Dueña", is_guest: false });
  await roles.seen({ id: ana, display_name: "Ana", is_guest: false });
  const owner = { id: OWN, is_owner: true, role: "admin", can_manage_roles: true };
  assert.deepEqual(await roles.confirm(owner, ana, "client"), { status: 400, body: { error: "invalid_role_assignment" } });
  assert.deepEqual(await db.query("SELECT role FROM role_assignments WHERE user_id=$1", [ana]), []);
  assert.equal((await roles.confirm(owner, ana, "studio")).status, 200, "un rol del equipo sí");
  // And it does not replace a team role already given.
  assert.equal((await roles.confirm(owner, ana, "client")).status, 400);
  assert.deepEqual(await db.query("SELECT role FROM role_assignments WHERE user_id=$1", [ana]), [{ role: "studio" }]);
});
