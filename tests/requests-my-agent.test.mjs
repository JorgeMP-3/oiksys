// What a person writes to their own agent on the page (docs/contracts/oiksys-requests-my-agent-v1.md), through the real
// portal and with the command that keeps the two agents attentive. The program is not Claude, so nothing is spent.
import assert from "node:assert/strict";
import { existsSync, statSync, utimesSync } from "node:fs";
import { createServer } from "node:net";
import { suite, test } from "node:test";
import { ANSWERS, AREAS, ASKS, CHANGE, CLIENT, ERRANDS, SEED } from "../deploy/example/requests-agents/texts.mjs";
import { command, stub } from "../test-support/requests-agents.mjs";

const skip = !existsSync(new URL("../node_modules", import.meta.url)) && "the packages of the repository are not installed here";
const free = () => new Promise(done => { const one = createServer().listen(0, "127.0.0.1", () => { const { port } = one.address(); one.close(() => done(port)); }); });
const COLLEAGUE = CHANGE.previousRequester, CURRENT = SEED.guides[0].text;

/** The page, as the browser of each person sees it. */
function page(base) {
  const sessions = {};
  async function enter(who) {
    const login = await fetch(`${base}/__entrar?quien=${who}`, { redirect: "manual" }), cookie = login.headers.getSetCookie()[0].split(";")[0];
    return { cookie, origin: base, "x-csrf-token": (await (await fetch(`${base}/auth/session`, { headers: { cookie } })).json()).csrf_token };
  }
  async function call(who, path = "my-agent", body, change = {}) {
    const headers = { ...await (sessions[who] ??= enter(who)), ...(body !== undefined && { "content-type": "application/json" }), ...change };
    const answer = await fetch(`${base}/api/requests/v1/${path}`, { headers, ...(body !== undefined && { method: "POST", body: JSON.stringify(body) }) });
    // A server that has been started again does not know the session of before: that person comes in again.
    if (answer.status === 401 && sessions[who]) { delete sessions[who]; return call(who, path, body, change); }
    return { status: answer.status, ...await answer.json() };
  }
  call.cookie = async who => (await (sessions[who] ??= enter(who))).cookie;
  return call;
}

