// What a company changes by itself, and what is right (public/_frame/v1/company-model.js). The page and the server use it.
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { changedParts, joined, nameProblem, nounOf, nounProblem, placesOf, problemOf, tidy } from "../public/_frame/v1/company-model.js";
import C from "../public/_frame/v1/es-company.js";
import F from "../public/_frame/v1/es.js";

const company = (over = {}) => ({ name: "Empresa Ejemplo", logo: null, noun: null, menus: { admin: null, studio: ["home", "clients"] }, ...over });

test("a name can be written as companies write it, and carries nothing that means something in a page or a script", () => {
  for (const name of ["Pérez & Hijos, S.L.", "3D Print", "Clínica del Sol", "Uno-Dos · Tres", "L’Olivera", "Uno (Dos)"]) assert.equal(nameProblem(name), null, name);
  for (const name of ["<b>x</b>", "a\"b", "a'b", "a`b", "a${b}", "a\\b", " x", "\u0007x", "-x", "a&lt;", "a&amp", "a_b", "\u3164", "Sol\u1160", "a\u200bb", "(a"]) assert.equal(nameProblem(name), "invalid", name);
  assert.equal(nameProblem(""), "missing");
  // Typed with the apostrophe of a keyboard, or pasted with its accents apart as some programs give it.
  assert.deepEqual([" L'Olivera ", "Panadería".normalize("NFD")].map((name) => [tidy(name), nameProblem(tidy(name))]), [["L’Olivera", null], ["Panadería", null]]);
  assert.equal(problemOf(company({ name: "L'Olivera" })), null);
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

test("what has changed is said by its parts, and the first thing that is wrong with its place", () => {
  const now = company();
  assert.deepEqual(changedParts(now, company()), []);
  assert.deepEqual(changedParts(now, company({ name: "Otra", logo: { id: "x" }, menus: { ...now.menus, studio: ["home"] } })), ["name", "logo", "menus"]);
  assert.equal(problemOf(now), null);
  assert.deepEqual(problemOf(company({ name: "<", noun: { singular: "" } })), { part: "name", problem: "invalid" });
});

test("two people change it at once: what only one touched is kept from both, and what both touched is said", () => {
  const base = company(), noun = { singular: "obra", plural: "obras", gender: "f" };
  const mine = company({ name: "Mía", noun, menus: { ...base.menus, studio: ["home"] } });
  assert.deepEqual(joined(base, mine, company({ logo: { id: "x" }, menus: { ...base.menus, admin: ["home", "clients"] } })),
    { company: { name: "Mía", logo: { id: "x" }, noun, menus: { admin: ["home", "clients"], studio: ["home"] } }, both: [] });
  const theirs = company({ name: "Suya", noun, menus: { ...base.menus, studio: ["clients"] } }), { company: left, both } = joined(base, mine, theirs);
  assert.deepEqual([left.name, left.menus.studio, both], ["Mía", ["home"], ["name", "menus"]], "the same word written by both is no conflict");
});

test("the places of a menu: its order, what is left out and what is not there today", () => {
  const entries = ["home", "clients", "plan"].map((id) => ({ id }));
  assert.deepEqual(placesOf(null, entries), { chosen: entries, rest: [], away: [] });
  assert.deepEqual(placesOf(["home", "crm", "plan"], entries), { chosen: [{ id: "home" }, { id: "plan" }], rest: [{ id: "clients" }], away: ["crm"] });
});

test("Empresa shows an invitation and the door of every day with the words that are read there", async () => {
  const sent = JSON.parse(await readFile(new URL("../deploy/server/iam/es.json", import.meta.url), "utf8")), { look } = C, { entry } = F;
  const said = (name, values = {}) => sent[name].replace(/\{(\w+)\}/g, (_, one) => values[one]), company = "Taller Azul", who = "Marta Roble";
  assert.deepEqual([look.place(company), look.who(who), look.today("10:05"), look.start, look.unlock, look.open, look.sender(who, company), look.subject(company)],
    [said("placeWithoutName", { company }), said("who", { who }), said("sentToday", { hour: "10:05" }), said("start"), said("unlock"), said("button"), said("sender", { who, company }), said("subjectWithoutName", { company })]);
  assert.deepEqual([look.headline, look.heading(company), look.text, look.login], [entry.headline, entry.heading(company), entry.text, entry.login]);
});
