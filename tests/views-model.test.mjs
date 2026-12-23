// Mi vista (D2 of #946): what the frame does with the person's view, decided without a page. The menu of every role
// of the installation with no view, with the built-in one and with views that list everything, nothing or nonsense.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { menuFor } from "../public/_frame/v1/menu-model.js";
import { BLOCKS, arranged, bodyOf, draftOf, editorRows, inicioRows, menuWithView, move, toggle, toolPathsOf, toolsNeeded, writeOutcome } from "../public/_frame/v1/views-model.js";
import T from "../public/_frame/v1/es.js";
import PAGES from "../public/_frame/v1/pages.js";

const matrix = JSON.parse(await readFile(new URL("../content/roles.json", import.meta.url), "utf8"));
const TOOLS = [{ nombre: "ejemplo", titulo: "Ejemplo", ruta: "/m/ejemplo/" }, { nombre: "resumen", titulo: "Resumen semanal", ruta: "/m/resumen/" }];
const PATHS = { "tool:aaa": "/m/ejemplo/", "tool:bbb": "/m/resumen/" };
const menuOf = (role) => menuFor({ matrix, user: { id: "1", role, is_guest: false }, tools: TOOLS, issues: true, labels: { ...T.frame.entries, ...T.frame.help }, pages: PAGES, plane: "https://plane.invalid/demo/" });
const ROLES = [...matrix.roles.map((role) => role.id).filter((id) => id !== "client"), null];
const active = (menu, inicio = [], source = "chosen") => ({ schema: "oiksys-views.v1", source, more: [], view: { id: "v", name: "V", menu, inicio, revision: 1 } });
const ids = (menu) => [...menu.top, ...menu.areas.flatMap((area) => area.items), ...menu.tools].map((item) => item.id);
const EVERY = [...matrix.sections.map((section) => section.id), "clients", "tool:aaa", "tool:bbb"];

test("sin vista, con la de siempre, con el flag apagado o si la lectura falla: el menú de hoy, byte a byte, para cada rol", () => {
  for (const role of ROLES) {
    const today = menuOf(role);
    // Each null is a case of shell.js: 404 or a failed read (no answer), and answers that are not the contract's.
    for (const answer of [null, undefined, active(EVERY, [], "builtin"), { source: "chosen" }, { source: "role", view: { menu: "x", inicio: [] } }]) {
      const shown = menuWithView(today, answer, PATHS);
      assert.equal(JSON.stringify(shown), JSON.stringify(menuOf(role)), `${role}: ${JSON.stringify(answer)?.slice(0, 60)}`);
      assert.equal(shown, today, "the same object: nothing is redrawn differently");
    }
  }
});

test("una vista nunca hace aparecer lo que menuFor no dio, y lo que omite sigue en su área", () => {
  for (const role of ROLES) {
    const today = menuOf(role);
    for (const menu of [EVERY, [...EVERY].reverse(), ["home"], [], ["administration", "plane", "team", "nope", "tool:zzz", 7, null], ["crm", "home", "crm"]]) {
      const shown = menuWithView(today, active(menu), PATHS);
      // The same destinations, each once: a view adds none and takes none away.
      assert.deepEqual(ids(shown).sort(), ids(today).sort(), `${role} ${menu}`);
      assert.equal(new Set(ids(shown)).size, ids(shown).length);
      assert.deepEqual([shown.foot, shown.help], [today.foot, today.help], "Administration and Help stay where they are");
      for (const area of shown.areas) assert.ok(area.items.length > 0, "an area without entries is not shown");
    }
  }
});

