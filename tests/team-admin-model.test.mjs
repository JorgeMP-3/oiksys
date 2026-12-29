import { test } from "node:test";
import assert from "node:assert/strict";
import { BRAND } from "../modulos/equipo/web/marca.js";
import { cellChoice, choiceValue, cellKey, effectiveScope, listOf, outsideList, ownsList, withinList, parsePermissions, parseRegistryClients, permissionChanges, permissionsLocked, permissionsOutcome, scopeKind, scopeLabel, setScope } from "../modulos/equipo/web/admin-model.js";
import { deactivationMessage, parseDeactivations, LOGIN_ISSUER, linkBody, loginConfirmText, loginOutcome, parseSubject, shortSub, unlinkBody } from "../modulos/equipo/web/admin-model.js";
import { ISSUER } from "../src/auth-oidc/client.mjs";
import { CUT_NOW, agentMay, parseAgents, accessChanges, accessOutcome, ownRowLocked, parseAccess, describe, parseAudit, PENDING, TABS, accountMessage, actor, configOutcome, parseClients, accountRows, confirmText, orderBody, orderOutcome, parseIdentities, parseMatrix, parseMe, parseRoles, pickTab, roleBody,
  roleMessage, roleOutcome }
  from "../modulos/equipo/web/admin-model.js";

const A = "11111111-1111-4111-8111-111111111111", B = "22222222-2222-4222-8222-222222222222";
const C = "33333333-3333-4333-8333-333333333333", D = "44444444-4444-4444-8444-444444444444", G = "55555555-5555-4555-8555-555555555555";
const roles = { users: [
  { id: A, display_name: "Ana", role: "admin", is_owner: true, is_guest: false, proposal: null },
  { id: B, display_name: "Bea", role: null, is_owner: false, is_guest: false, proposal: { proposed_role: "paid" } },
  { id: C, display_name: "carla@cliente.test", role: "studio", is_owner: false, is_guest: false },
  { id: D, display_name: "Dani", role: "paid", is_owner: false, is_guest: false },
  { id: G, display_name: "Cliente", role: "client", is_owner: false, is_guest: true },
  { id: "no-es-uuid", display_name: "X", is_owner: false, is_guest: false },
  { id: ["66666666-6666-4666-8666-666666666666"], display_name: "Array", is_owner: false, is_guest: false },
  { id: "77777777-7777-4777-8777-777777777777", display_name: "Sin is_owner", is_guest: false },
] };
const E = "88888888-8888-4888-8888-888888888888";
const identities = { identities: [
  { id: A, status: "active", issuer: "https://login.oiksys.example/application/o/oiksys/", subject: "a" },
  { id: B, status: "active", issuer: null, subject: null },
  { id: C, status: "disabled", issuer: "https://login.oiksys.example/application/o/oiksys/", subject: "c" },
  { id: C, status: "disabled", issuer: "https://otro.example/x/", subject: "c2" },
  { id: D, status: "raro" },
  { id: E, status: "disabled", issuer: null, subject: null },
] };

test("admin: the tabs exist only if their piece is there, and the URL chooses one that exists", () => {
  assert.deepEqual(TABS.map(t => t.id), ["personas", "altas", "clientes", "adopcion", "ajustes", "jev", "acceso", "permisos", "agentes", "registro"]);
  assert.equal(pickTab("#altas", ["personas", "altas"]), "altas");
  assert.equal(pickTab("#adopcion", ["personas", "altas"]), "personas");
  assert.equal(pickTab("", []), null);
});

test("admin: the matrix without «client», and the names with @ do not show", () => {
  assert.deepEqual(parseMatrix({ roles: [{ id: "admin", label: "Administrador" }, { id: "client", label: "Cliente" }, { id: 3 }] }),
    [{ id: "admin", label: "Administrador" }]);
  assert.throws(() => parseMatrix({}));
  const users = parseRoles(roles);
  assert.deepEqual(users.map(u => u.id), [A, B, C, D, G]);
  assert.equal(users.find(u => u.id === C).name, "Sin nombre");
  assert.equal(users.find(u => u.id === B).proposed, "paid");
  assert.throws(() => parseRoles({ users: "x" }));
  assert.equal(parseRoles({ users: [{ id: ["x"] }] }).length, 0);
});

test("admin: one row per person with their state; deactivating and reactivating only with a login link", () => {
  const people = parseIdentities(identities);
  assert.deepEqual([...people.keys()], [A, B, C, E]);
  assert.deepEqual(people.get(C), { status: "disabled", login: true, links: [
    { issuer: "https://login.oiksys.example/application/o/oiksys/", subject: "c", generation: null }, { issuer: "https://otro.example/x/", subject: "c2", generation: null }] });
  assert.deepEqual(people.get(B), { status: "active", login: false, links: [] });

  const users = parseRoles({ users: [...roles.users, { id: E, display_name: "Eva", role: "paid", is_owner: false, is_guest: false }] });
  const me = { id: D, owner: false, csrf: "t", adminRoles: ["admin"] };
  const rows = accountRows(users, people, me);
  assert.deepEqual(rows.map(r => r.id), [A, B, D, E, C], "guests do not show and deactivated people go last");
  const by = Object.fromEntries(rows.map(r => [r.id, r]));
  assert.equal(by[A].action, null, "an owner is not deactivated from here");
  assert.equal(by[A].canRole, false, "only an owner changes the role of another owner");
  assert.equal(by[B].action, null, "active with no login link: deactivating would change nothing");
  assert.equal(by[E].action, null, "deactivated with no link: reactivating would not let them in");
  assert.equal(by[C].action, "activar");
  assert.equal(by[D].status, "none", "no valid row in the map: they have no OikSys account");
  assert.equal(by[D].action, null);

  const linked = new Map([[B, { status: "active", login: true }], [A, { status: "active", login: true }]]);
  assert.equal(accountRows(users, linked, me).find(r => r.id === B).action, "desactivar");
  assert.equal(accountRows(users, linked, { id: B, owner: true }).find(r => r.id === B).action, null, "nobody deactivates themselves");
  assert.equal(accountRows(users, linked, { id: B, owner: true }).find(r => r.id === A).canRole, true);
  const unknown = accountRows(users, null, me);
  assert.ok(unknown.every(r => r.status === "unknown" && r.action === null), "if the installation's own login does not answer, nothing is offered");
});

