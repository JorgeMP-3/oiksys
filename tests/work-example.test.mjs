import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { startExample } from "../deploy/example/server.mjs";
import { tempDir } from "../test-support/tmp.mjs";
import { CLIENT_ID } from "../src/clientes.mjs";
import { homePage } from "../src/render-layout.mjs";
import { SITE } from "../src/installation.mjs";

const registry = "/api/admin/client-registry", list = "/api/bff/v1/my-clients", work = "/api/work/v1";
const studio = "/api/sections/studio", tasks = "/api/sections/plan";
const order = {
  admin: ["Inicio", "Clientes", "Piezas", "Resultados", "Plan", "Webs"],
  management: ["Inicio", "Clientes", "Resultados", "Piezas", "Plan", "Webs"],
  studio: ["Inicio", "Piezas", "Plan", "Clientes", "Webs", "Tableros"],
  paid: ["Inicio", "Resultados", "Anuncios", "Piezas", "Clientes", "Tableros"],
  accounts: ["Inicio", "Clientes", "Plan", "Piezas", "Resultados", "CRM"],
  agile: ["Inicio", "Clientes", "Resultados", "CRM", "Webs"],
  administration: ["Inicio", "Clientes", "CRM", "Webs"],
  sin: ["Inicio", "Resultados", "Anuncios", "Piezas", "Resumen", "Webs"],
};

async function account(address, role) {
  const cookies = new Map();
  let csrf;
  async function request(path, body, method = body === undefined ? "GET" : "POST") {
    const response = await fetch(address + path, { method, redirect: "manual", headers: {
      cookie: [...cookies.values()].join("; "), ...(csrf && { "x-csrf-token": csrf }), "content-type": "application/json",
    }, body: JSON.stringify(body) });
    for (const set of response.headers.getSetCookie()) cookies.set(set.split("=")[0], set.split(";")[0]);
    return response;
  }
  async function json(path, body, status = 200, method) {
    const response = await request(path, body, method);
    assert.equal(response.status, status, path);
    return response.json();
  }
  const login = await request("/next/?rol=" + role);
  assert.equal(login.status, 302);
  assert.equal(login.headers.get("location"), "/next/");
  const session = await json("/auth/session");
  csrf = session.csrf_token;
  return { request, json, session, page: async () => {
    const response = await request("/next/");
    assert.equal(response.headers.get("cache-control"), "private, no-store");
    const html = await response.text();
    return { html, data: JSON.parse(/id="ok-data">([^<]+)</.exec(html)[1]) };
  } };
}

test("agency sessions, registry, work, restricted previews and browser-specific failures", { timeout: 120000 }, async t => {
  const dist = await tempDir(t, "agency-");
  await mkdir(join(dist, "next"));
  await writeFile(join(dist, "next/index.html"), homePage({ site: SITE, lockup: "" }));
  const demo = await startExample({ port: 0, dist });
  t.after(demo.close);
  const accounts = {}, users = new Set();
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
    users.add(data.person.id);
  }
  assert.equal(users.size, Object.keys(order).length);
  const { admin, paid, sin, agile } = accounts;
  assert.equal((await sin.json(list)).clients.length, 1);
  assert.equal((await paid.json(list)).clients.length, 2);
  assert.equal((await admin.json(list)).clients.length, 5);
  const { json, request } = admin;
  const before = (await json(registry)).clients[0];
  assert.match(before.id, CLIENT_ID);
  const revised = await json(registry + "/" + before.id, { version: before.version, name: "Río Sur" }, 200, "PATCH");
  await json(registry + "/" + before.id, { version: before.version, name: "Norte" }, 409, "PATCH");
  assert.equal((await paid.json(list)).clients.find(c => c.id === before.id).name, revised.name);
  const created = await json(registry, { name: "Nuevo Motor" }, 201);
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
  assert.equal((await request(first.preview.src)).status, 404);
  const second = (await json(studio)).to_review[0];
  await json(work + "/pieces/" + second.approval.execution_id + "/changes", { approval: second.approval, text: "Revisar el título" });
  assert.equal((await json(studio)).to_review.length, 1);
  await json(work + "/tasks/t1/later", { until: "2099-12-01" });
  assert.equal((await json(work + "/later")).items.length, 1);
  assert.deepEqual((await paid.json(work + "/later")).items, []);
  await json(work + "/tasks/t1/later", { until: null });
  await json(work + "/tasks/t1/done", { done: true }, 422);
  const done = () => request(work + "/tasks/t1/done", { revision: 1, done: true }).then(r => r.status);
  assert.deepEqual((await Promise.all([done(), done()])).sort(), [200, 409]);
  await json(work + "/tasks/t1/done", { done: false, revision: 2 });
  await json(work + "/tasks/t1/assign", { person_id: paid.session.user.id, revision: 3 });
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
  for (const code of [403, 409, 503]) {
    await request("/next/?guardar=" + code);
    await json(work + "/tasks/t2/done", { done: true, revision: 1 }, code);
    await paid.json(work + "/tasks/t1/later", { until: null });
  }
  await request("/next/?guardar=perdido");
  await assert.rejects(request(work + "/tasks/t2/done", { done: true, revision: 1 }), /fetch failed/);
  await request("/next/?guardar=ok");
  await json("/demo/restart", {});
  assert.equal((await json(studio)).to_review.length, 3);
  assert.equal((await json(list)).clients.length, 5);
  assert.equal((await json(studio)).to_review[0].client.name, before.name);
  const old = (await paid.json(studio)).to_review[0];
  await json("/api/admin/access", { version: 0, changes: [{ role: "paid", section: "studio", level: "none" }] }, 200, "PUT");
  assert.equal((await paid.request(old.preview.src)).status, 404);
  await paid.json(studio + "/format-approvals", approve(), 403);
  assert.ok(!(await paid.page()).data.sources.includes("pieces"));
});
