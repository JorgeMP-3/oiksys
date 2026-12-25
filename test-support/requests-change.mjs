// Drive the demo through its HTTP contract. No server internals or model calls.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { startRequests } from "../deploy/example/requests/start.mjs";

const root = "/api/requests/v1/";
export function connect(demo) {
  async function send(path, headers, data, status = 200, method = "POST") {
    const response = await fetch(demo.address + path, { redirect: "error", headers: { "content-type": "application/json", ...headers },
      ...(data === undefined ? {} : { method, body: JSON.stringify(data) }) });
    assert.equal(response.status, status, path);
    if (path.startsWith(root)) assert.match(response.headers.get("cache-control"), /no-store/);
    return response.json();
  }
  async function login(key) {
    const login = await fetch(demo.address + "/__entrar?quien=" + key, { redirect: "manual" });
    assert.equal(login.status, 302);
    const cookie = login.headers.getSetCookie()[0].split(";")[0];
    const session = await send("/auth/session", { cookie });
    const headers = { cookie, origin: demo.address, "x-csrf-token": session.csrf_token };
    return { headers, id: session.user.id,
      board: (status) => send(root + "board", headers, undefined, status),
      get: (id, status) => send(root + "threads/" + id, headers, undefined, status),
      call: (data, status) => send(root + "person", headers, data, status),
      simulate: (data, status) => send(root + "simulate", headers, data, status) };
  }
  const bearer = key => ({ authorization: "Bearer " + demo.agents[key] });
  const agent = key => (data, status) => send(root + "agent", bearer(key), data, status);
  return { send, login, bearer, agent };
}

export async function checkChange(demo, company, { show = () => {}, followUp = false } = {}) {
  const file = company === "workshop" ? "../deploy/workshop/requests.json" : "../deploy/example/requests/agency.json";
  const { areas, change: c } = JSON.parse(await readFile(new URL(file, import.meta.url)));
  const { login, agent } = connect(demo);
  const asker = agent(c.from), responder = agent(c.to);
  const owner = await login(areas[c.from].lead), lead = await login(areas[c.to].lead);
  const original = await login(c.previousRequester);
  const lookup = { action: "search", q: c.subject }, pending = { action: "pending" };
  const [old] = (await asker(lookup)).items;
  assert.equal(old.id, c.id);
  assert.equal(old.requester.person_id, original.id);
  assert.equal(old.answer.text, c.previous);
  show(old.requester.name, old.subject, old.answer.text, old.answer.source);
  const question = { action: "ask", kind: "question", subject: c.subject, text: c.followUp, previous_id: old.id,
    to: c.to, client_id: old.client_id };
  const { item } = await asker(question);
  const { id } = item;
  show(item.requester.name, item.text);
  const waiting = await responder(pending);
  assert.ok(waiting.items.some(r => r.id === id && r.previous_id === old.id));
  const evidence = waiting.guides.find(g => g.client_id === old.client_id && g.source === c.source);
  const reply = { action: "answer", id, text: evidence.text, source: evidence.source };
  await responder({ ...reply, replaces: old.id }, 403);
  const draft = (await responder(reply)).item;
  show(draft.draft.author.name, draft.draft.text, draft.draft.source);
  assert.equal((await asker(lookup)).items[0].id, old.id);
  assert.equal((await original.call(pending)).changes.length, 0);
  const approval = { action: "approve", id, replaces: old.id };
  await responder(approval, 403);
  await owner.call(approval, 403);
  const approved = (await lead.call(approval)).item;
  assert.equal(approved.answer.author.id, lead.id);
  assert.equal(approved.replaces.answer.text, c.previous);
  show(approved.answer.author.name, approved.answer.created_at, approved.answer.text);
  const notice = (await original.call(pending)).changes.find(r => r.id === id);
  assert.equal(notice.answer.text, c.current);
  show(old.requester.name, "←", notice.answer.text);
  const ack = { action: "acknowledge", id };
  await asker(ack, 403);
  await original.call(ack);
  assert.equal((await original.board()).changes.length, 0);
  assert.ok((await owner.board()).changes.some(r => r.id === id));
  await owner.call(ack);
  assert.equal((await owner.board()).changes.length, 0);
  assert.equal((await owner.get(c.id)).item.current.id, id);
  assert.equal((await asker(lookup)).items[0].id, id);
  await asker({ action: "close", id });
  for (const find of [asker, original.call]) {
    const { items } = await find(lookup);
    assert.deepEqual(items.map(row => row.id), [id]);
    assert.equal(items[0].answer.text, c.current);
    assert.equal(items[0].answer.source, c.source);
    assert.equal(items[0].answer.author.name, approved.answer.author.name);
    assert.equal(items[0].answer.created_at, approved.answer.created_at);
    assert.equal(items[0].replaces.id, old.id);
  }
  await asker(question, 409);
  if (!followUp) return;

  // The receiving person can also finish a request while their adapter is offline.
  const second = (await owner.call({ ...question, previous_id: id })).item;
  assert.ok((await lead.call(pending)).items.some(r => r.id === second.id && r.next_action === "answer"));
  const direct = (await lead.call({ ...reply, id: second.id, replaces: id })).item;
  assert.equal(direct.state, "answered");
  assert.equal(direct.draft, null);
  assert.equal(direct.answer.author.id, lead.id);
  assert.equal((await original.call(pending)).changes[0].id, second.id);
  await original.call(ack, 409);
  await owner.call({ action: "close", id: second.id });
  show(direct.answer.author.name, direct.state, direct.answer.text);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const company = process.argv[2] ?? "agency";
  const demo = await startRequests({ port: 0, company });
  try { await checkChange(demo, company, { show: console.log }); }
  finally { await demo.close(); }
}
