// What each thing of Mi perfil means, without a screen.
import { test } from "node:test";
import assert from "node:assert/strict";
import { canDo, directoryOf, grantText, keysOf, meantBy, placesOf, postOf, readSummary, usesOf } from "../public/_frame/v1/profile-rows.js";
import { roleMenu } from "../public/_frame/v1/profile-rows.js";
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
  const catalogue = (...reads) => [{ id: "pages", items: [{ id: "results", label: "Resultados", href: "/next/resultados/", reads }] }], sections = [["results", "Resultados"], ["paid", "Resumen"]];
  assert.deepEqual(placesOf({ catalogue: catalogue("results", "paid"), sections }).missing, []);
  assert.deepEqual(placesOf({ catalogue: catalogue("results"), sections }).missing, ["Resumen"]);
  const [role] = rolesOf({ menuLabels: { "Paid Media": "Resumen" }, sections: [{ id: "results", label: "Resultados", status: "ready" }, { id: "paid", label: "Paid Media", status: "ready" }], roles: [{ id: "ads", label: "Anuncios", menu: ["paid", "results"], access: { results: "full", paid: "full" } }] });
  assert.deepEqual([role.menu, role.full], [[], []], "neither retired permission is an available page");
});

test("a key works until it is withdrawn or its time comes", () => {
  const { active, old } = keysOf([{ id: 1, expires_at: 20 }, { id: 2, expires_at: 5 }, { id: 3, expires_at: 20, revoked_at: 1 }], 10);
  assert.deepEqual([active.map((one) => one.id), old.map((one) => one.id)], [[1], [2, 3]]);
});

test("the addresses of before open what they opened", () => {
  assert.deepEqual(["#mi-vista", "#ok-s-role", "#toString", ""].map(meantBy), ["menu", "puesto", null, null]);
});

test("«Qué ve cada puesto» says who administers by the list, never by the row, and leaves out what is to come", () => {
  const matrix = { administrators: ["admin"], sections: [{ id: "home", label: "Inicio" }, { id: "webs", label: "Webs", status: "ready" }, { id: "crm", label: "CRM", status: "module" }, { id: "team", label: "Equipo", status: "soon" }, { id: "administration", label: "Administración", status: "module" }],
    roles: [{ id: "admin", label: "Encargada", menu: ["home", "tool:a"], access: { webs: "full", crm: "full", administration: "none" } }, { id: "shop", label: "Tienda", access: { administration: "full" } }, { id: "client", label: "Cliente", access: {} }] };
  assert.deepEqual(rolesOf(matrix).map(({ id, full, none, menu }) => [id, full, none, menu]), [["admin", ["CRM", "Administración"], [], ["Inicio"]], ["shop", [], ["CRM", "Administración"], []]]);
});

test("a company rename reaches role menus and grants without rewriting the installation or other names", () => {
  const matrix = { roles: [{ id: "vet", menu: ["clients", "tool:cuts"] }], sections: [] };
  const catalogue = [{ id: "pages", items: [{ id: "clients", label: "Animales" }] }, { id: "tools", items: [{ id: "tool:cuts", label: "Pacientes citados" }] }];
  assert.deepEqual(roleMenu(rolesOf(matrix)[0].menu, catalogue), ["Animales"], "which tools a role has is not for whoever looks");
  const view = { kind: "ready", rows: [{ id: "clientes", label: "Pacientes", cells: [{ action: "leer", scope: "all" }] }] };
  assert.equal(placesOf({ catalogue, view }).open[0].label, "Animales");
});

test("a role that could not be read is not «none»: they may have asked for one already", () => {
  const user = { role: null, is_owner: false }, ready = (value) => ({ kind: "ready", value });
  assert.deepEqual([postOf(user, { kind: "down" }), postOf(user, { kind: "loading" })], [{ kind: "unread" }, { kind: "loading" }]);
  assert.deepEqual([postOf(user, ready(null)), postOf({ ...user, is_owner: true }, ready(null))], [{ kind: "none", free: true }, { kind: "none", free: false }]);
  assert.deepEqual([postOf(user, ready({ proposed_role: "studio" })).kind, postOf({ role: "studio" }, ready({ proposed_role: "studio" })).kind, postOf({ role: "studio" }, { kind: "down" }).kind], ["waiting", "confirmed", "confirmed"]);
});


