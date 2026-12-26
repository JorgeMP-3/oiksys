// A company without Plane nor any of the applications, with the real server behind: what each person of the workshop
// receives, and that nobody is offered what this company does not have.
import { test } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";

process.env.OIKSYS_INSTALLATION_DIR = fileURLToPath(new URL("../deploy/workshop/", import.meta.url));
const { account, checkGuest } = await import("../test-support/work-pages.mjs");
const { noBrowser, sameWork } = await import("../test-support/same-work.mjs");
const { startWorkshop } = await import("../deploy/workshop/server.mjs");

test("workshop home, client scope, the registry and a guest with no menu", { timeout: 120000 }, async t => {
  const demo = await startWorkshop({ port: 0 });
  t.after(demo.close);
  const list = "/api/bff/v1/my-clients", tasks = "/api/work/v1/todos", registry = "/api/admin/client-registry";
  const manager = await account(demo.address, "admin"), worker = await account(demo.address, "carpentry");
  for (const person of [manager, worker]) {
    const { html, data } = await person.page();
    const nav = /<nav class="ok-menu"[^>]*>(.*?)<\/nav>/s.exec(html)[1];
    assert.deepEqual([...nav.matchAll(/<span>([^<]+)<\/span>/g)].map(m => m[1]), ["Inicio", "Clientes", "Lista de cortes"]);
    assert.deepEqual(data.can, person === manager ? ["later", "todos", "done", "outcome", "clients", "tools"] : ["later", "todos", "done", "outcome", "tools"]);
    assert.deepEqual([data.sources, data.blocks.map(block => block.id), data.notes, data.plane], [["todos"], ["todos"], [], null], "nothing else is asked for, nor said about it");
    assert.equal(data.guides, undefined, "its search offers no sheet nor guide: they are not there");
    assert.equal(data.person.id, person.session.user.id);
    assert.equal(person.session.views, undefined);
    assert.doesNotMatch(html, /\bPlane\b|connect_plane|\/next\/bandeja\//);
    await person.checkLinks({ html, data });
  }
  for (const role of ["client", "pendiente"]) {
    const person = await account(demo.address, role);
    await checkGuest(person);
    for (const path of [list, tasks, "/api/work/v1/people", "/api/work/v1/later", "/api/work/v1/done"]) assert.equal((await person.request(path)).status, 403, path);
  }
  const [shared] = (await worker.json(list)).clients;
  const clients = (await manager.json(list)).clients, other = clients.find(c => c.id !== shared.id), titles = async (person, of = "") => (await person.json(tasks + of)).items.map(item => item.title).sort();
  assert.equal(clients.length, 3);
  // Each one sees what waits for them, and beside a client, what everybody has to do for it.
  assert.deepEqual([await titles(manager), await titles(worker)], [["Entregar la barra", "Llamar al proveedor de herrajes", "Medir las balconeras"], ["Pedir el listón de roble"]]);
  assert.deepEqual(await titles(manager, "?client=" + shared.id), ["Pedir el listón de roble"]);
  await worker.json(tasks + "?client=" + other.id, undefined, 404);
  const given = (client_id, status) => manager.json(tasks, { title: "Lijar", client_id, assignee_id: worker.session.user.id }, status);
  assert.equal((await given(other.id, 403)).error.code, "recipient_unavailable", "nobody is given what they cannot see");
  await given(shared.id, 201);
  const first = (await manager.json(registry)).clients.find(c => c.id === shared.id);
  await manager.json(registry + "/" + shared.id, { version: first.version, name: "Río Claro" }, 200, "PATCH");
  assert.deepEqual((await worker.json(list)).clients.map(c => c.name), ["Río Claro"]);
  await manager.json(registry + "/" + shared.id, { version: first.version, name: "Río Verde" }, 409, "PATCH");
  const created = await manager.json(registry, { name: "Café de Alba" }, 201);
  assert.ok((await manager.json(list)).clients.some(c => c.id === created.id));
  assert.equal((await worker.json(list)).clients.length, 1);
  await worker.json(registry, { name: "No" }, 403);
  await manager.json(registry + "/" + shared.id, { version: first.version + 1, state: "archived" }, 200, "PATCH");
  assert.deepEqual((await worker.json(list)).clients, []);
  assert.deepEqual(await titles(worker), [], "the to-dos of an archived client are not seen any more");
});

test("a company without Incidencias has the answers of Ayuda, and nothing about telling a problem", async (t) => {
  const demo = await startWorkshop({ port: 0 });
  t.after(demo.close);
  const worker = await account(demo.address, "carpentry"), page = await (await worker.request("/next/guias/")).text();
  assert.match(page, /data-ok-help=/);
  assert.doesNotMatch(page, /Contar un problema|\?ver=problemas|data-ok-action/);
});

test("Inicio and the list of clients say the same to each person of the workshop", { skip: noBrowser, timeout: 120_000 }, async (t) => {
  const demo = await startWorkshop({ port: 0 });
  t.after(demo.close);
  await sameWork(t, demo.address, ["admin", "carpentry"]);
});
