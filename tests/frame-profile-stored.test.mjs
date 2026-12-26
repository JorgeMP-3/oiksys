// Mi perfil → «Lo que se guarda de ti» (oiksys-frame.v1): what a person can see of what OikSys keeps about them. In a
// browser, and deleting it: tests/work-profile.test.mjs.
import assert from "node:assert/strict";
import test from "node:test";
import { storedOf } from "../public/_frame/v1/profile-model.js";
import { emptyProfile } from "../public/profile-model.js";
import P from "../public/_frame/v1/es-profile.js";

const PROFILE = { ...emptyProfile(), status: "complete", proposed_role: "studio", proposed_department: "paid", theme: "dark", background: "warm", apps: ["plane", "crm"], interests: ["clientes"], block_order: ["alerts", "today"], dismissed: ["app:mcp", "news:0123456789abcdef"] };

test("what is stored, whole and in words: nothing of it is left out, and an unknown choice is shown as it is", () => {
  assert.deepEqual(storedOf(PROFILE), [["role", ["Estudio"]], ["department", ["Paid Media"]], ["theme", ["Oscuro"]], ["background", ["Gris cálido"]], ["apps", ["Plane", "CRM"]],
    ["interests", ["Clientes y ventas"]], ["blocks", ["Alertas de los anuncios", "Hoy"]], ["dismissed", ["2"]]].map(([id, values]) => ({ id, values })));
  for (const nothing of [null, undefined, "x"]) assert.equal(storedOf(nothing), null);
  assert.deepEqual(storedOf({ ...emptyProfile(), proposed_role: "retired", apps: ["gone"] }).filter(({ values }) => values.length).map(({ id, values }) => [id, values]), [["role", ["retired"]], ["theme", ["Claro"]], ["background", ["Gris neutro"]], ["apps", ["gone"]]]);
  // Every field of the document has its row, except the two that say nothing of the person.
  const named = { proposed_role: "role", proposed_department: "department", theme: "theme", background: "background", apps: "apps", interests: "interests", block_order: "blocks", dismissed: "dismissed" };
  assert.deepEqual(Object.keys(emptyProfile()).filter((key) => !Object.hasOwn(named, key)), ["version", "status"]);
  assert.deepEqual(Object.values(named).sort(), Object.keys(P.stored.rows).sort());
});