test("admin: with no complete session everything stays read-only", () => {
  const ok = { user: { id: D, is_owner: false, role: "administration" }, csrf_token: "t" };
  assert.deepEqual(parseMe(ok), { id: D, owner: false, role: "administration", csrf: "t" });
  assert.deepEqual(parseMe({ ...ok, user: { id: D, is_owner: false, role: null } }), { id: D, owner: false, role: null, csrf: "t" });
  for (const bad of [null, {}, { ...ok, user: { is_owner: false, role: "admin" } }, { ...ok, user: { id: [D], is_owner: false, role: "admin" } },
    { ...ok, user: { id: D, role: "admin" } }, { ...ok, csrf_token: "" }, { ...ok, user: { id: D, is_owner: false } },
    { ...ok, user: { id: D, is_owner: false, role: ["admin"] } }])
    assert.equal(parseMe(bad), null);
  const linked = new Map([[B, { status: "active", login: true }], [C, { status: "disabled", login: true }]]);
  assert.ok(accountRows(parseRoles(roles), linked, null).every(r => r.action === null && r.canRole === false));
  assert.ok(!parseRoles(roles).some(u => u.name === "Sin is_owner"), "without a boolean is_owner the row does not show");
});

test("admin: only a 200 with the expected body states anything, and what is uncertain leaves the block read-only", () => {
  const sure = (o, re) => { assert.equal(o.settled, true); assert.match(o.message, re); };
  const unsure = o => { assert.equal(o.settled, false); assert.match(o.message, /No sé si se ha hecho/); };
  sure(orderOutcome(200, { orden: "desactivar", resultado: true }, "desactivar"), /^Hecho y registrado/);
  sure(orderOutcome(200, { orden: "desactivar", resultado: false }, "desactivar"), /nada que cambiar/);
  unsure(orderOutcome(200, { orden: "activar", resultado: true }, "desactivar"));
  unsure(orderOutcome(200, null, "desactivar"));
  unsure(orderOutcome(502, null, "activar"));
  unsure(orderOutcome(0, null, "activar"));
  sure(orderOutcome(403, { error: { code: "forbidden" } }, "activar"), /no tienes permiso o tu sesión ya no vale/);
  sure(orderOutcome(400, { error: { code: "invalid_request" } }, "activar"), /ha cambiado/);
  sure(roleOutcome(200, { user_id: B, role: "paid" }, B, "paid"), /^Rol confirmado/);
  unsure(roleOutcome(200, { user_id: B, role: "admin" }, B, "paid"));
  unsure(roleOutcome(503, null, B, "paid"));
  sure(roleOutcome(400, null, B, "paid"), /no se puede confirmar/);
  const me = { id: D, owner: true, csrf: "t" }, linked = new Map([[B, { status: "active", login: true }]]);
  assert.equal(actor(me, false), me);
  assert.ok(accountRows(parseRoles(roles), linked, actor(me, true)).every(r => r.action === null && r.canRole === false));
  assert.match(PENDING, /Comprobar/);
});

test("admin: what is sent and what is said", () => {
  assert.deepEqual(roleBody(B, "paid"), { user_id: B, role: "paid" });
  assert.deepEqual(orderBody(B, "desactivar"), { orden: "desactivar", user_id: B });
  assert.match(confirmText({ name: "Bea" }, "desactivar"), /se pedirá también la baja de su membresía en Plane/);
  assert.match(confirmText({ name: "Bea" }, "desactivar"), /Plane no responde/);
  assert.match(confirmText({ name: "Bea" }, "activar"), /^Reactivar a Bea/);
  assert.match(accountMessage(0), /No sé si se ha hecho/, "with no answer it is not said to have failed");
  assert.match(accountMessage(404), /no está activo/);
  assert.match(accountMessage(403), /No se ha cambiado nada/);
});

test("a failed refresh preserves a confirmed change and never claims the write was undone", () => {
  for (const status of [0, 400, 401, 403, 503]) {
    const message = roleMessage(status, "Clasificación actualizada.");
    assert.match(message, /^Clasificación actualizada\. .+/);
    assert.doesNotMatch(message, /No se ha cambiado nada/);
  }
});

test("deactivations: only shows open intentions and tells apart closing and an uncertain result", () => {
  const body = { schema_version: "oiksys-team.bajas.v1", bajas: [
    { id: C, persona: B, actor: A, estado: "desconocida" }, { id: D, persona: A, actor: A, estado: "hecha" },
  ] };
  const open = parseDeactivations(body);
  assert.equal(open.size, 1); assert.equal(open.get(B)[0].estado, "desconocida");
  assert.match(deactivationMessage(open.get(B)[0]), /sin confirmar/);
  assert.match(deactivationMessage({ estado: "hecha", resultado: "sin_vinculo" }), /no hay vínculo/);
  for (const state of ["verificar_bff", "reactivada"]) {
    const pending = parseDeactivations({ schema_version: "oiksys-team.bajas.v1", bajas: [{ id: C, persona: B, actor: A, estado: state }] });
    assert.equal(pending.get(B)[0].estado, state);
    assert.match(deactivationMessage(pending.get(B)[0]), state === "reactivada" ? /recupera su membresía en Plane/ : /falta comprobar/);
  }
  assert.match(deactivationMessage({ estado: "resuelta", resultado: "plane_reactivado" }), /Recuperación de Plane comprobada/);
  assert.match(deactivationMessage({ estado: "reactivada", resultado: "vinculo_cambiado" }), /El vínculo cambió/);
  assert.throws(() => parseDeactivations({ ...body, bajas: [...body.bajas, { id: G, persona: B, actor: A, estado: "preparada" }] }));
  const concurrent = parseDeactivations({ schema_version: "oiksys-team.bajas.v1", bajas: [
    { id: C, persona: B, actor: A, estado: "reactivada" }, { id: D, persona: B, actor: A, estado: "verificar_bff" },
    { id: G, persona: B, actor: A, estado: "preparada" },
  ] });
  assert.deepEqual(concurrent.get(B).map(row => row.estado), ["reactivada", "verificar_bff", "preparada"]);
  assert.match(deactivationMessage({ estado: "resuelta", resultado: "plane_ausente" }), /no existe/);
});

