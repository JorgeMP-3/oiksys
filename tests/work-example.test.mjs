import { account, checkGuest } from "../test-support/work-pages.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { startExample } from "../deploy/example/server.mjs";
import { CLIENT_ID } from "../src/clients.mjs";
import { workDemo } from "../deploy/work-demo.mjs";

const registry = "/api/admin/client-registry", list = "/api/bff/v1/my-clients", work = "/api/work/v1";
const studio = "/api/sections/studio", tasks = "/api/sections/plan";
const count = { admin: 5, management: 5, studio: 3, paid: 2, accounts: 3, agile: 1, administration: 5, sin: 1 };
const order = {
  admin: ["Inicio", "Clientes", "Piezas", "Resultados", "Plan", "Webs"],
  management: ["Inicio", "Clientes", "Resultados", "Piezas", "Plan", "Webs"],
  studio: ["Inicio", "Piezas", "Plan", "Clientes", "Webs", "Tableros"],
  paid: ["Inicio", "Resultados", "Anuncios", "Piezas", "Clientes", "Tableros"],
  accounts: ["Inicio", "Clientes", "Plan", "Piezas", "Resultados", "CRM"],
  agile: ["Inicio", "Clientes", "Resultados", "CRM", "Webs"],
  administration: ["Inicio", "Clientes", "CRM", "Webs"],
  sin: ["Inicio", "Resultados", "Anuncios", "Piezas", "Webs", "Clientes"],
};

