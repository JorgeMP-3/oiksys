// The record of Administración: each change in a sentence, with who made it. Texts only, without a page.
import { test } from "node:test";
import assert from "node:assert/strict";
import { sentenceOf, daysOf } from "../public/_frame/v1/admin-record.js";
import A from "../public/_frame/v1/es-admin.js";

const context = { config: null, access: null, permits: { apps: [], tools: [], agentList: [] }, who: (one, nobody = "Alguien") => one?.name ?? nobody,
  roleName: (id) => ({ studio: "Estudio" })[id] ?? "sin puesto", scope: () => "", verb: (_, action) => action };
const tell = (entry) => sentenceOf(entry, context);
const bea = { name: "Bea" }, ana = { name: "Ana" };

test("what is done on the server has nobody's name, and is not told as if somebody of the team had done it", () => {
  assert.match(tell({ kind: "permiso", actor: { id: "bff:install" }, target: bea, scope: "persona", app: "clientes", operation: "leer", before: null, after: "*" }), /^La instalación del portal cambió clientes \(leer\) de Bea/);
  assert.equal(tell({ kind: "identidad", action: "user_created", target: bea }), "Quien lleva el servidor creó la cuenta de Bea");
  assert.equal(tell({ kind: "identidad", action: "recovery_requested", actor: ana, target: bea }), "Ana pidió recuperar la cuenta de Bea");
  assert.equal(tell({ kind: "identidad", action: "recovery_sent", target: bea }), "Quien lleva el servidor envió un enlace de recuperación a Bea");
  assert.equal(tell({ kind: "invitacion", action: "retry_scheduled", target: bea }), "El servidor dejó para luego la invitación de Bea");
});

test("a list says who loaded it and how many, and preparing somebody is not inviting them", () => {
  const server = { id: "bff:list" };
  assert.equal(tell({ kind: "lista", action: "list_loaded", actor: server, clients: 12, people: 1 }), "Quien lleva el servidor cargó una lista: 12 clientes nuevos y 1 persona nueva");
  assert.equal(tell({ kind: "invitacion", action: "prepared", actor: server, target: bea }), "Quien lleva el servidor dio de alta, sin invitar todavía, a Bea");
  assert.equal(tell({ kind: "invitacion", action: "created", actor: server, target: bea }), "Quien lleva el servidor invitó a Bea");
  assert.equal(tell({ kind: "cliente", action: "client_created", actor: server, client: { name: "Óptica Sol" } }), "Quien lleva el servidor creó el cliente Óptica Sol");
});

test("what happens by itself when somebody comes in is not the act of anybody", () => {
  assert.equal(tell({ kind: "identidad", action: "email_set", actor: bea, target: bea }), "Se actualizó el correo de Bea al entrar");
  assert.equal(tell({ kind: "identidad", action: "email_cleared_unverified", target: bea }), "Se quitó el correo de Bea al entrar");
  assert.equal(tell({ kind: "identidad", action: "probe_expired" }), "Caducó una sesión de prueba de un módulo");
});

test("a role says what it was, and an act nobody has named keeps its own name", () => {
  assert.equal(tell({ kind: "rol", actor: ana, target: bea, before: null, after: "studio" }), "Ana dio a Bea el puesto Estudio");
  assert.equal(tell({ kind: "mfa", action: "something_new", actor: ana, target: bea }), "Ana: something_new (Bea)");
});

test("a change says what it was before and what it is now", () => {
  assert.equal(tell({ kind: "ajuste", key: "administran.roles", actor: ana, before: [], after: ["studio"] }), "Ana cambió «Quién administra»: antes, ningún puesto; ahora, Estudio");
  assert.equal(tell({ kind: "github", action: "disconnect_requested", organisation: "empresa-ejemplo", actor: ana }), "Ana pidió desconectar empresa-ejemplo de GitHub, y no consta que terminara");
  assert.equal(tell({ kind: "ajuste", key: "clientes.pueden_entrar", actor: ana, before: true, after: false }), "Ana cambió «Pueden entrar»: antes, sí; ahora, no");
  assert.equal(tell({ kind: "acceso", role: "studio", section: "plan", actor: ana, before: "full", after: "none" }), "Ana cambió la página plan para Estudio: antes, todo; ahora, nada");
  assert.equal(tell({ kind: "membresia", actor: ana, target: bea, before: "client", after: "team" }), "Ana dijo que Bea es del equipo; antes, de fuera del equipo");
  assert.equal(tell({ kind: "membresia", actor: ana, target: bea, before: null, after: "team" }), "Ana dijo que Bea es del equipo");
  assert.equal(tell({ kind: "cliente", action: "client_renamed", actor: ana, client: { name: "Tercero" }, before: "Primero", after: "Segundo" }), "Ana cambió el nombre del cliente Primero: ahora es Segundo");
});

