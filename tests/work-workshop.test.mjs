import { test } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";

process.env.OIKSYS_INSTALLATION_DIR = fileURLToPath(new URL("../deploy/workshop/", import.meta.url));
const { account, checkGuest } = await import("../test-support/work-pages.mjs");
const { noBrowser, sameWork } = await import("../test-support/same-work.mjs");
const { startWorkshop } = await import("../deploy/workshop/server.mjs");

test("workshop home, client scope, concurrent changes and a guest with no menu", { timeout: 120000 }, async t => {
  const demo = await startWorkshop({ port: 0 });
  t.after(demo.close);
  const manager = await account(demo.address, "admin"), worker = await account(demo.address, "carpentry");
  for (const person of [manager, worker]) {
    const { html, data } = await person.page();
    const nav = /<nav class="ok-menu"[^>]*>(.*?)<\/nav>/s.exec(html)[1];
    assert.deepEqual([...nav.matchAll(/<span>([^<]+)<\/span>/g)].map(m => m[1]), ["Inicio", "Clientes", "Lista de cortes"]);
    assert.equal(data.can.includes("clients"), person === manager);
    assert.deepEqual(data.sources, ["problems", "todos"]);
    assert.deepEqual(data.blocks.map(block => block.id), ["todos", "tool:cortes"]);
    assert.equal(data.person.id, person.session.user.id);
    assert.equal(person.session.views, undefined);
    assert.equal(data.guides, undefined, "its search offers no sheet nor guide: they are not there");
    assert.doesNotMatch(html, /\bPlane\b|connect_plane|\/next\/bandeja\//);
    await person.checkLinks({ html, data });
  }
  for (const role of ["client", "pendiente"]) {
    const person = await account(demo.address, role);
    await checkGuest(person);
    for (const path of ["/api/work/v1/todos", "/api/work/v1/people", "/api/work/v1/later", "/api/bff/v1/my-clients"]) {
      assert.equal((await person.request(path)).status, 403);
    }
  }
  const tasks = "/api/work/v1/todos", later = "/api/work/v1/later", list = "/api/bff/v1/my-clients";
  const registry = "/api/admin/client-registry";
  const [shared] = (await worker.json(list)).clients;
  const clients = (await manager.json(list)).clients, privateClient = clients.find(c => c.id !== shared.id);
  const recipients = "/api/work/v1/people", workerId = worker.session.user.id;
  const { people } = await manager.json(recipients);
  // Irene Olmo comes from the example of Administración, with the role of Mateo.
  assert.deepEqual(people.map(p => p.name), ["Irene Olmo", "Lucía Roble", "Mateo Lino"]);
  for (const person of people) assert.deepEqual(person.client_ids, person.id === manager.session.user.id ? clients.map(c => c.id) : [shared.id]);
  for (const person of (await worker.json(recipients)).people) assert.deepEqual(person.client_ids, [shared.id]);
  for (const task of (await manager.json(tasks)).items) {
    const status = task.client ? 403 : 200;
    const answer = await manager.json(tasks + "/" + task.id + "/assign", { revision: 1, person_id: workerId }, status);
    if (status === 403) assert.equal(answer.error.code, "recipient_unavailable");
  }
  for (const client of [null, ...clients]) {
    const status = !client || client.id === shared.id ? 201 : 403;
    const answer = await manager.json(tasks, { title: "Lijar", client_id: client?.id, assignee_id: workerId }, status);
    if (status === 403) assert.equal(answer.error.code, "recipient_unavailable");
  }
  const grants = "/api/admin/permisos";
  async function change(clients) {
    const { version } = await manager.json(grants);
    await manager.json(grants, { version, changes: [{ kind: "persona", user_id: workerId, app: "clientes", action: "leer", clients }] }, 200, "PUT");
  }
  await change([]);
  assert.deepEqual((await manager.json(recipients)).people.find(p => p.id === workerId).client_ids, []);
  const stale = await manager.json(tasks, { title: "Lijar", client_id: shared.id, assignee_id: workerId }, 403);
  assert.equal(stale.error.code, "recipient_unavailable");
  await change(null);
  await manager.json("/demo/restart", {});
  const own = (await worker.json(tasks)).items;
  assert.deepEqual(own.map(item => item.id), ["d3"]);
  assert.deepEqual((await manager.json(tasks)).items.map(item => item.id), ["d1", "d2", "d4"]);
  await worker.json(tasks + "?client=" + privateClient.id, undefined, 404);
  await worker.json(tasks + "/d2/done", { done: true, revision: 1 }, 404);
  await worker.json(tasks, { title: "Ni verla", client_id: privateClient.id }, 404);
  await manager.json(tasks, { title: "   " }, 422);
  await manager.json(tasks, { title: "Mesa", due: "2026-02-31" }, 422);
  await manager.json(tasks + "/d1/later", { until: "2025-01-01" }, 422);
  await manager.json(tasks + "/d1/later", { until: "2099-12-01" });
  assert.equal((await manager.json(later)).items.length, 1);
  assert.equal((await worker.json(later)).items.length, 0);
  // Put right, given and deleted by whoever wrote it; whoever cannot see it or did not write it, no.
  const made = (await manager.json(tasks, { title: "Hacer 5 patas", client_id: shared.id, due: null, assignee_id: manager.session.user.id }, 201)).item;
  assert.deepEqual(made.can, ["done", "assign", "edit", "delete"]);
  await worker.json(`${tasks}/${made.id}/edit`, { revision: 1, title: "Nada" }, 403);
  await manager.json(`${tasks}/${made.id}/edit`, { revision: 1, title: " " }, 422);
  await manager.json(`${tasks}/${made.id}/edit`, { revision: 1, client_id: privateClient.id, assignee_id: workerId }, 403);
  await manager.json(`${tasks}/${made.id}/edit`, { revision: 1, title: "Hacer 4 patas", assignee_id: workerId });
  await manager.json(`${tasks}/${made.id}/edit`, { revision: 1, title: "Hacer 3 patas" }, 409);
  const given = (await worker.json(tasks)).items.find(one => one.id === made.id);
  assert.deepEqual([given.title, given.client.id, given.revision], ["Hacer 4 patas", shared.id, 2]);
  assert.deepEqual(given.can, ["done", "assign", "edit"], "whoever receives it may not delete it");
  await worker.json(`${tasks}/${made.id}/delete`, { revision: 2 }, 403);
  await manager.json(`${tasks}/${made.id}/delete`, { revision: 1 }, 409);
  await manager.json(`${tasks}/${made.id}/delete`, { revision: 2 });
  assert.equal((await worker.json(tasks)).items.some(one => one.id === made.id), false);
  const { item } = await manager.json(tasks, { title: "Pulir la mesa", client_id: shared.id, due: null,
    assignee_id: manager.session.user.id }, 201);
  const path = tasks + "/" + item.id;
  assert.ok((await worker.json(tasks + "?client=" + shared.id)).items.some(row => row.id === item.id));
  const assign = () => manager.request(path + "/assign", { revision: 1, person_id: worker.session.user.id }).then(r => r.status);
  assert.deepEqual((await Promise.all([assign(), assign()])).sort(), [200, 409]);
  assert.ok((await worker.json(tasks)).items.some(row => row.id === item.id));
  await worker.json(path + "/done", { revision: 2, done: true });
  assert.ok(!(await worker.json(tasks)).items.some(row => row.id === item.id));
  await worker.json(path + "/done", { revision: 3, done: false });
  const first = (await manager.json(registry)).clients.find(c => c.id === shared.id);
  await manager.json(registry + "/" + shared.id, { version: first.version, name: "Río Claro" }, 200, "PATCH");
  assert.equal((await worker.json(tasks)).items[0].client.name, "Río Claro");
  await manager.json(registry + "/" + shared.id, { version: first.version, name: "Río Verde" }, 409, "PATCH");
  const created = await manager.json(registry, { name: "Café de Alba" }, 201);
  assert.ok((await manager.json(list)).clients.some(c => c.id === created.id));
  assert.equal((await worker.json(list)).clients.length, 1);
  await manager.json(registry + "/" + shared.id, { version: first.version + 1, state: "archived" }, 200, "PATCH");
  assert.equal((await worker.json(tasks)).items.length, 0);
  await worker.json(path + "/done", { revision: 4, done: true }, 404);
  await manager.json("/demo/restart", {});
  assert.equal((await worker.json(list)).clients[0].name, shared.name);
  assert.deepEqual((await worker.json(tasks)).items.map(row => row.id), ["d3"]);
  assert.equal((await manager.json(later)).items.length, 0);
  await manager.json("/api/sections/plan", undefined, 404);
  await manager.json("/api/reception/v1/summary", undefined, 404);
  await manager.json("/api/agentes/v2/notices", undefined, 404);
  const fresh = await manager.json(tasks, { title: "Colocar", due: "2027-02-28" }, 201);
  const address = tasks + "/" + fresh.item.id;
  await manager.request("/next/?guardar=409");
  const conflict = await manager.json(address + "/done", { revision: 1, done: true }, 409);
  assert.equal(conflict.item.due, "2027-03-01");
  assert.equal(conflict.item.done, false);
  assert.equal((await manager.json(tasks)).items.find(row => row.id === fresh.item.id).revision, 2);
});

test("each person has a cut list, and a stale or malformed edit cannot overwrite it", async t => {
  const demo = await startWorkshop({ port: 0 });
  t.after(demo.close);
  const manager = await account(demo.address, "admin"), worker = await account(demo.address, "carpentry");
  const list = "/api/m/cortes/list";
  const first = await worker.json(list);
  assert.deepEqual(first.rows, []);
  const rows = [["72,5", "2"], ["80", "6"], ["", "2,5"]];
  const put = { revision: first.revision, rows };
  const saved = await worker.json(list, put, 200, "PUT");
  assert.deepEqual(await worker.json(list), { ...saved, rows });
  assert.deepEqual((await manager.json(list)).rows, []);
  await manager.json(list, { revision: saved.revision, rows }, 409, "PUT");
  await worker.json(list, put, 409, "PUT");
  await worker.json(list, { ...saved, rows: [["80", 6]] }, 422, "PUT");
  assert.deepEqual(await worker.json(list), { ...saved, rows });
  await (await account(demo.address, "client")).json(list, undefined, 403);
  await worker.json("/demo/restart", {});
  assert.deepEqual((await worker.json(list)).rows, []);
});

test("Inicio and the list of clients say the same to each person of the workshop", { skip: noBrowser, timeout: 120_000 }, async (t) => {
  const demo = await startWorkshop({ port: 0 });
  t.after(demo.close);
  await sameWork(t, demo.address, ["admin", "carpentry"]);
});
