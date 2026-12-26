// When Resultados shows what is wrong: before the figures, together with them, and without moving them when it comes late.
import assert from "node:assert/strict";
import test from "node:test";
import { createResults } from "../public/_frame/v1/results-state.js";
import { TOGETHER } from "../public/_frame/v1/work-actions.js";

const settle = () => new Promise((done) => setImmediate(done));
async function setup(alerts) {
  let query = "";
  const results = createResults({ today: () => "2026-12-25", may: { report: false, ads: true }, link: (href) => href, memory: { get: () => null, set() {} },
    address: { search: () => query, push: (next) => { query = next; }, replace: (next) => { query = next; } },
    session: async () => ({ user: { projects: ["Uno", "Dos"].map((name, i) => ({ id: `00000000-0000-4000-8000-00000000000${i}`, name })) } }),
    read: (url) => (url.startsWith("/api/sections/paid") && !url.includes("from=") ? alerts() : url.startsWith("/api/sections/paid") ? Promise.resolve(nothing) : Promise.reject(new Error("no registry"))) });
  results.start();
  await settle();
  return results;
}
const nothing = { schema_version: "nexo-paid.v1", stats: { items: [] }, alerts: { items: [] }, offer_alerts: { items: [] } };

test("what is wrong comes with the figures when it is quick, and keeps no place when there is nothing", async () => {
  const { wrong } = (await setup(async () => nothing)).state();
  assert.deepEqual([wrong.kind, wrong.rows, Boolean(wrong.late)], ["ready", [], false]);
});

test("when it is slow the figures do not wait for it: its place stays until another client is opened", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let answer;
  const results = await setup(() => new Promise((done) => { answer = done; }));
  assert.deepEqual([results.state().wrong.kind, Boolean(results.state().wrong.late)], ["loading", false]);
  t.mock.timers.tick(TOGETHER);
  assert.deepEqual(results.state().wrong, { kind: "loading", late: true });
  answer(nothing);
  await settle();
  assert.deepEqual([results.state().wrong.kind, results.state().wrong.late], ["ready", true]);
  results.go({ client: results.state().clients[1].id });
  assert.equal(results.state().wrong.late, false);
});

test("trying again keeps the figures on screen", async () => {
  let fails = true;
  const results = await setup(async () => { if (fails) throw Object.assign(new Error(), { status: 503 }); return nothing; });
  assert.equal(results.state().wrong.kind, "down");
  fails = false;
  results.retry();
  assert.deepEqual(results.state().wrong, { kind: "loading", late: true });
  await settle();
  assert.equal(results.state().wrong.kind, "ready");
});

// The page of whoever has some of its parts, with a server that answers each address as the test says.
const project = (i) => ({ id: `00000000-0000-4000-8000-00000000000${i}`, name: `Client ${i}` }), stat = (i) => ({ project: project(i), currency: "EUR", source: "meta", spend: "10", leads: 2, cpl: "5" });
const refusal = (status, code, more) => Object.assign(new Error(code), { status, code, ...more });
async function visit({ may = { report: true, ads: true }, projects = [1, 2], registry = null, who = {}, query = "", last = null, paid = () => nothing, results = () => ({ report: null }) } = {}) {
  let at = query;
  const asked = [], page = createResults({ today: () => "2026-12-25", may, link: (href) => href, memory: { get: () => last, set() {} },
    address: { search: () => at, push: (next) => { at = next; }, replace: (next) => { at = next; } },
    session: async () => ({ plane_connected: true, user: { plane_role: 20, projects: projects.map(project) }, ...who }),
    read: async (url) => {
      const { pathname, searchParams } = new URL(url, "http://local.invalid");
      if (pathname === "/api/bff/v1/my-clients") { if (!registry) throw refusal(503, "down"); return { schema_version: "oiksys.bff-my-clients.v1", clients: registry }; }
      asked.push([pathname.split("/").at(-1), searchParams]);
      return pathname.endsWith("/paid") ? paid(searchParams) : results(searchParams);
    } });
  page.start();
  for (let i = 0; i < 6; i++) await settle();
  return { page, asked, address: () => at, wait: async () => { for (let i = 0; i < 6; i++) await settle(); } };
}
const dates = (q) => q.has("from"), before = (q) => q.get("to") < "2026-11-25" && dates(q);

test("an account without its link to Plane is told how to connect it, in any of the reads", async () => {
  const link = () => { throw refusal(409, "plane_link_required", { connect: "/auth/plane/connect" }); };
  for (const own of [{ paid: link }, { results: link }, { may: { report: true, ads: false }, results: link }]) {
    const { page } = await visit(own);
    assert.deepEqual([page.state().kind, page.state().connect], ["connect", "/auth/plane/connect"]);
  }
  assert.equal((await visit({ results: () => { throw refusal(409, "plane_link_required"); } })).page.state().kind, "ask");
});

