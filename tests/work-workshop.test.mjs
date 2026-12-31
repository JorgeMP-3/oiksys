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
  const list = "/api/bff/v1/my-clients", registry = "/api/admin/client-registry";
  const manager = await account(demo.address, "admin"), worker = await account(demo.address, "carpentry");
  for (const person of [manager, worker]) {
    const { html, data } = await person.page();
    const nav = /<nav class="ok-topnav"[^>]*>(.*?)<\/nav>/s.exec(html)[1];
    assert.deepEqual([...nav.matchAll(/<a [^>]*>(?:<svg.*?<\/svg><span>)?([^<]+)</gs)].map(m => m[1]), ["Inicio", "Clientes", "Aplicaciones", ...(person === manager ? ["Administración"] : [])]);
    assert.deepEqual(data.can, person === manager ? ["problems", "clients", "tools", "own_permissions"] : ["problems", "tools"]);
    assert.deepEqual([data.sources, data.blocks.map((block) => block.id), data.notes, data.plane], [["requests", "proposed", "context", "unconfirmed", "problems"], ["context"], [], null], "only what is OikSys's own is asked for, and nothing is said of the rest");
    assert.equal(data.guides, undefined, "its search offers no sheet nor guide: they are not there");
    assert.equal(data.person.id, person.session.user.id);
    assert.equal(person.session.views, true);
    assert.doesNotMatch(html, /\bPlane\b|connect_plane|\/next\/bandeja\//);
    await person.checkLinks({ html, data });
  }
  for (const role of ["client", "pendiente"]) {
    const person = await account(demo.address, role);
    await checkGuest(person);
    assert.equal((await person.request(list)).status, 403);
  }
  const [shared] = (await worker.json(list)).clients;
  assert.equal((await manager.json(list)).clients.length, 3);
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
});

test("a company without Incidencias has the answers of Ayuda, and the portal keeps the problems it tells", async (t) => {
  const demo = await startWorkshop({ port: 0 });
  t.after(demo.close);
  const worker = await account(demo.address, "carpentry"), page = await (await worker.request("/next/guias/")).text();
  assert.match(page, /data-ok-help=/);
  assert.match(page, /data-ok-action="tell"[^]*Contar un problema/);
  assert.match(page, /\?ver=problemas/);
  assert.deepEqual((await worker.json("/api/problems/v1")).items, []);
});

test("Inicio and the list of clients say the same to each person of the workshop", { skip: noBrowser, timeout: 120_000 }, async (t) => {
  const demo = await startWorkshop({ port: 0 });
  t.after(demo.close);
  await sameWork(t, demo.address, ["admin", "carpentry"]);
});
