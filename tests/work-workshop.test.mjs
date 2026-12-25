import { test } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";

process.env.OIKSYS_INSTALLATION_DIR = fileURLToPath(new URL("../deploy/workshop/", import.meta.url));
const { account, examplePages } = await import("../test-support/work-pages.mjs");
const { startWorkshop } = await import("../deploy/workshop/server.mjs");

test("workshop home, client scope, concurrent changes and a guest with no menu", { timeout: 120000 }, async t => {
  const demo = await startWorkshop({ port: 0, dist: await examplePages(t) });
  t.after(demo.close);
  const manager = await account(demo.address, "admin"), worker = await account(demo.address, "carpentry");
  for (const person of [manager, worker]) {
    const { html, data } = await person.page();
    const nav = /<nav class="ok-menu"[^>]*>(.*?)<\/nav>/s.exec(html)[1];
    assert.deepEqual([...nav.matchAll(/<span>([^<]+)<\/span>/g)].map(m => m[1]), ["Inicio", "Clientes", "Lista de cortes"]);
    assert.equal(data.can.includes("clients"), person === manager);
    assert.deepEqual(data.sources, ["todos"]);
    assert.deepEqual(data.blocks.map(block => block.id), ["todos", "tool:cortes"]);
    assert.equal(data.person.id, person.session.user.id);
    assert.equal(person.session.views, undefined);
    assert.doesNotMatch(html, /\bPlane\b|connect_plane|\/next\/bandeja\//);
    assert.equal((await person.request("/m/cortes/")).status, 200);
  }
  for (const role of ["client", "pendiente"]) {
    const person = await account(demo.address, role);
    assert.equal(await (await person.request("/next/")).text(), "guest");
    for (const path of ["/api/work/v1/todos", "/api/work/v1/people", "/api/work/v1/later", "/api/bff/v1/my-clients"]) {
      assert.equal((await person.request(path)).status, 403);
    }
  }
  const todos = "/api/work/v1/todos", later = "/api/work/v1/later", list = "/api/bff/v1/my-clients";
  const registry = "/api/admin/client-registry";
  const [shared] = (await worker.json(list)).clients;
  const privateClient = (await manager.json(list)).clients.find(c => c.id !== shared.id);
  assert.equal((await manager.json("/api/work/v1/people")).people.length, 2);
  await manager.json(todos + "/d2/assign", { revision: 1, person_id: worker.session.user.id }, 403);
  await manager.json(todos, { title: "Lijar", client_id: privateClient.id, assignee_id: worker.session.user.id }, 403);
  const own = (await worker.json(todos)).items;
  assert.deepEqual(own.map(item => item.id), ["d3"]);
  assert.deepEqual((await manager.json(todos)).items.map(item => item.id), ["d1", "d2", "d4"]);
  await worker.json(todos + "?client=" + privateClient.id, undefined, 404);
  await worker.json(todos + "/d2/done", { done: true, revision: 1 }, 404);
  await worker.json(todos, { title: "Ni verla", client_id: privateClient.id }, 404);
  await manager.json(todos, { title: "   " }, 422);
  await manager.json(todos, { title: "Mesa", due: "2026-02-31" }, 422);
  await manager.json(todos + "/d1/later", { until: "2025-01-01" }, 422);
  await manager.json(todos + "/d1/later", { until: "2099-12-01" });
  assert.equal((await manager.json(later)).items.length, 1);
  assert.equal((await worker.json(later)).items.length, 0);
  const { item } = await manager.json(todos, { title: "Pulir la mesa", client_id: shared.id, due: null,
    assignee_id: manager.session.user.id }, 201);
  const path = todos + "/" + item.id;
  assert.ok((await worker.json(todos + "?client=" + shared.id)).items.some(row => row.id === item.id));
  const assign = () => manager.request(path + "/assign", { revision: 1, person_id: worker.session.user.id }).then(r => r.status);
  assert.deepEqual((await Promise.all([assign(), assign()])).sort(), [200, 409]);
  assert.ok((await worker.json(todos)).items.some(row => row.id === item.id));
  await worker.json(path + "/done", { revision: 2, done: true });
  assert.ok(!(await worker.json(todos)).items.some(row => row.id === item.id));
  await worker.json(path + "/done", { revision: 3, done: false });
  const first = (await manager.json(registry)).clients.find(c => c.id === shared.id);
  await manager.json(registry + "/" + shared.id, { version: first.version, name: "Río Claro" }, 200, "PATCH");
  assert.equal((await worker.json(todos)).items[0].client.name, "Río Claro");
  await manager.json(registry + "/" + shared.id, { version: first.version, name: "Río Verde" }, 409, "PATCH");
  const created = await manager.json(registry, { name: "Café de Alba" }, 201);
  assert.ok((await manager.json(list)).clients.some(c => c.id === created.id));
  assert.equal((await worker.json(list)).clients.length, 1);
  await manager.json(registry + "/" + shared.id, { version: first.version + 1, state: "archived" }, 200, "PATCH");
  assert.equal((await worker.json(todos)).items.length, 0);
  await worker.json(path + "/done", { revision: 4, done: true }, 404);
  await manager.json("/demo/restart", {});
  assert.equal((await worker.json(list)).clients[0].name, shared.name);
  assert.deepEqual((await worker.json(todos)).items.map(row => row.id), ["d3"]);
  assert.equal((await manager.json(later)).items.length, 0);
  await manager.json("/api/sections/plan", undefined, 404);
  await manager.json("/api/reception/v1/summary", undefined, 404);
  await manager.json("/api/agentes/v2/notices", undefined, 404);
});