test("agency sessions, registry, work, restricted previews and browser-specific failures", { timeout: 120000 }, async t => {
  const demo = await startExample({ port: 0 });
  t.after(demo.close);
  const accounts = {}, users = new Map();
  for (const [role, labels] of Object.entries(order)) {
    const a = accounts[role] = await account(demo.address, role);
    const { html, data } = await a.page();
    const nav = /<nav class="ok-menu"[^>]*>(.*?)<\/nav>/s.exec(html)[1];
    assert.deepEqual([...nav.matchAll(/<span>([^<]+)<\/span>/g)].map(m => m[1]), labels, role);
    assert.equal(data.person.id, a.session.user.id);
    assert.equal(data.plane, demo.address);
    assert.equal(data.can.includes("clients"), ["management", "admin", "administration"].includes(role));
    assert.equal(data.can.includes("approve"), a.session.capabilities.format_approvals);
    assert.equal(data.catalogue.flatMap(group => group.items).some(item => item.id === "administration"), data.can.includes("clients"));
    // Nobody of the agency has a tool yet: the whole menu says so, who gives them and how one is made, as the gallery did.
    const whole = await (await a.request("/next/todo/")).text();
    assert.match(whole, /Herramientas del equipo<\/h2>\s*<p class="ok-all-note">Todavía no tienes ninguna\.[^<]*<\/p>/, role);
    assert.match(whole, /href="\/next\/guias\/\?abrir=crear">.*?Crear una herramienta/, role);
    const clients = (await a.json(list)).clients.map(client => client.id);
    assert.equal(clients.length, count[role], role);
    await a.checkLinks({ html, data });
    users.set(data.person.id, clients);
  }
  assert.equal(users.size, Object.keys(order).length);
  const guest = await account(demo.address, "client");
  await checkGuest(guest);
  await guest.json(tasks, undefined, 403);
  const { admin, paid, agile } = accounts;
  const reports = "/api/problems/v1", initial = await admin.json(reports);
  assert.equal(initial.trial, true);
  assert.deepEqual(initial.counts, { open: 2, solved: 1 });
  assert.equal((await admin.json(reports + "/home")).trial, true);
  const { item } = await paid.json(reports, { request_id: randomUUID(), kind: "problem", title: "No puedo abrir mi perfil" }, 201);
  assert.equal((await admin.json(reports + "/" + item.id)).item.title, item.title);
  await admin.json("/demo/restart", {});
  assert.deepEqual((await admin.json(reports)).counts, initial.counts);
  await admin.json(reports + "/" + item.id, undefined, 404);
  // Without the link, what is missing are the lists of Plane: the way into Plane stays, and Recepción and the agents answer.
  await admin.request("/next/?vinculo=falta");
  const { data: apart } = await admin.page();
  assert.ok(apart.catalogue.flatMap(group => group.items).some(item => item.id === "plane"));
  assert.deepEqual([apart.sources.includes("reception"), apart.sources.includes("tasks"), apart.notes.includes("connect_plane")], [true, false, true]);
  await admin.request("/next/?vinculo=ok");
  const feed = await admin.json("/api/sections/paid");
  assert.ok(feed.ready_to_publish.items.length && feed.stats.items.length && feed.alerts.items.length && feed.offer_alerts.items.length);
  const plans = await admin.json("/api/sections/planner");
  const expired = plans.current.find(row => row.offer.expired && row.ads.active === 3);
  assert.equal(feed.offer_alerts.items[0].valid_until, expired.offer.valid_until);
  for (const row of feed.stats.items) assert.equal(Number(row.cpl), Number(row.spend) / row.leads);
  const piece = feed.ready_to_publish.items.find(item => item.preview);
  assert.equal((await admin.request(piece.preview.src)).headers.get("content-type"), "image/webp");
  await agile.json("/api/sections/paid", undefined, 403);
  for (const person of Object.values(accounts)) {
    const visible = users.get(person.session.user.id);
    const { people } = await person.json(work + "/people");
    assert.deepEqual(new Set(people.map(p => p.id)), new Set(users.keys()));
    for (const recipient of people)
      assert.deepEqual(recipient.client_ids, visible.filter(id => users.get(recipient.id).includes(id)));
  }
  const { people } = await admin.json(work + "/people");
  let offered = 0, hidden = 0;
  for (const task of (await admin.json(tasks)).items) for (const person of people) {
    if (person.id === admin.session.user.id) continue;
    const path = work + "/tasks/" + task.id + "/assign";
    const body = { revision: task.revision, person_id: person.id };
    if (person.client_ids.includes(task.client.id)) {
      await admin.json(path, body);
      await admin.json("/demo/restart", {});
      offered++;
    } else {
      assert.equal((await admin.json(path, body, 403)).error.code, "recipient_unavailable");
      hidden++;
    }
  }
  // Five tasks and seven people: two are of a client that three of them do not see.
  assert.deepEqual([offered, hidden], [22, 13]);
  const { view } = await paid.json("/api/views/v1", { name: "Mine", menu: ["home", "clients"] }, 201);
  await paid.json("/api/views/v1/active", { view_id: view.id }, 200, "PUT");
  const menu = async () => /<nav class="ok-menu"[^>]*>(.*?)<\/nav>/s.exec((await paid.page()).html)[1];
  assert.doesNotMatch(await menu(), /Anuncios/);
  await paid.request("/next/?vistas=no&herramientas=ninguna");
  assert.match(await menu(), /Anuncios/);
  const sampleLinks = async () => (await paid.page()).data.catalogue.flatMap(group => group.items).filter(item => ["tool:ejemplo", "tool:muestra"].includes(item.id));
  assert.deepEqual(await sampleLinks(), []);
  await paid.request("/next/?vistas=si&herramientas=ok");
  assert.doesNotMatch(await menu(), /Anuncios/);
  assert.deepEqual(await sampleLinks(), [], "the agency menu omits both SDK fixtures even when published");
  assert.doesNotMatch(JSON.stringify([await admin.json("/api/admin/permisos"), await admin.json("/api/bff/v1/buscar?q=muestra")]), /"(?:muestra|ejemplo)"|\/m\//i, "nor do Administración and the search");
  for (const path of ["/m/ejemplo/", "/m/muestra/"]) assert.equal((await paid.request(path)).status, 200);
  const { json, request } = admin;
  const before = (await json(registry)).clients[0];
  assert.match(before.id, CLIENT_ID);
  const revised = await json(registry + "/" + before.id, { version: before.version, name: "Río Sur" }, 200, "PATCH");
  await json(registry + "/" + before.id, { version: before.version, name: "Norte" }, 409, "PATCH");
  assert.equal((await paid.json(list)).clients.find(c => c.id === before.id).name, revised.name);
  const created = await json(registry, { name: "Nuevo Horno" }, 201);
  assert.ok((await json(list)).clients.some(c => c.id === created.id));
  assert.ok(!(await paid.json(list)).clients.some(c => c.id === created.id));
  await paid.json(registry, { name: "No" }, 403);
  const first = (await json(studio)).to_review[0];
  assert.equal(first.client.name, revised.name);
  assert.equal(first.project.id, before.plane.project_id);
  assert.equal((await request(first.preview.src)).status, 200);
  assert.equal((await agile.request(first.preview.src)).status, 404);
  assert.equal((await fetch(demo.address + first.preview.src)).status, 401);
  assert.equal((await accounts.studio.json(studio)).to_review[0].blocked, "author");
  const approve = () => ({ request_id: randomUUID(), items: [first.approval] });
  const result = await json(studio + "/format-approvals", approve());
  assert.equal(result.results[0].status, "approved");
  assert.equal((await request(first.preview.src)).status, 200, "who prepares the adverts still sees it");
  assert.ok(Date.parse(result.results[0].undo_until) > Date.now());
  const back = work + "/pieces/" + first.approval.execution_id + "/undo";
  await paid.json(back, {}, 409);
  await json(back, {});
  assert.equal((await json(studio)).to_review[0].approval.execution_id, first.approval.execution_id, "taken back: it waits again");
  await json(back, {}, 409);
  await json(studio + "/format-approvals", { request_id: randomUUID(), items: [(await json(studio)).to_review[0].approval] });
  const second = (await json(studio)).to_review[0];
  await json(work + "/pieces/" + second.approval.execution_id + "/changes", { approval: second.approval, text: "Revisar el título" });
  assert.equal((await json(studio)).to_review.length, 4);
  await json(work + "/tasks/t1/later", { until: "2099-12-01" });
  assert.equal((await json(work + "/later")).items.length, 1);
  assert.deepEqual((await paid.json(work + "/later")).items, []);
  await json(work + "/tasks/t1/later", { until: null });
  await json(work + "/tasks/t1/done", { done: true }, 422);
  const done = () => request(work + "/tasks/t1/done", { revision: 1, done: true }).then(r => r.status);
  assert.deepEqual((await Promise.all([done(), done()])).sort(), [200, 409]);
  await json(work + "/tasks/t1/done", { done: false, revision: 2 });
  const assign = () => request(work + "/tasks/t1/assign", { person_id: paid.session.user.id, revision: 3 }).then(r => r.status);
  assert.deepEqual((await Promise.all([assign(), assign()])).sort(), [200, 409]);
  // Whoever gave it may take it back while nobody has touched it since.
  await json(work + "/tasks/t1/assign", { person_id: admin.session.user.id, revision: 4 });
  await json(work + "/tasks/t1/assign", { person_id: paid.session.user.id, revision: 5 });
  assert.ok((await paid.json(tasks)).items.some(item => item.id === "t1"));
  assert.ok(!(await json(tasks)).items.some(item => item.id === "t1"));
  await json(work + "/notifications/n1/seen", { seen: true });
  assert.equal((await json("/api/sections/notifications")).items[0].read, true);
  assert.equal((await paid.json("/api/sections/notifications")).items[0].read, false);
  await json(work + "/reception/rcp_1/classify", { client_id: before.id });
  await json(work + "/reception/rcp_2/seen", { seen: true });
  assert.equal((await json("/api/reception/v1/summary")).items.length, 0);
  const agents = "/api/agentes/v2/notices";
  await json(agents + "/" + (await json(agents)).notices[0].id + "/read", {});
  assert.equal((await json(agents)).unread, 0);
  const original = (await json(tasks)).items.find(item => item.id === "t2");
  for (const code of [403, 409, 503]) {
    await request("/next/?guardar=" + code);
    const result = await json(work + "/tasks/t2/done", { done: true, revision: 1 }, code);
    if (code === 409) {
      const current = (await json(tasks)).items.find(item => item.id === "t2");
      assert.equal(result.error.by, "Luis Pardo");
      assert.equal(Date.parse(result.item.due) - Date.parse(original.date), 86400_000);
      assert.deepEqual(result.item, { title: current.title, due: current.date, revision: 2,
        people: current.assignees.map(p => ({ id: p.id, name: p.display_name })) });
      assert.equal(current.revision, result.item.revision);
      await paid.json(work + "/tasks/t2/done", { done: true, revision: 1 }, 404);
    }
    await paid.json(work + "/tasks/t1/later", { until: null });
  }
  await request("/next/?guardar=perdido");
  await assert.rejects(request(work + "/tasks/t2/done", { done: true, revision: 1 }), /fetch failed/);
  await request("/next/?guardar=ok");
  await json("/demo/restart", {});
  assert.equal((await json(studio)).to_review.length, 6);
  assert.equal((await json(list)).clients.length, 5);
  assert.equal((await json(studio)).to_review[0].client.name, before.name);
  const old = (await paid.json(studio)).to_review[0];
  await json("/api/admin/access", { version: 0, changes: [{ role: "paid", section: "studio", level: "none" }] }, 200, "PUT");
  assert.equal((await paid.request(old.preview.src)).status, 404);
  await paid.json(studio + "/format-approvals", approve(), 403);
  assert.ok(!(await paid.page()).data.sources.includes("pieces"));
});

test("deferred work returns at midnight in the installation time zone", () => {
  let time = "2026-07-07T21:59:59Z";
  const demo = workDemo({ company: "agency", clients: [{ id: "c1" }, { id: "c2" }], now: () => new Date(time) });
  const url = path => new URL(work + path, "http://localhost");
  const later = () => demo.answer("GET", url("/later"))[1].items;
  assert.equal(demo.answer("POST", url("/tasks/t1/later"), { until: "2026-07-08" })[0], 200);
  assert.equal(later().length, 1);
  time = "2026-07-07T22:00:00Z";
  assert.deepEqual(later(), []);
  assert.ok(demo.answer("GET", new URL(tasks, "http://localhost"))[1].items.some(item => item.id === "t1"));
});