test("clients (oiksys.clients.v1): apart, with no addresses and by name; their settings, only in their tab", async () => {
  const { parseConfig } = await import("../modulos/equipo/web/panel-model.js");
  assert.deepEqual(parseClients({ schema_version: "oiksys.clients.v1", clients: [
    { id: C, display_name: "Zeta Flores" }, { id: A, display_name: "ana@cliente.test" }, { id: ["x"], display_name: "X" }] }),
  [{ id: A, name: "Sin nombre" }, { id: C, name: "Zeta Flores" }]);
  assert.throws(() => parseClients({ schema_version: "oiksys.people.v1", clients: [] }));
  const config = { schema_version: "oiksys.config.v1", version: 2, can_edit: true, settings: [
    { key: "administran.roles", type: "roles", value: [] },
    { key: "personas.incluir_clientes", type: "boolean", value: false, group: "clientes" },
    { key: "clientes.pueden_entrar", type: "boolean", value: true, group: "clientes" }] };
  assert.deepEqual(parseConfig(config).settings.map(s => s.key), ["administran.roles"], "Ajustes does not repeat those of clients");
  assert.deepEqual(parseConfig(config, "clientes").settings.map(s => s.key), ["personas.incluir_clientes", "clientes.pueden_entrar"]);
});

test("clients: saving the door only states something with a 200 and its version; what is uncertain, read-only", () => {
  assert.equal(configOutcome(200, { version: 3 }).settled, true);
  for (const status of [400, 401, 403, 409]) assert.equal(configOutcome(status, null).settled, true, String(status));
  for (const [status, body] of [[200, {}], [200, null], [502, null], [0, null], [503, { error: "x" }]]) {
    const outcome = configOutcome(status, body);
    assert.equal(outcome.settled, false, `${status}`); assert.match(outcome.message, /No sé si se ha hecho/);
  }
  assert.match(confirmText({ name: "Bea" }, "activar"), new RegExp(BRAND.replace(/[{}]/g, "\\$&")));
  assert.match(CUT_NOW, /«Dar de baja»/, "beside the setting: closing the door already deactivates them");
  assert.match(CUT_NOW, /Plane no responde/);
  assert.match(CUT_NOW, /para quien se ofrezca/, "deactivating is not presented as cutting every access");
  assert.match(CUT_NOW, /no les ofrece una baja individual ni cierra su sesión/, "nor is Plane presented as cutting every access");
  assert.doesNotMatch(CUT_NOW, /se corta en Plane/);
  // A guest is not offered being deactivated, not even with an active login link.
  const guest = accountRows(parseRoles(roles), new Map([[G, { status: "active", login: true }]]), { id: D, owner: true, csrf: "t" });
  assert.equal(guest.find(r => r.id === G), undefined);
});

test("audit (oiksys.audit.v1): what is malformed does not show, with no addresses, and each entry says who did what", () => {
  assert.throws(() => parseAudit({ schema_version: "oiksys.clients.v1", entries: [] }));
  const ana = { id: A, display_name: "Ana" }, bea = { id: B, display_name: "bea@cliente.test" };
  const { entries, next } = parseAudit({ schema_version: "oiksys.audit.v1", next: "1:rol:2", entries: [
    { at: 3, kind: "rol", action: "role_confirmed", actor: ana, target: bea, before: null, after: "admin" },
    { at: 2, kind: "ajuste", action: "setting_changed", actor: ana, target: null, key: "administran.roles", before: ["admin"], after: ["admin", "paid"] },
    { at: 1, kind: "identidad", action: "user_disabled", actor: null, target: { id: B, display_name: "Bea" } },
    { at: "x", kind: "rol", action: "role_confirmed" }, { at: 1, kind: "otro", action: "x" }] });
  assert.equal(entries.length, 3); assert.equal(next, "1:rol:2");
  const labels = { roles: new Map([["admin", "Administrador"], ["paid", "Paid"]]), settings: new Map([["administran.roles", "Quién administra"]]) };
  assert.equal(describe(entries[0], labels), "Ana cambió el rol de Sin nombre: sin rol → Administrador", "a name with @ does not show");
  assert.equal(describe(entries[1], labels), "Ana cambió «Quién administra»: Administrador → Administrador, Paid");
  assert.equal(describe(entries[2]), "Quien administra el servidor dio de baja a Bea");
  assert.equal(describe({ kind: "identidad", action: "emergency_issued", target: { name: "Bea" } }), "Desde el servidor se emitió una entrada de emergencia para Bea");
  assert.equal(describe({ kind: "identidad", action: "emergency_login", target: { name: "Bea" } }), "Desde el servidor se usó una entrada de emergencia para Bea");
  assert.equal(describe({ kind: "identidad", action: "nueva_cosa", actor: null, target: null }), "Quien administra el servidor: nueva_cosa (Alguien)");
  // Every action the portal writes in the record of identities and invitations has its words: none shows its code.
  for (const [kind, action] of [["identidad", "recovery_requested"], ["identidad", "recovery_sent"], ["identidad", "email_set"], ["identidad", "email_cleared_unverified"],
    ["identidad", "probe_created"], ["identidad", "probe_expired"], ["identidad", "probe_revoked"], ["invitacion", "enrollment_factor_optional_by_role"]])
    assert.doesNotMatch(describe({ kind, action, actor: null, target: { name: "Bea" } }), /_/, action);
  assert.equal(describe({ kind: "identidad", action: "recovery_sent", actor: null, target: { name: "Bea" } }), "Quien administra el servidor envió un enlace de recuperación a Bea");
  assert.equal(parseAudit({ schema_version: "oiksys.audit.v1", entries: [], next: "" }).next, null);
});

test("the changes made to clients appear in the log, with the name of the client", () => {
  const actor = { id: A, display_name: "Ana" }, client = { id: "cl_1", name: "Café Uno" };
  const { entries } = parseAudit({ schema_version: "oiksys.audit.v1", entries: [
    { at: 6, action: "client_created", before: null, after: "Café" }, { at: 5, action: "client_renamed", before: "Café", after: "Café Uno" },
    { at: 4, action: "client_archived", before: "active", after: "archived" }, { at: 3, action: "client_restored", before: "archived", after: "active" },
    { at: 2, action: "plane_linked", before: null, after: B }, { at: 1, action: "plane_unlinked", before: B, after: null },
  ].map(entry => ({ kind: "cliente", target: null, actor, client, ...entry })) });
  assert.deepEqual(entries.map(entry => describe(entry)), ["Ana añadió el cliente «Café Uno»", "Ana cambió el nombre de un cliente: «Café» → «Café Uno»",
    "Ana archivó el cliente «Café Uno»", "Ana recuperó el cliente «Café Uno»", "Ana enlazó con Plane el cliente «Café Uno»", "Ana quitó el enlace con Plane del cliente «Café Uno»"]);
  // The first load of the registry is run on the server, under a name that is no person's.
  assert.equal(describe({ ...entries[0], actor: { id: "sembrar-clientes", name: "" } }), "Quien administra el servidor añadió el cliente «Café Uno»");
});

