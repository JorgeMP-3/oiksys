import assert from "node:assert/strict";
import { test } from "node:test";
import { account } from "../test-support/work-pages.mjs";
import { startExample } from "../deploy/example/server.mjs";
import { workDemo } from "../deploy/work-demo.mjs";

const clients = "/api/bff/v1/my-clients", tasks = "/api/sections/plan", notices = "/api/sections/notifications";
const studio = "/api/sections/studio", inbox = "/api/reception/v1/summary";

test("what has happened stays where it was as time passes, and what is to be done is always as far from today", () => {
  let time = new Date("2026-07-07T21:59:00Z");
  const demo = workDemo({ company: "agency", clients: [{ id: "c1" }, { id: "c2" }, { id: "c3" }], now: () => time });
  const read = path => demo.answer("GET", new URL(path, "http://localhost"))[1];
  const past = () => [read(inbox).items[0].last_message_at, read(studio + "?from=2026-07-01&to=2026-07-08").to_review[0].since, read(notices).items[0].created_at,
    read("/api/agentes/v2/notices").notices[0].created_at];
  const before = past(), due = () => read(tasks).items[0].date, dated = () => read("/api/work/v1/todos").items.find((item) => item.title === "Dated").due;
  assert.equal(demo.answer("POST", new URL("/api/work/v1/todos", "http://localhost"), { title: "Dated", client_id: null, due: "2026-07-07" })[0], 201);
  const first = due();
  // It was opened at midnight: two hours before is told at the end of that afternoon.
  assert.match(before[0], /^2026-07-07T16:\d\d/);
  assert.equal(read(tasks).day, "2026-07-07");
  time = new Date("2026-07-08T01:03:00Z");
  assert.equal(read(tasks).day, "2026-07-08");
  assert.deepEqual(past(), before);
  // Plan counts its campaigns from today too: the same piece has the same day in both.
  assert.ok(due() > first, `${first} → ${due()}`);
  assert.equal(dated(), "2026-07-07", "what somebody has dated is theirs");
  demo.restart();
  assert.deepEqual(past(), before);
});

test("what Plane keeps is of the projects a person is in, and seeing the client is not enough", () => {
  const demo = workDemo({ company: "agency", clients: [{ id: "c1", plane_project_id: "p1" }, { id: "c2", plane_project_id: "p2" }, { id: "c3" }] });
  const read = (path, projects) => demo.answer("GET", new URL(path, "http://localhost"), null, { projects })[1];
  const from = (projects) => {
    const paid = read("/api/sections/paid", projects);
    return [read(studio, projects).to_review, read(notices, projects).items, paid.offer_alerts.items, paid.ready_to_publish.items].map(list => [...new Set(list.map(item => item.client.id))].sort());
  };
  assert.ok(from(undefined).some(clients => clients.length > 1));
  assert.ok(from(new Set(["p1"])).every(clients => clients.every(id => id === "c1")));
  assert.deepEqual(from(new Set()), [[], [], [], []]);
});

