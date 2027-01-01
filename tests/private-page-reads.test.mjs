import assert from "node:assert/strict";
import { test } from "node:test";
import { agencyWithAgents, LINES } from "../test-support/agency-agents.mjs";
import { companyWithApplications } from "../test-support/company-with-applications.mjs";
import { createRelay } from "../public/herramientas/rele.js";

const next = "appointments.next@1", tasks = "plane-tasks.mine@1", contacts = "get_client_context";

test("the private relay charges even cancelled reads before asking the portal, then recovers", async t => {
  let now = 5, network = 0;
  t.mock.method(performance, "now", () => now);
  const capabilities = [next, contacts, tasks, "bff.my-clients", "bff.my-name", "bff.my-team"];
  const path = "/api/bff/v1/private-pages/example";
  const config = { id: "example", nombre: "test", version: "1", acceso: path,
    capacidades: Object.fromEntries(capabilities.map(id => [id, { ruta: path + "/1/vera/" + id, query: [] }])) };
  const fetchImpl = async () => { network++; return Response.json({ id: "example", nombre: "test", version: "1" }); };
  const relay = createRelay(config, { origin: "https://portal.example", fetchImpl });
  const ask = (capability, id = "one") => relay.attend({ v: 1, id, capacidad: capability });
  for (const id of capabilities) assert.ok((await ask(id)).ok);
  for (const id of capabilities) assert.ok((await ask(id)).ok);
  assert.equal(network, 24);
  for (const id of capabilities) assert.equal((await ask(id)).status, 429);
  assert.equal(network, 24);
  now += 60_000;
  const reading = ask(next);
  await relay.attend({ v: 1, id: "one", cancelar: true });
  await reading;
  assert.ok((await ask(next)).ok);
  const before = network;
  assert.equal((await ask(next)).status, 429);
  assert.equal(network, before);
  assert.ok((await ask(tasks)).ok);
  relay.close();
});

// A small, predictable consumer instead of a compilation. The portal, isolated
// frame, installed apps and service that the agent calls are the real ones.
function sheet() {
  addEventListener("message", async event => {
    if (event.source !== parent || event.data?.tipo !== "oiksys-caja.v1/puerto") return;
    const port = event.ports[0], root = document.querySelector("#root");
    for (const [id, capability] of Object.entries({
      names: "bff.my-clients", people: "get_client_context", visits: "appointments.next@1", tasks: "plane-tasks.mine@1",
    })) {
      const result = await new Promise(resolve => {
        port.onmessage = event => resolve(event.data);
        port.postMessage({ v: 1, id, capacidad: capability });
      });
      root.dataset[id] = JSON.stringify(result.datos ?? { error: result.code });
    }
    root.dataset.ready = "yes";
  });
}