test('membership changes appear in the administration audit', () => {
  const { entries } = parseAudit({ schema_version: 'oiksys.audit.v1', entries: [{ at: 1, kind: 'membresia', action: 'membership_changed',
    actor: { id: A, display_name: 'Ana' }, target: { id: B, display_name: 'Bea' }, before: null, after: 'team' }] });
  assert.equal(describe(entries[0]), 'Ana cambió la clasificación de Bea: sin clasificar → equipo');
});

test("roles and sections (oiksys.access.v1): only what changes is sent, and the guards are explained", () => {
  assert.throws(() => parseAccess({ schema_version: "oiksys.audit.v1" }));
  const read = parseAccess({ schema_version: "oiksys.access.v1", version: 4,
    sections: [{ id: "home", label: "Inicio", editable: true }, { id: "administration", label: "Administración" }, { id: 3 }],
    roles: [{ id: "admin", label: "Administrador" }, { id: "agile", label: "Agile Coach" }],
    access: { admin: { home: "full", administration: "full" }, agile: { home: "raro" } } });
  assert.deepEqual(read.access.agile, { home: "none", administration: "none" }, "what is unknown or missing is seen as no access");
  assert.deepEqual(read.sections.map(s => s.editable), [true, false], "a module can only be edited if the BFF says so");
  const draft = structuredClone(read.access); draft.agile.home = "partial"; draft.agile.administration = "full";
  assert.deepEqual(accessChanges(read, draft), [{ role: "agile", section: "home", level: "partial" }], "what is fixed is not sent");
  assert.equal(ownRowLocked({ owner: false, role: "administration" }, "administration"), true);
  assert.equal(ownRowLocked({ owner: false, role: "admin" }, "admin"), true);
  assert.equal(ownRowLocked({ owner: true, role: "agile" }, "agile"), false);
  assert.equal(ownRowLocked(null, "agile"), true);
  // The real path: the session of /auth/session, through parseMe, blocks one's own row.
  const session = role => ({ user: { id: D, is_owner: false, role }, csrf_token: "t" });
  assert.equal(ownRowLocked(parseMe(session("administration")), "administration"), true);
  assert.equal(ownRowLocked(parseMe(session("administration")), "agile"), true, "unreadable settings");
  assert.equal(ownRowLocked({ ...parseMe(session("administration")), adminRoles: ["administration"] }, "agile"), false);
  assert.equal(ownRowLocked(parseMe({ user: { id: D, is_owner: false }, csrf_token: "t" }), "agile"), true, "without a role, nothing is touched");
  assert.match(accessOutcome(403, { error: "own_role" }).message, /propietario/);
  assert.match(accessOutcome(409, { error: "version_conflict" }).message, /cambió el acceso/);
  assert.equal(accessOutcome(200, { version: 5 }).settled, true);
  assert.equal(accessOutcome(502, null).settled, false);
  assert.equal(describe({ kind: "acceso", actor: { name: "Ana" }, role: "agile", section: "studio", before: "none", after: "full" },
    { roles: new Map([["agile", "Agile Coach"]]), sections: new Map([["studio", "Estudio"]]) }), "Ana cambió el acceso de Agile Coach a «Estudio»: sin acceso → completo");
});

// Permissions (oiksys.permisos.v1).
const P1 = "66666666-6666-4666-8666-666666666666", P2 = "77777777-7777-4777-8777-777777777777";
const permissionsBody = () => ({ schema_version: "oiksys.permisos.v1", version: 4,
  apps: [{ id: "anuncios", label: "Anuncios", por_cliente: true }, { id: "mcp", label: "Agentes", por_cliente: false }, { id: 7 }],
  actions: ["leer", "editar", "borrar", "otra"], roles: [{ id: "paid", label: "Paid" }, { id: "client", label: "Cliente" }, { id: "agile", label: "Agile" }],
  templates: { paid: { anuncios: { leer: "*", editar: [P1] }, mcp: { leer: "*", editar: [P1] } }, client: { anuncios: { leer: "*" } } },
  exceptions: { [B]: { anuncios: { editar: [P1, P2], leer: [] } }, "no-uuid": { anuncios: { leer: "*" } } },
  invalid: [{ user_id: B, app: "anuncios", action: "borrar" }, { user_id: "x" }] });

test("permissions: what does not fit does not show, and the template and the exceptions are read as they are", () => {
  assert.throws(() => parsePermissions({ ...permissionsBody(), schema_version: "oiksys.access.v1" }));
  const read = parsePermissions(permissionsBody());
  const mixed = permissionsBody();
  mixed.templates.paid.anuncios.editar = [P1, "cl_00000000000000000000000001"];
  assert.deepEqual(parsePermissions(mixed).templates.paid.anuncios.editar, [P1, "cl_00000000000000000000000001"]);
  assert.deepEqual(read.apps.map(a => a.id), ["anuncios", "mcp"]);
  assert.deepEqual(read.actions, ["leer", "editar", "borrar"]);
  assert.deepEqual(read.roles.map(r => r.id), ["paid", "agile"], "the client role is not edited");
  assert.deepEqual(read.templates, { paid: { anuncios: { leer: "*", editar: [P1] }, mcp: { leer: "*" } } }, "a list in an app that is not per client does not show");
  assert.deepEqual(Object.keys(read.exceptions), [B]);
  assert.deepEqual([...read.invalid], [cellKey(B, "anuncios", "borrar")]);
});

test("permissions: the resolution of the panel is that of the BFF (person > role > nothing) and says where it comes from", () => {
  const read = parsePermissions(permissionsBody()), draft = structuredClone(read);
  assert.deepEqual(effectiveScope(draft, "paid", B, "anuncios", "editar"), { value: [P1, P2], source: "persona" });
  assert.deepEqual(effectiveScope(draft, "paid", B, "anuncios", "leer"), { value: [], source: "persona" }, "removing is an exception too");
  assert.deepEqual(effectiveScope(draft, "paid", B, "mcp", "leer"), { value: "*", source: "rol" });
  assert.deepEqual(effectiveScope(draft, null, B, "mcp", "leer"), { value: [], source: "ninguna" }, "without a role, no template");
  assert.equal(scopeKind("*"), "all"); assert.equal(scopeKind([P1]), "some"); assert.equal(scopeKind([]), "none"); assert.equal(scopeKind(undefined), "none");
  const names = new Map([[P1, "Óptica Nortelia"]]);
  assert.equal(scopeLabel("*"), "todos los clientes"); assert.equal(scopeLabel([]), "nada");
  assert.equal(scopeLabel([P1, P2], names), "2 clientes: Óptica Nortelia, cliente 77777777");
});