test("las entradas de la vista van arriba en su orden, Inicio primero; lo demás, en su área en el orden de hoy", () => {
  const today = menuOf("admin");
  const shown = menuWithView(today, active(["crm", "tool:bbb", "studio", "home"]), PATHS);
  assert.deepEqual(shown.top.map((item) => item.id), ["home", "tray", "crm", "m:resumen", "studio", "plan", "clients"], "Bandeja stays right after Inicio; plan, not listed, stays in the top group after the view's entries");
  assert.deepEqual(shown.areas.map((area) => [area.id, area.items.map((item) => item.id)]), [["studio", ["webs", "plane"]], ["paid", ["paid", "ads", "boards", "results"]]]);
  assert.deepEqual(shown.tools.map((item) => item.id), ["m:ejemplo"]);
  // Estudio keeps Plane's link even when all its entries went to the top.
  const bare = menuWithView(today, active(["home", "studio", "webs"]), PATHS);
  assert.deepEqual(bare.areas.find((area) => area.id === "studio").items.map((item) => item.id), ["plane"]);
  // Without Plane (no link for this person), an area left with nothing is not there.
  const noPlane = menuFor({ matrix, user: { id: "1", role: "admin" }, labels: T.frame.entries, pages: PAGES });
  assert.deepEqual(menuWithView(noPlane, active(["home", "studio", "webs"])).areas.map((area) => area.id), ["paid"]);
  // A tool the catalogue does not name stays in Herramientas.
  assert.deepEqual(menuWithView(today, active(["home", "tool:aaa"]), {}).tools.map((item) => item.id), ["m:ejemplo", "m:resumen"]);
});

test("ninguna vista mueve ni quita «Clientes», la entrada propia del marco: va tras las de la vista y tras plan", () => {
  for (const role of ROLES) {
    const today = menuOf(role);
    if (!today.top.some((item) => item.id === "clients")) continue;
    for (const menu of [["clients", "home"], ["home", "crm", "clients", "plan"], ["home"], EVERY]) {
      const top = menuWithView(today, active(menu), PATHS).top.map((item) => item.id);
      assert.equal(top.filter((id) => id === "clients").length, 1, `${role} ${menu}`);
      assert.equal(top.at(-1), "clients", `${role} ${menu}: ${top}`);
    }
  }
  assert.ok(menuOf("admin").top.some((item) => item.id === "clients"), "the case is exercised");
});

test("las herramientas se nombran por su ID estable: solo entonces se pide el catálogo", () => {
  assert.equal(toolsNeeded(active(["home", "crm"])), false);
  assert.equal(toolsNeeded(active(["home", "tool:aaa"])), true);
  assert.equal(toolsNeeded(active(["home", "tool:aaa"], [], "builtin")), false);
  assert.deepEqual(toolPathsOf({ entries: [{ id: "home", kind: "section" }, { id: "tool:aaa", kind: "tool", path: "/m/ejemplo/" }, { id: "tool:x", kind: "tool" }] }), { "tool:aaa": "/m/ejemplo/" });
  assert.deepEqual(toolPathsOf(null), {});
  assert.equal(arranged(active(["home"], [], "installation")).source, "installation");
});

test("Inicio: los bloques de la vista en su orden, ancho y estrecho juntos, lo desconocido fuera", () => {
  const rows = (inicio, source) => inicioRows(active(["home"], inicio, source));
  assert.equal(rows(["work.today"], "builtin"), null, "the built-in view is today's panel, untouched");
  assert.equal(inicioRows(null), null);
  const table = [
    [["work.notices", "work.today", "plane.notifications", "org.work", "ads.clients", "reception.inbox"], [["work.notices"], ["work.today", "plane.notifications"], ["org.work"], ["ads.clients", "reception.inbox"]]],
    [["work.today", "org.work", "plane.notifications"], [["work.today"], ["org.work"], ["plane.notifications"]]],
    [["reception.inbox", "work.today", "plane.notifications"], [["reception.inbox"], ["work.today", "plane.notifications"]]],
    [["plane.notifications", "work.today"], [["plane.notifications"], ["work.today"]]],
    [["work.today", "work.notices", "plane.notifications"], [["work.today"], ["work.notices"], ["plane.notifications"]]],
    [["work.today", "ads.clients", "reception.inbox"], [["work.today"], ["ads.clients", "reception.inbox"]]],
    [["nope", "ads.clients", "nope", "ads.clients"], [["ads.clients"]]],
    [[], []],
  ];
  for (const [inicio, expected] of table) assert.deepEqual(rows(inicio), expected, inicio.join(","));
  assert.deepEqual(Object.keys(BLOCKS), ["work.notices", "quick.access", "work.today", "plane.notifications", "org.work", "ads.clients", "reception.inbox"]);
});

