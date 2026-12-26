// What each thing of Mi perfil means, without a screen.
import { test } from "node:test";
import assert from "node:assert/strict";
import { freeName, grantText, keysOf, meantBy, orderOf, placesOf, postOf } from "../public/_frame/v1/profile-rows.js";
import { roleMenu } from "../public/_frame/v1/profile-rows.js";
import { publicRoles } from "../src/installation-roles.mjs";
import { rolesOf } from "../src/render-profile.mjs";

const some = (action, count) => ({ action, scope: "some", count, names: ["Uno"], unnamed: count - 1 });

test("what may be done in a place, in one line and with no word of a trade", () => {
  assert.equal(grantText({ cells: [{ action: "leer", scope: "all" }, { action: "editar", scope: "all" }, some("borrar", 3)] }, 12), "Ver y editar · todo; borrar · 3 de 12");
  assert.equal(grantText({ cells: [{ action: "leer", scope: "yes" }, { action: "editar", scope: "no" }] }), "Ver");
  assert.equal(grantText({ cells: [{ action: "leer", scope: "none" }] }), null);
});

test("what they may open and what they do not have are never the same place", () => {
  const catalogue = [{ id: "pages", items: [{ id: "home", label: "Inicio", href: "/next/" }, { id: "clients", label: "Pacientes", href: "/next/clientes/" }, { id: "plan", label: "Plan", href: "/next/planificador/", about: "El mes" }] },
    { id: "applications", items: [{ id: "ads", label: "Anuncios", href: "/anuncios/" }] }, { id: "tools", items: [{ id: "tool:a", label: "Cortes", href: "/m/a/" }] }];
  const view = { kind: "ready", rows: [{ id: "anuncios", cells: [{ action: "leer", scope: "all" }] }, { id: "crm", cells: [{ action: "leer", scope: "none" }] }] };
  const { open, missing, tools } = placesOf({ catalogue, sections: [["plan", "Plan"], ["ads", "Anuncios"], ["crm", "CRM"]], view });
  assert.deepEqual(open.map(({ label, text }) => [label, text]), [["Plan", "El mes"], ["Anuncios", "Ver · todo"]]);
  assert.deepEqual([missing, tools.length], [["CRM"], 1]);
});

test("the tools are those of the menu, also when it has none, and the ones read since only when it lacks them", () => {
  const view = { kind: "ready", rows: [], tools: { kind: "ready", items: [{ title: "Cortes", description: "", path: "/m/cuts/" }] } }, catalogue = [{ id: "tools", items: [] }];
  assert.deepEqual(placesOf({ catalogue, view }).tools, []);
  assert.deepEqual(placesOf({ catalogue, view, partial: ["order"] }).tools, []);
  assert.deepEqual(placesOf({ catalogue, view, partial: ["tools"] }).tools.map((one) => one.label), ["Cortes"]);
});

test("what a page shows with another permission is not lacking, and a permission without a page is not called as one", () => {
  const catalogue = (...reads) => [{ id: "pages", items: [{ id: "results", label: "Resultados", href: "/next/resultados/", reads }] }], sections = [["results", "Resultados"], ["paid", "Alertas de los anuncios"]];
  assert.deepEqual(placesOf({ catalogue: catalogue("results", "paid"), sections }).missing, []);
  assert.deepEqual(placesOf({ catalogue: catalogue("results"), sections }).missing, ["Alertas de los anuncios"]);
  const [role] = rolesOf({ menuLabels: { "Paid Media": "Resumen" }, sections: [{ id: "results", label: "Resultados", status: "ready" }, { id: "paid", label: "Paid Media", status: "ready" }], roles: [{ id: "ads", label: "Anuncios", menu: ["paid", "results"], access: { results: "full", paid: "full" } }] });
  assert.deepEqual([role.menu, role.full], [["Resultados"], ["Resultados", "Alertas de los anuncios"]]);
});

test("a key works until it is withdrawn or its time comes", () => {
  const { active, old } = keysOf([{ id: 1, expires_at: 20 }, { id: 2, expires_at: 5 }, { id: 3, expires_at: 20, revoked_at: 1 }], 10);
  assert.deepEqual([active.map((one) => one.id), old.map((one) => one.id)], [[1], [2, 3]]);
});

test("the menu while it is ordered, and a name nobody has", () => {
  const entries = ["home", "a", "b"].map((id) => ({ id, title: id }));
  assert.deepEqual([orderOf(entries, ["home", "b"], ["home"]).off.map((one) => one.id), orderOf(entries, ["home"], ["home"]).changed], [["a"], false]);
  assert.equal(freeName("Mi menú", [{ name: "Mi menú" }, { name: "Mi menú 2" }]), "Mi menú 3");
});

test("the addresses of before open what they opened", () => {
  assert.deepEqual(["#mi-vista", "#ok-s-role", "#toString", ""].map(meantBy), ["menu", "puesto", null, null]);
});

test("«Qué ve cada puesto» says who administers by the list, never by the row, and leaves out what is to come", () => {
  const matrix = { administrators: ["admin"], sections: [{ id: "home", label: "Inicio" }, { id: "webs", label: "Webs", status: "ready" }, { id: "team", label: "Equipo", status: "soon" }, { id: "administration", label: "Administración", status: "module" }],
    roles: [{ id: "admin", label: "Encargada", menu: ["home", "tool:a"], access: { webs: "full", administration: "none" } }, { id: "shop", label: "Tienda", access: { administration: "full" } }, { id: "client", label: "Cliente", access: {} }] };
  assert.deepEqual(rolesOf(matrix).map(({ id, full, none, menu }) => [id, full, none, menu]), [["admin", ["Webs", "Administración"], [], ["Inicio"]], ["shop", [], ["Webs", "Administración"], []]]);
});

test("a company rename reaches role menus and grants without rewriting the installation or other names", () => {
  const matrix = { roles: [{ id: "vet", menu: ["clients", "tool:cuts"] }], sections: [{ id: "home", label: "Inicio" }] };
  const catalogue = [{ id: "pages", items: [{ id: "clients", label: "Animales" }] }, { id: "tools", items: [{ id: "tool:cuts", label: "Pacientes citados" }] }];
  assert.deepEqual(roleMenu(rolesOf(matrix)[0].menu, catalogue), ["Animales"]);
  // The whole team gets the page and anybody with a session, the file: neither says which tools a role has.
  assert.doesNotMatch(JSON.stringify(rolesOf(matrix)) + publicRoles(matrix), /tool:/);
  assert.deepEqual(JSON.parse(publicRoles(matrix)).roles, [{ id: "vet", menu: ["clients"] }]);
  const view = { kind: "ready", rows: [{ id: "clientes", label: "Pacientes", cells: [{ action: "leer", scope: "all" }] }] };
  assert.equal(placesOf({ catalogue, view }).open[0].label, "Animales");
});

test("a role that could not be read is not «none»: they may have asked for one already", () => {
  const user = { role: null, is_owner: false }, ready = (value) => ({ kind: "ready", value });
  assert.deepEqual([postOf(user, { kind: "down" }), postOf(user, { kind: "loading" })], [{ kind: "unread" }, { kind: "loading" }]);
  assert.deepEqual([postOf(user, ready(null)), postOf({ ...user, is_owner: true }, ready(null))], [{ kind: "none", free: true }, { kind: "none", free: false }]);
  assert.deepEqual([postOf(user, ready({ proposed_role: "studio" })).kind, postOf({ role: "studio" }, ready({ proposed_role: "studio" })).kind, postOf({ role: "studio" }, { kind: "down" }).kind], ["waiting", "confirmed", "confirmed"]);
});