test("permissions: the changes come out in the format of the PUT, null removes, and an unreadable exception that is touched is repaired", () => {
  const read = parsePermissions(permissionsBody()), draft = structuredClone(read);
  assert.deepEqual(permissionChanges(read, draft), []);
  setScope(draft, "rol", "agile", "anuncios", "leer", [P2, P1, P1]);
  setScope(draft, "rol", "paid", "anuncios", "editar", null);
  setScope(draft, "persona", B, "anuncios", "editar", null);
  assert.deepEqual(permissionChanges(read, draft), [
    { kind: "rol", role: "agile", app: "anuncios", action: "leer", clients: [P1, P2] },
    { kind: "rol", role: "paid", app: "anuncios", action: "editar", clients: null },
    { kind: "persona", user_id: B, app: "anuncios", action: "editar", clients: null },
  ]);
  // The unreadable one is worth [] today (it denies): untouched, nothing is sent; touched, it is sent even if it is the
  // same.
  const repair = structuredClone(read);
  setScope(repair, "persona", B, "anuncios", "borrar", []);
  assert.deepEqual(permissionChanges(read, repair), [{ kind: "persona", user_id: B, app: "anuncios", action: "borrar", clients: [] }]);
});

test("permissions: the own guard is that of the BFF, and the texts say what happened", () => {
  const me = { id: B, owner: false, role: "paid", csrf: "x", adminRoles: ["paid", "management"] };
  assert.equal(permissionsLocked(null, "rol", "agile"), true);
  assert.equal(permissionsLocked(me, "persona", B), true, "their own exceptions");
  assert.equal(permissionsLocked(me, "rol", "paid"), true, "the template of their role");
  assert.equal(permissionsLocked(me, "rol", "agile"), false);
  assert.equal(permissionsLocked(me, "rol", "management"), true, "another administrator role");
  assert.equal(permissionsLocked(me, "rol", "admin"), false, "admin can also be an ordinary role");
  assert.equal(permissionsLocked(me, "persona", C, { role: "management" }), true);
  assert.equal(permissionsLocked(me, "persona", C, { role: "agile" }), false);
  assert.equal(permissionsLocked(me, "persona", C, { role: "agile", owner: true }), true);
  assert.equal(permissionsLocked({ ...me, owner: true }, "persona", B), false, "an owner, everything");
  assert.match(permissionsOutcome(403, { error: "own_permissions" }).message, /propietario/);
  assert.match(permissionsOutcome(409, {}).message, /vuelto a cargar/);
  assert.deepEqual(permissionsOutcome(200, { version: 5 }).settled, true);
  assert.equal(permissionsOutcome(502, null).settled, false, "without knowing whether it was saved: read-only until it is checked");
  const registry = { schema_version: "oiksys.client-registry.v1", clients: [
    { id: "cl_00000000000000000000000002", name: "Sur", state: "active" },
    { id: "cl_00000000000000000000000001", name: "Norte", state: "active" },
    { id: "cl_00000000000000000000000003", name: "Archived", state: "archived" },
    { id: P1, name: "Plane project", state: "active" },
  ] };
  assert.deepEqual(parseRegistryClients(registry).map(p => p.name), ["Norte", "Sur"]);
  assert.throws(() => parseRegistryClients({ user: { projects: [{ id: P1, name: "Norte" }] } }));
  assert.deepEqual(parseRegistryClients({ ...registry, clients: [] }), []);
  assert.deepEqual(parseRegistryClients(registry).map(c => c.id), ["cl_00000000000000000000000001", "cl_00000000000000000000000002"]);
});

test("audit: the changes of permissions are told in plain words", () => {
  const { entries } = parseAudit({ schema_version: "oiksys.audit.v1", entries: [
    { at: 2, kind: "permiso", action: "permission_changed", actor: { id: A, display_name: "Ana" }, target: null, scope: "rol", role: "paid", app: "anuncios", operation: "leer", before: null, after: "*" },
    { at: 1, kind: "permiso", action: "permission_changed", actor: { id: A, display_name: "Ana" }, target: { id: B, display_name: "Bea" }, scope: "persona", app: "mcp", operation: "editar", before: "*", after: null },
  ] });
  const labels = { roles: new Map([["paid", "Paid"]]), apps: new Map([["anuncios", "Anuncios"], ["mcp", "Agentes"]]) };
  assert.equal(describe(entries[0], labels), "Ana cambió la plantilla del rol Paid en Anuncios · Leer: nada → todos los clientes");
  assert.equal(describe(entries[1], labels), "Ana cambió la excepción de Bea en Agentes · Editar: todos los clientes → como su rol");
  // A client is named, as in the rest of the page; one that is no longer in the registry keeps the start of its id.
  const some = { at: 1, kind: "permiso", action: "permission_changed", actor: { id: A, display_name: "Ana" }, target: null, scope: "rol", role: "paid", app: "clientes", operation: "leer", before: ["cl_one"], after: ["cl_one", "cl_two"] };
  assert.match(describe(some, { clients: new Map([["cl_one", "Café de la Plazuela"]]) }), /1 cliente: Café de la Plazuela → 2 clientes: Café de la Plazuela, cliente cl_two$/);
});

test("permissions: «Algunos clientes» stays chosen with no client ticked and lets the first be ticked, from nothing, inherited or all", () => {
  const read = parsePermissions(permissionsBody());
  for (const [kind, key, app, action, start] of [["rol", "agile", "anuncios", "leer", "none"], ["persona", B, "anuncios", "borrar", "inherit"], ["rol", "paid", "anuncios", "leer", "all"]]) {
    const draft = structuredClone(read), tree = kind === "rol" ? draft.templates : draft.exceptions;
    assert.equal(cellChoice(kind, tree[key]?.[app]?.[action], false), start);
    // Choosing «Algunos clientes»: the empty list is saved and the selector is still «some» on painting again.
    setScope(draft, kind, key, app, action, choiceValue(kind, "some", tree[key]?.[app]?.[action]));
    assert.deepEqual(tree[key][app][action], []);
    assert.equal(cellChoice(kind, tree[key][app][action], true), "some", "it does not go back to «Nada»");
    // Tick the first one.
    setScope(draft, kind, key, app, action, [P1]);
    assert.equal(cellChoice(kind, tree[key][app][action], true), "some");
    assert.deepEqual(permissionChanges(read, draft).find(c => c.app === app && c.action === action).clients, [P1]);
  }
  assert.equal(choiceValue("rol", "none"), null);
  assert.deepEqual(choiceValue("persona", "none"), [], "«No» for a person is [] (removed), also in the MCP");
  assert.equal(choiceValue("persona", "inherit"), null); assert.equal(choiceValue("rol", "all"), "*");
  assert.deepEqual(choiceValue("rol", "some", "*"), [], "from «Todos» to «Algunos» it starts with none");
});