suite("a person and their own agent", { skip }, () => {
  test("what is written on the page starts the real program, its answer comes back, and all of it survives a restart", async t => {
    const program = await stub(t), port = await free(), socket = program.at("agents.sock"), who = AREAS[ASKS].lead, boss = AREAS[ANSWERS].lead, seen = page(`http://127.0.0.1:${port}`);
    const serve = async () => { const one = command(t, program, "serve.mjs", ["--page-port", String(port), "--socket", socket]); await one.until(/Page: /, 120_000); return one; };
    let server = await serve();
    const mine = async (person = who) => seen(person), until = async (ready, ms = 45_000) => { for (const end = Date.now() + ms; Date.now() < end; await new Promise(done => setTimeout(done, 100))) { const value = await ready(); if (value) return value; } assert.fail(`${ready}\n${JSON.stringify(await mine(), null, 1)}\n${live?.text}`); };
    let live;
    // Only its owner can reach the way by which the credentials go.
    assert.equal(statSync(socket).mode & 0o077, 0);

    // Before anybody is connected, the page works and says so.
    let now = await mine();
    assert.deepEqual([now.status, now.agent.state, now.accepts, now.code, now.quota, now.turns, now.example], [200, "off", false, "agent_off", null, [], ERRANDS.change]);
    assert.deepEqual((await seen(who, "my-agent", { text: "¿Hola?" })).error, { code: "agent_off" });

    live = command(t, program, "live.mjs", ["--socket", socket, `--${ANSWERS}`, "claude", "--errands", "3"], { unchecked: true });
    now = await until(async () => { const one = await mine(); return one.agents.filter(agent => agent.state === "ready").length === 2 && one; });
    assert.deepEqual([now.agent.name, now.agent.program, now.accepts, now.quota.errands], [AREAS[ASKS].agent, "Claude", true, { limit: 3, remaining: 3 }]);
    // The examples of the page are there to be read: they start nobody.
    assert.deepEqual(now.turns, []);

    // What is not an errand, or does not come from the page of that person.
    for (const body of [{}, { text: " " }, { text: "x".repeat(2001) }, { text: "x", area: ANSWERS }, null, []]) assert.equal((await seen(who, "my-agent", body)).status, 400, JSON.stringify(body));
    assert.equal((await seen(who, "my-agent", { text: "x" }, { "x-csrf-token": "x" })).status, 403);
    assert.equal((await seen(who, "my-agent", { text: "x" }, { origin: "http://elsewhere.example" })).status, 403);
    const other = await mine(COLLEAGUE);
    assert.deepEqual([other.agent, other.accepts, other.code, other.turns, other.agents.length], [null, false, "forbidden", [], Object.keys(AREAS).length]);
    assert.equal((await seen(COLLEAGUE, "my-agent", { text: "x" })).status, 403);

    // The errand: the agent asks and ends. The other one prepares the answer. Their person approves it from the page.
    await program.behave({ after: 1_500 });
    const sent = await seen(who, "my-agent", { text: ERRANDS.change });
    assert.deepEqual([sent.status, sent.turn.state, sent.turn.kind, sent.turn.text], [200, "waiting", "errand", ERRANDS.change]);
    assert.equal((await seen(who, "my-agent", { text: "Otra cosa" })).error.code, "busy");
    now = await until(async () => { const one = await mine(); return one.turns[0].steps.length === 2 && one; });
    assert.deepEqual([now.agent.state, now.turns[0].state, now.turns[0].steps.map(step => [step.action, step.ok]), now.turns[0].answer], ["busy", "working", [["search", true], ["ask", true]], null]);
    const request = now.turns[0].steps[1].request_id;
    // Whoever may read that request sees that it is being answered. What the other agent does is for its person.
    now = await until(async () => { const one = await mine(); return one.agents.find(agent => agent.area === ANSWERS).state === "busy" && one; });
    assert.equal(now.agents.find(agent => agent.area === ANSWERS).request_id, request);
    const outside = Object.values(AREAS).find(area => ![who, boss].includes(area.lead)).lead;
    assert.equal((await mine(outside)).agents.find(agent => agent.area === ANSWERS).request_id, null);
    const draft = await until(async () => { const { item } = await seen(boss, `threads/${request}`); return item.state === "waiting" && item; });
    assert.equal(draft.draft.text, CURRENT);
    now = await until(async () => { const one = await mine(boss); return one.turns[0]?.state === "done" && one; });
    assert.deepEqual([now.turns[0].kind, now.turns[0].request_id, now.turns[0].errand_id, now.turns[0].answer], ["open", request, null, "Hay un borrador."]);
    await program.behave({ after: 4_000 });
    assert.equal((await seen(boss, "person", { action: "approve", id: request, draft_id: draft.draft.id, replaces: draft.reference.id })).status, 200);

    // The guide sends its person to read it from their agent, which also closes what it asked.
    const step = async id => (await seen(boss, "guide")).steps.find(one => one.id === id), told = await step("close");
    assert.deepEqual([told.agent, told.now, told.working], [AREAS[ASKS].agent, true, false]);
    assert.equal((await fetch(`http://127.0.0.1:${port}/requests/step/close`, { redirect: "manual" })).headers.get("location"), `/requests/?rol=${who}&ver=agente`);
    // It closes the request and then says it. Closed is not yet read, and whoever is there waits for the words.
    await until(async () => (await seen(who, `threads/${request}`)).item.state === "closed");
    const closed = async () => { const { agent, done, now, working } = await step("close"); return [agent, done, now, working]; };
    assert.deepEqual(await closed(), [AREAS[ASKS].agent, false, true, false]);
    assert.equal((await fetch(`http://127.0.0.1:${port}/requests/`, { headers: { accept: "text/html", cookie: await seen.cookie(who) } })).status, 200);
    assert.deepEqual(await closed(), [AREAS[ASKS].agent, false, true, true]);

    // By itself, a second turn brings the figure, next to the errand it comes from.
    now = await until(async () => { const one = await mine(); return one.turns.length === 2 && one.turns[0].state === "done" && one; });
    assert.deepEqual([now.turns[0].kind, now.turns[0].errand_id, now.turns[0].answer, now.turns[0].usage.read], ["answered", sent.turn.id, `Dice: ${CURRENT}`, 3]);
    assert.deepEqual([now.quota.starts.remaining, now.quota.writes.remaining, now.quota.errands.remaining, now.agent.model], [18, 18, 2, "stub-1"]);
    assert.deepEqual([(await step("close")).done, (await step("told")).now], [true, true]);
    assert.ok(!JSON.stringify(now).includes(CLIENT), "what is only for the server does not go out");

    // The server is killed halfway through another errand. The agents come back by themselves, and the day goes on.
    await program.behave({ after: 60_000 });
    await seen(who, "my-agent", { text: ERRANDS.change });
    await until(async () => (await mine()).turns[0].state === "working");
    assert.equal((await step("close")).done, true, "another errand does not take the story back");
    server.signal("SIGKILL");
    await server.ended;
    await until(() => !program.running().some(line => line.includes("bin/claude")));
    await program.behave({});
    server = await serve();
    now = await until(async () => { const one = await mine(); return one.agent.state === "ready" && one; });
    assert.deepEqual([now.turns, now.quota.starts.remaining, now.quota.errands.remaining], [[], 17, 1]);
    assert.equal((await seen(who, "my-agent", { text: ERRANDS.change })).status, 200);
    now = await until(async () => { const one = await mine(); return one.turns[0].state === "done" && one; });
    assert.deepEqual([now.accepts, now.code, now.agent.state], [false, "daily_limit", "ready"]);
    assert.equal((await seen(who, "my-agent", { text: "Una más" })).status, 429);

    // Somebody updates the program: it is measured again before it goes on.
    const measured = () => live.text.split("comprobado, solo las cinco acciones").length - 1;
    assert.equal(measured(), 1);
    utimesSync(program.at("bin/claude"), 1, 1);
    await until(() => measured() === 2);
    await until(async () => (await mine()).agents.filter(agent => agent.state === "ready").length === 2);

    // The command that keeps the agents is ended: the page goes on, and says that they are off.
    live.signal("SIGINT", true);
    assert.deepEqual(await live.ended, [130, null]);
    await until(async () => (await mine()).agent.state === "off", 10_000);
    assert.ok(!program.running().some(line => /agent\.mjs|bin\/claude/.test(line)));
    server.signal("SIGTERM");
    assert.deepEqual(await server.ended, [0, null], server.text);
    assert.deepEqual(await program.clean(), []);
    assert.ok(!server.text.includes("Bearer") && !live.text.includes("Bearer"));
  });
});