test("nothing of the record is left out: neither how an invitation ended nor that it asked for no second factor", () => {
  assert.equal(tell({ kind: "invitacion", action: "enrollment_factor_optional_by_role", actor: ana, target: bea }), "Ana no exigió segundo factor al invitar, por su puesto, a Bea");
  assert.equal(tell({ kind: "invitacion", action: "cancelled", target: bea }), "El servidor anuló la invitación de Bea");
  assert.equal(tell({ kind: "problema", action: "problem_deleted", actor: ana, target: bea }), "Ana borró un problema que contó Bea");
  const own = { ...ana, id: "00000000-0000-4000-8000-000000000001" };
  assert.equal(tell({ kind: "problema", action: "problem_deleted", actor: own, target: own }), "Ana borró un problema que contó");
  assert.equal(A.record.quiet, undefined);
});

test("the record finds both names when the person who invited someone sees their own action, by id alone", () => {
  const actor = { id: "a", name: "María" }, target = { id: "b", name: "Ma\u200bría" };
  const entry = { kind: "invitacion", action: "created", actor, target, at: Date.parse("2026-12-30T23:15:00Z") };
  const own = { ...context, me: actor.id }, sentence = one => sentenceOf(one, own);
  assert.equal(sentence(entry), "Invitaste a Ma\u200bría");
  assert.equal(sentence({ ...entry, actor: { ...actor, id: "c" } }), "María invitó a Ma\u200bría");
  const opts = { who: context.who, timeZone: "Europe/Madrid", sentence, now: Date.parse("2026-12-31T12:00Z"), query: "maria hoy", filter: "people" };
  const same = { ...entry, target: bea }, yesterday = { ...entry, at: entry.at - 3600000 };
  const client = { ...entry, kind: "cliente", action: "client_created", target: null, client: { name: "Óptica Sol" } };
  const agent = { ...entry, kind: "agente", action: "agent_ended" };
  const read = more => daysOf([entry, same, client, agent, yesterday], { ...opts, ...more });
  assert.deepEqual(read({}).days[0].entries.map(row => row.entry), [entry, same]);
  assert.deepEqual(read({ filter: "all", query: "ayer" }).days.map(one => [one.day, one.title]), [["2026-12-30", "Ayer"]]);
  assert.equal(read({ filter: "clients", query: "sol optica" }).days[0].entries[0].text, "Creaste el cliente Óptica Sol");
  assert.equal(read({ filter: "agents" }).days[0].entries.length, 1);
  assert.deepEqual(read({ query: "nadie" }), { latest: "hoy", days: [] });
});

test("the record only says that a single client was taken away when the two saved lists prove it", () => {
  const own = { ...context, me: "a", permits: { ...context.permits, owners: new Map() }, clients: [{ id: "c", name: "Óptica Sol" }], archived: new Map(), has: { clients: "ready" } };
  const entry = { kind: "permiso", app: "clientes", operation: "leer", scope: "persona", actor: { id: "a", name: "Ana" }, target: bea };
  const text = (before, after) => sentenceOf({ ...entry, before, after }, own);
  assert.equal(text(["a", "c"], ["a"]), "Quitaste Óptica Sol a Bea");
  assert.equal(text(["a"], ["a", "c"]), "Diste Óptica Sol a Bea");
  for (const [before, after] of [["*", ["a"]], [null, ["c"]], [["c", "a"], ["b"]], [["unknown"], []]]) assert.match(text(before, after), /antes, .*; ahora, /);
});