test("permissions: the list «Clientes» is the limit, and the page says at that moment what it does not let through", () => {
  const [A, C, D] = [1, 2, 3].map(n => "cl_0000000000000000000000000" + n), body = permissionsBody();
  body.apps.push({ id: "clientes", label: "Clientes", por_cliente: true });
  body.templates = { paid: { clientes: { leer: [A, C] }, anuncios: { leer: "*" } } }; body.exceptions = { [B]: { anuncios: { leer: [C, D, P1, P2] } } };
  const draft = parsePermissions(body), registry = parseRegistryClients({ schema_version: "oiksys.client-registry.v1", clients: [
    { id: A, name: "Norte", state: "active", plane_history: [P1] }, { id: D, name: "Sur", state: "active", plane_history: [] }] });
  const owners = new Map(registry.flatMap(client => client.projects.map(project => [project, client.id])));
  assert.deepEqual([listOf(draft, "rol", "paid"), listOf(draft, "rol", "agile"), listOf(draft, "persona", B, "paid"), listOf(draft, "persona", B, null)], [[A, C], [], [A, C], []]);
  assert.deepEqual(withinList("*", [A, C]), { value: [A, C], outside: [] });
  assert.deepEqual(withinList([C, D], "*"), { value: [C, D], outside: [] });
  assert.deepEqual(withinList([C, D], []), { value: [], outside: [C, D] });
  // P1 is a project of A, which the list has. P2 is of nobody: no list has it, and it goes on where it was given.
  assert.deepEqual(withinList([C, D, P1, P2], [A, C], owners), { value: [C, P1, P2], outside: [D] });
  assert.deepEqual(withinList([P1], [C], owners), { value: [], outside: [P1] });
  // One client away from somebody who has them from their role: the list starts with those.
  assert.deepEqual(choiceValue("persona", "some", undefined, [A, C]), [A, C]);
  assert.deepEqual(choiceValue("persona", "some", [], [A, C]), [], "what is already their own is not started again");
  assert.match(permissionsOutcome(400, { error: "too_many_clients", max: 1000 }).message, /hasta 1000 clientes/);
  assert.match(permissionsOutcome(413, null).message, /por partes/);
  assert.deepEqual([permissionsOutcome(400, { error: "too_many_clients", max: 1000 }).settled, permissionsOutcome(413, null).settled], [true, true]);
  const { entries: [entry] } = parseAudit({ schema_version: "oiksys.audit.v1", entries: [{ at: 1, kind: "permiso", action: "permission_changed", actor: { id: "bff:clients-list", display_name: null },
    target: null, scope: "rol", role: "paid", app: "clientes", operation: "leer", before: null, after: [A] }] });
  assert.match(describe(entry, { clients: new Map([[A, "Norte"]]) }), /^La actualización del portal cambió la plantilla del rol paid en clientes · Leer: nada → 1 cliente: Norte$/);
});

test("permissions: the page names who has a client that is not in their list, and who does not follow the list of their role", () => {
  const [A, C, D] = [1, 2, 3].map(n => "cl_0000000000000000000000000" + n), ANA = "00000000-0000-4000-8000-0000000000aa", body = permissionsBody();
  body.apps.push({ id: "clientes", label: "Clientes", por_cliente: true }, { id: "crm", label: "CRM", por_cliente: true });
  body.templates = { paid: { clientes: { leer: [A] }, anuncios: { leer: [A, C] }, crm: { leer: "*" } } };
  body.exceptions = { [B]: { crm: { leer: [D, P1], editar: [D] } } };
  const draft = parsePermissions(body), owners = new Map([[P1, C]]), people = [{ id: ANA, role: "paid" }, { id: B, role: "paid" }], who = () => outsideList(draft, draft.apps, people, owners);
  // Ana has what her role has, so she is not repeated. Of the other one, only what is their own. «Todos» names nobody.
  const role = { kind: "rol", key: "paid", clients: [C], apps: ["Anuncios"] };
  assert.deepEqual(who(), [role, { kind: "persona", key: B, clients: [D, C], apps: ["CRM"] }]);
  assert.deepEqual(people.map(one => ownsList(draft, one.id)), [false, false]);
  // With a list of her own, what the role gives her counts against it. Empty, «Todos» gives nothing, and that is said too.
  setScope(draft, "persona", ANA, "clientes", "leer", [D]);
  assert.deepEqual(who()[1], { kind: "persona", key: ANA, clients: [A, C], apps: ["Anuncios"] });
  setScope(draft, "persona", ANA, "clientes", "leer", []);
  assert.deepEqual(who()[1], { kind: "persona", key: ANA, clients: ["*"], apps: ["Anuncios", "CRM"] });
  assert.deepEqual(people.map(one => ownsList(draft, one.id)), [true, false]);
  // Ticked in the list, it is not said any more.
  setScope(draft, "persona", ANA, "clientes", "leer", null); setScope(draft, "rol", "paid", "clientes", "leer", [A, C, D]);
  assert.deepEqual(who(), []);
  assert.deepEqual(outsideList(draft, draft.apps.filter(app => app.id !== "clientes"), people, owners), [], "an earlier portal has no such list");
});

// Linking a login.
const SUB = "4b1c2d3e-5f60-4a7b-8c9d-0e1f2a3b4c5d";
test("link a login: the issuer is that of the OIDC client of the BFF and the sub has to be a UUID", () => {
  assert.equal(LOGIN_ISSUER, ISSUER, "if the issuer of the BFF changes, it changes here");
  assert.equal(parseSubject(SUB), SUB);
  assert.equal(parseSubject("  " + SUB.toUpperCase() + "\n"), SUB, "no spaces and in lower case, as Authentik gives it");
  for (const bad of ["", null, undefined, "bea@ejemplo.test", SUB.slice(0, -1), SUB + "0", SUB.replaceAll("-", ""), "{" + SUB + "}", "g".repeat(8) + SUB.slice(8)])
    assert.equal(parseSubject(bad), null, String(bad));
  assert.equal(shortSub(SUB), "4b1c2d3e…");
});

