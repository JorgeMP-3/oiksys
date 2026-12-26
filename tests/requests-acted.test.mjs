// The acted agents obey the guide like the real ones do (docs/contracts/oiksys-requests-my-agent-v1.md, «What the guide of
// the demonstration can do»): whoever is switched off, or belongs to before starting again, writes nothing more. And what
// came with the example does not pass for the work of an agent, real or acted.
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { setTimeout as wait } from "node:timers/promises";
import { actedDesk } from "../deploy/example/requests/acted.mjs";
import { createBoard, validate } from "../deploy/example/requests/board.mjs";
import { roster, samples } from "../deploy/example/requests/fixtures.mjs";
import { ballWords, events, rowWords, written } from "../deploy/example/requests/public/model.js";

const PACE = 40;
for (const file of ["deploy/example/requests/agency.json", "deploy/workshop/requests.json"]) test(file, async t => {
  const config = JSON.parse(await readFile(new URL("../" + file, import.meta.url))), { areas, change } = config, team = roster(config);
  for (const [id, client] of Object.entries(config.clients)) client.id = id;
  const clients = Object.keys(config.clients), grants = Object.fromEntries(["leer", "ask", "answer", "approve", "close"].map(key => [key, clients]));
  const asker = areas[change.from].lead, decider = areas[change.to].lead;

  /** A board of the first day with its acted agents. `at(area, action)`: when that agent is about to do that. */
  function open() {
    let run, desk = null;
    // As the server starts it: the desk says who has nothing left for today.
    const begin = () => { run = createBoard(samples(config, team, Date.now()), areas, Date.now, area => desk?.spent(area) === true); };
    // The list is what the page reads: it is not one of the actions that somebody sends.
    const as = (board, actor, command) => board({ actor, clients: [], grants }, command.action === "board" ? command : validate(command, actor.agent));
    const met = [], gates = [];
    const perform = async (key, command) => {
      const board = run, gate = gates.find(one => one.key === key && one.action === command.action);
      met.splice(0).forEach(one => one.key === key && one.action === command.action ? one.done() : met.push(one));
      if (gate) await gate.open;
      return as(board, { ...team.actor(key, true), simulated: true }, command);
    };
    begin();
    desk = actedDesk({ config, team, perform, pace: PACE });
    const person = key => command => as(run, team.actor(key), command);
    return { desk, begin, person,
      at: (area, action) => new Promise(done => met.push({ key: areas[area].lead, action, done })),
      hold(area, action) { const gate = { key: areas[area].lead, action }; gate.open = new Promise(done => { gate.release = done; }); gates.push(gate); return gate; },
      ask() { const { item } = person(asker)({ action: "ask", client_id: change.client, to: change.to, kind: "question", subject: change.subject, text: change.followUp, previous_id: change.id }); desk.asked(item); return item.id; },
      write: () => desk.page({ area: change.from, clients, command: { text: config.agents.errands.change } }),
      news: () => person(decider)({ action: "board" }).items.filter(row => !row.sample).map(row => row.state),
      turns: async area => (await desk.page({ area, clients })).turns.map(turn => [turn.kind, turn.state, turn.code]),
      state: async area => (await desk.page({ area, clients })).agent.state };
  }
  async function until(read, what) { for (let i = 0; i < 100; i++) { if (await read()) return; await wait(PACE / 2); } assert.fail(what); }

  await t.test("what was half way when the requests start again writes nothing in them", async () => {
    const one = open(), looked = one.at(change.from, "search");
    await one.write();
    await looked;
    await one.desk.restart();
    one.begin();
    await wait(PACE * 5);
    assert.deepEqual([one.news(), await one.turns(change.from)], [[], []]);
    const prepares = one.at(change.to, "search");
    one.ask();
    await prepares;
    await one.desk.restart();
    one.begin();
    await wait(PACE * 5);
    assert.deepEqual([one.news(), await one.turns(change.from), await one.turns(change.to), await one.state(change.to)], [[], [], [], "ready"]);
  });

  await t.test("starting again waits for what is on its way, and nobody follows it", async () => {
    const one = open(), gate = one.hold(change.from, "ask"), asks = one.at(change.from, "ask");
    await one.write();
    await asks;
    let over = false;
    const restarted = one.desk.restart().then(() => { over = true; one.begin(); });
    await wait(PACE);
    assert.equal(over, false);
    gate.release();
    await restarted;
    await wait(PACE * 5);
    assert.deepEqual([one.news(), await one.turns(change.from), await one.turns(change.to)], [[], [], []]);
  });

  await t.test("switched off half way it prepares nothing, and on again it takes up what waited, once", async () => {
    const one = open(), prepares = one.at(change.to, "search");
    one.ask();
    await prepares;
    await one.desk.set(change.to, "off");
    await wait(PACE * 5);
    assert.deepEqual([one.news(), await one.state(change.to), await one.turns(change.to)], [["open"], "off", [["open", "failed", "stopped"]]]);
    await one.desk.set(change.to, "on");
    // Off and on in a moment: what was half way does not come back to life beside the new one.
    await one.desk.set(change.to, "off");
    await one.desk.set(change.to, "on");
    await until(() => one.news()[0] === "waiting", "on again, it prepares it");
    await wait(PACE * 5);
    assert.deepEqual([one.news(), (await one.turns(change.to)).filter(([, state]) => state === "done").length], [["waiting"], 1]);
  });

  await t.test("a write that had left when it was switched off arrives, and whoever switches it off sees it", async () => {
    const one = open(), gate = one.hold(change.to, "answer"), answers = one.at(change.to, "answer");
    one.ask();
    await answers;
    const off = one.desk.set(change.to, "off");
    await wait(PACE);
    gate.release();
    await off;
    assert.deepEqual([one.news(), await one.state(change.to)], [["waiting"], "off"]);
  });

  await t.test("without anything for today it ends what it had started, and starts nothing", async () => {
    const one = open(), prepares = one.at(change.to, "search");
    one.ask();
    await prepares;
    await one.desk.set(change.to, "spent");
    await until(() => one.news()[0] === "waiting", "what had started ends");
    await wait(PACE);
    assert.deepEqual([await one.turns(change.to), await one.state(change.to)], [[["open", "done", null]], "spent"]);
    assert.equal(one.person(decider)({ action: "board" }).quota.remaining, 0, "and then it writes nothing more today");
    const other = open();
    other.ask();
    await other.desk.set(change.to, "spent");
    await wait(PACE * 5);
    assert.deepEqual([other.news(), await other.turns(change.to)], [["open"], [["open", "failed", "daily_limit"]]]);
  });

  await t.test("an agent that is off when its answer comes tells it when it is on again, once", async () => {
    const one = open();
    await one.write();
    await until(() => one.news()[0] === "waiting", "the errand gets to the other agent");
    await one.desk.set(change.from, "off");
    const [row] = one.person(decider)({ action: "board" }).items.filter(item => !item.sample);
    one.desk.answered(one.person(decider)({ action: "approve", id: row.id, draft_id: row.draft.id, replaces: change.id }).item);
    for (const mode of ["on", "off", "on"]) { await one.desk.set(change.from, mode); await wait(PACE * 5); }
    assert.deepEqual(await one.turns(change.from), [["answered", "done", null], ["errand", "done", null]]);
  });

  await t.test("the screen tells apart what came with the example, what an acted agent does and what a real one does", async () => {
    const one = open(), acted = { acted: true, agents: [] }, seen = [];
    for (const [area, { lead }] of Object.entries(areas)) {
      const board = one.person(lead)({ action: "board" });
      for (const row of board.items) for (const { who } of events(row)) if (who.agent) assert.equal(written(who), "sample", `${area}: ${row.subject}`);
      for (const row of board.items.filter(item => item.next_action === "approve")) {
        seen.push(row.id);
        assert.match(ballWords(row, board, acted), /de ejemplo: no la ha preparado un agente/);
        assert.match(rowWords(row, board, acted), /de ejemplo/);
      }
    }
    assert.ok(seen.length, "there is one waiting for approval on the first day");
    const id = one.ask();
    await until(() => one.news()[0] === "waiting", "the acted agent prepares it");
    const board = one.person(decider)({ action: "board" }), row = board.items.find(item => item.id === id);
    assert.deepEqual(events(row).map(({ who }) => [who.agent, written(who)]), [[false, "real"], [true, "acted"]]);
    assert.match(ballWords(row, board, acted), /^Tu agente \(simulado\) ha preparado/);
    const { simulated, ...real } = row.draft_by;
    assert.equal(simulated, true);
    assert.match(ballWords({ ...row, draft_by: real }, board, { acted: false, agents: [] }), /^Tu agente ha preparado/);
  });
});