test("a meeting sheet has only the displayed writer's current reads and sends no receipt to the agent", {
  skip: !process.env.PROFILE_BROWSER_MODULE && "PROFILE_BROWSER_MODULE is missing", timeout: 150_000,
}, async t => {
  const clean = [], together = { after: fn => clean.push(fn) };
  t.after(async () => { for (const fn of clean.reverse()) await fn(); });
  const start = await companyWithApplications(together);
  const { PrivatePages } = await import("../src/private-pages.mjs");
  const { default: { privatePages: words } } = await import("../src/es.mjs");
  await checkBatch();
  const f = await agencyWithAgents(together, start, { pageDrafts: true, draftClients: true });
  const writer = await f.connect("marta", [words.purpose, LINES.next], { draft_clients: true });
  await f.connect("marta", [words.purpose, LINES.tasks], { draft_clients: true });
  const ask = async (action, input = {}) => f.ok(await f.wire.ask(writer, "app-reads/v1/pages", { action, input }));
  const original = PrivatePages.prototype.ask;
  t.mock.method(PrivatePages.prototype, "ask", function (given) {
    this.build = async files => files["App.tsx"] === "bad" ? { state: "invalid", diagnostic: "Line 1" }
      : { state: "ready", script: "(" + sheet.toString() + ")()", style: "p{color:inherit}" };
    return original.call(this, given);
  });
  const { id, revision, url } = await ask("write", { title: "Hoja del lunes", purpose: "Preparar la reunión",
    files: { "App.tsx": sheet.toString(), "es.ts": "export default {}" } });
  const path = f.address + new URL(url).pathname, api = "/api/bff/v1/private-pages/" + id + "/" + revision;
  const snapshots = async () => [await ask("read", { id }), (await ask("list")).drafts];
  const { chromium } = await import(process.env.PROFILE_BROWSER_MODULE);
  const browser = await chromium.launch();
  clean.push(() => browser.close());
  const page = await browser.newPage();
  page.setDefaultTimeout(13_000);
  const root = page.frameLocator("iframe[data-caja]").locator("#root[data-ready]");
  const read = async key => JSON.parse(await root.getAttribute("data-" + key));
  const bar = page.locator("[data-private-draft]");
  const seen = [];
  f.wire.gateway = (url, options) => { seen.push(new URL(url).pathname); return fetch(url, options); };
  await page.goto(f.address + "/__entrar?quien=dueno");
  for (const [alias, size] of [["leo", 3], ["vera", 9]]) {
    await page.goto(path + "?como=" + alias);
    const { clients } = await read("names"), people = await read("people"), visits = await read("visits");
    assert.equal(clients.length, size);
    assert.ok(people.items.some(one => one.phone === null));
    assert.ok(clients.some(client => !visits.items.some(one => one.client_id === client.id)));
    assert.ok((await read("tasks")).items.length);
    assert.equal((await f.api.marta(api + "/" + alias + "/" + next + "?client=other")).status, 400);
  }
  assert.deepEqual(seen, []);
  assert.equal((await f.api.marta(api + "/mine/" + next)).status, 404);
  const before = await snapshots();
  await bar.locator("[data-with-clients]").click();
  await bar.locator("button[aria-pressed=true]").waitFor();
  assert.ok((await bar.innerText()).includes(words.missing[tasks]));
  assert.equal((await read("tasks")).message, words.missing[tasks]);
  assert.deepEqual(seen, ["/api/citas/v1/proxima"]);
  const people = (await read("people")).items, bakery = f.clients["Obrador Lumbre"];
  const card = f.ok(await f.wire.ask(writer, "context/v1/read", { client_id: bakery })).card;
  assert.ok(card.contacts.length);
  assert.deepEqual(people.filter(one => one.client_id === bakery), card.contacts.map(({ name, phone }) => ({ client_id: bakery, name, phone })));
  const visits = (await read("visits")).items;
  assert.ok(visits.length);
  for (const { client_id, ...when } of visits) assert.deepEqual(when, f.visits.next(client_id));
  await f.consent(writer, LINES.tasks);
  await page.goto(path);
  const work = (await read("tasks")).items;
  assert.deepEqual(seen.slice(1), ["/api/citas/v1/proxima", "/api/tareas/v1/inicio"]);
  assert.ok(work.length);
  const records = async () => f.db.query("SELECT id FROM oiksys_app_reads WHERE operation IN ($1,$2)", [next, tasks]);
  assert.deepEqual(await records(), []);
  const agent = f.ok(await f.wire.ask(writer, "app-reads/v1/read", { operation: tasks }));
  assert.deepEqual(work, agent.items.map(({ client, title, state, due }) => ({ client_id: client.id, title, state, due })));
  assert.deepEqual(await snapshots(), before);
  // A grant removed and immediately renewed while the app answers cannot release an old sheet.
  let cut = false;
  f.wire.gateway = async (url, options) => {
    const response = await fetch(url, options);
    if (!cut && url.endsWith("/proxima")) {
      cut = true;
      await f.consent(writer, LINES.next, "DELETE");
      await f.consent(writer, LINES.next);
    }
    return response;
  };
  await page.goto(path);
  await page.waitForURL(path + "?como=vera");
  assert.equal((await read("names")).clients.length, 9);
  assert.deepEqual(await snapshots(), before);
  await f.turn("agent_program.appointments", false);
  await page.goto(path);
  assert.equal((await read("visits")).message, words.missing[next]);
  assert.deepEqual((await read("tasks")).items, work);
  assert.equal((await ask("write", { id, base: revision, files: { "App.tsx": "bad" } })).state, "invalid");
  assert.equal((await f.api.marta(api + "/vera/" + contacts)).status, 200);
  await f.db.run("UPDATE oiksys_private_pages SET reads_revision=NULL WHERE id=$1", [id]);
  assert.equal((await f.api.marta(api + "/vera/" + contacts)).status, 404);
});

// Two hundred clients take only one request per program.
async function checkBatch() {
  const calls = [], clients = Array.from({ length: 200 }, (_, i) => ({ id: "cl_" + i, project: null }));
  const visible = new Set(clients.map(one => one.id));
  const scope = { visible, calls: new Map([next, tasks].map(id => [id, {
    call: { op: { id, url: id, por_cliente: true, output: { maxItems: 1, statuses: ["complete"], fields: { date: { type: "date" }, time: { type: "time" } } } } }, scope: clients,
  }])) };
  const reads = { ask: async ({ op }, selected, url, body, read) => {
    calls.push([op.id, selected.length, url, body]);
    return read(Response.json({ operation: op.id, status: "complete", items: op.id === next ? selected.map(({ id }) =>
      ({ client: { id }, date: "2027-01-04", time: "09:15" })) : [] }));
  } };
  const { pageAnswer } = await import("../src/private-reads.mjs");
  assert.equal((await pageAnswer(reads, scope, next)).items.length, 200);
  assert.deepEqual((await pageAnswer(reads, scope, tasks)).items, []);
  assert.deepEqual(calls, [[next, 200, next, null], [tasks, 200, tasks, null]]);
}