test("link a login: who is offered linking and withdrawing", () => {
  const users = parseRoles(roles), me = { id: D, owner: false, csrf: "t", adminRoles: ["admin"] };
  const GEN = "99999999-9999-4999-8999-999999999999";
  const people = new Map([[A, { status: "active", login: true, links: [{ issuer: LOGIN_ISSUER, subject: "a", generation: GEN }] }],
    [B, { status: "active", login: false, links: [] }],
    [C, { status: "disabled", login: true, links: [{ issuer: LOGIN_ISSUER, subject: "c", generation: GEN }] }]]);
  const by = Object.fromEntries(accountRows(users, people, me).map(r => [r.id, r]));
  assert.equal(by[B].loginAction, "enlazar", "active with no link");
  assert.equal(by[D].loginAction, null, "only an owner may link the administrator's own login");
  assert.equal(accountRows(users, new Map(), me).find(r => r.id === B).loginAction, "enlazar", "linking creates an ordinary account from Plane");
  assert.equal(by[C].loginAction, "retirar");
  assert.deepEqual(by[C].link, { issuer: LOGIN_ISSUER, subject: "c", generation: GEN });
  assert.equal(accountRows(users, new Map([[C, { status: "active", login: true, links: [{ issuer: LOGIN_ISSUER, subject: "c", generation: null }] }]]), me)
    .find(r => r.id === C).loginAction, null, "without a generation (an earlier BFF) withdrawing is not offered: it would not check whom it takes it from");
  assert.equal(parseIdentities({ identities: [{ id: C, status: "active", issuer: LOGIN_ISSUER, subject: "c", generation: GEN }] }).get(C).links[0].generation, GEN);
  assert.equal(parseIdentities({ identities: [{ id: C, status: "active", issuer: LOGIN_ISSUER, subject: "c", generation: "x" }] }).get(C).links[0].generation, null);
  assert.equal(by[A].loginAction, null, "an owner does not have theirs withdrawn from here");
  assert.equal(accountRows(users, new Map(), me).find(r => r.id === A).loginAction, null, "only an owner links the login of an owner");
  assert.equal(accountRows(users, new Map(), { ...me, owner: true }).find(r => r.id === A).loginAction, "enlazar");
  assert.equal(accountRows(users, people, { id: C, owner: true }).find(r => r.id === C).loginAction, null, "nobody withdraws their own");
  assert.equal(accountRows(users, new Map([[C, { status: "active", login: true, links: [{ issuer: "https://otro.example/x/", subject: "c" }] }]]), me)
    .find(r => r.id === C).loginAction, null, "only the link of the OikSys login is withdrawn");
  assert.ok(accountRows(users, null, me).every(r => r.loginAction === null), "without the list of links, nothing");
  assert.ok(accountRows(users, people, null).every(r => r.loginAction === null), "without a complete session, nothing");
  assert.ok(accountRows(users, people, actor(me, true)).every(r => r.loginAction === null), "with a write not settled, nothing");
  assert.ok(!accountRows(users, people, me).some(r => r.id === G), "for guests, nothing");
});

test("link a login: the body of the orders and the confirmation", () => {
  const GEN = "99999999-9999-4999-8999-999999999999", bea = { id: B, name: "Bea", link: { issuer: LOGIN_ISSUER, subject: SUB, generation: GEN } };
  assert.deepEqual(linkBody(bea, SUB), { orden: "enlazar", issuer: LOGIN_ISSUER, subject: SUB, plane_user_id: B, nombre: "Bea" });
  assert.deepEqual(linkBody(bea, SUB, "paid"), { orden: "enlazar", issuer: LOGIN_ISSUER, subject: SUB, plane_user_id: B, nombre: "Bea", role: "paid" });
  assert.deepEqual(unlinkBody(bea), { orden: "retirar", issuer: LOGIN_ISSUER, subject: SUB, user_id: B, generation: GEN });
  for (const order of ["enlazar", "retirar"]) {
    const text = loginConfirmText(bea, order, SUB);
    assert.match(text, /Bea/); assert.match(text, /4b1c2d3e…/); assert.ok(!text.includes(SUB), "the sub, shortened");
    assert.ok(text.includes(BRAND)); assert.ok(!/OikSys|Nexo/.test(text.replaceAll(BRAND, "")), "the visible name comes from the template");
  }
});

test("link a login: a sentence for each answer, and only a 200 with its body states anything", () => {
  const bea = { id: B, name: "Bea" }, ok = (order, result) => [200, { orden: order, resultado: result }];
  const say = (status, body, order = "enlazar") => loginOutcome(status, body, order, bea);
  assert.deepEqual(say(...ok("enlazar", { id: B, created: true })), { message: `Login enlazado y registrado: Bea ya tiene login de ${BRAND}.`, settled: true });
  assert.match(say(...ok("enlazar", { id: B, created: false })).message, /ya estaba enlazada con esta persona/);
  assert.deepEqual(say(...ok("retirar", true), "retirar"), { message: "Login retirado y registrado.", settled: true });
  assert.match(say(...ok("retirar", false), "retirar").message, /No se ha retirado nada: ese login ya no estaba enlazado con Bea como se veía/);
  assert.match(say(400, { error: { code: "identity_taken" } }).message, /ya está enlazada con otra persona/);
  assert.match(say(400, { error: { code: "user_has_identity" } }).message, /ya tiene otro login enlazado/);
  assert.match(say(400, { error: { code: "plane_user_taken" } }).message, /unida a otra persona/);
  assert.match(say(400, { error: { code: "preexisting" } }).message, /ya existían por otra vía/);
  assert.match(say(400, { error: { code: "invalid_identity" } }).message, /no es válida/);
  for (const status of [400, 401, 403, 404]) assert.deepEqual(say(status, { error: { code: "forbidden" } }), { message: accountMessage(status), settled: true });
  assert.match(say(403, null).message, /no tienes permiso/);
  assert.match(say(401, null).message, /sesión ha terminado/);
  // No answer, 5xx or a 200 that is not that of this order or this person: it is not known, and nothing is stated.
  for (const [status, body] of [[0, null], [502, null], [503, { error: { code: "x" } }], ok("retirar", true), ok("enlazar", { id: A, created: true }), ok("enlazar", true)])
    assert.deepEqual(say(status, body), { message: "No ha respondido. No sé si se ha hecho.", settled: false }, JSON.stringify([status, body]));
});

