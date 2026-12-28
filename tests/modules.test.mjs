import test from "node:test";
import assert from "node:assert/strict";
import { APPS, ACTIONS, APP_ACTIONS } from "../src/permissions.mjs";
import { AGENT_APPS, MODULE_PAGES, MODULE_PATHS, CLIENT_MODULES } from "../src/modules.mjs";
import { IDENTITY_MODULES } from "../src/identity/jwt.mjs";
import { RESERVED_NAMES } from "../src/tools.mjs";
import { MATRIX } from "../src/installation-roles.mjs";
import { ViewsStore } from "../src/views.mjs";

test("the agency adds only directory reads and preserves the other grants and agent access", () => {
  assert.deepEqual(APPS, [
    { id: "plane", label: "Plane", por_cliente: true },
    { id: "anuncios", label: "Anuncios", por_cliente: true },
    { id: "crm", label: "CRM", por_cliente: true },
    { id: "tableros", label: "Tableros", por_cliente: true },
    { id: "mcp", label: "Agentes", por_cliente: false },
    { id: "reception", label: "Recepción", por_cliente: false },
    { id: "agente", label: "Agentes de la empresa", por_cliente: false },
    { id: "clientes", label: "Clientes", por_cliente: true },
    { id: "context", label: "Lo que sabemos", por_cliente: true },
  ]);
  assert.deepEqual(ACTIONS, ["leer", "editar", "borrar"]);
  assert.deepEqual(APP_ACTIONS, { agente: ["usar", "contexto", "crear", "administrar"], clientes: ["leer"], context: ["leer", "editar", "confirmar"] });
  assert.deepEqual(AGENT_APPS, ["plane", "anuncios", "crm", "tableros"]);
  assert.deepEqual(CLIENT_MODULES, ["anuncios", "crm", "tableros"]);
});

test("the example retains the identity audiences, paths, report pages, reserved names and entry order", async () => {
  assert.deepEqual(Object.keys(IDENTITY_MODULES), ["anuncios", "tableros", "equipo", "crm", "issues"]);
  for (const members of Object.values(IDENTITY_MODULES)) assert.deepEqual(members, ["team"]);
  assert.deepEqual(MODULE_PATHS, { agente: "agentes" });
  assert.deepEqual(MODULE_PAGES, ["anuncios", "crm", "tableros", "equipo", "issues"]);
  assert.deepEqual([...RESERVED_NAMES].sort(), ["anuncios", "crm", "equipo", "tableros", "issues", "api", "internal", "m", "admin", "auth", "nexo", "_shell"].sort());
  const access = { matrix: async () => Object.fromEntries(MATRIX.roles.map(r => [r.id, r.access])) };
  const views = new ViewsStore({ matrix: MATRIX, access });
  const { entries } = await views.catalogue({ role: "admin", is_guest: false }, []);
  assert.deepEqual(entries.map(e => e.id), ["home", "plan", "studio", "webs", "paid", "ads", "boards", "results", "crm", "clients"]);
});
