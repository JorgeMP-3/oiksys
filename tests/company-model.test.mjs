// What a company can make its own, and what is right (public/_frame/v1/company-model.js). The page and the server use it.
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { changedParts, colourOf, coloursOf, contrast, isLong, nameProblem, nounOf, nounProblem, problemOf, carryOver } from "../public/_frame/v1/company-model.js";

const company = (over = {}) => ({ name: "Empresa Ejemplo", logo: null, colour: null, noun: null, roles: { admin: { label: "Administrador", menu: ["home"] }, studio: { label: "Estudio", menu: ["home", "clients"] } }, off: [], ...over });

test("a name can be written as companies write it, and cannot carry markup", () => {
  for (const name of ["Pérez & Hijos, S.L.", "D'Angelo", "3D Print", "Clínica del Sol"]) assert.equal(nameProblem(name), null, name);
  for (const name of ["<b>x</b>", "a\"b", "a`b", "a${b}", "a\\b", " x", "\u0007x", "-x"]) assert.equal(nameProblem(name), "invalid", name);
  assert.equal(nameProblem(""), "missing");
  assert.equal(nameProblem("a".repeat(61)), "long");
});

test("the plural and the gender of a word are proposed as they are said", () => {
  const said = { paciente: ["pacientes", "m"], obra: ["obras", "f"], expediente: ["expedientes", "m"], comunidad: ["comunidades", "f"], "orden de trabajo": ["órdenes de trabajo", "f"],
    "historia clínica": ["historias clínicas", "f"], vez: ["veces", "m"], autobús: ["autobuses", "m"], lunes: ["lunes", "m"], examen: ["exámenes", "m"], reunión: ["reuniones", "m"], sesión: ["sesiones", "f"], proveedor: ["proveedores", "m"] };
  for (const [singular, [plural, gender]] of Object.entries(said)) assert.deepEqual(nounOf(singular), { singular, plural, gender });
  assert.equal(nounProblem(null), null);
  assert.equal(nounProblem({ singular: "Paciente", plural: "pacientes", gender: "m" }), "invalid");
  assert.equal(nounProblem({ singular: "", plural: "", gender: "m" }), "missing");
  assert.equal(nounProblem({ singular: "obra", plural: "obras", gender: "x" }), "invalid");
});

test("whatever colour is chosen, what is offered can be read in light and dark", () => {
  const steps = ["00", "33", "66", "99", "cc", "ff"];
  for (const r of steps) for (const g of steps) for (const b of steps) {
    const hex = `#${r}${g}${b}`, { problem, nearest } = colourOf(hex), used = nearest ?? hex, { light, dark } = coloursOf(used);
    assert.equal(problem === "faint", contrast(hex, "#f3f4f7") < 4.5, hex);
    for (const ground of ["#ffffff", "#f3f4f7"]) assert.ok(contrast(light.link, ground) >= 4.5, `${hex} link`);
    for (const ground of ["#141519", "#1b1d23", "#1f2128"]) assert.ok(contrast(dark.link, ground) >= 4.5, `${hex} dark link`);
    for (const mode of [light, dark]) assert.ok(contrast(mode["on-accent-soft"], mode["accent-soft"]) >= 4.5 && contrast(mode["on-accent"], mode.accent) >= 4.5, `${hex} accent`);
    assert.ok(contrast(light["on-action"], light.action) >= 4.5 && contrast(light["on-action"], light["action-hover"]) >= 4.5, `${hex} button`);
    assert.equal(dark.action, dark.link);
    assert.ok(contrast(dark["on-action"], dark.action) >= 4.5 && contrast(dark["on-action"], dark["action-hover"]) >= 4.5, `${hex} dark button`);
  }
  assert.deepEqual(colourOf("#0047ff"), { problem: null, nearest: null });
  for (const bad of ["red", "#fff", "#0047FF", "url(x)", null]) assert.equal(colourOf(bad).problem, "invalid");
});

