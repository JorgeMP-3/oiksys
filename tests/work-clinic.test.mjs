import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { copyFile, readFile } from "node:fs/promises";
import { join } from "node:path";
import { account } from "../test-support/work-pages.mjs";
import { tempDir } from "../test-support/tmp.mjs";

process.env.OIKSYS_INSTALLATION_DIR = fileURLToPath(new URL("../deploy/clinic/", import.meta.url));
const { noBrowser, sameWork } = await import("../test-support/same-work.mjs");
const { browsers } = await import("../test-support/work-browser.mjs");
const { startClinic } = await import("../deploy/clinic/server.mjs");
const { applicationRows, MOST } = await import("../public/_frame/v1/home-model.js");
const { createHome } = await import("../public/_frame/v1/home-state.js");
const { clientReads } = await import("../public/_frame/v1/clients-reads.js");
const { book } = await import("../deploy/clinic/book.mjs");
const { loadInstallation, validateMatrix } = await import("../src/installation-roles.mjs");

test("a menu can order an installed application without retaining it after the manifest leaves", async t => {
  const { base, matrix } = loadInstallation();
  const order = file => file.roles.find(role => role.id === "reception").menu;
  assert.deepEqual(order(matrix), ["appointments", "home", "clients"]);
  assert.deepEqual(order(validateMatrix(base)), ["home", "clients"]);
  const file = join(await tempDir(t, "clinic-without-app-"), "roles.json");
  await copyFile("deploy/clinic/roles.json", file);
  const reports = [];
  const missing = loadInstallation(file, message => reports.push(message));
  assert.equal(missing.applications.length, 0);
  assert.deepEqual(order(validateMatrix(missing.matrix)), ["home", "clients"]);
  assert.match(reports[0], /appointments.*oiksys-modulo\.json/);
});

test("appointments follow the installation's calendar across midnight and year boundaries", () => {
  const clients = Array.from({ length: 8 }, (_, id) => ({ id, name: "Example" }));
  const schedule = book(clients, clients, new Set(), new Date("2026-12-31T23:15:00Z"));
  assert.equal(schedule.today, "2027-01-01");
  assert.ok(schedule.items.some(item => item.date === "2026-12-31"));
  assert.ok(schedule.items.some(item => item.date === "2027-01-02"));
  assert.ok(schedule.items.every(item => !("note" in item)));
});

test("a manifest contributes independent home and client reads, with no arbitrary link or mismatched record", async () => {
  const app = { id: "visits", href: "/visits/", label: "Visitas" };
  const schema_version = "oiksys-work.v1";
  const [row] = applicationRows({ schema_version, items: [{ id: "one & two", title: "Luna", href: "//away.example/", can: ["done"] }] }, app);
  assert.equal(row.href, "/visits/?item=one%20%26%20two");
  assert.deepEqual(row.actions, ["open"]);
  assert.equal(row.source, "app:visits");
  assert.equal(row.due, null);
  const blocks = [{ id: "app:visits", endpoint: "/api/visits/v1/client" }];
  const block = clientReads({ blocks, read: async url => {
    assert.equal(url, "/api/visits/v1/client?client=first");
    return { schema_version, client_id: "second", items: [] };
  } }).block("app:visits");
  await assert.rejects(block.read({ id: "first" }), { status: 502 });
});

