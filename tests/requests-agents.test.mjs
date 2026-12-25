// The two agents of Peticiones (deploy/example/requests-agents): what the door lets through, what wakes an agent, and
// that Claude and Codex start with nothing but the five actions. No model is called and no allowance is spent.
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { suite, test } from "node:test";
import { fileURLToPath } from "node:url";
import { check } from "../deploy/example/requests-agents/check.mjs";
import { openDoor, send } from "../deploy/example/requests-agents/door.mjs";
import { startStandIn } from "../deploy/example/requests-agents/stand-in.mjs";
import { CHANGE, CLIENT, SEED } from "../deploy/example/requests-agents/texts.mjs";
import { tempDir } from "../test-support/tmp.mjs";

const NORTH = SEED.clients.find(client => client.id !== CLIENT).id;
const QUESTION = { action: "ask", client_id: CLIENT, to: "paid", kind: "question", subject: "¿Sigue vigente?", text: "Antes de publicar.", previous_id: CHANGE.id };

async function open(t, { limit = 20, clock = { now: Date.UTC(2026, 11, 25, 9) } } = {}) {
  const server = await startStandIn({ now: () => clock.now }), door = await openDoor({ server: server.address, limit, now: () => clock.now });
  t.after(async () => { await door.close(); await server.close(); });
  const { video, paid } = server.agents, call = (credential, command, path) => send(door.address, credential, command, path);
  const ask = async (extra = {}) => (await call(video, { ...QUESTION, ...extra })).data.item.id;
  const mcp = async (credential, method, params) => {
    const answer = await fetch(`${door.address}/mcp`, { method: "POST", headers: { authorization: `Bearer ${credential}`, "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
    return { status: answer.status, ...await answer.json() };
  };
  return { server, door, video, paid, call, ask, mcp, clock };
}

// Side by side: most of the time goes in waiting. Five at once, about 200 MB for each real program.
suite("the agents of Peticiones", { concurrency: 5 }, () => {
  test("the door offers the five actions, to whoever has a credential, and nothing else", async t => {
    const { door, video, mcp } = await open(t);
    const { result: { tools } } = await mcp(video, "tools/list");
    assert.deepEqual(tools.map(tool => tool.name).sort(), ["answer", "ask", "close", "pending", "search"]);
    assert.ok((await mcp(video, "tools/call", { name: "approve", arguments: { id: "x" } })).error);
    // The name of the tool decides, not an argument with the same name.
    const sneaky = await mcp(video, "tools/call", { name: "search", arguments: { action: "close", id: CHANGE.id } });
    assert.equal(JSON.parse(sneaky.result.content[0].text).item.state, "closed");
    assert.equal((await mcp("invented", "tools/call", { name: "pending" })).result.isError, true);
    assert.equal((await fetch(`${door.address}/mcp`, { method: "POST", body: "{}" })).status, 401);
    for (const path of ["/", "/api/requests/v1/person", "/api/requests/v1/board", "/__entrar"]) assert.equal((await fetch(door.address + path, { headers: { authorization: `Bearer ${video}` } })).status, 404, path);
  });

  test("what the agents read says when an answer was confirmed, and not that it is an example", async t => {
    const { video, mcp } = await open(t), { items: [saved] } = JSON.parse((await mcp(video, "tools/call", { name: "search", arguments: { q: "Brisa" } })).result.content[0].text);
    assert.ok(!("sample" in saved));
    assert.deepEqual([saved.answer.text, saved.answer.last_confirmed_at, saved.answer.holds_today], [CHANGE.previous, saved.answer.created_at, null]);
  });

  // The same journey through the stand-in and through the server with the permissions of OikSys. What the tests and
  // the measurement find with the first is worth something only while both answer the same.
  async function journey({ address, agents, person }) {
    const seen = [], reply = answer => answer && { text: answer.text, source: answer.source, holds_today: answer.holds_today, revision: answer.revision, sheet: answer.sheet?.text, dated: answer.last_confirmed_at === answer.created_at };
    const row = one => one && { state: one.state, previous: one.previous_id ?? null, replaces: one.replaces?.id, needs_human: one.needs_human, agent_rounds: one.agent_rounds, draft: one.draft?.text ?? null, answer: reply(one.answer), rounds: one.rounds.map(round => [round.feedback.text, round.draft?.text ?? null, round.answer.text]) };
    const act = async (area, action, rest = {}) => {
      const { status, data } = await send(address, agents[area], { action, ...rest });
      const items = data.items?.filter(one => !one.sample || one.id === CHANGE.id).map(row);
      // The other examples of the server bring their sheets too: only those that come with this request count.
      seen.push({ area, action, ...rest, id: undefined, status, code: data.error?.code, item: row(data.item), items, guides: items?.length ? data.guides.map(guide => guide.text) : [] });
      return data.item?.id;
    };
    const { action: _, ...question } = QUESTION, brisa = { q: "Brisa Line" };
    await act("video", "search", brisa);
    await act("video", "ask", { ...question, client_id: NORTH, previous_id: undefined });
    const id = await act("video", "ask", question), first = { id, text: CHANGE.current, source: CHANGE.source }, back = { id, feedback: "Falta hasta qué día vale." };
    await act("paid", "search", brisa); await act("paid", "pending"); await act("video", "pending");
    await act("video", "answer", first); await act("video", "answer", back); await act("video", "close", { id });
    await act("paid", "answer", first); await act("paid", "answer", first); await act("video", "search", { id });
    await person({ action: "approve", id, replaces: CHANGE.id });
    await act("video", "search", brisa); await act("video", "search", { q: "239" }); await act("video", "search", { id: CHANGE.id }); await act("video", "pending"); await act("paid", "pending");
    await act("paid", "answer", back); await act("video", "answer", { ...first, ...back }); await act("video", "answer", back);
    await act("paid", "pending"); await act("paid", "answer", { id, text: "La ficha no lo dice.", source: "Sin ficha" });
    await person({ action: "approve", id });
    await act("video", "answer", back); await act("paid", "pending"); await act("paid", "answer", first); await act("video", "search", brisa);
    await person({ action: "answer", id, text: "Hasta el 31 de enero.", source: CHANGE.source });
    await act("paid", "pending"); await act("video", "close", { id }); await act("video", "close", { id }); await act("video", "search", brisa);
    return JSON.parse(JSON.stringify(seen));
  }

  test("an answer that lacks something goes back in the same request, and after two a person has to answer", async t => {
    const seen = await journey((await open(t)).server), last = seen.at(-1).items[0], codes = seen.map(step => step.code).filter(Boolean);
    assert.deepEqual([last.state, last.answer.text, last.rounds.length, last.answer.revision], ["closed", "Hasta el 31 de enero.", 2, 3]);
    assert.ok(codes.includes("human_required"));
    // The sheet comes with the work, to who has to answer, and afterwards in the answer that cites it.
    assert.deepEqual(seen.filter(step => step.guides?.length).map(step => [step.area, step.action]), [["paid", "pending"], ["paid", "pending"]]);
    assert.equal(seen.findLast(step => step.action === "search" && step.q === "239").items[0].answer.sheet, CHANGE.current);
  });

  test("the stand-in answers the same as the server of Peticiones", async t => {
    const real = await import("../deploy/example/requests-agents/portal.mjs").then(portal => portal.startPortal()).catch(error => { if (error.code !== "ERR_MODULE_NOT_FOUND") throw error; });
    if (!real) return t.skip("the packages of the repository are not installed here");
    t.after(() => real.close());
    const [one, other] = await Promise.all([journey((await open(t)).server), journey(real)]);
    for (const [i, step] of one.entries()) assert.deepEqual(step, other[i], `step ${i}`);
  });

  test("a turn reaches one request and its client, and stops after five minutes", async t => {
    const { paid, call, ask, clock } = await open(t), id = await ask(), other = await ask();
    // With its own credential, the agent of Paid media reads the two clients of its area. In a turn, only one.
    assert.equal((await call(paid, { action: "search", q: "Presupuesto" })).data.items.length, 1);
    const { data } = await call(paid, { id }, "turns"), { credential } = data.turn, inTurn = command => call(credential, command);
    for (const command of [{ action: "search" }, { action: "search", client_id: NORTH }, { action: "search", q: "1.800" }]) {
      const seen = (await inTurn(command)).data;
      assert.ok(!JSON.stringify(seen).includes("1.800") && !JSON.stringify(seen).includes(NORTH), JSON.stringify(command));
    }
    assert.equal((await inTurn({ action: "search", id: "north-budget" })).status, 404);
    assert.equal((await inTurn({ ...QUESTION, to: "video", client_id: NORTH })).status, 404);
    assert.deepEqual((await inTurn({ action: "pending" })).data.items.map(row => row.id), [id]);
    assert.equal((await inTurn({ action: "answer", id: other, text: "x", source: "y" })).status, 403);
    assert.equal((await call(credential, { id: other }, "turns")).status, 403);
    assert.equal((await inTurn({ action: "answer", id, text: "225", source: "Ficha, revisión 2" })).status, 200);
    clock.now += 5 * 60_000 + 1;
    assert.equal((await inTurn({ action: "pending" })).status, 401);
  });

  test("the door counts the starts of each area, whoever asks, until the day ends in Madrid", async t => {
    const { video, paid, call, ask, clock } = await open(t, { limit: 2 }), ids = [await ask(), await ask(), await ask()];
    for (const [i, id] of ids.slice(0, 2).entries()) assert.equal((await call(paid, { id }, "turns")).data.quota.remaining, 1 - i);
    const refused = await call(paid, { id: ids[2] }, "turns");
    assert.deepEqual([refused.status, refused.data.error.code], [429, "daily_limit"]);
    // It is not lost: it goes on waiting. And another area cannot take a request that does not wait for it.
    assert.ok((await call(paid, { action: "pending" })).data.items.some(row => row.id === ids[2]));
    assert.equal((await call(video, { id: ids[2] }, "turns")).status, 404);
    clock.now = Date.UTC(2026, 11, 25, 22, 59);
    assert.equal((await call(paid, { id: ids[2] }, "turns")).status, 429);
    clock.now = Date.UTC(2026, 11, 25, 23, 1);
    assert.equal((await call(paid, { id: ids[2] }, "turns")).status, 200);
  });

  // agent.mjs with a program that is not Claude but answers as it does, to try what wakes it. `body` is its script.
  const INIT = tools => `echo '{"type":"system","subtype":"init","model":"stub","tools":[${tools.map(tool => `"${tool}"`)}]}'`;
  const RESULT = `echo '{"type":"result","result":"done","is_error":false,"usage":{}}'`;
  const ANSWER = `
  prompt=$(cat); id=$(printf %s "$prompt" | sed -n 's/.*petición \\([a-z0-9-]*\\) espera.*/\\1/p')
  for a; do case $a in *mcpServers*) door=$(printf %s "$a" | sed 's/.*"url":"\\([^"]*\\)".*/\\1/');; esac; done
  curl -s -H "Authorization: Bearer $OIKSYS_AGENT_CREDENTIAL" -H 'content-type: application/json' "$door" -o /dev/null \\
    -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"answer","arguments":{"id":"'$id'","text":"225","source":"Ficha"}}}'
  ${INIT(["mcp__oiksys__answer"])}
  ${RESULT}`;
  async function wake(t, { door, paid }, body) {
    const dir = await tempDir(t, "requests-agents-"), bin = join(dir, "bin"), own = join(dir, "own");
    await mkdir(bin); await mkdir(own);
    await writeFile(join(bin, "claude"), `#!/bin/sh\n${body}\n`, { mode: 0o755 });
    const child = spawn(process.execPath, [fileURLToPath(new URL("../deploy/example/requests-agents/agent.mjs", import.meta.url)), "--json", "--as", "paid", "--program", "claude"],
      { env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, CLAUDE_CONFIG_DIR: own, OIKSYS_SERVER: door.address, OIKSYS_AGENT: paid }, stdio: ["pipe", "pipe", "inherit"] });
    t.after(async () => { child.kill(); if (child.exitCode === null) await once(child, "exit"); });
    const events = [];
    createInterface({ input: child.stdout }).on("line", line => events.push(JSON.parse(line)));
    const kinds = kind => events.filter(event => event.kind === kind);
    const until = async (ready, ms = 15_000) => { for (const end = Date.now() + ms; Date.now() < end; await new Promise(done => setTimeout(done, 50))) if (await ready()) return; assert.fail(`It did not happen. Events: ${JSON.stringify(events)}`); };
    return { kinds, until, quiet: () => new Promise(done => setTimeout(done, 2_600)) };
  }


  test("agent: a request that waits starts it once, and an answered one does not", async t => {
    const all = await open(t), before = await all.ask();
    // Its person answered while the agent was off.
    all.server.person({ action: "answer", id: before, text: CHANGE.current, source: CHANGE.source, replaces: CHANGE.id });
    const agent = await wake(t, all, ANSWER);
    await agent.until(() => agent.kinds("ready").length);
    await agent.quiet();
    assert.equal(agent.kinds("wake").length, 0);
    const id = await all.ask();
    await agent.until(() => all.server.threads().find(row => row.id === id).state === "waiting");
    await agent.quiet();
    assert.deepEqual(agent.kinds("wake").map(event => event.id), [id]);
    assert.equal(all.server.threads().find(row => row.id === before).answer.text, CHANGE.current);
    // And if its person answers first while it works, the late answer changes nothing.
    assert.equal((await all.call(all.paid, { action: "answer", id: before, text: "239", source: "x" })).status, 409);
  });

  test("agent: an answer given back starts it again, and one for a person does not", async t => {
    const all = await open(t), id = await all.ask(), agent = await wake(t, all, ANSWER), state = async value => agent.until(() => all.server.threads().find(row => row.id === id).state === value);
    for (const feedback of ["Falta el plazo.", "Sigue faltando."]) {
      await state("waiting");
      all.server.person({ action: "approve", id });
      assert.equal((await all.call(all.video, { action: "answer", id, feedback })).status, 200);
    }
    await agent.quiet();
    assert.equal(agent.kinds("wake").length, 2);
    assert.equal(all.server.threads().find(row => row.id === id).needs_human, true);
  });

  test("agent: at the limit nothing starts and the request waits", async t => {
    const all = await open(t, { limit: 0 }), id = await all.ask(), agent = await wake(t, all, ANSWER);
    await agent.until(() => agent.kinds("refused").length);
    assert.equal(agent.kinds("refused")[0].why, "daily_limit");
    assert.equal(agent.kinds("wake").length + agent.kinds("done").length, 0);
    assert.equal(all.server.threads().find(row => row.id === id).state, "open");
  });

  test("agent: a program that breaks is tried twice, and then left for a person", async t => {
    const all = await open(t), agent = await wake(t, all, "cat > /dev/null; exit 1");
    await all.ask();
    await agent.until(() => agent.kinds("refused").length);
    await agent.quiet();
    assert.deepEqual([agent.kinds("wake").length, agent.kinds("refused")[0].why], [2, "failed_twice"]);
  });

  test("agent: one that ends well and leaves the request open is not started again", async t => {
    const all = await open(t), agent = await wake(t, all, `cat > /dev/null\n${INIT(["mcp__oiksys__search"])}\n${RESULT}`);
    await all.ask();
    await agent.until(() => agent.kinds("done").length);
    await agent.quiet();
    assert.equal(agent.kinds("wake").length, 1);
  });

  test("agent: one that starts with another tool is stopped at once", async t => {
    const all = await open(t), agent = await wake(t, all, `cat > /dev/null\n${INIT(["mcp__oiksys__search", "Bash"])}\nsleep 30\n${RESULT}`);
    await all.ask();
    await agent.until(() => agent.kinds("done").length, 5_000);
    assert.match(agent.kinds("done")[0].failed, /more than the five actions: Bash/);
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

  test("no credential goes in the arguments of a program, where any process can read them", async () => {
    const code = await readFile(new URL("../deploy/example/requests-agents/programs.mjs", import.meta.url), "utf8");
    assert.ok(!/\$\{credential\}/.test(code));
  });
});