test('permissions: tools in the current screen, role and exception independent', () => {
  const toolId = '11111111-1111-4111-8111-111111111111';
  const body = { ...permissionsBody(), herramientas: [{ id: toolId, nombre: 'resumen-clientes', titulo: 'Resumen', state: 'published' }],
    herramientas_roles: { paid: { [toolId]: true } }, herramientas_personas: { [B]: { [toolId]: false } } };
  const read = parsePermissions(body), draft = structuredClone(read);
  assert.equal(read.herramientas_roles.paid[toolId], true);
  assert.equal(read.herramientas_personas[B][toolId], false);
  assert.deepEqual(permissionChanges(read, draft), []);
  draft.herramientas_roles.paid[toolId] = false;
  delete draft.herramientas_personas[B][toolId];
  assert.deepEqual(permissionChanges(read, draft), [
    { kind:'rol', role:'paid', herramienta:toolId, action:'usar', permitido:false },
    { kind:'persona', user_id:B, herramienta:toolId, action:'usar', permitido:null },
  ]);
  assert.throws(() => parsePermissions({ ...body, herramientas: [{ nombre:'../malo', titulo:'Malo' }] }));
  const audit = describe({ kind:'permiso', action:'permission_changed', scope:'persona', app:'herramientas:resumen-clientes', operation:'usar', before:false, after:true, actor:null, target:null });
  assert.match(audit, /Usar: no → sí/);
});

// Only web/installation.js names the example company's addresses. They must match deploy/example/site.json.
test("Equipo's installation copy is the shell's, and no other script names an address", async () => {
  const { readFile, readdir } = await import("node:fs/promises");
  const { INSTALLATION } = await import("../src/installation.mjs");
  const { LOGIN, PLANE } = await import("../modulos/equipo/web/installation.js");
  assert.equal(LOGIN, INSTALLATION.login);
  assert.equal(PLANE, INSTALLATION.plane);
  assert.equal(LOGIN_ISSUER, INSTALLATION.loginIssuer);
  const web = new URL("../modulos/equipo/web/", import.meta.url);
  for (const name of (await readdir(web)).filter(n => n.endsWith(".js") && n !== "installation.js"))
    assert.doesNotMatch(await readFile(new URL(name, web), "utf8"), /https:\/\/[a-z0-9.-]*oiksys\.example/, name);
});

test('agent permissions use app-specific actions and separate subjects', () => {
  const agent = 'ag_aaaaaaaaaaaaaaaaaaaa';
  const read = parsePermissions({ schema_version:'oiksys.permisos.v1', version:1,
    apps:[{id:'plane',label:'Plane',por_cliente:true},{id:'agente',label:'Agentes',por_cliente:false}],
    actions:['leer','editar','borrar'], app_actions:{agente:['usar','contexto','crear','administrar']},
    roles:[{id:'paid',label:'Paid'}], agents:[{agent_id:agent,name:'Synthetic',state:'active'}],
    templates:{paid:{agente:{usar:'*'}}}, exceptions:{}, agent_grants:{[agent]:{plane:{leer:'*'}}} });
  assert.deepEqual(read.apps[1].actions, ['usar','contexto','crear','administrar']);
  assert.equal(read.templates.paid.agente.usar, '*');
  const draft = structuredClone({templates:read.templates,exceptions:read.exceptions,agent_grants:read.agent_grants});
  setScope(draft, 'agente', agent, 'plane', 'leer', null);
  setScope(draft, 'rol', 'paid', 'agente', 'crear', '*');
  assert.deepEqual(permissionChanges(read,draft), [
    {kind:'rol',role:'paid',app:'agente',action:'crear',clients:'*'},
    {kind:'agente',agent_id:agent,app:'plane',action:'leer',clients:null},
  ]);
});

test('agent grant audit identifies the subject by name or stable ID', () => {
  const id = 'ag_aaaaaaaaaaaaaaaaaaaa';
  const entry = {at:1,kind:'permiso',action:'permission_changed',scope:'agente',app:'plane',operation:'leer',before:null,after:'*',actor:{id:A,display_name:'Synthetic admin'},target:{id,display_name:''}};
  const [parsed] = parseAudit({schema_version:'oiksys.audit.v1',entries:[entry]}).entries;
  assert.equal(describe(parsed), `Synthetic admin cambió los permisos del agente ${id} en plane · Leer: nada → todos los clientes`);
  assert.match(describe({...parsed,target:{id,name:'Synthetic agent'}}), /del agente Synthetic agent/);
});

test("what an agent may do: nothing goes beyond `mcp`, and an answer that is not understood is an error", () => {
  const none = { plane: "none", anuncios: "none", crm: "none", tableros: "none", mcp: "none" }, may = (areas, allow_delete = false) => agentMay({ areas: { ...none, ...areas }, allow_delete });
  assert.deepEqual([may({}), may({ plane: "write" }), may({ mcp: "read" }), may({ mcp: "read" }, true), may({ mcp: "write" }), may({ mcp: "write" }, true)],
    ["Nada", "Nada", "Solo leer", "Solo leer", "Leer y cambiar", "Leer y cambiar · Borrar"]);
  assert.equal(may({ plane: "read", anuncios: "write", crm: "read", mcp: "write" }, true), "Leer Plane y CRM · Leer y cambiar Anuncios · Borrar");
  assert.equal(may({ plane: "write", mcp: "read" }, true), "Leer Plane");
  assert.equal(may({ context: "read", mcp: "read" }), "Leer lo que sabemos");
  assert.equal(may({ context: "write", mcp: "write" }), "Leer lo que sabemos, preguntar a otras áreas y preparar respuestas");
  assert.equal(may({ context: "write", plane: "write", crm: "read", mcp: "write" }), "Leer CRM · Leer lo que sabemos, preguntar a otras áreas y preparar respuestas · Leer y cambiar Plane");

  const one = { id: A, program: "Codex", verified: false, goes_to: null, areas: { ...none, mcp: "read" }, allow_delete: false, created_at: 1_800_000_000, last_used_at: null,
    connected: false, ended_at: null, ended_by: "access", person: { id: A, display_name: "", active: false } };
  const read = (agents) => parseAgents({ schema_version: "oiksys.admin-agents.v1", agents });
  assert.deepEqual(read([]), []);
  const [parsed] = read([one]);
  assert.deepEqual([parsed.person, parsed.last, parsed.ended, parsed.why], ["Sin nombre", null, null, "Cambió el acceso de su persona o se recuperó una copia de seguridad"]);
  for (const wrong of [null, {}, { schema_version: "oiksys.admin-agents.v1" }, { schema_version: "oiksys.bff-agents.v1", agents: [] }]) assert.throws(() => parseAgents(wrong));
  for (const change of [{ connected: undefined }, { person: null }, { program: 7 }, { id: "x" }, { areas: null }]) assert.throws(() => read([{ ...one, ...change }]), JSON.stringify(change));
});