test("five people, four jobs, one directory and separate appointment and clinical scopes", { timeout: 120000 }, async t => {
  const demo = await startClinic({ port: 0 });
  t.after(demo.close);
  const people = {};
  const registry = "/api/bff/v1/my-clients", summary = "/api/reception/v1/summary", visits = "/api/citas/v1/lista";
  const record = client => "/api/citas/v1/cliente?client=" + client.id;
  assert.equal((await fetch(demo.address + visits)).status, 401);
  for (const [role, count, today, labels] of [
    ["admin", 8, 5, ["Inicio", "Pacientes", "Citas"]],
    ["vet", 5, 3, ["Inicio", "Citas", "Pacientes"]],
    ["assistant", 3, 3, ["Inicio", "Pacientes", "Citas"]],
    ["reception", 8, 5, ["Citas", "Inicio", "Pacientes"]],
  ]) {
    const person = people[role] = await account(demo.address, role);
    const page = await person.page(), { data, html } = page;
    const nav = /<nav class="ok-menu"[^>]*>(.*?)<\/nav>/s.exec(html)[1];
    assert.deepEqual([...nav.matchAll(/<span>([^<]+)<\/span>/g)].map(m => m[1]), labels);
    assert.ok(html.includes('data-ok-theme-default="company"'));
    assert.match(html, /Buscar páginas, pacientes/);
    assert.doesNotMatch(html, /\bPlane\b|connect_plane|>Clientes</);
    assert.equal(data.can.includes("clients"), role === "admin");
    assert.equal(data.sources.includes("reception"), ["admin", "reception"].includes(role));
    assert.deepEqual(data.blocks.map(block => block.id), ["app:appointments", "todos", ...(["admin", "reception"].includes(role) ? ["reception"] : [])]);
    assert.equal((await person.json(registry)).clients.length, count);
    await person.checkLinks(page);
    const { items } = await person.json(visits);
    assert.equal(items.some(item => "note" in item), ["admin", "vet"].includes(role));
    const app = data.catalogue.find(group => group.id === "applications").items[0];
    assert.equal(data.catalogue.flatMap(group => group.items).find(item => item.id === "clients").icon, "paw");
    assert.equal(app.icon, "calendar");
    const rows = applicationRows(await person.json(app.home), app);
    assert.equal(rows.length, today);
    const tobi = rows.find(row => row.title === "Tobi llega a las 10:30: en ayunas");
    assert.ok(tobi);
    assert.equal(tobi.icon, "calendar");
    assert.equal(tobi.completion?.label, ["admin", "reception"].includes(role) ? "Ha llegado" : undefined);
    assert.equal(tobi.completion?.past, ["admin", "reception"].includes(role) ? "Tobi ha llegado" : undefined);
    const visit = await person.request(tobi.href);
    assert.equal(visit.headers.get("cache-control"), "private, no-store");
    const agenda = await visit.text();
    assert.match(agenda, /class="visit" aria-current="true"/);
    assert.equal(agenda.includes('data-arrival="' + tobi.id + '"'), ["admin", "reception"].includes(role));
    assert.equal(agenda.includes('data-confirmation="Tobi ha llegado"'), ["admin", "reception"].includes(role));
    const week = await (await person.request("/citas/?vista=semana")).text();
    assert.equal((week.match(/class="schedule"/g) ?? []).length, 7);
    assert.equal(week.includes("Nota clínica"), ["admin", "vet"].includes(role));
  }

  const { admin, vet, assistant, reception } = people;
  const app = (await reception.page()).data.catalogue.flatMap(group => group.items).find(item => item.id === "appointments");
  const home = createHome({
    sources: { "app:appointments": async () => applicationRows(await reception.json(app.home), app) },
    address: { search: () => "", push() {}, replace() {} },
    send: async (url, body) => {
      const response = await reception.request(url, body);
      return { status: response.status, body: await response.json() };
    },
  });
  await home.start();
  const luna = home.state().sources["app:appointments"].rows.find(row => row.title.startsWith("Luna "));
  const action = { id: luna.id, revision: luna.revision, done: true };
  await assistant.json(app.home, action, 403);
  assert.ok(await home.act("done", luna.key));
  assert.equal(home.state().done.past, "Luna ha llegado");
  assert.equal(home.state().done.title, undefined);
  assert.equal(home.find(luna.key), null);
  assert.equal((await admin.json(app.home)).items.some(item => item.id === luna.id), false);
  assert.ok((await admin.json(visits)).items.find(item => item.id === luna.id).arrived);
  assert.match(await (await reception.request("/citas/")).text(), /aria-label="Deshacer: Luna"/);
  assert.doesNotMatch(await (await admin.request("/citas/")).text(), /aria-label="Deshacer: Luna"/);
  await admin.json(app.home, action, 409);
  await admin.json(app.home, { ...action, done: false, revision: 1 }, 403);
  await home.undo();
  assert.equal(home.find(luna.key).revision, 2);
  assert.equal((await admin.json(app.home)).items[0].id, luna.id);
  const profile = await (await admin.request("/next/perfil/")).text();
  assert.doesNotMatch(profile, /Un paciente no está en la tabla/);
  const config = await admin.json("/api/admin/config");
  assert.doesNotMatch(JSON.stringify(config), /Los pacientes pueden entrar/);
  assert.match(JSON.stringify(config), /Las personas invitadas pueden entrar/);
  const clients = (await admin.json(registry)).clients;
  for (const client of clients) {
    const details = await admin.json(record(client));
    assert.deepEqual(details.items.map(item => item.label), ["Paciente", "Última cita", "Próxima cita"]);
    assert.ok(details.items.every(item => item.text && !item.text.includes("Sin cita")));
  }
  const dog = clients.find(client => client.name.startsWith("Pipo"));
  await assistant.json(record(dog), undefined, 404);
  await vet.json(summary, undefined, 403);
  const { people: recipients } = await admin.json("/api/work/v1/people");
  assert.equal(recipients.length, 5);
  const other = await account(demo.address, "vet");
  await other.request("/__entrar?quien=hugo");
  assert.equal((await other.json(registry)).clients.length, 4);
  assert.ok((await other.json(visits)).items.some(item => item.client.id === dog.id));

  const message = (await reception.json(summary)).items.find(item => item.unassigned);
  const kira = clients.find(client => client.name.startsWith("Kira"));
  await reception.json("/api/work/v1/reception/" + message.id + "/classify", { client_id: kira.id });
  assert.equal((await admin.json(summary)).items.some(item => item.unassigned), false);
  const inbox = clientReads({ read: reception.json }).block("reception");
  assert.equal((await inbox.read(kira)).rows[0].body, message.text);
  assert.equal((await inbox.read(dog)).kind, "empty");
  await vet.json(summary + "?client=" + kira.id, undefined, 403);
  await assistant.json(summary + "?client=" + kira.id, undefined, 403);
  await admin.json("/demo/restart", {});
  assert.equal((await reception.json(summary)).items.some(item => item.unassigned), true);

  const grants = "/api/admin/permisos";
  const { version, apps } = await admin.json(grants);
  assert.equal(apps.find(app => app.id === "clientes").label, "Pacientes");
  await admin.json(grants, { version, changes: [{ kind: "persona", user_id: assistant.session.user.id,
    app: "appointments", action: "leer", clients: [] }] }, 200, "PUT");
  assert.equal((await assistant.json(registry)).clients.length, 3);
  assert.doesNotMatch((await assistant.page()).html, /href="\/citas\/"/);
  for (const path of [visits, "/citas/", "/api/citas/v1/inicio", record(clients[0])])
    assert.equal((await assistant.request(path)).status, 403);
});

