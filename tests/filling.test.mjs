// The clients and the people of a new company, from two lists (docs/contracts/oiksys-lists-v1.md): what is said, what is kept, and who is written to.
import assert from "node:assert/strict";
import { join } from "node:path";
import test, { after } from "node:test";
import { writeSite } from "../test-support/just-installed.mjs";
import { testDb } from "../test-support/pg.mjs";
import { tempDir } from "../test-support/tmp.mjs";

// The roles of a company that has just been installed: only «Equipo» and guests, besides whoever administers.
const dir = await tempDir({ after }, "filling-");
await writeSite(dir);
process.env.OIKSYS_INSTALLATION_DIR = join(dir);
const { MATRIX } = await import("../src/installation-roles.mjs"), { SettingsStore } = await import("../src/admin-settings.mjs"), { RoleStore } = await import("../src/roles.mjs");
const { Membership } = await import("../src/membership.mjs"), { MfaSync } = await import("../src/mfa-sync.mjs"), { PermissionsStore } = await import("../src/permissions.mjs");
const { Filling } = await import("../src/filling.mjs"), { reporter } = await import("../src/filling-report.mjs"), { ClientRegistry } = await import("../src/clients.mjs");
const { Invitations } = await import("../src/invitations.mjs"), { installOwner } = await import("../src/auth-oidc/first-owner.mjs"), { auditLog } = await import("../src/audit-log.mjs");
const { seenClients } = await import("../src/my-clients.mjs"), { GatewayError } = await import("../src/auth-oidc/accounts-gateway.mjs");

const OWNER = "00000000-0000-4000-8000-000000000001", ISSUER = "https://login.example/application/o/oiksys-app/", FIRST = "olga@taller.test";
const owner = { id: OWNER, can_manage_roles: true, is_owner: true }, yes = async () => true;
const files = { clients: "clientes.csv", people: "personas.csv" };
const CLIENTS = "Cliente;Contacto;Teléfono;Correo\n", PEOPLE = "Nombre;Correo;Puesto;Clientes\n";
const lists = (clients, people) => Object.fromEntries(Object.entries({ clients: clients && Buffer.from(CLIENTS + clients), people: people && Buffer.from(PEOPLE + people) }).filter(([, bytes]) => bytes));

/** A company with its owner in it, and the accounts service, that writes down who it is asked to write to. */
async function company(t, { answers = () => null } = {}) {
  const db = await testDb(t), asked = [];
  let subject = 0, clock = 1_798_000_000_000;
  const now = () => clock++, gateway = { namesInviter: true, async send(order, data) {
    asked.push([order, data]);
    const said = answers(order, data);
    if (said) throw new GatewayError(...said);
    return order === "invitar" ? { subject: `00000000-0000-4000-9000-${String(++subject).padStart(12, "0")}` } : { ok: true };
  } };
  await installOwner(db, ISSUER, "owner-subject", OWNER);
  await db.run("INSERT INTO identities (user_id, name, is_guest) VALUES ($1, 'Olga Ejemplo', false)", [OWNER]);
  await db.run("UPDATE local_membership_mode SET mode='1'");
  const settings = new SettingsStore(db, MATRIX, now), roles = new RoleStore(db, MATRIX, [OWNER], now, settings);
  roles.membership = new Membership(db, "1", undefined, [OWNER]);
  const permissions = roles.permissions = new PermissionsStore(db, MATRIX, roles, now);
  settings.mfa = roles.mfa = new MfaSync({ db, gateway, roles, issuer: ISSUER, now });
  const filling = new Filling({ db, roles, permissions, gateway, issuer: ISSUER, firstAdmin: FIRST, now }), says = reporter({ roles: MATRIX.roles, files });
  const invitations = new Invitations({ db, gateway, roles, issuer: ISSUER, now }), registry = new ClientRegistry(db, now, false, permissions);
  const person = async (email) => (await db.query("SELECT v.*, u.status FROM invitations v JOIN oiksys_users u ON u.id=v.user_id WHERE v.email=$1 ORDER BY v.created DESC", [email]))[0];
  return { db, asked, filling, says, roles, permissions, invitations, registry, person,
    told: async (given) => says.plan((await filling.check(given)).plan),
    fill: async (given) => filling.load(given, (await filling.check(given)).mark),
    sees: async (email) => { const { user_id: id } = await person(email); return db.tx(async (tx) => (await seenClients(permissions, { id }, false, tx)).map((one) => one.name).sort()); },
    /** Everything that is kept, to see that nothing has changed. */
    all: async () => { const out = {}; for (const { name } of await db.query("SELECT tablename AS name FROM pg_tables WHERE schemaname='public' ORDER BY 1")) out[name] = (await db.query(`SELECT t::text AS row FROM ${name} t ORDER BY 1`)).map((one) => one.row); return out; } };
}
const TWO = "Óptica Sol;Rosa Vega;600 111 222;rosa@sol.test\nRuiz e Hijos, S.L.;;;\n", ANA = "Ana López;ana@taller.test;Equipo;Óptica Sol\n";