test("the agency can have a busy day without changing who can see or act on each client", { timeout: 120000 }, async t => {
  const demo = await startExample({ port: 0 });
  t.after(demo.close);
  const admin = await account(demo.address, "admin"), management = await account(demo.address, "management");
  const studioUser = await account(demo.address, "studio"), paid = await account(demo.address, "paid");
  for (const user of [admin, management, studioUser, await account(demo.address, "accounts")]) {
    const { items, unread } = await user.json(notices);
    assert.ok(items.every(item => item.actor.id !== user.session.user.id));
    assert.equal(unread.total, items.filter(item => !item.read && item.kind !== "mention").length, "the total does not count the mentions (nexo-sections-v1.md)");
    assert.equal(unread.mentions, items.filter(item => !item.read && item.kind === "mention").length);
  }
  await studioUser.json("/api/work/v1/notifications/n1/seen", { seen: true }, 404);
  const message = (await management.json(inbox)).items.find(item => item.id === "rcp_2");
  const notice = (await management.json(notices)).items.find(item => item.id === "n2");
  const piece = (await management.json(studio)).to_review.find(item => item.work_item.name === notice.work_item.name);
  assert.ok(piece.can.includes("approve"));
  assert.equal(message.client.id, notice.client.id);
  assert.equal(piece.client.id, message.client.id);
  assert.match(message.title, /Cambio en el vídeo/);
  assert.match(piece.work_item.name, /Vídeo/);
  for (const text of [message.text, piece.note, notice.text]) assert.match(text, /música .*cierre/);
  assert.equal(piece.work_item.name, "Vídeo de Elena en la óptica");
  assert.match(piece.note, /Falta cambiarla antes de aprobar/);
  assert.ok(piece.since < message.last_message_at && message.last_message_at < notice.created_at);
  if (piece.news) {
    const change = piece.news.find(item => item.kind === "message");
    assert.equal(change.text, message.text);
    assert.equal(change.at, message.last_message_at);
  }

  const volume = async mode => {
    const response = await admin.request("/next/?datos=" + mode);
    assert.equal(response.status, 200);
    await response.text();
  };
  const names = async user => (await user.json(clients)).clients.map(c => c.name);
  const list = async user => (await user.json(tasks)).items;
  const ordinary = await names(admin), restricted = await names(paid);
  assert.equal(ordinary.length, 5);
  await Promise.all([volume("muchos"), volume("muchos")]);
  const all = await names(admin), work = await list(admin);
  assert.equal(new Set(all).size, 40);
  assert.equal(all.length, 40);
  assert.deepEqual(await names(management), all);
  assert.deepEqual(await names(paid), restricted);
  assert.ok(work.every(item => all.includes(item.client.name)));
  assert.equal(new Set(work.map(item => item.id)).size, 56);
  assert.equal((await list(management)).length, 51);
  assert.ok(work.some(item => item.title.length < 20) && work.some(item => item.title.length > 80));
  const extra = work.find(item => !ordinary.includes(item.client.name));
  const path = "/api/work/v1/tasks/" + extra.id + "/done";
  await admin.json(path, { done: true, revision: extra.revision });
  await volume("muchos");
  assert.equal((await list(admin)).length, 55);
  await admin.json("/demo/restart", {});
  assert.equal((await list(admin)).length, 56);
  await volume("vacio");
  assert.deepEqual(await names(admin), []);
  assert.deepEqual(await list(admin), []);
  await volume("ok");
  assert.deepEqual(await names(admin), ordinary);
  assert.equal((await list(admin)).length, 5);
  await admin.json(path, { done: true, revision: extra.revision }, 404);
  await volume("muchos");
  assert.deepEqual(await names(admin), all);
  await volume("ok");
});

test("a link to something already resolved says who decided it, what and when, only to whoever may see it", { timeout: 120000 }, async t => {
  const demo = await startExample({ port: 0 });
  t.after(demo.close);
  const management = await account(demo.address, "management"), admin = await account(demo.address, "admin");
  const [first, second] = (await management.json(studio)).to_review.filter(item => item.approval?.execution_id && item.can?.includes("changes"));
  const ask = (source, id) => "/api/work/v1/outcome?" + new URLSearchParams({ source, id });
  const about = item => ask("pieces", item.approval.execution_id);
  await management.json(about(first), undefined, 404);
  await management.json(`/api/work/v1/pieces/${first.approval.execution_id}/changes`, { text: "Otra foto", approval: first.approval });
  await management.json("/api/sections/studio/format-approvals", { request_id: crypto.randomUUID(), items: [second.approval] });
  const said = await admin.json(about(first)), approved = await admin.json(about(second));
  assert.deepEqual([said.outcome.action, said.outcome.title, said.outcome.by.id], ["changes", first.work_item.name, management.session.user.id]);
  assert.deepEqual([approved.outcome.action, approved.outcome.by.id, Number.isNaN(Date.parse(approved.outcome.at))], ["approve", management.session.user.id, false]);
  // The same permission as the list of the pieces, in both directions.
  for (const [role, list, link] of [["paid", 200, 200], ["agile", 403, 404], ["administration", 403, 404]]) {
    const user = await account(demo.address, role);
    await user.json(studio, undefined, list);
    await user.json(about(second), undefined, link);
  }
  for (const [source, id] of [["pieces", "nobody"], ["constructor", "x"], ["", ""]]) await admin.json(ask(source, id), undefined, 404);
  const mine = (await management.json("/api/work/v1/todos")).items.find(item => item.can.includes("done"));
  if (mine) {
    await management.json(`/api/work/v1/todos/${mine.id}/done`, { revision: mine.revision, done: true });
    assert.equal((await management.json(ask("todos", mine.id))).outcome.action, "done");
  }
});