test("whoever opens an agenda they may not read, or a patient who is not theirs, gets a page and never a code", async (t) => {
  const demo = await startClinic({ port: 0 });
  t.after(demo.close);
  const [admin, reception, assistant] = await Promise.all(["admin", "reception", "assistant"].map(role => account(demo.address, role))), grants = "/api/admin/permisos";
  const open = (person, path) => person.request(path, undefined, undefined, "text/html,application/xhtml+xml");
  const stranger = await open(assistant, "/citas/?client=cl_00000000000000000000000000"), page = await stranger.text();
  assert.equal(stranger.status, 404);
  assert.match(page, /Ese paciente no está entre los que puedes ver\./);
  assert.match(page, /href="\/citas\/">Ver toda la agenda/);
  assert.doesNotMatch(page, /class="visit"/);
  assert.match(page, /data-arrival-status/, "the script of the agenda writes there as soon as it starts");

  // Without «Ver citas» and with «Registrar llegadas» the entry is still in the menu, and the page is refused by the application.
  const { version } = await admin.json(grants);
  await admin.json(grants, { version, changes: [{ kind: "persona", user_id: reception.session.user.id, app: "appointments", action: "leer", clients: [] }] }, 200, "PUT");
  const refused = await open(reception, "/citas/");
  assert.deepEqual([refused.status, refused.headers.get("location")], [302, "/_shell/sin-acceso/appointments/"]);
  const denied = await open(reception, refused.headers.get("location"));
  assert.match(await denied.text(), /No tienes permiso para entrar en Citas/);
  assert.equal((await reception.request("/api/citas/v1/lista")).status, 403);
});

