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
  const first = await asker(lookup);
  const [old] = first.items;
  assert.equal(first.guides.length, 0);
  for (const response of [first, await asker(pending), await owner.board(), await original.call({ action: "search" })]) {
    assert.ok(!JSON.stringify(response).includes(c.source));
    assert.ok(!JSON.stringify(response).includes(c.current));
  }
  assert.equal(old.answer.holds_today, null);
  assert.equal(old.answer.last_confirmed_at, old.answer.created_at);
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
  assert.ok(!JSON.stringify(await owner.get(id)).includes(c.source));
  const approval = { action: "approve", id, draft_id: draft.draft.id, replaces: old.id };
  await responder(approval, 403);
  await owner.call(approval, 403);
  const approved = (await lead.call(approval)).item;
  assert.equal(approved.answer.author.id, lead.id);
  assert.equal(approved.replaces.answer.text, c.previous);
  assert.equal(approved.replaces.answer.holds_today, false);
  assert.equal(approved.answer.holds_today, true);
  assert.equal(approved.answer.last_confirmed_at, approved.answer.created_at);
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
    assert.deepEqual(items[0].answer.sheet, evidence);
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

export async function checkReturns(demo, show = () => {}) {
  const { agent, login } = connect(demo);
  const video = agent("video"), paid = agent("paid");
  const marta = await login("paid"), lucia = await login("video"), ines = await login("colleague");
  const pending = { action: "pending" };
  const client_id = (await video(pending)).clients[0].id;
  const ask = { action: "ask", kind: "question", subject: "Piezas afectadas",
    text: "¿Qué piezas tenemos que revisar?", client_id, to: "paid" };
  const { item } = await video(ask);
  const { id } = item;
  const answer = { action: "answer", id, text: "Las de la última oferta.", source: "Lista de piezas · 3" };
  const first = { action: "answer", id, feedback: "¿También los anuncios verticales?" };
  const draft1 = (await paid(answer)).item.draft;
  await video(first, 409);
  await marta.call({ action: "approve", id }, 400);
  const review = { action: "approve", id, draft_id: draft1.id };
  await marta.call(review);
  await paid(first, 403);
  await ines.call(first, 403);
  const back = (await video(first)).item;
  assert.equal(back.state, "open");
  assert.equal(back.rounds[0].draft, null);
  assert.equal(back.rounds[0].feedback.author.id, item.requester.id);
  assert.equal(back.rounds[0].answer.text, answer.text);
  assert.equal((await paid(pending)).items.find(r => r.id === id).rounds[0].feedback.text, first.feedback);
  show(back.rounds[0].answer.text, first.feedback);
  const draft2 = (await paid({ ...answer, text: "También los verticales." })).item.draft;
  await marta.call(review, 409);
  const corrected = (await marta.call({ ...review, draft_id: draft2.id })).item;
  assert.equal(corrected.answer.revision, 2);
  const second = { ...first, feedback: "Falta saber si hay que revisar las portadas." };
  const handed = (await lucia.call(second)).item;
  assert.equal(handed.needs_human, true);
  assert.equal(handed.rounds.length, 2);
  assert.equal(handed.rounds[1].feedback.author.id, lucia.id);
  assert.equal((await paid(pending)).items.some(r => r.id === id), false);
  assert.equal((await marta.call(pending)).items.find(r => r.id === id).next_action, "answer");
  const blocked = await paid(answer, 409);
  assert.equal(blocked.error.code, "human_required");
  assert.equal(blocked.request_id, id);
  show(corrected.answer.text, second.feedback, blocked.error.code);
  await video({ action: "close", id }, 409);
  const { quota } = await video(pending);
  assert.deepEqual(await video({ ...ask, previous_id: id }, 409), blocked);
  assert.deepEqual(await lucia.simulate(ask, 409), blocked);
  assert.equal((await lucia.call(ask)).item.requester.agent, false);
  const direct = (await marta.call({ ...answer, text: "Sí, revisad las portadas y los anuncios verticales." })).item;
  assert.equal(direct.answer.revision, 3);
  assert.equal(direct.draft, null);
  assert.equal(direct.rounds[0].draft.text, answer.text);
  for (const command of [first, { action: "close", id }, { ...ask, kind: "problem", subject: "Otro asunto" }])
    assert.deepEqual(await video(command, 409), blocked);
  assert.deepEqual((await video(pending)).quota, quota);
  assert.ok(!(await video(pending)).items.some(r => r.id === id));
  assert.equal((await lucia.call({ action: "close", id })).item.state, "closed");
  assert.equal((await video(ask)).item.state, "open");
  show(direct.answer.author.name, direct.answer.text);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const company = process.argv[2] ?? "agency";
  const demo = await startRequests({ port: 0, company });
  try {
    await checkChange(demo, company, { show: console.log });
    if (company === "agency") await checkReturns(demo, console.log);
  }
  finally { await demo.close(); }
}