test("without the list of clients, what the ads say is still seen, and the address waits for it", async () => {
  const ads = { report: false, ads: true }, paid = () => ({ ...nothing, stats: { items: [stat(3)] }, alerts: { items: [{ project: project(3), ad: { name: "One" }, verdict: "mal" }] } });
  const { page, address } = await visit({ may: ads, projects: [], who: { user: { plane_role: null, projects: [] } }, query: "?cliente=00000000-0000-4000-8000-000000000003", paid });
  assert.deepEqual([page.state().kind, page.state().lacks, page.state().wrong.rows.length], ["ready", "down", 1]);
  assert.deepEqual(page.others().map(({ name }) => name), ["Client 3"]);
  assert.match(address(), /000003$/);
  assert.equal((await visit({ may: ads, projects: [] })).page.state().lacks, "none");
  const { page: closed } = await visit({ may: { report: true, ads: false }, projects: [] });
  assert.equal(closed.state().kind, "none");
});

test("whoever has clients and is in the project of none is not told that they have none", async () => {
  const registry = [{ id: "cl_00000000000000000000000001", name: "Client 1", plane_project_id: null }];
  assert.equal((await visit({ may: { report: false, ads: true }, projects: [], registry })).page.state().lacks, "apart");
  assert.equal((await visit({ may: { report: true, ads: false }, projects: [], registry })).page.state().kind, "apart");
  assert.equal((await visit({ projects: [], registry: [] })).page.state().lacks, "none");
});

test("the period before that does not answer is not «nothing before»", async () => {
  const { page } = await visit({ paid: (q) => { if (before(q)) throw refusal(503, "down"); return dates(q) ? { ...nothing, stats: { items: [stat(1)] } } : nothing; } });
  const { kind, lost, groups: [first] } = page.ads(page.client());
  assert.deepEqual([kind, lost, first.leads], ["ready", true, { current: 2, previous: null }]);
  const { page: whole } = await visit({ paid: (q) => (dates(q) && !before(q) ? { ...nothing, stats: { items: [stat(1)] } } : nothing) });
  assert.equal(whole.ads(whole.client()).lost, false);
});

test("many alerts do not hide the figures, and a page that fails keeps the ones before it", async () => {
  const alert = { project: project(1), ad: { name: "One" }, verdict: "mal" };
  const { page, asked } = await visit({ paid: (q) => {
    if (q.has("cursor_alerts")) throw refusal(503, "down");
    return { ...nothing, stats: { items: [] }, alerts: { items: [alert] }, next_cursor: { alerts: "next" } };
  } });
  assert.deepEqual([page.state().wrong.kind, page.state().wrong.rows.length, page.state().wrong.more], ["ready", 1, true]);
  assert.equal(page.ads(page.client()).kind, "empty", "there are more alerts, not more figures");
  assert.equal(asked.filter(([, q]) => q.has("cursor_alerts") && dates(q)).length, 0);
  const { page: later } = await visit({ paid: (q) => (q.has("cursor_alerts") ? { ...nothing, alerts: { state: "unavailable" } } : { ...nothing, alerts: { items: [alert] }, next_cursor: { alerts: "next" } }) });
  assert.deepEqual([later.state().wrong.rows.length, later.state().wrong.lost, later.state().wrong.more], [1, [], true]);
});

test("trying again asks again for the page that failed, and what had been read stays meanwhile", async () => {
  let fails = "refused";
  const paid = (q) => {
    if (!dates(q)) return nothing;
    if (!q.has("cursor_stats")) return { ...nothing, stats: { items: [stat(1)] }, next_cursor: { stats: "next" } };
    if (fails === "refused") throw refusal(503, "down");
    return fails ? {} : { ...nothing, stats: { items: [stat(2)] } };
  };
  for (const how of ["refused", "empty"]) {
    fails = how;
    const { page, asked, wait } = await visit({ paid, query: "?cliente=todos" }), [one, two] = page.state().clients;
    assert.deepEqual([page.ads(one).kind, page.ads(two).kind, page.cut()], ["ready", "down", true], how);
    page.retry();
    assert.deepEqual([page.ads(two).kind, page.cut()], ["loading", false]);
    await wait();
    assert.deepEqual([page.ads(one).kind, page.ads(two).kind, page.cut()], ["ready", "down", true], "it failed again");
    const before = asked.length;
    fails = "";
    page.retry();
    page.retry();
    await wait();
    assert.deepEqual([page.ads(one).kind, page.ads(two).kind, page.ads(two).lost, page.cut(), page.more()], ["ready", "ready", false, false, false]);
    page.retry();
    await wait();
    assert.equal(asked.length - before, 4, "two pages of each period, once, and nothing when nothing is missing");
  }
});

