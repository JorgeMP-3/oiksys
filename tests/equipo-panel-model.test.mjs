import { test } from "node:test";
import assert from "node:assert/strict";
import { OWNERS, changes, message, parseConfig, putBody, toggleRole } from "../modulos/equipo/web/panel-model.js";

const config = { schema_version: "oiksys.config.v1", owner: "bff", version: 4, can_edit: true, settings: [
  { key: "administran.roles", type: "roles", value: ["admin", "administration"], options: [{ value: "admin" }, { value: "administration" }, { value: "paid" }] },
  { key: "personas.incluir_clientes", type: "boolean", value: false },
  { key: "algo.futuro", type: "color", value: "#fff" },
] };

test("panel (#205): reads oiksys.config.v1 and leaves out the types it cannot draw yet", () => {
  const parsed = parseConfig(config);
  assert.equal(parsed.version, 4); assert.equal(parsed.canEdit, true);
  assert.deepEqual(parsed.settings.map(s => s.key), ["administran.roles", "personas.incluir_clientes"]);
  assert.throws(() => parseConfig({ ...config, schema_version: "otra.v2" }));
  assert.throws(() => parseConfig({ ...config, version: "4" }));
  assert.equal(parseConfig({ ...config, can_edit: "sí" }).canEdit, false);
  assert.deepEqual(OWNERS.map(o => o.url), ["/api/admin/config"]);
});

test("panel (#205): only sends what changes, and the order of the roles does not count as a change", () => {
  const { settings } = parseConfig(config);
  assert.deepEqual(changes(settings, { "administran.roles": ["administration", "admin"], "personas.incluir_clientes": false }), {});
  const draft = { "administran.roles": toggleRole(["admin", "administration"], "paid", true), "personas.incluir_clientes": true };
  assert.deepEqual(changes(settings, draft), { "administran.roles": ["admin", "administration", "paid"], "personas.incluir_clientes": true });
  assert.deepEqual(toggleRole(["admin", "paid"], "paid", false), ["admin"]);
  assert.deepEqual(putBody(4, { "personas.incluir_clientes": true }), { version: 4, values: { "personas.incluir_clientes": true } });
});

test("panel (#205): each answer has its sentence; a 409 asks for a review, it does not retry by itself", () => {
  for (const status of [200, 400, 401, 403, 409, 503]) assert.ok(message(status).length > 10);
  assert.match(message(409), /otra vez/);
  assert.equal(message(502), message(503));
});

import { compare, parseOikSys, parsePlane, peopleMessage, peopleView, PEOPLE_URLS } from "../modulos/equipo/web/panel-model.js";

const A = "a0000000-0000-4000-8000-000000000001", B = "b0000000-0000-4000-8000-000000000001";
const C = "c0000000-0000-4000-8000-000000000001", D = "d0000000-0000-4000-8000-000000000001";
const E = "e0000000-0000-4000-8000-000000000001", G = "f0000000-0000-4000-8000-000000000001";
const plane = people => ({ schema_version: "oiksys-team.personas.v1", plane: { people } });
const p = (id, role, active, name) => ({ id, display_name: name ?? null, first_name: null, last_name: null, role, active });

test("people (#205): crosses OikSys and Plane and puts the mismatches first", () => {
  const ours = parseOikSys({ schema_version: "oiksys.people.v1", users: [
    { id: A, display_name: "Ana", role: "admin", is_guest: false },
    { id: B, display_name: "Bea", role: null, is_guest: false },
    { id: C, display_name: "Ciro", role: "paid", is_guest: false },
    { id: "no-uuid", display_name: "x" } ] });
  const theirs = parsePlane(plane([p(A, "admin", true, "ana"), p(C, "member", false), p(D, "member", true, "dani"),
    p(E, "member", false, "ex"), p(G, "guest", true, "cliente"), { id: "x", role: "member", active: true }]));
  const rows = compare(ours, theirs);
  assert.deepEqual(rows.map(r => [r.name, r.issue]), [
    ["Bea", "solo_oiksys"], ["Ciro", "baja_plane"], ["dani", "solo_plane"], ["Ana", null]]);
  assert.equal(rows.find(r => r.id === E), undefined, "desactivada en Plane y ausente en OikSys: no pide nada");
  assert.equal(rows.find(r => r.id === G), undefined, "el cliente invitado queda fuera por defecto");
  assert.equal(compare(ours, theirs, { includeClients: true }).find(r => r.id === G).issue, "solo_plane");
});

test("people: a Plane with another schema is not painted, and the messages say what is missing", () => {
  assert.throws(() => parsePlane({ schema_version: "otro", plane: { people: [] } }));
  assert.throws(() => parseOikSys({}));
  assert.throws(() => parseOikSys({ users: [] }), "la respuesta vieja de /api/admin/roles no vale");
  assert.equal(parsePlane(plane([{ id: A, display_name: "", first_name: "Ana", last_name: "Real", role: "member", active: true }]))[0].name, "Ana Real");
  assert.match(peopleMessage(503, "plane_unavailable"), /solo las personas de \{marca\}/);
  assert.match(peopleMessage(403), /quien administra/);
  assert.deepEqual(PEOPLE_URLS, { oiksys: "/api/admin/people", plane: "/api/equipo/v1/personas" });
});