test("it first says everything and keeps nothing; the yes is for that, and the same list again changes nothing", async (t) => {
  const one = await company(t), given = lists(TWO, ANA + "Bea Gil;BEA@taller.test;Equipo;Óptica Sol | Ruiz e Hijos, S.L.\nCarla Mora;carla@fuera.test;Invitado;\nDani Paz;dani@taller.test;equipo;todos\nEva Rey;eva@taller.test;Equipo;\n");
  const empty = await one.all(), { plan, mark } = await one.filling.check(given);
  assert.deepEqual(await one.all(), empty, "saying what would happen writes nothing");
  assert.equal(one.says.plan(plan), `CLIENTES · clientes.csv
Se crean 2 clientes:
  línea 2    Óptica Sol · Rosa Vega, 600 111 222, rosa@sol.test
  línea 3    Ruiz e Hijos, S.L.

PERSONAS · personas.csv
Se crean 5 personas, sin escribirles todavía:
  línea 2    Ana López · ana@taller.test · Equipo · ve a Óptica Sol
  línea 3    Bea Gil · bea@taller.test · Equipo · ve 2 clientes: Óptica Sol | Ruiz e Hijos, S.L.
  línea 4    Carla Mora · carla@fuera.test · Invitado · no ve la lista de clientes
  línea 5    Dani Paz · dani@taller.test · Equipo · ve todos los clientes, y cada cliente nuevo
  línea 6    Eva Rey · eva@taller.test · Equipo · no ve ningún cliente todavía`);
  assert.equal((await one.filling.load(given, mark)).saved, true);
  assert.deepEqual([await one.sees("ana@taller.test"), await one.sees("bea@taller.test"), await one.sees("dani@taller.test"), await one.sees("eva@taller.test")],
    [["Óptica Sol"], ["Ruiz e Hijos, S.L.", "Óptica Sol"], ["Ruiz e Hijos, S.L.", "Óptica Sol"], []]);
  assert.deepEqual(await one.permissions.person((await one.person("carla@fuera.test")).user_id), { member_type: "client", role: "client", permisos: {}, sources: {} });
  assert.deepEqual(await one.db.query("SELECT c.name AS client, o.name, o.role, o.phone, o.email, o.person FROM oiksys_client_contacts o JOIN oiksys_clients c ON c.id=o.client_id"),
    [{ client: "Óptica Sol", name: "Rosa Vega", role: null, phone: "600 111 222", email: "rosa@sol.test", person: "bff:list" }]);
  assert.equal((await one.roles.effective({ id: (await one.person("ana@taller.test")).user_id, is_guest: false })).can_manage_roles, false);
  // Whoever has a client by name does not get the ones that come later. Whoever has them all does.
  await one.registry.create(OWNER, { name: "Bar Luna" }, yes);
  assert.deepEqual([(await one.sees("bea@taller.test")).length, (await one.sees("dani@taller.test")).length], [2, 3]);

  // Nobody has been written to, and the portal, that sends by itself what is pending, has nothing to send.
  await one.invitations.drain();
  assert.deepEqual(one.asked, []);

  const kept = await one.all(), again = await one.filling.check(given);
  assert.deepEqual(one.says.counts(again.plan), [0, 0]);
  assert.match(one.says.plan(again.plan), /Ningún cliente nuevo\.\nYa están 2, y no se tocan:\n  línea 2    Óptica Sol\n/);
  assert.doesNotMatch(one.says.plan(again.plan), /en la lista,|se cambia/, "nothing is different");
  await one.filling.load(given, again.mark);
  assert.deepEqual(await one.all(), kept);
  // The clients of somebody are the same in any order: the one of the database is that of their identifiers, which nobody chooses.
  for (const names of ["Óptica Sol | Ruiz e Hijos, S.L.", "Ruiz e Hijos, S.L. | Óptica Sol"]) assert.doesNotMatch(await one.told(lists(null, `Bea Gil;bea@taller.test;Equipo;${names}\n`)), /en la lista,/);
});

test("each wrong thing says its line and its word, and while there is one nothing is kept", async (t) => {
  const one = await company(t);
  await one.registry.create(OWNER, { name: "Bar Luna" }, yes);
  const old = await one.registry.create(OWNER, { name: "Casa Vieja" }, yes);
  await one.registry.update(OWNER, old.id, { version: 1, state: "archived" }, yes);
  const given = lists("Óptica Sol;Rosa;6OO 111;rosa@\nOptica-Sol;;;\nbar luna;;;\n;Rosa;;\nTalleres Mar;;600 111 222;\nTalleres Mar;;;\nAna@casa;;;\nLibrería;Leo;3,46E+10;\n",
    "Ana López;ana@taller;Equipo;Óptica Sol\n;;;\n;bea@taller.test;Jefa;Óptica Sol, Bar Luna\nBea;bea@taller.test;Administrador;bar luna\nCarla;carla@fuera.test;Invitado;Bar Luna\nDani;;;Casa Vieja\n");
  const { plan, mark } = await one.filling.check(given), text = one.says.plan(plan);
  assert.deepEqual(plan.wrong.map(({ list, line, code }) => [list, line, code]), [
    ["clients", 2, "phone"], ["clients", 2, "email"], ["clients", 3, "twice_looks"], ["clients", 4, "looks"], ["clients", 5, "name_missing"], ["clients", 6, "contact_missing"],
    ["clients", 7, "twice"], ["clients", 8, "name"], ["clients", 9, "phone_number"],
    ["people", 2, "email"], ["people", 4, "name_missing"], ["people", 4, "role"], ["people", 4, "client"], ["people", 5, "twice"], ["people", 5, "role"], ["people", 5, "client"],
    ["people", 6, "guest_clients"], ["people", 7, "email_missing"], ["people", 7, "role_missing"], ["people", 7, "client_archived"]]);
  for (const said of ["clientes.csv, línea 2: «6OO 111» no es un teléfono", "clientes.csv, línea 3: «Optica-Sol» se confunde con «Óptica Sol», de la línea 2", "clientes.csv, línea 4: «bar luna» se confunde con «Bar Luna», que ya está en OikSys",
    "personas.csv, línea 4: «Jefa» no vale como puesto. De una lista salen Equipo e Invitado", "personas.csv, línea 4: no hay ningún cliente que se llame «Óptica Sol, Bar Luna». Escríbelo como en su lista y, si son varios, sepáralos con |",
    "personas.csv, línea 5: no hay ningún cliente que se llame «bar luna». ¿Es «Bar Luna»?", "personas.csv, línea 5: «bea@taller.test» ya está en la línea 4", "clientes.csv, línea 9: la hoja de cálculo ha convertido el teléfono en «3,46E+10»"])
    assert.ok(text.includes(said), `${said}\n\n${text}`);
  // It is said together and last, and a list with nothing else has no title of its own.
  assert.match(text, /^Hay que corregir 20 cosas:(\n  \S+\.csv, línea \d+: .+[.?])+$/);
  // What is right in a line that has something wrong is still known: «Óptica Sol» is not told as a client that nobody has.
  assert.ok(!plan.wrong.some((bad) => bad.word === "Óptica Sol" && bad.list === "people"));
  const before = await one.all();
  assert.equal((await one.filling.load(given, mark)).saved, false);
  assert.deepEqual(await one.all(), before);
});