test("a page of alerts that comes without its shape keeps the ones before it, and trying again brings the rest", async () => {
  const alert = (i) => ({ project: project(i), ad: { name: `Ad ${i}` }, verdict: "mal" });
  let second = () => ({});
  const { page, wait } = await visit({ paid: (q) => (dates(q) ? nothing : q.has("cursor_alerts") ? second() : { ...nothing, alerts: { items: [alert(1)] }, next_cursor: { alerts: "next" } }) });
  const seen = () => { const { kind, rows, cut } = page.state().wrong; return [kind, rows?.length, cut]; };
  assert.deepEqual(seen(), ["ready", 1, true]);
  second = () => { throw refusal(503, "down"); };
  page.retry();
  assert.deepEqual(seen(), ["ready", 1, true]);
  await wait();
  assert.deepEqual(seen(), ["ready", 1, true]);
  second = () => ({ ...nothing, alerts: { items: [alert(2)] } });
  page.retry();
  await wait();
  assert.deepEqual(seen(), ["ready", 2, false]);
});

test("whoever stops reading the ads does not keep the ones that had come cut", async () => {
  let refused = false;
  const { page, wait } = await visit({ paid: (q) => {
    if (refused) throw refusal(403, "forbidden");
    if (q.has("cursor_stats")) throw refusal(503, "down");
    return dates(q) ? { ...nothing, stats: { items: [stat(1), stat(3)] }, next_cursor: { stats: "next" } } : { ...nothing, offer_alerts: { state: "unavailable" } };
  } });
  assert.deepEqual([page.ads(page.client()).kind, page.others().length], ["ready", 1]);
  refused = true;
  page.retry();
  await wait();
  assert.deepEqual([page.ads(page.client()).kind, page.others()], ["absent", []]);
});

test("a currency whose period before did not come is said, and the one that did keeps its comparison", async () => {
  let down = true;
  const dollars = { ...stat(1), currency: "USD", source: "google", spend: "120", leads: 4 };
  const { page, wait } = await visit({ paid: (q) => {
    if (!dates(q)) return nothing;
    if (!before(q)) return { ...nothing, stats: { items: [stat(1), dollars] } };
    if (!q.has("cursor_stats")) return { ...nothing, stats: { items: [{ ...stat(1), leads: 1 }, stat(2)] }, next_cursor: { stats: "next" } };
    if (down) throw refusal(503, "down");
    return { ...nothing, stats: { items: [{ ...dollars, spend: "90", leads: 3 }] } };
  } });
  const seen = () => { const { kind, lost, groups } = page.ads(page.client()); return [kind, lost, Object.fromEntries(groups.map((group) => [group.currency, [group.leads.previous, group.lost]]))]; };
  assert.deepEqual([seen(), page.cut()], [["ready", true, { USD: [null, true], EUR: [1, false] }], false]);
  down = false;
  page.retry();
  assert.deepEqual(seen(), ["ready", false, { USD: [null, true], EUR: [1, false] }], "what there is stays while it is asked again");
  await wait();
  assert.deepEqual(seen(), ["ready", false, { USD: [3, false], EUR: [1, false] }]);
});

test("more figures than fit is not a failure to try again", async () => {
  const { page } = await visit({ paid: (q) => (dates(q) ? { ...nothing, stats: { items: [stat(3)] }, next_cursor: { stats: "next" } } : nothing) });
  assert.deepEqual([page.ads(page.client()).kind, page.more(), page.cut()], ["more", true, false]);
});

test("with one client, the projects that are not in the list are still known, and «Todos» is not needed", async () => {
  const { page } = await visit({ may: { report: false, ads: true }, projects: [1], query: "?cliente=todos", paid: (q) => (dates(q) ? { ...nothing, stats: { items: [stat(1), stat(2)] } } : nothing) });
  assert.equal(page.client()?.name, "Client 1");
  assert.deepEqual(page.others().map((one) => [one.name, page.ads(one).kind]), [["Client 2", "ready"]]);
});

test("whoever has one of the two parts is not left waiting for the other", async () => {
  const { page } = await visit({ may: { report: true, ads: false } });
  assert.deepEqual([page.ads(page.client()).kind, page.report().kind], ["absent", "ready"]);
});

test("a link to «Todos los clientes» opens for whoever cannot see it the client they would see without it", async () => {
  for (const own of [{ may: { report: true, ads: false } }, { projects: [1] }]) {
    const { page, address } = await visit({ ...own, query: "?cliente=todos" });
    assert.deepEqual([page.state().kind, page.client()?.name], ["ready", "Client 1"]);
    assert.doesNotMatch(address(), /todos/);
  }
  assert.equal((await visit({ query: "?cliente=todos" })).page.state().place.client, "todos");
});

test("losing the ads with the page open leaves the report, or says that the page is not theirs", async () => {
  const paid = () => { throw refusal(403, "forbidden"); };
  const { page } = await visit({ paid, last: { client: "todos", key: "last_30_days" } });
  assert.deepEqual([page.state().kind, page.client()?.name, page.ads(page.client()).kind], ["ready", "Client 1", "absent"]);
  assert.equal((await visit({ paid, may: { report: false, ads: true } })).page.state().kind, "denied");
});
