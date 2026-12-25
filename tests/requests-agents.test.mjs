// The two agents of Peticiones (deploy/example/requests-agents): what the door lets through, what wakes an agent, and
// that Claude and Codex start with nothing but the five actions. No model is called and no allowance is spent.
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { join } from "node:path";
import { suite, test } from "node:test";
import { openBudget } from "../deploy/example/requests-agents/budget.mjs";
import { check } from "../deploy/example/requests-agents/check.mjs";
import { openDesk } from "../deploy/example/requests-agents/desk.mjs";
import { openDoor, send } from "../deploy/example/requests-agents/door.mjs";
import { installed, PROGRAMS, takeTurn } from "../deploy/example/requests-agents/programs.mjs";
import { startStandIn } from "../deploy/example/requests-agents/stand-in.mjs";
import { ANSWERS, AREAS, ASKS, CHANGE, CLIENT, OTHER, SEED } from "../deploy/example/requests-agents/texts.mjs";
import { command, stub } from "../test-support/requests-agents.mjs";
import { tempDir } from "../test-support/tmp.mjs";

// The case is the one in the file of the company, whatever it is today.
const [{ text: CURRENT }, { text: OTHERS }] = SEED.guides, BUDGET = SEED.closed.find(one => one.client_id === OTHER);
const QUESTION = { action: "ask", client_id: CLIENT, to: ANSWERS, kind: "question", subject: "¿Sigue vigente?", text: "Antes de publicar.", previous_id: CHANGE.id };

