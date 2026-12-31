import assert from "node:assert/strict";
import { test } from "node:test";
import { agencyWithAgents } from "../test-support/agency-agents.mjs";
import { companyWithApplications } from "../test-support/company-with-applications.mjs";

const source = { title: "Etiquetas", purpose: "Imprimir etiquetas", files: { "App.tsx": "export function App(){return null}", "es.ts": "export default {}" } };

test("only the connected author can build and see a read-only private draft", async t => {
  const clean = [], together = { after: fn => clean.push(fn) };
  t.after(async () => { for (const fn of clean.reverse()) await fn(); });
  const start = await companyWithApplications(together);
  const { PrivatePages, pruneDrafts } = await import("../src/private-pages.mjs");
  const { default: T } = await import("../src/es.mjs");
  const f = await agencyWithAgents(together, start, { pageDrafts: true });
  const line = T.privatePages.purpose;
  const agent = await f.connect("nora", []), admin = await f.connect("marta", [line]);
  const ask = (agent, action, input = {}) => f.wire.ask(agent, "app-reads/v1/pages", { action, input });
  const write = async input => f.ok(await ask(agent, "write", input));
  const read = async id => f.ok(await ask(agent, "read", { id }));
  const builds = [], original = PrivatePages.prototype.ask;
  let build = async files => { builds.push(files); return { state: "ready", script: "const label=1", style: ".sheet{color: red}" }; };
  t.mock.method(PrivatePages.prototype, "ask", function (given) {
    this.build = build;
    return original.call(this, given);
  });

  assert.equal((await ask(agent, "list")).status, 404);
  assert.equal((await f.lines("nora", agent)).reads.find(row => row.purpose === line).app, T.privatePages.program);
  await f.consent(agent, line);
  const catalogue = f.ok(await ask(agent, "list"));
  assert.ok(catalogue.available.some(one => one.kind === "applications"));
  assert.deepEqual(catalogue.drafts, []);
  for (const invalid of [{ files: { "../x": "" } }, { files: { "es.ts": "a".repeat(32769) } }, { packages: [] }, { command: "" }])
    assert.equal((await ask(agent, "write", { ...source, ...invalid })).status, 400);
  assert.equal(builds.length, 0);
  const first = await write(source), { id, revision } = first;
  assert.equal(first.state, "ready");
  assert.equal(first.displayed, revision);
  assert.deepEqual(first.browser, { status: "unopened" });
  assert.equal(builds.length, 1);
  assert.deepEqual((await read(id)).files, source.files);
  assert.equal((await ask(admin, "read", { id })).status, 400);
  assert.deepEqual(f.ok(await ask(admin, "list")).drafts, []);
  const path = "/api/bff/v1/private-pages/" + id;
  assert.equal((await f.api.marta(path)).status, 404);
  assert.equal(f.ok(await f.api.nora(path)).version, revision);
  const clients = async alias => f.ok(await f.api.nora(path + "/" + revision + "/" + alias + "/bff.my-clients")).clients;
  const firstClients = await clients("vera"), secondClients = await clients("leo");
  assert.equal(firstClients.length, 2);
  assert.equal(secondClients.length, 1);
  assert.ok(!firstClients.some(one => one.id === secondClients[0].id));
  for (const last of ["me/bff.my-clients", "vera/bff.my-tools", "vera/bff.my-apps"])
    assert.equal((await f.api.nora(path + "/" + revision + "/" + last)).status, 404);
  const inspection = path + "/" + revision + "/inspection";
  const report = { device: "computer", low: 2, examples: [0], overflow: true, errors: 1, empty: false };
  assert.equal((await f.api.marta(inspection, "POST", report)).status, 404);
  for (const bad of [{ low: -1 }, { device: "a name" }, { errors: 900 }, { examples: ["entered value"] },
    { low: 9, examples: [1, 2, 3, 4, 5, 6] }, { other: "entered value" }])
    assert.equal((await f.api.nora(inspection, "POST", { ...report, ...bad })).status, 400);
  assert.deepEqual((await read(id)).browser, { status: "unopened" });
  assert.equal((await f.api.nora(inspection, "POST", report)).status, 200);
  const { browser } = await read(id);
  assert.equal(browser.status, "checked");
  assert.ok(firstClients.some(client => client.name === browser.examples[0]));
  assert.equal(browser.low_contrast, 2);
  assert.equal(browser.horizontal_overflow, true);
  assert.equal(browser.errors, 1);
  const edit = { id, base: revision, edits: [{ file: "App.tsx", find: "null", replace: "<main/>" }] };
  const second = await write(edit);
  assert.notEqual(second.displayed, revision);
  assert.equal((await f.api.nora(inspection, "POST", report)).status, 404);
  assert.deepEqual((await read(id)).browser, { status: "unopened" });
  assert.equal(second.url, first.url);
  assert.equal(builds[1]["App.tsx"], "export function App(){return <main/>}");
  assert.equal((await ask(agent, "write", edit)).status, 400);
  assert.equal((await f.api.nora(path + "/" + revision + "/vera/bff.my-clients")).status, 404);

  build = async () => ({ state: "invalid", diagnostic: "Line 3" });
  const failed = await write({ id, base: second.revision, files: { "App.tsx": "bad" } });
  assert.equal(failed.state, "invalid");
  assert.equal(failed.displayed, second.displayed);
  assert.equal(f.ok(await f.api.nora(path)).version, second.displayed);
  const { promise, resolve } = Promise.withResolvers(), started = Promise.withResolvers();
  build = () => { started.resolve(); return promise; };
  const waiting = ask(agent, "write", { id, base: failed.revision, files: source.files });
  await started.promise;
  assert.equal((await ask(agent, "write", source)).status, 400, "one job for this author");
  assert.equal(f.ok(await ask(agent, "list")).drafts[0].state, "building");
  await f.consent(agent, line, "DELETE");
  resolve({ state: "ready", script: "stale", style: "empty" });
  assert.equal((await waiting).status, 404);
  assert.equal(f.ok(await f.api.nora(path)).version, second.displayed);
  await f.consent(agent, line);
  const cut = await read(id);
  assert.equal(cut.state, "busy");
  assert.deepEqual(cut.files, source.files);
  assert.equal(cut.displayed, second.displayed);
  build = async files => { assert.deepEqual(files, source.files); return { state: "ready", script: "fixed", style: "p{}" }; };
  const recovered = await write({ id, base: cut.revision });
  assert.equal(recovered.state, "ready");
  assert.equal(recovered.url, first.url);
  // A stopped portal can leave a reserved copy with no running job.
  await f.db.run("UPDATE oiksys_private_pages SET state='building' WHERE id=$1", [id]);
  assert.equal((await read(id)).state, "busy");
  assert.equal(f.ok(await ask(agent, "list")).drafts[0].state, "busy");
  await f.db.run("INSERT INTO oiksys_private_builds (person_id, at) SELECT $1, $2 FROM generate_series(1,10)", [agent.person_id, Date.now()]);
  assert.equal((await ask(agent, "write", { id, base: recovered.revision })).status, 400, "hourly budget");
  assert.equal((await read(id)).revision, recovered.revision);
  await pruneDrafts(f.db, Date.now() + 8 * 86400000);
  assert.deepEqual(f.ok(await ask(agent, "list")).drafts, []);
  build = async () => ({ state: "busy" });
  for (let i = 0; i < 6; i++) assert.equal((await write(source)).state, "busy");
  assert.equal((await ask(agent, "write", source)).status, 400);
  await f.db.run("UPDATE oiksys_users SET status='disabled' WHERE id=$1", [agent.person_id]);
  assert.deepEqual(await f.db.query("SELECT id FROM oiksys_private_pages"), []);
  assert.equal((await ask(agent, "list")).status, 404);
});