test("a file cannot write anything of its own in the terminal of whoever installs", async (t) => {
  const one = await company(t), text = await one.told(lists("\u001b[2JBar;;;\nSol\u202eluS;;;\n", null));
  assert.doesNotMatch(text, /[\u001b\u202e]/);
  assert.match(text, /línea 2: «�\[2JBar» no vale como nombre/);
  assert.match(text, /línea 3: «Sol�luS» no vale como nombre/);
});

test("nobody administers because of a list: neither with that word nor when «Equipo» administers", async (t) => {
  const one = await company(t);
  for (const word of ["Administrador", "admin", "Propietario"]) assert.deepEqual((await one.filling.check(lists(null, `Ana;ana@taller.test;${word};\n`))).plan.wrong.map((bad) => bad.code), ["role"], word);
  await one.db.run("INSERT INTO settings (key, value, updated_by, updated_at) VALUES ('administran.roles', '[\"admin\",\"member\"]', $1, 1)", [OWNER]);
  assert.deepEqual((await one.filling.check(lists(null, ANA.replace("Óptica Sol", "")))).plan.wrong.map((bad) => bad.code), ["role"]);
});

test("whoever is there keeps what they have: the list says what is different, and gives and takes nothing", async (t) => {
  const one = await company(t);
  await one.fill(lists(TWO, ANA + "Bea Gil;bea@taller.test;Equipo;Ruiz e Hijos, S.L.\n"));
  const ana = await one.person("ana@taller.test");
  await one.roles.confirm(owner, ana.user_id, "admin");
  const before = await one.all(), given = lists("Óptica Sol;Rosa Vega;600 999 999;rosa@sol.test\nRuiz e Hijos, S.L.;;;\n",
    "Ana L.;ana@taller.test;Equipo;todos\nBea Gil;bea@taller.test;Equipo;Óptica Sol\nOlga;olga@taller.test;Equipo;\n");
  const { plan, mark } = await one.filling.check(given), text = one.says.plan(plan);
  for (const said of ["Óptica Sol · en su ficha no está Rosa Vega, 600 999 999, rosa@sol.test, y la lista no la cambia", "Ana L. · ana@taller.test · nombre: en la lista, Ana L.; en OikSys, Ana López · puesto: en la lista, Equipo; en OikSys, Administrador",
    "Bea Gil · bea@taller.test · clientes: en la lista, Óptica Sol; en OikSys, Ruiz e Hijos, S.L.", "olga@taller.test · nombre: en la lista, Olga; en OikSys, Olga Ejemplo · puesto: en la lista, Equipo; en OikSys, propietario", "se cambia, si hace falta, en Administración"])
    assert.ok(text.includes(said), `${said}\n\n${text}`);
  assert.deepEqual(one.says.counts(plan), [0, 0], "the owner is known by the address of the installation, before they have come in");
  await one.filling.load(given, mark);
  assert.deepEqual(await one.all(), before);

  // Somebody whose access was taken away, and a client that was archived, do not come back by themselves.
  await one.db.run("UPDATE oiksys_users SET status='disabled' WHERE id=$1", [ana.user_id]);
  const [{ id }] = await one.db.query("SELECT id FROM oiksys_clients WHERE name='Óptica Sol'");
  await one.registry.update(OWNER, id, { version: 1, state: "archived" }, yes);
  const later = await one.told(lists(TWO, "Ana López;ana@taller.test;Equipo;\n"));
  assert.match(later, /Óptica Sol · está archivado, y la lista no lo recupera/);
  assert.match(later, /ana@taller\.test · no tiene acceso, y la lista no se lo devuelve/);
});

test("the yes is only for what was read: if something of it changes in between, nothing is kept", async (t) => {
  const one = await company(t), changes = {
    "a client with that name appears": () => one.registry.create(OWNER, { name: "Óptica Sol" }, yes),
    "somebody invites that person by hand": () => one.invitations.create(owner, { nombre: "Ana", correo: "ana@taller.test", role: "member" }, yes),
    // Whoever has clients of their own too: the role gives them everything else.
    "«Equipo» gets an application": () => one.permissions.write(one.db, OWNER, [{ kind: "rol", subject: "member", app: "anuncios", action: "leer", clients: "*" }], {}, {}, []),
    "«Equipo» starts to give clients": () => one.permissions.write(one.db, OWNER, [{ kind: "rol", subject: "member", app: "clientes", action: "leer", clients: "*" }], {}, {}, []),
  };
  for (const [what, change] of Object.entries(changes)) {
    const given = lists(what.startsWith("a client") ? TWO : null, what.startsWith("somebody") ? "Ana;ana@taller.test;Equipo;\n" : `Eva Rey;eva@taller.test;Equipo;${what.endsWith("application") ? "Óptica Sol" : ""}\n`), { mark } = await one.filling.check(given);
    await change();
    const before = await one.all(), { saved, plan } = await one.filling.load(given, mark);
    assert.equal(saved, false, what);
    assert.notDeepEqual(plan, (await one.filling.check(lists(null, "Otra;otra@taller.test;Equipo;\n"))).plan);
    assert.deepEqual(await one.all(), before, what);
  }
  // Now it says it: with an empty cell they have what their role gives.
  assert.match(await one.told(lists(null, "Eva Rey;eva@taller.test;Equipo;\n")), /ve lo que da su puesto: todos los clientes/);
});

test("cut half way, nothing is there by half, and asking again does it whole", async (t) => {
  const one = await company(t), given = lists(TWO, ANA + "Bea Gil;bea@taller.test;Equipo;Óptica Sol\n"), before = await one.all(), { mark } = await one.filling.check(given);
  // The last thing that is written, once everything else is.
  await one.db.run("ALTER TABLE oiksys_list_loads ADD CONSTRAINT cut CHECK (people < 0)");
  await assert.rejects(one.filling.load(given, mark));
  await one.db.run("ALTER TABLE oiksys_list_loads DROP CONSTRAINT cut");
  assert.deepEqual(await one.all(), before);
  assert.equal((await one.filling.load(given, mark)).saved, true);
  assert.deepEqual(one.says.counts((await one.filling.check(given)).plan), [0, 0], "and if what was lost is the answer, it says that it is there");
});

test("the record says who loaded a list, when and how many", async (t) => {
  const one = await company(t);
  await one.fill(lists(TWO, ANA));
  const { entries } = await auditLog(one.db, { limit: 50, before: null }), [entry] = entries.filter((row) => row.kind === "lista");
  assert.deepEqual({ ...entry, at: typeof entry.at }, { at: "number", kind: "lista", action: "list_loaded", actor: { id: "bff:list", display_name: "" }, target: null, clients: 2, people: 1 });
  assert.ok(entries.some((row) => row.kind === "invitacion" && row.action === "prepared"));
  assert.ok(!entries.some((row) => ["created", "sent"].includes(row.action)), "nobody has been invited yet");
  assert.doesNotMatch(JSON.stringify(entries), /@|600 111/, "no address and no telephone");
  // A list with only one new row adds only that.
  await one.fill(lists(TWO + "Bar Luna;;;\n", null));
  assert.deepEqual((await one.db.query("SELECT clients, people FROM oiksys_list_loads ORDER BY id")), [{ clients: 2, people: 1 }, { clients: 1, people: 0 }]);
});

test("the mail is asked for apart, goes to whom was read and is still there, and names the company and no person", async (t) => {
  const one = await company(t);
  await one.fill(lists(TWO, ANA + "Bea Gil;bea@taller.test;Equipo;\nCarla Mora;carla@fuera.test;Invitado;\nDani Paz;dani@taller.test;Equipo;\n"));
  const read = await one.filling.waiting();
  assert.deepEqual(read.map((row) => row.email), ["ana@taller.test", "bea@taller.test", "carla@fuera.test", "dani@taller.test"]);
  assert.match(one.says.waiting(read), /^Quedan 4 personas sin invitar:\n  Ana López · ana@taller\.test\n/);
  // Only one of them.
  const [dani] = await one.filling.waiting("DANI@taller.test");
  assert.deepEqual((await one.filling.invite([dani.id])).map((row) => [row.email, row.state]), [["dani@taller.test", "sent"]]);
  assert.deepEqual(await one.filling.waiting("dani@taller.test"), []);
  // While somebody reads, one is taken away, one is invited by an administrator and one more comes in.
  const bea = await one.person("bea@taller.test"), carla = await one.person("carla@fuera.test");
  await one.invitations.cancel(owner, bea.id, yes);
  await one.invitations.resend(owner, carla.id, yes);
  await one.fill(lists(null, "Eva Rey;eva@taller.test;Equipo;\n"));
  const sent = await one.filling.invite(read.map((row) => row.id));
  assert.deepEqual(sent.map((row) => row.email), ["ana@taller.test"]);
  assert.match(one.says.invited(sent, 4), /^Enviada 1 invitación\.\nMientras lo leías han dejado de esperarla 3 personas, y no se les ha escrito\./);
  assert.deepEqual(one.asked.map(([order, { correo, invita }]) => [order, correo, invita]), [["invitar", "dani@taller.test", undefined], ["invitar", "carla@fuera.test", "Olga Ejemplo"], ["invitar", "ana@taller.test", undefined]]);
  // Once more: only whoever came later is left.
  assert.deepEqual((await one.filling.waiting()).map((row) => row.email), ["eva@taller.test"]);
  await one.invitations.drain();
  assert.equal(one.asked.length, 3);
});

test("what the accounts service does not take is said, and the portal goes on with what is pending", async (t) => {
  let down = true;
  const one = await company(t, { answers: (order, { correo }) => correo === "bea@taller.test" ? [409, "iam_rejected"] : down && correo === "ana@taller.test" ? [503, "iam_unavailable"] : null });
  await one.fill(lists(TWO, ANA + "Bea Gil;bea@taller.test;Equipo;\nDani Paz;dani@taller.test;Equipo;\n"));
  const sent = await one.filling.invite((await one.filling.waiting()).map((row) => row.id));
  assert.equal(one.says.invited(sent, 3), `Enviada 1 invitación de 3.
Sin enviar:
  Ana López · ana@taller.test · el servicio de cuentas no responde. OikSys lo vuelve a intentar solo
  Bea Gil · bea@taller.test · el servicio de cuentas no ha aceptado ese correo
En Administración, en «Aún no han entrado», se ve quién falta.`);
  down = false;
  await one.db.run("UPDATE invitations SET next_attempt=0 WHERE state='pending'");
  await one.invitations.drain();
  assert.equal((await one.person("ana@taller.test")).state, "sent");
  // The refused address is there, without access: the same list does not try again by itself.
  assert.match(await one.told(lists(null, "Bea Gil;bea@taller.test;Equipo;\n")), /el servicio de cuentas no aceptó ese correo/);
});

test("whoever is only prepared is taken away here, without the accounts service, and comes back with their line corrected", async (t) => {
  const one = await company(t);
  await one.fill(lists(TWO, ANA + "Bea Gil;bea@taller.test;Equipo;Óptica Sol\n"));
  const ana = await one.person("ana@taller.test"), bea = await one.person("bea@taller.test");
  await one.invitations.cancel(owner, ana.id, yes);
  await one.db.tx(async (tx) => { await tx.run("UPDATE oiksys_users SET status='disabled' WHERE id=$1", [bea.user_id]); assert.equal(await one.invitations.suspend(tx, bea.user_id, OWNER), undefined); });
  for (const email of ["ana@taller.test", "bea@taller.test"]) { const row = await one.person(email); assert.deepEqual([row.state, row.status], ["cancelled", "disabled"], email); }
  await one.invitations.drain();
  assert.deepEqual([one.asked, await one.filling.waiting()], [[], []]);
  const given = lists(null, ANA.replace("Óptica Sol", "Ruiz e Hijos, S.L."));
  assert.match(await one.told(given), /Se crea 1 persona, sin escribirles todavía:\n.*ve a Ruiz e Hijos, S\.L\. · se le quitó antes, y vuelve a crearse/);
  await one.fill(given);
  assert.deepEqual([(await one.person("ana@taller.test")).state, await one.sees("ana@taller.test")], ["prepared", ["Ruiz e Hijos, S.L."]]);
  assert.notEqual((await one.person("ana@taller.test")).user_id, ana.user_id);
});

test("a client comes with its project of Plane, and by it is known again whatever it is called", async (t) => {
  const one = await company(t), project = (n) => `00000005-0000-4000-8000-${String(n).padStart(12, "0")}`, address = (n) => `https://plane.example.test/demo/projects/${project(n)}/issues/`;
  const listed = (rows, people = "") => ({ clients: Buffer.from("Cliente;Contacto;Proyecto de Plane\n" + rows), ...(people ? { people: Buffer.from(PEOPLE + people) } : {}) });
  const codes = async (given) => (await one.filling.check(given)).plan.wrong.map(({ line, code }) => [line, code]);
  const links = async () => Object.fromEntries((await one.registry.list()).clients.map((client) => [client.name, client.plane?.project_id ?? null]));
  const given = listed(`Óptica Sol;Rosa;${address(1)}\nBar Luna;;${project(2).toUpperCase()}\nTaller Río;;\n`, ANA);
  assert.match(await one.told(given), /línea 2    Óptica Sol · Rosa · con su proyecto de Plane para siempre: https:\/\/plane\.example\.test\/demo\/projects\/00000005-0000-4000-8000-000000000001\n  línea 3    Bar Luna · con su proyecto de Plane para siempre: 00000005-0000-4000-8000-000000000002\n  línea 4    Taller Río\n/);
  assert.equal((await one.fill(given)).saved, true);
  assert.deepEqual(await links(), { "Óptica Sol": project(1), "Bar Luna": project(2), "Taller Río": null });
  assert.doesNotMatch(await one.told(given), /proyecto de Plane|en la lista,/, "the same list again: nothing is different");

  // Somebody gives it another name in OikSys. It is still that client, also for the people of the list.
  const { id, version } = (await one.registry.list()).clients.find((client) => client.name === "Óptica Sol");
  await one.registry.update(OWNER, id, { version, name: "Sol Óptica" }, yes);
  const before = await one.all(), again = await one.fill({ ...given, people: Buffer.from(PEOPLE + ANA + "Bea;bea@taller.test;Equipo;Óptica Sol | Sol Óptica\n") });
  assert.equal(again.saved, true);
  assert.match(one.says.plan(again.plan), /línea 2    Óptica Sol · es el cliente que en OikSys se llama Sol Óptica, por su proyecto de Plane\n/);
  assert.deepEqual([await one.sees("ana@taller.test"), await one.sees("bea@taller.test")], [["Sol Óptica"], ["Sol Óptica"]]);
  assert.deepEqual((await one.all()).oiksys_clients, before.oiksys_clients);

  // One that is there without that project is not linked from a list: it is said.
  assert.match(await one.told(listed(`Taller Río;;${address(3)}\n`)), /Taller Río · no está enlazado con ese proyecto de Plane/);
  assert.deepEqual(await codes(listed(`Uno;;https://plane.example.test/demo/\nDos;;${address(4)}\nTres;;${project(4)}\n`)), [[2, "project"], [4, "project_twice"]]);
  // Somebody links it by hand while whoever installs reads.
  const read = listed(`Siete;;${address(7)}\n`), { mark } = await one.filling.check(read);
  await one.registry.create(OWNER, { name: "Otro", plane_project_id: project(7) }, yes);
  const kept = await one.all();
  assert.equal((await one.filling.load(read, mark)).saved, false);
  assert.deepEqual(await one.all(), kept);
  // Whoever gave a project to an agent did not give it a client.
  await one.db.run("INSERT INTO agent_subjects VALUES ('ag_aaaaaaaaaaaaaaaaaaaa', 'Informes', 'active')");
  await one.db.run("INSERT INTO agent_grants VALUES ('ag_aaaaaaaaaaaaaaaaaaaa', 'plane', 'leer', $1, $2, 1)", [JSON.stringify([project(5)]), OWNER]);
  assert.deepEqual(await codes(listed(`Cinco;;${address(5)}\n`)), [[2, "project_agent"]]);
});

test("a list has the projects of one workspace of Plane", async (t) => {
  const one = await company(t), project = (n) => `00000005-0000-4000-8000-${String(n).padStart(12, "0")}`, at = (place, n) => `${place}/projects/${project(n)}/issues/`;
  const listed = (...addresses) => ({ clients: Buffer.from("Cliente;Proyecto de Plane\n" + addresses.map((address, n) => `${["Norte", "Sur", "Este"][n]};${address}\n`).join("")) }), HERE = "https://plane.example.test/demo";
  for (const other of ["https://otro.example.test/demo", "https://plane.example.test/otra", "https://plane.example.test:8443/demo"]) {
    const { plan, saved } = await one.fill(listed(at(HERE, 1), project(2), at(other, 3)));
    assert.deepEqual([saved, plan.wrong.map(({ line, code }) => [line, code])], [false, [[4, "project_place"]]], other);
    assert.ok(one.says.plan(plan).includes(`clientes.csv, línea 4: ese proyecto es de «${other}», y el de la línea 2 es de «${HERE}». Una lista lleva los de un solo espacio de Plane.`));
  }
  for (const odd of [`https://x.test/?next=/projects/${project(1)}`, `https://ana@plane.example.test/demo/projects/${project(1)}`, `https://plane.example.test/projects/${project(1)}`, `https://plane.example.test:abc/demo/projects/${project(1)}`, `http://plane.example.test/demo/projects/${project(1)}`])
    assert.deepEqual((await one.filling.check(listed(odd))).plan.wrong.map(({ code }) => code), ["project"], odd);
  // The same one, written in another way.
  assert.equal((await one.fill(listed(at(HERE, 1), at("https://PLANE.example.test:443/demo", 2), project(3)))).saved, true);
});

test("a client with a bar in its name does not become two", async (t) => {
  const one = await company(t), person = (clients) => `Ana;ana@taller.test;Equipo;${clients}\n`, wrong = async (given) => (await one.filling.check(given)).plan.wrong.map(({ list, line, code }) => [list, line, code]);
  assert.match(await one.told(lists("Pan | Vino;;;\n", null)), /clientes\.csv, línea 2: «Pan \| Vino» lleva el signo \|, que en la lista de personas separa un cliente de otro\. Escribe el nombre sin él\./);
  // With the person beside it, it is not said that «Pan» does not exist.
  assert.deepEqual(await wrong(lists("Pan | Vino;;;\n", person("Pan | Vino"))), [["clients", 2, "name_between"], ["people", 2, "client_between"]]);
  for (const name of ["Pan | Vino", "Pan", "Vino"]) await one.registry.create(OWNER, { name }, yes);
  const { plan, saved } = await one.fill(lists(null, person("Pan | Vino")));
  assert.deepEqual([saved, plan.wrong.map(({ code }) => code)], [false, ["client_between"]]);
  assert.match(one.says.plan(plan), /personas\.csv, línea 2: hay un cliente que se llama «Pan \| Vino», y aquí el signo \| separa un cliente de otro\. Quítaselo al nombre, o dale ese cliente en Administración\./);
  assert.deepEqual(await wrong(lists(null, person("Óptica | pan|VINO"))), [["people", 2, "client_between"]], "among others, and written in another way");
  // It is there already: the list that has it changes nothing.
  assert.deepEqual(await wrong(lists("Pan | Vino;;;\n", null)), []);
  // A name that is only the bar is in nobody's line, and does not spoil an empty one.
  await one.registry.create(OWNER, { name: "|" }, yes);
  assert.deepEqual(await wrong(lists(null, person(""))), []);
  assert.equal((await one.fill(lists(null, person("Pan")))).saved, true);
  assert.deepEqual(await one.sees("ana@taller.test"), ["Pan"]);
});

test("the plan names whoever gets less or more by a new link", async (t) => {
  const one = await company(t), project = "00000005-0000-4000-8000-000000000005", given = { clients: Buffer.from(`Cliente;Proyecto de Plane\nCinco;${project}\n`) };
  await one.registry.create(OWNER, { name: "Norte" }, yes);
  await one.fill(lists(null, "Bea;bea@taller.test;Equipo;Norte\nLeo;leo@taller.test;Equipo;todos\nEva;eva@taller.test;Equipo;\n"));
  const give = async (change) => assert.equal((await one.permissions.update(owner, { version: await one.db.tx((tx) => one.permissions.version(tx)), changes: [{ app: "anuncios", action: "leer", clients: [project], ...change }] }, yes)).status, 200);
  const { mark } = await one.filling.check(given), before = one.says.plan((await one.filling.check(given)).plan);
  assert.doesNotMatch(before, /permisos de/);
  for (const name of ["leo", "bea"]) await give({ kind: "persona", user_id: (await one.person(`${name}@taller.test`)).user_id });
  assert.equal((await one.filling.load(given, mark)).saved, false, "it was not read");
  assert.match(await one.told(given), /Cinco · .+ · ese proyecto ya está, sin cliente, en los permisos de Bea y Leo: con el enlace pueden abrir más o menos que ahora\n?$/);
  await give({ kind: "rol", role: "member" });
  assert.match(await one.told(given), /en los permisos de Bea, Leo y el puesto Equipo: /);
});

test("nobody is asked anything while they are only prepared", async (t) => {
  const one = await company(t), { RequestStore } = await import("../src/requests.mjs"), { ContextStore } = await import("../src/context.mjs");
  const requests = new RequestStore(one.db, one.permissions, new ContextStore(one.db, one.permissions, one.now), one.permissions.editable, one.now), { id } = await one.registry.create(OWNER, { name: "Óptica Sol" }, yes);
  await one.permissions.write(one.db, OWNER, ["leer", "editar", "confirmar"].map((action) => ({ kind: "rol", subject: "member", app: "context", action, clients: "*" })), {}, {}, []);
  const areas = async () => (await requests.areasFor({ id: OWNER }, id)).areas.map((area) => [area.name, area.people.map((who) => who.display_name)]);
  // Whom an agent can name: the team is kept in memory, and inviting somebody changes no permission.
  const colleagues = async () => (await one.permissions.snapshot((tx) => requests.colleagues(tx, OWNER, id))).map((who) => who.name).sort();
  await one.fill(lists(null, ANA + "Bea Gil;bea@taller.test;Equipo;Óptica Sol\n"));
  assert.deepEqual([await areas(), await colleagues()], [[], []]);
  const [ana, bea] = (await one.filling.waiting()).map((row) => row.id);
  await one.filling.invite([ana]);
  assert.deepEqual([(await areas())[0]?.[1], await colleagues()], [["Ana López"], ["Ana López"]]);
  await one.filling.invite([bea]);
  assert.deepEqual([await areas(), await colleagues()], [[["Equipo", ["Ana López", "Bea Gil"]]], ["Ana López", "Bea Gil"]]);
});

test("the line of the list says which client somebody gets, also when another one of OikSys has that name", async (t) => {
  const project = (n) => `00000005-0000-4000-8000-${String(n).padStart(12, "0")}`, ONE = "Ana;ana@taller.test;Equipo;Norte\n";
  const listed = (rows, people = ONE) => ({ clients: Buffer.from("Cliente;Contacto;Proyecto de Plane\n" + rows), people: Buffer.from(PEOPLE + people) });
  /** A company with these clients: [name, project, archived]. What the plan says of Ana, and the projects of the clients that she ends up with. */
  const gets = async (there, given) => {
    const one = await company(t), ids = [];
    for (const [name, n, archived] of there) {
      const { id } = await one.registry.create(OWNER, { name, ...(n ? { plane_project_id: project(n) } : {}) }, yes);
      if (archived) await one.registry.update(OWNER, id, { version: 1, state: "archived" }, yes);
      ids.push(id);
    }
    const { plan, saved } = await one.fill(given), ana = await one.person("ana@taller.test"), told = one.says.plan(plan);
    const has = ana && (await one.permissions.person(ana.user_id)).permisos.clientes.leer;
    return { one, saved, wrong: plan.wrong.map(({ list, line, code }) => [list, line, code]), says: /Ana · ana@taller\.test · Equipo · (.+)/.exec(told)?.[1] ?? /personas\.csv, .+/.exec(told)?.[0], has: has && has.map((id) => ids.indexOf(id)) };
  };
  const right = async (there, given, has, says) => { const got = await gets(there, given); assert.deepEqual([got.saved, got.has, got.says], [true, has, says]); return got; };
  const refused = async (there, given, code, says) => { const got = await gets(there, given); assert.deepEqual([got.saved, got.has, got.wrong], [false, undefined, [["people", 2, code]]]); assert.match(got.says, says); };

  await right([["Norte Antiguo", 1], ["Norte", 9]], listed(`Norte;;${project(1)}\n`), [0], "ve a Norte Antiguo");
  await right([["Norte Antiguo", 1], ["Norte"]], listed(`Norte;;${project(1)}\n`), [0], "ve a Norte Antiguo");
  await right([["Norte", 1], ["Sur", 2]], listed(`Norte;;${project(2)}\nSur;;${project(1)}\n`), [1], "ve a Sur");
  // The name alone would not say which of the two.
  const { one } = await right([["Norte", 1], ["Norte", 2]], listed(`Norte;;${project(2)}\n`), [1], "ve a Norte (el de la línea 2 de los clientes)");
  assert.doesNotMatch(await one.told(listed(`Norte;;${project(2)}\n`)), /en la lista,/, "the same list again");
  assert.match(await one.told(listed(`Norte;;${project(1)}\n`)), /Ana · ana@taller\.test · clientes: en la lista, Norte \(el de la línea 2 de los clientes\); en OikSys, Norte \(otro con ese nombre\)\n/);

  // The line does not say it for sure: nobody gets the other one of that name.
  await refused([["Norte", 1, true], ["Norte", 2]], listed(`Norte;;${project(1)}\n`), "client_archived", /el cliente «Norte» está archivado/);
  await refused([["Sur", 1, true], ["Norte", 2]], listed(`Norte;;${project(1)}\n`), "client_archived", /el cliente «Norte», que en OikSys se llama «Sur», está archivado/);
  await refused([["Norte", 7]], listed(`Norte;;${project(1)}\n`), "client_unlinked", /«Norte», de la línea 2 de los clientes, no está enlazado con el proyecto/);
  await refused([["Norte"]], listed(`Norte;;${project(1)}\n`), "client_unlinked", /deja vacía esa casilla/);
  await refused([["Norte Antiguo", 1], ["Norte Sur", 9]], listed(`Norte-Sur;;${project(1)}\n`, "Ana;ana@taller.test;Equipo;Norte Sur\n"), "client_looks", /«Norte Sur» es un cliente que ya está en OikSys, y se confunde con «Norte-Sur», de la línea 2/);

  // «Sur» with a project of nobody, and its own is of the line of «Norte»: Ana would have that one, and for Bea nobody knows which one it is. Nothing is saved.
  const crossed = await gets([["Sur", 1]], listed(`Norte;;${project(1)}\nSur;;${project(3)}\n`, ONE + "Bea;bea@taller.test;Equipo;Sur\n"));
  assert.deepEqual([crossed.saved, crossed.has, crossed.wrong, crossed.says], [false, undefined, [["people", 3, "client_unlinked"]], "ve a Sur"]);
  assert.equal((await crossed.one.registry.list()).clients.length, 1);

  // In no line: it is the one of OikSys, and the plan says so. Without a list of clients there is nothing to tell it from.
  await right([["Norte", 9]], listed("Este;;\n"), [0], "ve a Norte (el de OikSys, que no está en la lista de clientes)");
  await right([["Norte", 9]], lists(null, ONE), [0], "ve a Norte");

  // The same list later: its client has another name in OikSys, and there is another «Norte». Whoever is new in it gets the one that Ana got.
  const later = await right([], listed(`Norte;;${project(1)}\n`), [-1], "ve a Norte"), clients = async () => (await later.one.registry.list()).clients;
  const [first] = await clients(), of = async (name) => (await later.one.permissions.person((await later.one.person(`${name}@taller.test`)).user_id)).permisos.clientes.leer;
  await later.one.registry.update(OWNER, first.id, { version: first.version, name: "Norte Antiguo" }, yes);
  await later.one.registry.create(OWNER, { name: "Norte", plane_project_id: project(9) }, yes);
  const { plan, saved } = await later.one.fill(listed(`Norte;;${project(1)}\n`, ONE + "Bea;bea@taller.test;Equipo;Norte\n"));
  assert.deepEqual([saved, await of("ana"), await of("bea")], [true, [first.id], [first.id]]);
  assert.match(later.one.says.plan(plan), /Bea · bea@taller\.test · Equipo · ve a Norte Antiguo\n/);
});

test("two people with the same name are two, and it is said before the yes", async (t) => {
  const one = await company(t);
  await one.fill(lists(TWO, ANA));
  assert.match(await one.told(lists(null, "Ana Lopez;ana.lopez@taller.test;Equipo;\n")), /ana\.lopez@taller\.test · Equipo · no ve ningún cliente todavía · hay otra persona con ese nombre: ana@taller\.test/);
  // The first owner was not invited by the portal: their address is the one they came in with, and until then nobody knows it.
  assert.match(await one.told(lists(null, "Olga Ejemplo;otra.olga@taller.test;Equipo;\n")), /hay otra persona con ese nombre$/);
  await one.db.run("UPDATE oiksys_identities SET email='olga@taller.test', email_verified_at=1 WHERE user_id=$1", [OWNER]);
  assert.match(await one.told(lists(null, "Olga Ejemplo;otra.olga@taller.test;Equipo;\n")), /hay otra persona con ese nombre: olga@taller\.test$/);
  // Two clients with the same name were registered by hand: nobody guesses which one it is.
  await one.registry.create(OWNER, { name: "Óptica Sol" }, yes);
  assert.deepEqual((await one.filling.check(lists(null, "Eva;eva@taller.test;Equipo;Óptica Sol\n"))).plan.wrong.map((bad) => bad.code), ["client_twice"]);
  await one.registry.create(OWNER, { name: "Todos" }, yes);
  assert.deepEqual((await one.filling.check(lists(null, "Eva;eva@taller.test;Equipo;todos\n"))).plan.wrong.map((bad) => bad.code), ["client_everyone"]);
});