// Multiple open requests can refer to the same decision. One has a draft
// when the fee or measurement changes, another is still waiting for one.
export async function checkConcurrentQuestions(demo, company) {
  const { agent, login } = connect(demo);
  const file = company === "workshop" ? "../deploy/workshop/requests.json" : "../deploy/example/requests/agency.json";
  const { areas, change: c } = JSON.parse(await readFile(new URL(file, import.meta.url)));
  const owner = await login(areas[c.from].lead), lead = await login(areas[c.to].lead);
  const other = await login(c.previousRequester), responder = agent(c.to), asker = agent(c.from);
  const client_id = (await owner.board()).clients[0].id;
  const ask = { action: "ask", kind: "question", subject: "Revisión paralela", text: c.followUp, client_id, to: c.to };
  const lookup = { action: "search", q: ask.subject };
  const original = (await other.call(ask)).item;
  const reply = { action: "answer", text: c.current, source: c.source };
  await lead.call({ ...reply, id: original.id, text: c.previous, source: c.previousSource });
  const a = (await owner.call({ ...ask, previous_id: original.id })).item;
  const b = (await asker({ ...ask, previous_id: original.id })).item;
  const d = (await other.call({ ...ask, previous_id: original.id })).item;
  const draft = (await responder({ ...reply, id: b.id })).item.draft;
  await lead.call({ ...reply, id: a.id }, 409);
  await lead.call({ ...reply, id: a.id, replaces: original.id });
  const approve = { action: "approve", id: b.id, draft_id: draft.id };
  await lead.call(approve, 409);
  await lead.call({ ...approve, replaces: original.id }, 409);
  const updated = (await lead.get(b.id)).item;
  assert.equal(updated.reference.id, a.id);
  const unchanged = (await lead.call({ ...approve, confirms: updated.reference.id })).item;
  assert.equal(unchanged.confirms, a.id);
  const current = (await other.call(lookup)).items;
  assert.deepEqual(current.map(r => r.id), [a.id]);
  assert.equal(current[0].answer.confirmed_by.id, lead.id);
  assert.equal(current[0].answer.holds_today, true);
  assert.equal(current[0].answer.last_confirmed_at, unchanged.answer.last_confirmed_at);
  assert.ok(!(await lead.board()).changes.some(r => r.id === a.id));
  const later = (await other.call({ ...ask, previous_id: a.id })).item;
  const value = company === "workshop" ? "110 cm" : "210 €";
  await lead.call({ ...reply, id: later.id, text: value, source: "Revisión 3", replaces: a.id });
  const pending = await asker({ action: "pending" }), board = await owner.board();
  for (const row of [(await owner.get(b.id)).item, (await asker({ action: "search", id: b.id })).item,
    pending.items.find(r => r.id === b.id), board.items.find(r => r.id === b.id)]) {
    assert.equal(row.answer.text, c.current);
    assert.equal(row.answer.holds_today, false);
    assert.equal(row.reference.answer.text, value);
    assert.equal(row.reference.answer.holds_today, true);
    assert.deepEqual(row.current, row.reference);
  }
  for (const list of [pending.changes, board.changes, (await asker(lookup)).items]) {
    const row = list.find(r => r.id === later.id);
    assert.equal(row.answer.holds_today, true);
    assert.equal(row.replaces.answer.holds_today, false);
  }
  const lateDraft = (await responder({ ...reply, id: d.id })).item.draft;
  await lead.call({ action: "approve", id: d.id, draft_id: lateDraft.id, confirms: later.id });
  for (const id of [original.id, d.id, later.id]) await other.call({ action: "close", id });
  for (const id of [a.id, b.id]) await owner.call({ action: "close", id });
  assert.deepEqual((await other.call(lookup)).items.map(r => r.answer.text), [value]);
  assert.equal((await other.get(original.id)).item.current.id, later.id);
}