test("people (#225): only plane_unavailable shows OikSys; 401, 403 or identity close the block", () => {
  const ours = { status: 200, body: { schema_version: "oiksys.people.v1", users: [{ id: A, display_name: "Ana", role: "admin", is_guest: false }] } };
  const err = (status, code) => ({ status, body: code ? { error: { code } } : null });
  const ok = peopleView(ours, { status: 200, body: plane([p(A, "admin", true, "ana")]) });
  assert.equal(ok.rows.length, 1); assert.equal(ok.note, "{marca} y Plane coinciden.");
  const fallback = peopleView(ours, err(424, "plane_unavailable"));
  assert.equal(fallback.rows.length, 1); assert.equal(fallback.rows[0].plane, undefined);
  assert.equal(fallback.planeDown, true, "Plane caído: línea de error con Reintentar"); assert.equal(ok.planeDown, undefined);
  for (const [status, code] of [[403, "forbidden"], [401, "unauthenticated"], [503, "identity_unavailable"], [503, undefined], [500, "plane_unavailable"],
    [503, "plane_unavailable"], [503, "module_unavailable"], [200, undefined]]) {
    const view = peopleView(ours, status === 200 ? { status, body: { schema_version: "otro" } } : err(status, code));
    assert.equal(view.rows, null, `${status} ${code}`);
  }
  assert.match(peopleView(ours, err(403, "forbidden")).note, /quien administra/);
  for (const status of [401, 403, 503]) assert.equal(peopleView(err(status), err(424, "plane_unavailable")).rows, null, "sin OikSys no hay respaldo");
  // OikSys empty and Plane down is not «nobody»: the panel shows it as an error, with Reintentar (#655).
  const vacio = peopleView({ status: 200, body: { schema_version: "oiksys.people.v1", users: [] } }, err(424, "plane_unavailable"));
  assert.deepEqual(vacio.rows, []); assert.equal(vacio.planeDown, true);
});

import { adoptionMessage, adoptionOrders, parseAdoption } from "../modulos/equipo/web/panel-model.js";

const ISS = "https://id.oiksys.example/application/o/oiksys-app/";
const U = n => `00000000-0000-4000-8000-0000000000${String(n).padStart(2, "0")}`;
const plan = (enlaces, ejecucion = "e1") => JSON.stringify({ schema: "oiksys-team.adopcion.v1", ejecucion, enlaces });

test("adoption (#205): the plan of the kit is validated whole and with no addresses", () => {
  const links = parseAdoption(plan([{ issuer: ISS, subject: "a1b2", plane_user_id: U(1) }, { issuer: ISS, subject: "c3d4", plane_user_id: U(2) }]));
  assert.deepEqual(links.map(l => l.plane_user_id), [U(1), U(2)]);
  for (const bad of [
    "no es json", JSON.stringify({ schema: "otra", enlaces: [] }), plan([]),
    plan([{ issuer: "http://id.oiksys.example/x/", subject: "a", plane_user_id: U(1) }]),
    plan([{ issuer: ISS, subject: "ana@ejemplo.test", plane_user_id: U(1) }]),
    plan([{ issuer: ISS, subject: "a", plane_user_id: "no-uuid" }]),
    plan([{ issuer: ISS, subject: "a", plane_user_id: U(1) }, { issuer: ISS, subject: "b", plane_user_id: U(1) }]),
    plan([{ issuer: ISS, subject: "a", plane_user_id: U(1) }, { issuer: ISS, subject: "a", plane_user_id: U(2) }]),
    plan(Array.from({ length: 51 }, (_, i) => ({ issuer: ISS, subject: "s" + i, plane_user_id: U(i) }))),
    plan([{ issuer: ISS, subject: "a", plane_user_id: U(1) }], ""), plan([{ issuer: ISS, subject: "a", plane_user_id: U(1) }], "con espacios"),
  ]) assert.throws(() => parseAdoption(bad), bad.slice(0, 40));
});

test("adoption: orders with the run; the message tells apart created, retry, earlier and uncertain", () => {
  const links = parseAdoption(plan([{ issuer: ISS, subject: "a1", plane_user_id: U(1) }]));
  const order = { issuer: ISS, subject: "a1", plane_user_id: U(1), ejecucion: "e1" };
  assert.deepEqual(adoptionOrders(links, "enlazar"), [{ orden: "adoptar", ...order }]);
  assert.deepEqual(adoptionOrders(links, "deshacer"), [{ orden: "deshacer-adopcion", ...order }]);
  assert.throws(() => adoptionOrders(links, "borrar"));
  assert.match(adoptionMessage(200, undefined, { adopted: true }), /Enlazada ahora/);
  assert.match(adoptionMessage(200, undefined, { adopted: false }), /reintento/);
  assert.match(adoptionMessage(200, undefined, true), /Deshecha/);
  assert.match(adoptionMessage(404, "not_found"), /login propio/, "el 404 de un BFF sin OIDC no es «no disponible»");
  assert.match(adoptionMessage(200, undefined, { id: U(1), created: false }), /inesperada/, "un 200 sin forma conocida no es «hecho»");
  assert.match(adoptionMessage(400, "preexisting"), /antes de esta adopción/);
  assert.match(adoptionMessage(400, "not_adopted"), /no se ha tocado/);
  assert.match(adoptionMessage(400, "identity_taken"), /no se ha tocado/);
  assert.match(adoptionMessage(503), /no se ha hecho/);
  assert.match(adoptionMessage(0), /no sé si se ha hecho/, "sin respuesta es incierto, no un fallo");
});