test("Inicio and the list of patients say the same to each person of the clinic", { skip: noBrowser, timeout: 120_000 }, async (t) => {
  const demo = await startClinic({ port: 0 });
  t.after(demo.close);
  await sameWork(t, demo.address, ["admin", "vet", "assistant", "reception"]);
});

test("Inicio says above the list what does not fit and what came badly, and leads to what is for today", { skip: noBrowser, timeout: 120_000 }, async (t) => {
  const demo = await startClinic({ port: 0 });
  t.after(demo.close);
  const engine = browsers(["phone"]).find((one) => one.launch), browser = await engine.launch();
  t.after(() => browser.close());
  const page = await (await browser.newContext(engine.context)).newPage(), day = (days) => new Date(Date.now() + days * 86400_000).toLocaleDateString("sv-SE", { timeZone: "Europe/Madrid" });
  page.setDefaultTimeout(15_000);
  let items = [];
  await page.route("**/api/citas/v1/inicio", (route) => route.fulfill({ json: { schema_version: "oiksys-work.v1", items } }));
  const visits = page.locator('.ok-row[data-key^="app:appointments:"]'), above = () => page.locator(".ok-list-area > .ok-own-note").allInnerTexts().then((all) => all.map((one) => one.replace(/\s+/g, " ").trim()));
  const open = async (sent, path = "/next/", first = ".ok-row") => { items = sent; await page.goto(demo.address + path); await page.waitForSelector(first); await page.waitForLoadState("networkidle");
    // On a busy machine a source can answer after the list is on screen, and its rows wait to be asked for.
    const held = page.locator(".is-late button"); if (await held.count()) await held.click(); };
  await page.goto(demo.address + "/next/?rol=reception");

  const late = Array.from({ length: MOST + 50 }, (_, i) => ({ id: "v" + i, title: "Visita " + i, due: day(-3) })), today = Array.from({ length: 5 }, (_, i) => ({ id: "h" + i, title: "Urgencia " + i, due: day(0) }));
  await open([...late, ...today]);
  assert.equal(await visits.count(), MOST);
  assert.equal(await visits.filter({ hasText: "Urgencia" }).count(), 5);
  const [over, jump] = await above();
  assert.equal(over, "En Citas hay 55 más que no caben aquí. Abrir Citas");
  assert.match(jump, /^Para hoy hay \d+, después de lo que va con retraso\. Ir a lo de hoy$/);
  // The heading counts what is not drawn too, with the late rows of the other sources.
  const others = await page.locator('section[aria-labelledby="ok-g-late"] .ok-row:not([data-key^="app:"])').count();
  assert.match(await page.locator("#ok-g-late").innerText(), new RegExp(`\\s${MOST + 50 + others}$`));
  assert.ok(await page.locator(".ok-own-note").first().evaluate((one) => one.getBoundingClientRect().bottom < innerHeight), "it is seen without going down");
  await page.locator('a[href="#ok-g-today"]').click();
  assert.ok(await page.evaluate(() => { const row = document.activeElement.closest(".ok-row"), { top, bottom } = row.getBoundingClientRect(); return row.closest("section").getAttribute("aria-labelledby") === "ok-g-today" && top >= 0 && bottom <= innerHeight; }));

  // Without their titles they cannot be drawn: whether it is one or all of them, it is said.
  await open([...today.slice(0, 4), { id: "h4", due: day(0) }]);
  assert.deepEqual([await visits.count(), await above()], [4, ["Una cosa de Citas ha llegado mal y no sale aquí. Abrir Citas"]]);
  await open(today.map(({ id, due }) => ({ id, due })), "/next/", ".ok-own-note");
  assert.deepEqual([await visits.count(), await above()], [0, ["5 cosas de Citas han llegado mal y no salen aquí. Abrir Citas"]]);
  await page.goto(demo.address + "/next/?abre=app:appointments:h4");
  await page.waitForSelector(".ok-own-note");
  await page.waitForLoadState("networkidle");
  assert.deepEqual([await page.locator(".ok-panel").count(), await above()], [0, ["5 cosas de Citas han llegado mal y no salen aquí. Abrir Citas"]], "it is not said to be solved");
  // The name of a client is the one of the portal when the application does not have it.
  const [client] = await page.evaluate(async () => (await (await fetch("/api/bff/v1/my-clients")).json()).clients);
  await open([{ ...today[0], client: { id: client.id } }]);
  await visits.locator(".ok-row-main").click();
  await page.locator(".ok-panel a", { hasText: client.name }).waitFor();
  await open(items, "/next/clientes/", ".ok-client");
  assert.match(await page.locator(`.ok-client[data-key="${client.id}"] .is-work`).innerText(), /Urgencia 0/);
  items = today.map(({ id, due }) => ({ id, due }));

  // With nothing else in the list, it is not said that there is nothing to do.
  for (const url of ["**/api/work/v1/todos", "**/api/reception/v1/summary"]) await page.route(url, (route) => route.fulfill({ json: { schema_version: url.includes("work") ? "oiksys-work.v1" : "oiksys.reception.summary.v1", items: [] } }));
  await open(items, "/next/", ".ok-own-note");
  assert.deepEqual([await page.locator(".ok-row").count(), await page.locator(".ok-none").count()], [0, 0]);
  await open(items, "/next/clientes/", ".ok-client");
  assert.match(await page.locator(".ok-problem.is-list").innerText(), /^Algo de lo que te toca ha llegado mal/);
});