test("the clinic stays plum at night, distinct from overdue work", async () => {
  const css = await readFile(new URL("../deploy/clinic/theme.css", import.meta.url), "utf8");
  const dark = Object.fromEntries([...css.split('[data-ok-mode="dark"]')[1].matchAll(/--ok-([a-z0-9-]+): (#[a-f0-9]{6});/g)].map(([, key, value]) => [key, value]));
  for (const key of ["link", "action", "focus", "accent"]) {
    assert.equal(dark[key], "#f4afcd");
    for (const ground of ["bg", "surface", "surface-2", "raised"]) assert.ok(contrast(dark[key], dark[ground]) >= 4.5);
  }
  for (const key of ["action", "accent", "accent-soft"]) assert.ok(contrast(dark[key], dark["on-" + key]) >= 4.5);
  assert.ok(contrast(dark["action-hover"], dark["on-action"]) >= 4.5);
  assert.equal(dark.bad, "#ff9692");
  // The custom colour picker must also keep the blue component of plum above its green component.
  const [r, g, b] = coloursOf("#822b51").dark.link.slice(1).match(/../g).map((part) => parseInt(part, 16));
  assert.ok(r > b && b > g);
});

test("what has changed is said by its parts, and the first thing that is wrong with its place", () => {
  const now = company();
  assert.deepEqual(changedParts(now, company()), []);
  assert.deepEqual(changedParts(now, company({ name: "Otra", off: ["crm"], roles: { ...now.roles, studio: { label: "Taller", menu: ["home"] } } })), ["name", "roles", "applications"]);
  assert.equal(problemOf(now), null);
  assert.deepEqual(problemOf(company({ colour: "#ffee00" })), { part: "colour", problem: "faint" });
  assert.deepEqual(problemOf(company({ roles: { ...now.roles, studio: { label: "administrador", menu: null } } })), { part: "roles", role: "studio", problem: "repeated" });
  const old = company({ name: "x".repeat(80), roles: { ...now.roles, studio: { label: "administrador", menu: null } } });
  assert.equal(problemOf({ ...old, colour: "#0f766e" }, old), null, "what was already there stops nobody");
  assert.deepEqual(problemOf({ ...old, name: "y".repeat(80) }, old), { part: "name", problem: "long" });
  assert.deepEqual(problemOf(company({ roles: { ...now.roles, admin: { label: "Estudio", menu: null } } }), now), { part: "roles", role: "admin", problem: "repeated" });
  assert.equal(isLong({ width: 300, height: 100 }), true);
  assert.equal(isLong({ width: 100, height: 100 }), false);
});

test("over what somebody else saved goes only what this person changed, and what both changed is said", () => {
  const base = company(), roles = (admin, studio) => ({ admin: { ...base.roles.admin, ...admin }, studio: { ...base.roles.studio, ...studio } });
  const mine = company({ name: "Sol", off: ["crm"], roles: roles({}, { label: "Taller" }) }), theirs = company({ colour: "#14532d", off: ["plan"], roles: roles({ menu: ["home"] }, { menu: ["home", "plan"] }) });
  assert.deepEqual(carryOver(base, mine, theirs), { both: [], company: company({ name: "Sol", colour: "#14532d", off: ["plan", "crm"], roles: roles({ menu: ["home"] }, { label: "Taller", menu: ["home", "plan"] }) }) });
  const other = carryOver(base, mine, company({ name: "Luna", roles: roles({}, { label: "Mesa" }) }));
  assert.deepEqual([other.company.name, other.company.roles.studio.label, other.both], ["Sol", "Taller", [{ part: "name" }, { part: "roles", role: "studio", field: "label" }]]);
  assert.deepEqual(carryOver(base, mine, mine).both, [], "the same twice is not two things");
  assert.deepEqual(carryOver(company({ off: ["crm"] }), company(), company({ off: ["crm", "plan"] })).company.off, ["plan"], "one turned on again stays on");
  // An upgrade: a role that came, and one that went.
  const { admin } = base.roles, night = { label: "Noche", menu: null };
  assert.deepEqual(carryOver(base, mine, company({ roles: { admin, night } })).company.roles, { admin, night });
});