test("the office stays within reach but never adds a client to the profile or its application counts", () => {
  const office = { name: "La oficina" }, similar = { name: "La oficina azul" };
  assert.deepEqual(directoryOf({ items: [office] }), { list: [], offices: [office] });
  assert.deepEqual(directoryOf({ items: [office, similar] }), { list: [similar], offices: [office] });
  const see = names => ({ id: "appointments", cells: [{ action: "leer", scope: "some", names, count: names.length, unnamed: 0 }] });
  assert.equal(canDo(see([office.name]), 0), "Ves citas en La oficina");
  assert.equal(canDo(see([office.name, similar.name]), 2), "Ves citas en uno de tus dos clientes y en La oficina");
  assert.equal(canDo(see([similar.name]), 1), "Ves citas");
});

test("the summary names what the person does, with counts only for a smaller scope", () => {
  const see = some("leer", 4), edit = some("editar", 4);
  assert.equal(canDo({ id: "plane-tasks", cells: [see] }, 4), "Ves tus tareas");
  assert.equal(canDo({ id: "adverts", cells: [some("leer", 2)] }, 4), "Ves los anuncios en dos de tus cuatro clientes");
  assert.equal(canDo({ id: "appointments", cells: [see, edit, some("llegada", 4)] }, 4), "Ves, apuntas y anulas citas");
  assert.equal(canDo({ id: "appointments", cells: [see, some("editar", 2)] }, 4), "Ves citas. Apuntas y anulas citas en dos de tus cuatro clientes");
  assert.equal(canDo({ id: "other", cells: [{ action: "leer", label: "Ver pedidos", scope: "yes" }] }, 0), "Puedes ver pedidos");
});

test("the names behind a partial scope belong to that action and a full scope has nothing to unfold", () => {
  const cell = (action, name) => ({ action, scope: "some", count: 1, names: [name], unnamed: 0 });
  const row = { id: "appointments", cells: [cell("leer", "Lumbre"), cell("editar", "Brizal")] };
  assert.deepEqual(usesOf(row, 4).map(({ names, subset }) => [names, subset]), [
    [["Lumbre"], "uno de tus cuatro clientes"], [["Brizal"], "uno de tus cuatro clientes"]]);
  assert.deepEqual(usesOf({ ...row, cells: row.cells.slice(0, 1) }, 1), [{ line: "Ves citas" }]);
  assert.equal(canDo({ id: "context", cells: ["leer", "editar", "confirmar"].map(action => cell(action, "Lumbre")) }, 1), "Lees, escribes y confirmas");
  assert.equal(canDo({ id: "mcp", cells: ["leer", "editar"].map(action => ({ action, scope: "yes" })) }, 0), "Ves y cambias tus agentes");
});

test("the agent heading counts distinct clients across days and never counts a personal program or the office as a client", () => {
  const one = { id: "a", name: "Sol" }, two = { id: "b", name: "Sol" }, office = { id: "o", name: "La oficina" }, mail = { id: "mail", program: "mail" };
  const row = (...days) => ({ days: new Map(days.map((day, i) => [i, day.map(client => ({ client }))])) });
  assert.equal(readSummary({ rows: [] }), "Tu agente no ha consultado nada");
  assert.equal(readSummary({ rows: [row([one, office], [one, mail])] }), "Tu agente ha consultado un cliente");
  assert.equal(readSummary({ rows: [row([one, office]), row([one, two])] }), "Tus agentes han consultado dos clientes");
  assert.equal(readSummary({ rows: [row([mail])] }), "Tu agente ha consultado tus programas");
  assert.equal(readSummary({ rows: [row([office])] }), "Tu agente ha consultado La oficina");
  assert.equal(readSummary({ rows: [row([two])], cut: true }), "Tu agente ha consultado al menos un cliente");
});