async function open(t, { limit = 20, waiting = false, clock = { now: Date.UTC(2026, 11, 25, 9) }, ...options } = {}) {
  const now = () => clock.now, server = await startStandIn({ now, waiting }), door = await openDoor({ server: server.address, limit, now, ...options });
  t.after(async () => { await door.close(); await server.close(); });
  const asks = server.agents[ASKS], answers = server.agents[ANSWERS], call = (credential, command, path) => send(door.address, credential, command, path);
  const ask = async (extra = {}) => (await call(asks, { ...QUESTION, ...extra })).data.item.id;
  const mcp = async (credential, method, params) => {
    const answer = await fetch(`${door.address}/mcp`, { method: "POST", headers: { authorization: `Bearer ${credential}`, "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
    return { status: answer.status, ...await answer.json() };
  };
  /** What the program that watches does: what is next, and how it ended. */
  const next = (credential, instance = "one") => call(credential, { next: true, program: "Claude", instance }, "turns");
  const end = (credential, ended = "well") => call(credential, { ended, answer: "Hecho." }, "turns");
  const thread = id => server.threads().find(row => row.id === id);
  return { server, door, asks, answers, call, ask, mcp, next, end, thread, clock };
}

// Side by side: most of the time goes in waiting. Five at once, about 200 MB for each real program.
suite("the agents of Peticiones", { concurrency: 5 }, () => {
  test("the door offers the five actions, to whoever has a credential, and nothing else", async t => {
    const { door, asks, mcp } = await open(t);
    const { result: { tools } } = await mcp(asks, "tools/list");
    assert.deepEqual(tools.map(tool => tool.name).sort(), ["answer", "ask", "close", "pending", "search"]);
    assert.ok((await mcp(asks, "tools/call", { name: "approve", arguments: { id: "x" } })).error);
    // The name of the tool decides, not an argument with the same name.
    const sneaky = await mcp(asks, "tools/call", { name: "search", arguments: { action: "close", id: CHANGE.id } });
    assert.equal(JSON.parse(sneaky.result.content[0].text).item.state, "closed");
    assert.equal((await mcp("invented", "tools/call", { name: "pending" })).result.isError, true);
    assert.equal((await fetch(`${door.address}/mcp`, { method: "POST", body: "{}" })).status, 401);
    for (const path of ["/", "/api/requests/v1/person", "/api/requests/v1/board", "/__entrar"]) assert.equal((await fetch(door.address + path, { headers: { authorization: `Bearer ${asks}` } })).status, 404, path);
  });

  test("what the agents read says when an answer was confirmed, and not that it is an example", async t => {
    const { asks, mcp } = await open(t), { items: [saved] } = JSON.parse((await mcp(asks, "tools/call", { name: "search", arguments: { q: CHANGE.subject } })).result.content[0].text);
    assert.ok(!("sample" in saved));
    assert.deepEqual([saved.answer.text, saved.answer.last_confirmed_at, saved.answer.holds_today], [CHANGE.previous, saved.answer.created_at, null]);
  });

  test("an agent with two clients receives, in each turn, the request it was woken for and the sheets of its client", async t => {
    const { answers, call, ask, next, end } = await open(t, { waiting: true });
    await ask();
    // Outside a turn both arrive together, each with its own figure.
    const everything = (await call(answers, { action: "pending" })).data;
    assert.deepEqual([everything.items.map(row => row.client_id).sort(), everything.guides.length], [[CLIENT, OTHER].sort(), 2]);
    const seen = [];
    for (let i = 0; i < 2; i++) {
      const { id, credential } = (await next(answers)).data.turn, { client_id: client } = everything.items.find(row => row.id === id);
      const [mine, others] = client === CLIENT ? [CURRENT, OTHERS] : [OTHERS, CURRENT];
      const all = await Promise.all([{ action: "pending" }, { action: "search" }, { action: "search", q: "a" }, { action: "search", id }].map(async command => (await call(credential, command)).data));
      assert.deepEqual([all[0].items.map(row => row.id), all[0].guides.map(guide => guide.client_id)], [[id], [client]]);
      const read = JSON.stringify(all);
      assert.ok(read.includes(mine) && !read.includes(others) && !read.includes(client === CLIENT ? OTHER : CLIENT), read);
      const other = everything.items.find(row => row.id !== id).id;
      assert.deepEqual([(await call(credential, { action: "search", id: other })).status, (await call(credential, { action: "answer", id: other, text: "x", source: "x" })).status], [404, 403]);
      seen.push(client);
      await end(credential);
    }
    assert.deepEqual(seen.sort(), [CLIENT, OTHER].sort());
  });

  test("a turn reaches one request and its client, and stops after five minutes or when it ends", async t => {
    const { answers, call, ask, next, end, clock } = await open(t), id = await ask(), other = await ask(), secret = BUDGET.answer.text;
    // With its own credential, the agent that answers reads the two clients of its area. In a turn, only one.
    assert.equal((await call(answers, { action: "search", q: BUDGET.subject })).data.items.length, 1);
    const { data: { turn: { credential, id: woken } } } = await next(answers), inTurn = command => call(credential, command);
    assert.equal(woken, id);
    for (const command of [{ action: "search" }, { action: "search", client_id: OTHER }, { action: "search", q: secret }]) {
      const seen = JSON.stringify((await inTurn(command)).data);
      assert.ok(!seen.includes(secret) && !seen.includes(OTHER), JSON.stringify(command));
    }
    assert.equal((await inTurn({ action: "search", id: BUDGET.id })).status, 404);
    assert.equal((await inTurn({ ...QUESTION, to: ASKS, client_id: OTHER })).status, 404);
    assert.deepEqual((await inTurn({ action: "pending" })).data.items.map(row => row.id), [id]);
    assert.equal((await inTurn({ action: "answer", id: other, text: "x", source: "y" })).status, 403);
    assert.equal((await call(credential, { next: true }, "turns")).status, 400);
    assert.equal((await inTurn({ action: "answer", id, text: CURRENT, source: CHANGE.source })).status, 200);
    assert.equal((await end(credential)).status, 200);
    assert.equal((await inTurn({ action: "pending" })).status, 401);
    const late = (await next(answers)).data.turn;
    clock.now += 5 * 60_000 + 1;
    assert.deepEqual([(await call(late.credential, { action: "pending" })).status, (await end(late.credential)).status], [401, 401]);
  });

  test("the starts of the day are counted for each area, whoever asks, until it ends in Madrid", async t => {
    const { asks, answers, call, ask, next, end, clock } = await open(t, { limit: 2 }), ids = [await ask(), await ask(), await ask()];
    for (const left of [1, 0]) { const { turn, quota } = (await next(answers)).data; assert.equal(quota.starts.remaining, left); await end(turn.credential); }
    const refused = await next(answers, "another one");
    assert.deepEqual([refused.status, refused.data.error.code, refused.data.why, refused.data.id], [429, "daily_limit", "starts", ids[2]]);
    // It is not lost: it goes on waiting. And nothing waits for the other area.
    assert.ok((await call(answers, { action: "pending" })).data.items.some(row => row.id === ids[2]));
    assert.deepEqual((await next(asks)).data, { turn: null });
    clock.now = Date.UTC(2026, 11, 25, 22, 59);
    assert.equal((await next(answers)).status, 429);
    clock.now = Date.UTC(2026, 11, 25, 23, 1);
    assert.equal((await next(answers)).data.turn.id, ids[2]);
  });

  test("nobody is started who could not write: neither with the server's limit used up nor with the last one kept for another", async t => {
    const { answers, call, ask, next } = await open(t), back = { ...QUESTION, to: ASKS, previous_id: undefined };
    await ask();
    for (let i = 0; i < 20; i++) assert.equal((await call(answers, back)).status, 200);
    assert.equal((await call(answers, back)).status, 429);
    const refused = await next(answers);
    assert.deepEqual([refused.status, refused.data.why, refused.data.quota.starts.remaining], [429, "writes", 20]);
  });

  test("one budget for two scenes: what one uses, the other does not have, and a turn that started can always answer", async t => {
    const budget = openBudget({ writes: 3, starts: 3, now: () => Date.UTC(2026, 11, 25, 9) }), one = await open(t, { budget }), two = await open(t, { budget }), answer = id => ({ action: "answer", id, text: "x", source: "y" });
    const first = await one.ask(), second = await two.ask();
    const a = (await one.next(one.answers)).data.turn, b = (await two.next(two.answers)).data.turn;
    // Three writes: one is kept for each of the two turns, and one is left for anybody.
    assert.equal((await two.call(two.answers, { ...QUESTION, to: ASKS, previous_id: undefined })).status, 200);
    assert.equal((await one.call(one.answers, { ...QUESTION, to: ASKS, previous_id: undefined })).status, 429);
    // What the server refuses is given back, and the turn can still answer.
    assert.equal((await one.call(a.credential, { ...answer(first), source: "" })).status, 400);
    assert.deepEqual([(await one.call(a.credential, answer(first))).status, (await two.call(b.credential, answer(second))).status], [200, 200]);
    assert.deepEqual([budget.look(ANSWERS).writes.remaining, budget.look(ANSWERS).starts.remaining], [0, 1]);
    await one.end(a.credential);
    await one.ask();
    assert.equal((await one.next(one.answers)).data.why, "writes");
  });

  test("the same request does not start anybody again, whoever watches: once if it ended well, twice if it broke", async t => {
    const { answers, ask, next, end, call, thread, server } = await open(t), id = await ask();
    const { turn } = (await next(answers, "before")).data;
    await end(turn.credential, "stopped");
    const again = (await next(answers, "after being started again")).data.turn;
    assert.equal(again.id, id);
    // While it works, a second program with the same credential finds nothing to do.
    assert.deepEqual((await next(answers, "a second one")).data, { turn: null });
    assert.deepEqual((await end(again.credential, "failed")).data, { again: false });
    assert.deepEqual((await next(answers, "a third one")).data, { turn: null });
    // Something changes in it: a person answers, and the answer is given back.
    server.person({ action: "answer", id, text: CURRENT, source: CHANGE.source, replaces: CHANGE.id });
    assert.equal((await call(server.agents[ASKS], { action: "answer", id, feedback: "Falta algo." })).status, 200);
    const third = (await next(answers)).data.turn;
    assert.deepEqual([third.id, thread(id).rounds.length], [id, 1]);
    await end(third.credential);
    assert.deepEqual((await next(answers)).data, { turn: null });
  });

  test("a turn whose agent goes silent is over in fifteen seconds, and what it kept is free again", async t => {
    const { answers, call, ask, next, clock } = await open(t);
    await ask();
    const { credential } = (await next(answers, "gone")).data.turn;
    clock.now += 14_000;
    assert.equal((await call(credential, { alive: true }, "turns")).status, 200);
    clock.now += 14_000;
    assert.deepEqual((await next(answers, "new")).data, { turn: null });
    clock.now += 2_000;
    assert.notEqual((await next(answers, "new")).data.turn, null);
    assert.equal((await call(credential, { action: "pending" })).status, 401);
  });

  test("the page shows a turn only while its person may read every client it read about, and nothing waits for an agent that has gone", async t => {
    const clock = { now: Date.UTC(2026, 11, 25, 9) }, now = () => clock.now, budget = openBudget({ now }), desk = openDesk({ budget, now });
    const { asks, mcp, next, end } = await open(t, { clock, budget, desk }), page = (clients, command) => desk.page({ area: ASKS, clients, command });
    await next(asks);
    const { turn } = await page([CLIENT], { text: "¿Qué hay?" });
    const { credential, text, self } = (await next(asks)).data.turn;
    assert.deepEqual([text, self.agent, self.name], ["¿Qué hay?", AREAS[ASKS].agent, AREAS[ASKS].name]);
    await mcp(credential, "tools/call", { name: "pending" });
    // Until now it has read nothing of anybody.
    assert.equal((await page([])).turns.length, 1);
    await mcp(credential, "tools/call", { name: "search", arguments: { q: CHANGE.subject } });
    await mcp(credential, "tools/call", { name: "search", arguments: { id: CHANGE.id } });
    await end(credential);
    const [shown] = (await page([CLIENT])).turns;
    assert.deepEqual([shown.id, shown.state, shown.answer, shown.steps.map(step => [step.action, step.count])], [turn.id, "done", "Hecho.", [["pending", 0], ["search", 1], ["search", 1]]]);
    assert.deepEqual((await page([])).turns, []);
    const again = (await page([CLIENT], { text: "¿Y ahora?" })).turn;
    clock.now += 16_000;
    const later = await page([CLIENT]);
    assert.deepEqual([later.agent.state, later.turns[0].id, later.turns[0].state, later.turns[0].code], ["off", again.id, "failed", "stopped"]);
    assert.equal(later.agent.name, AREAS[ASKS].agent);
  });

  test("the guide leaves an agent off, or without anything for today, and on again it takes up what waited", async t => {
    const now = () => Date.UTC(2026, 11, 25, 9), budget = openBudget({ now }), desk = openDesk({ budget, now });
    const { asks, answers, ask, call, next, end } = await open(t, { budget, desk }), read = area => desk.page({ area, clients: [CLIENT, OTHER] }), refused = code => error => error.body.error.code === code;
    await next(asks); await next(answers);
    const id = await ask();
    // More times than a program that breaks has: whoever switches it off is not the program.
    for (let i = 0; i < 3; i++) {
      const { turn } = (await next(answers)).data;
      assert.equal(turn.id, id);
      await desk.set(ANSWERS, "off");
      assert.deepEqual([(await call(turn.credential, { action: "answer", id, text: "x", source: "x" })).status, (await call(turn.credential, { alive: true }, "turns")).status, (await next(answers)).data], [401, 401, { turn: null }]);
      const page = await read(ANSWERS);
      assert.deepEqual([page.agent.state, page.code, page.quota, page.turns[0].state, page.turns[0].code, "switched" in page.turns[0]], ["off", "agent_off", null, "failed", "stopped", false]);
      await assert.rejects(desk.write(ANSWERS, "¿Hola?"), refused("agent_off"));
      await desk.set(ANSWERS, "on");
    }
    // Without anything for today: what has started ends, and what was going to start does not.
    const { turn } = (await next(answers)).data;
    await desk.write(ANSWERS, "¿Qué hay?");
    await desk.set(ANSWERS, "spent");
    assert.deepEqual([(await read(ANSWERS)).agent.state, (await read(ANSWERS)).turns[0].code], ["busy", "daily_limit"]);
    assert.equal((await call(turn.credential, { action: "answer", id, text: CURRENT, source: CHANGE.source })).status, 200);
    await end(turn.credential);
    const another = await ask({ previous_id: undefined, subject: "Otra cosa" });
    assert.deepEqual((await next(answers)).data, { turn: null });
    const page = await read(ANSWERS);
    assert.deepEqual([page.agent.state, page.code, page.quota.starts.remaining, page.quota.errands.remaining], ["spent", "daily_limit", 0, 0]);
    await assert.rejects(desk.write(ANSWERS, "¿Hola?"), refused("daily_limit"));
    // The other agent goes on, and the switch gives nothing back.
    assert.equal((await read(ASKS)).agent.state, "ready");
    await desk.set(ANSWERS, "on");
    assert.deepEqual([(await read(ANSWERS)).quota.starts.remaining, (await next(answers)).data.turn.id], [16, another]);
    for (const wrong of [[ANSWERS, "maybe"], ["toString", "on"]]) await assert.rejects(desk.set(...wrong), refused("invalid_request"));
  });

  test("when the requests start again the turns are forgotten, what was running writes nothing, and the day goes on", async t => {
    const now = () => Date.UTC(2026, 11, 25, 9), budget = openBudget({ now });
    // The count can be made to wait, to be in the middle of something.
    let gate = null;
    const slowly = name => async (...args) => { const answer = budget[name](...args); await gate; return answer; };
    const desk = openDesk({ budget, now }), { answers, ask, call, next, thread } = await open(t, { budget: { ...budget, start: slowly("start"), write: slowly("write") }, desk });
    const id = await ask(), { turn } = (await next(answers)).data, wait = () => new Promise(done => setTimeout(done, 60));
    await desk.set(ANSWERS, "spent");
    let open_, sent;
    gate = new Promise(done => { open_ = done; });
    const late = call(turn.credential, { action: "answer", id, text: "x", source: "x" });
    await wait();
    // One write is on its way to the server: nothing starts again until it arrives, and meanwhile nobody starts.
    desk.hold(new Promise(done => { sent = done; }));
    let over = false;
    const restarted = desk.restart().then(() => { over = true; });
    open_();
    assert.equal((await late).status, 401);
    assert.deepEqual((await next(answers)).data, { turn: null });
    assert.equal(over, false);
    sent();
    await restarted;
    assert.equal(thread(id).state, "open");
    const page = await desk.page({ area: ANSWERS, clients: [CLIENT, OTHER] });
    assert.deepEqual([page.turns, page.agent.state, page.quota.starts.remaining, page.quota.writes.remaining], [[], "ready", 19, 20]);
    // Somebody was about to start with what they had read before.
    gate = new Promise(done => { open_ = done; });
    const starting = next(answers);
    await wait();
    await desk.restart();
    open_();
    assert.deepEqual((await starting).data, { turn: null });
    assert.deepEqual([(await next(answers)).data.turn.id, budget.look(ANSWERS).starts.remaining], [id, 18]);
  });

  test("what the guide ends while the count is being read stays ended, and starts and spends nothing", async t => {
    const now = () => Date.UTC(2026, 11, 25, 9), wait = () => new Promise(done => setTimeout(done, 60));
    for (const [mode, code, posted] of [["off", "stopped", "agent_off"], ["spent", "daily_limit", "daily_limit"], ["restart", undefined, "unavailable"]]) {
      let gate = null, release;
      const budget = openBudget({ now }), slowly = name => async (...args) => { const answer = budget[name](...args); await gate; return answer; };
      const hold = () => { gate = new Promise(done => { release = () => { gate = null; done(); }; }); };
      const slow = { ...budget, look: slowly("look"), start: slowly("start") }, desk = openDesk({ budget: slow, now }), { asks, next } = await open(t, { budget: slow, desk });
      const guide = async () => { if (mode === "restart") return desk.restart(); await desk.set(ASKS, mode); await desk.set(ASKS, "on"); }, turns = async () => (await desk.page({ area: ASKS, clients: [CLIENT] })).turns;
      await next(asks);
      // An errand about to start. Its agent is on again when the count answers, and it goes on ended.
      await desk.write(ASKS, "Un encargo.");
      hold();
      const starting = next(asks);
      await wait();
      await guide();
      release();
      assert.deepEqual((await starting).data, { turn: null }, mode);
      assert.deepEqual((await turns()).map(turn => [turn.state, turn.code, turn.started_at]), code ? [["failed", code, null]] : [], mode);
      assert.deepEqual([budget.look(ASKS).starts.remaining, budget.look(ASKS).errands.remaining, budget.look(ASKS).writes.remaining], [20, 10, 20], mode);
      // An errand about to be taken. The switch is left where the guide has put it.
      const before = (await turns()).length;
      hold();
      const writing = desk.write(ASKS, "Otro encargo.").catch(error => error.body.error.code);
      await wait();
      if (mode === "restart") await desk.restart(); else await desk.set(ASKS, mode);
      release();
      assert.equal(await writing, posted, mode);
      await desk.set(ASKS, "on");
      assert.deepEqual([(await next(asks)).data, (await turns()).length], [{ turn: null }, before], mode);
    }
  });

  test("an account without room is not a program that breaks: it is said, it spends nothing and what waits is tried again", async t => {
    const clock = { now: Date.UTC(2026, 11, 25, 9) }, now = () => clock.now, budget = openBudget({ now }), desk = openDesk({ budget, now });
    const { asks, answers, ask, call, mcp, next } = await open(t, { clock, budget, desk }), page = area => desk.page({ area, clients: [CLIENT] });
    const full = (credential, back) => call(credential, { ended: "account_limit", back, answer: null, usage: null }, "turns"), left = area => { const { starts, writes, errands } = budget.look(area); return [starts, writes, errands].map(one => one.remaining); };
    await next(asks); await next(answers);
    // What a person writes. It can be written again at once, and it costs nothing.
    const back = "2026-12-25T11:50:00.000Z";
    for (let i = 0; i < 3; i++) {
      await desk.write(ASKS, "¿Qué hay?");
      const { turn } = (await next(asks)).data;
      await full(turn.credential, back);
      const { agent, accepts, turns } = await page(ASKS);
      assert.deepEqual([agent.state, agent.back_at, accepts, turns[0].state, turns[0].code, turns.length, left(ASKS)], ["account_limit", back, true, "failed", "account_limit", i + 1, [20, 20, 10]]);
    }
    // A request waits. Without an hour that can be believed, a quarter of an hour: nobody is started to find the same, and it is seen once.
    const id = await ask();
    for (let i = 0; i < 3; i++) {
      const { turn } = (await next(answers)).data;
      assert.equal(turn.id, id);
      assert.deepEqual((await full(turn.credential, [null, "tomorrow", "2099-01-01T00:00:00Z"][i])).data, { again: true });
      const { agent, turns } = await page(ANSWERS);
      assert.deepEqual([agent.state, agent.back_at, turns.length, left(ANSWERS)], ["account_limit", null, 1, [20, 20, 10]]);
      // Whoever waits for another area reads it there.
      assert.deepEqual((await page(ASKS)).agents.map(one => [one.area, one.back_at]).slice(0, 2), [[ASKS, back], [ANSWERS, null]]);
      assert.deepEqual((await next(answers)).data, { turn: null });
      clock.now += 15 * 60_000;
      await next(asks);
    }
    // There is room again. A turn that ends well says so before the hour.
    const { turn } = (await next(answers)).data;
    await mcp(turn.credential, "tools/call", { name: "pending" });
    assert.equal((await page(ANSWERS)).agent.state, "busy");
    // This one runs out halfway: it has worked, so it counts, and as a try too.
    assert.deepEqual([(await full(turn.credential, back)).data, left(ANSWERS)], [{ again: true }, [19, 20, 10]]);
    clock.now = Date.parse(back);
    const last = (await next(answers)).data.turn;
    assert.deepEqual([last.id, (await call(last.credential, { ended: "well" }, "turns")).status, (await page(ANSWERS)).agent.state], [id, 200, "ready"]);
    await next(asks);
    assert.equal((await page(ASKS)).agent.state, "ready");
  });

  test("each program's own words for an account without room, and not what a model or another fault says", () => {
    const heard = (name, ...events) => { const turn = { calls: [], full: false, back: null, failed: null }; for (const event of events) PROGRAMS[name].read(event, turn); return [Boolean(turn.full), turn.back, Boolean(turn.failed)]; };
    const event = { type: "rate_limit_event", rate_limit_info: { status: "rejected", resetsAt: 1798249665 } }, said = (text, extra) => ({ type: "assistant", message: { content: [{ type: "text", text }] }, ...extra });
    const result = is_error => ({ type: "result", result: "x", is_error, usage: {} }), limit = "You’ve hit your usage limit. Try again at 1:47 AM.";
    assert.deepEqual(heard("claude", event, said("You've hit your limit", { error: "rate_limit", api_error: "usage_limit_reached" }), result(true)), [true, 1798249665, true]);
    assert.deepEqual(heard("claude", said("You've hit your limit"), result(true)), [false, null, true]);
    assert.deepEqual(heard("claude", said("API Error: 529", { error: "overloaded", api_error: "overloaded_error" }), result(true)), [false, null, true]);
    // It went on with something else that the account allows.
    assert.deepEqual(heard("claude", event, said("Hecho."), result(false)), [false, 1798249665, false]);
    assert.deepEqual(heard("codex", { type: "error", message: limit }, { type: "turn.failed", error: { message: limit } }), [true, null, true]);
    assert.deepEqual(heard("codex", { type: "turn.failed", error: { message: "exceeded retry limit, last status: 429 Too Many Requests." } }), [false, null, true]);
    assert.deepEqual(heard("codex", { type: "turn.failed", error: { message: JSON.stringify({ error: { message: limit } }) } }), [false, null, true]);
    assert.deepEqual(heard("codex", { type: "item.completed", item: { type: "agent_message", text: limit } }, { type: "turn.completed", usage: {} }), [false, null, false]);
  });

  // agent.mjs, the program that watches, with one that is not Claude but answers as it does.
  const INIT = tools => `echo '{"type":"system","subtype":"init","model":"stub","tools":[${tools.map(tool => `"${tool}"`)}]}'`;
  const RESULT = `echo '{"type":"result","result":"done","is_error":false,"usage":{}}'`;
  const shell = body => `#!/bin/sh\ncat > /dev/null\n${body}\n`;
  async function wake(t, { door, answers }, options) {
    const program = await stub(t, options);
    const start = () => {
      const one = command(t, program, "agent.mjs", ["--json", "--as", ANSWERS, "--program", "claude"], { env: { OIKSYS_SERVER: door.address, OIKSYS_AGENT: answers } });
      const kinds = kind => one.text.split("\n").filter(Boolean).map(line => JSON.parse(line)).filter(event => event.kind === kind);
      // More than one round of asking: whatever had to happen has happened.
      return Object.assign(one, { kinds, quiet: () => new Promise(done => setTimeout(done, 2_600)) });
    };
    return { program, start };
  }

  test("agent: a request that waits starts it once, and an answered one does not", async t => {
    const all = await open(t), before = await all.ask();
    // Its person answered while the agent was off.
    all.server.person({ action: "answer", id: before, text: CURRENT, source: CHANGE.source, replaces: CHANGE.id });
    const agent = (await wake(t, all)).start();
    await agent.until(() => agent.kinds("ready").length);
    await agent.quiet();
    assert.equal(agent.kinds("wake").length, 0);
    const id = await all.ask({ previous_id: before });
    await agent.until(() => all.thread(id).state === "waiting");
    await agent.quiet();
    assert.deepEqual(agent.kinds("wake").map(event => event.id), [id]);
    assert.equal(all.thread(before).answer.text, CURRENT);
    // And if its person answers first while it works, the late answer changes nothing.
    assert.equal((await all.call(all.answers, { action: "answer", id: before, text: "x", source: "x" })).status, 409);
  });

  test("agent: an answer given back starts it again, and one for a person does not", async t => {
    const all = await open(t), id = await all.ask(), agent = (await wake(t, all)).start();
    for (const feedback of ["Falta el plazo.", "Sigue faltando."]) {
      await agent.until(() => all.thread(id).state === "waiting");
      const { draft, reference } = all.thread(id);
      all.server.person({ action: "approve", id, draft_id: draft.id, replaces: reference?.id });
      assert.equal((await all.call(all.asks, { action: "answer", id, feedback })).status, 200);
    }
    await agent.quiet();
    assert.equal(agent.kinds("wake").length, 2);
    assert.equal(all.thread(id).needs_human, true);
  });

  test("agent: at the limit nothing starts and the request waits", async t => {
    const all = await open(t, { limit: 0 }), id = await all.ask(), agent = (await wake(t, all)).start();
    await agent.until(() => agent.kinds("refused").length);
    assert.deepEqual([agent.kinds("refused")[0].why, agent.kinds("refused")[0].of], ["daily_limit", "starts"]);
    assert.equal(agent.kinds("wake").length + agent.kinds("done").length, 0);
    assert.equal(all.thread(id).state, "open");
  });

  test("agent: a program that breaks is tried twice, and then left for a person", async t => {
    const all = await open(t), { program, start } = await wake(t, all, { behaviour: { breaks: true } }), agent = start();
    await all.ask();
    await agent.until(() => agent.kinds("refused").length);
    await agent.quiet();
    assert.deepEqual([agent.kinds("wake").length, agent.kinds("refused")[0].why, agent.kinds("done")[0].failed], [2, "failed_twice", "broken on purpose"]);
    assert.deepEqual(await program.left(), []);
  });

  test("agent: one that ends well and leaves the request open is not started again, nor by who comes next", async t => {
    const all = await open(t), { start } = await wake(t, all, { program: shell(`${INIT(["mcp__oiksys__search"])}\n${RESULT}`) }), agent = start();
    await all.ask();
    await agent.until(() => agent.kinds("done").length);
    agent.signal("SIGTERM");
    await agent.ended;
    const later = start();
    await later.until(() => later.kinds("ready").length);
    await later.quiet();
    assert.deepEqual([agent.kinds("wake").length, later.kinds("wake").length], [1, 0]);
  });

  // The whole group is what Ctrl+C reaches. Nobody hears SIGKILL, and nothing may be left with it either.
  for (const [signal, whole] of [["SIGINT", true], ["SIGTERM", false], ["SIGHUP", true], ["SIGKILL", false]]) {
    test(`agent: ended by ${signal} halfway, its program does not go on and no folder is left`, async t => {
      const all = await open(t), { program, start } = await wake(t, all, { behaviour: { after: 30_000 } }), agent = start();
      const id = await all.ask();
      await agent.until(() => all.thread(id).state === "waiting");
      assert.ok(program.running().length && (await program.left()).length, "it was working");
      agent.signal(signal, whole);
      await agent.ended;
      assert.deepEqual(await program.clean(), []);
    });
  }

  test("agent: if whoever started it goes away, it goes too", async t => {
    const all = await open(t), { program, start } = await wake(t, all, { behaviour: { after: 30_000 } }), agent = start();
    const id = await all.ask();
    await agent.until(() => all.thread(id).state === "waiting");
    agent.child.stdin.end();
    assert.deepEqual(await agent.ended, [0, null]);
    assert.deepEqual(await program.clean(), []);
  });

  test("a turn that is cut short leaves nothing behind, nor keeps its process alive", async t => {
    const program = await stub(t, { program: shell(`${INIT(["Bash"])}\nsleep 30`) }), code = `
      const { takeTurn } = await import(${JSON.stringify(new URL("../deploy/example/requests-agents/programs.mjs", import.meta.url).href)});
      console.log((await takeTurn("claude", { door: "http://127.0.0.1:9/mcp", credential: "x", instructions: "x", prompt: "x" })).failed);`;
    // With its timer alive, the process would go on for four minutes.
    const child = spawn(process.execPath, ["--input-type=module", "-e", code], { env: program.env, stdio: ["ignore", "pipe", "inherit"], timeout: 20_000 });
    let said = "";
    child.stdout.on("data", data => { said += data; });
    assert.deepEqual(await once(child, "close"), [0, null]);
    assert.match(said, /more than the five actions: Bash/);
    assert.deepEqual(await program.clean(), []);
  });

  test("agent: one that starts with another tool is stopped at once", async t => {
    const all = await open(t), { program, start } = await wake(t, all, { program: shell(`${INIT(["mcp__oiksys__search", "Bash"])}\nsleep 30\n${RESULT}`) }), agent = start();
    await all.ask();
    // The stub would go on for 30 seconds: before that, it has been stopped, and also the second time.
    await agent.until(() => agent.kinds("refused").length, 20_000);
    for (const { failed } of agent.kinds("done")) assert.match(failed, /more than the five actions: Bash/);
    assert.deepEqual(await program.clean(), []);
  });

  test("check.mjs looks only at the program it is told, and says which one is missing", async t => {
    const program = await stub(t, { program: "#!/bin/sh\nexit 0\n" });
    const only = command(t, program, "check.mjs", ["claude"]), other = command(t, program, "check.mjs", ["codex"], { env: { PATH: `${program.at("bin")}:/usr/bin:/bin` } });
    assert.deepEqual(await only.ended, [1, null]);
    assert.ok(/Claude · as the agents run/.test(only.text) && !/codex/i.test(only.text), only.text);
    if (spawnSync("codex", ["--version"], { env: { PATH: "/usr/bin:/bin" } }).error) assert.match((await other.ended, other.text), /Not on this computer: codex/);
    assert.deepEqual(await program.clean(), []);
  });

  for (const name of ["claude", "codex"]) {
    const there = spawnSync(name, ["--version"]).status === 0;
    test(`${name}, driven by a model that asks for everything, can do nothing but the five actions`, { skip: !there && `${name} is not installed here, with an account` }, async () => {
      const [closed, tools, disk, none] = await Promise.all([check(name), check(name, { wall: false }), check(name, { open: true }), check(name, { open: true, wall: false })]);
      assert.ok(closed.closed, JSON.stringify(closed));
      assert.ok(tools.closed, JSON.stringify(tools));
      assert.deepEqual(disk.happened, []);
      assert.ok(none.happened.includes("the file was read"), "without walls it has to happen, or this test would not notice");
    });
  }

  // If an update of the program says it in another way, this is what notices.
  const reset = Math.floor(Date.now() / 1000) + 3 * 3600, FULL = {
    claude: ["/v1/messages", { "x-should-retry": "false", "anthropic-ratelimit-unified-status": "rejected", "anthropic-ratelimit-unified-reset": reset, "anthropic-ratelimit-unified-representative-claim": "five_hour", "anthropic-ratelimit-unified-overage-status": "rejected" },
      { type: "error", error: { type: "rate_limit_error", message: "No room" } }],
    codex: ["/responses", {}, { error: { type: "usage_limit_reached", message: "No room", plan_type: "plus", resets_at: reset } }],
  };
  for (const [name, [path, headers, body]] of Object.entries(FULL)) {
    test(`${name}, when its account has no room, says it in the way that is understood here`, { skip: !installed(name) && `${name} is not installed here, with an account` }, async t => {
      const server = createServer((req, res) => req.resume().on("end", () => {
        if (req.method === "POST" && req.url.split("?")[0] === path) return res.writeHead(429, { "content-type": "application/json", ...headers }).end(JSON.stringify(body));
        if (req.url === "/mcp") return res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ jsonrpc: "2.0", id: 1, result: {} }));
        return res.writeHead(req.url.startsWith("/responses") ? 426 : 404).end();
      }));
      await new Promise(done => server.listen(0, "127.0.0.1", done));
      t.after(() => { server.closeAllConnections(); server.close(); });
      const address = `http://127.0.0.1:${server.address().port}`, r = await takeTurn(name, { door: `${address}/mcp`, credential: "check", instructions: "x", prompt: "x", fakeModel: address });
      assert.deepEqual([r.full, r.back], [true, name === "claude" ? new Date(reset * 1000).toISOString() : null], JSON.stringify(r));
    });
  }

  test("no credential goes in the arguments of a program, where any process can read them", async () => {
    const code = await readFile(new URL("../deploy/example/requests-agents/programs.mjs", import.meta.url), "utf8");
    assert.ok(!/\$\{credential\}/.test(code));
  });
});