test("el editor: Inicio fijo y primero, marcar, subir y bajar, y lo que se envía", () => {
  const catalogue = { entries: [{ id: "home", title: "Inicio" }, { id: "plan", title: "Plan" }, { id: "crm", title: "CRM" }, { id: "ads", title: "Anuncios" }], blocks: [{ id: "work.today", title: "Hoy" }, { id: "ads.clients", title: "Clientes" }] };
  const fresh = draftOf(null, catalogue);
  assert.deepEqual(fresh, { id: null, revision: null, name: "", description: "", shared: false, menu: ["home"], inicio: ["work.today", "ads.clients"] });
  const stored = draftOf({ id: "v1", revision: 4, name: "Mía", description: "d", shared: true, menu: ["crm", "home", "gone"], inicio: ["ads.clients", "gone"] }, catalogue);
  assert.deepEqual(stored, { id: "v1", revision: 4, name: "Mía", description: "d", shared: true, menu: ["home", "crm"], inicio: ["ads.clients"] });

  assert.deepEqual(editorRows(["home", "crm", "plan"], catalogue.entries), [
    { id: "home", title: "Inicio", on: true, fixed: true, quick: false, up: false, down: false },
    { id: "crm", title: "CRM", on: true, fixed: false, quick: true, up: false, down: true },
    { id: "plan", title: "Plan", on: true, fixed: false, quick: true, up: true, down: false },
    { id: "ads", title: "Anuncios", on: false, fixed: false, quick: false, up: false, down: false }]);
  // The first six chosen after Inicio are the shortcuts of Inicio: the seventh is not, nor one left unchecked.
  const many = ["home", ..."abcdefgh"].map((id) => ({ id, title: id }));
  assert.deepEqual(editorRows(["home", "h", "a", "b", "c", "d", "e", "f"], many).filter((row) => row.quick).map((row) => row.id), ["h", "a", "b", "c", "d", "e"]);
  assert.deepEqual(toggle(["home"], "home", false), ["home"], "Inicio cannot be left out");
  assert.deepEqual(toggle(["home", "crm"], "ads", true), ["home", "crm", "ads"]);
  assert.deepEqual(toggle(["home", "crm"], "crm", true), ["home", "crm"]);
  assert.deepEqual(toggle(["home", "crm", "ads"], "crm", false), ["home", "ads"]);
  assert.deepEqual(move(["home", "crm", "ads"], "ads", -1), ["home", "ads", "crm"]);
  assert.deepEqual(move(["home", "crm", "ads"], "crm", -1), ["home", "crm", "ads"], "nothing passes over Inicio");
  assert.deepEqual(move(["home", "crm", "ads"], "home", 1), ["home", "crm", "ads"]);
  assert.deepEqual(move(["home", "crm", "ads"], "ads", 1), ["home", "crm", "ads"]);
  assert.deepEqual(move(["a", "b"], "a", 1), ["b", "a"], "a list without Inicio (blocks) moves freely");

  assert.deepEqual(bodyOf({ ...fresh, name: "  Mía ", description: " x " }), { name: "Mía", description: "x", shared: false, menu: ["home"], inicio: ["work.today", "ads.clients"] });
  assert.deepEqual(bodyOf(stored), { name: "Mía", description: "d", shared: true, menu: ["home", "crm"], inicio: ["ads.clients"], revision: 4 });
});

test("lo que significa cada respuesta de una escritura: solo el 401 cierra la sesión", () => {
  const table = [[200, null, "ok"], [201, null, "ok"], [401, "invalid_token", "ended"], [409, "revision_conflict", "conflict"], [409, "name_exists", "name"],
    [409, "view_limit", "limit"], [409, "view_is_default", "default"], [409, "other", "down"], [400, "invalid_view", "invalid"], [403, "forbidden", "forbidden"],
    [404, "not_found", "gone"], [500, null, "down"], [503, null, "down"], [0, undefined, "down"]];
  for (const [status, code, outcome] of table) assert.equal(writeOutcome(status, code), outcome, `${status} ${code}`);
  for (const key of ["invalid", "forbidden", "gone", "name", "limit", "default", "down"]) assert.equal(typeof T.views.errors[key], "string", key);
});