test("the installed company draft keeps the clinic theme and translates the catalogue once", async t => {
  const { build } = await import("../src/build.mjs"), { companyService } = await import("../src/company.mjs");
  const { companyPages } = await import("../src/company-pages.mjs"), { testDb } = await import("../test-support/pg.mjs");
  const { AccessStore } = await import("../src/access.mjs"), { PermissionsStore } = await import("../src/permissions.mjs");
  const { MATRIX: matrix } = await import("../src/installation-roles.mjs");
  const dist = join(await tempDir(t, "company-clinic-"), "portal"), db = await testDb(t);
  await build(dist);
  const service = companyService({ db, matrix, access: new AccessStore(db, matrix),
    permissions: new PermissionsStore(db, matrix), now: Date.now });
  const session = { id: "owner", user: { is_guest: false, can_manage_roles: true } };
  const { company, entries } = await service.answer("get", null, session, () => true);
  assert.equal(company.noun.singular, "paciente");
  const clients = entries.find(item => item.id === "clients");
  assert.equal(clients.label, "Clientes");
  assert.equal(clients.icon, "paw");
  const { glyph } = await import("../src/frame-person.mjs");
  const pages = companyPages({ store: service.store, dist, matrix });
  const html = await readFile(join(dist, "next/index.html"), "utf8");
  for (const [noun, expected] of [[company.noun, "Pacientes"], [null, "Clientes"],
    [{ singular: "obra", plural: "obras", gender: "f" }, "Obras"]]) {
    const { id } = await service.answer("preview", { company: { ...company, name: "Example North", noun } }, session, () => true);
    const sample = pages.preview(html, service.preview(id, session), "admin", "dark");
    assert.match(sample, /data-ok-theme="company" data-ok-mode="dark"/);
    assert.ok(sample.includes(glyph("paw") + "<span>" + expected + "</span>"));
  }
});
