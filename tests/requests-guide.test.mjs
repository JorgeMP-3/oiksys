// The guide of the demonstration against the board and the desk of the real agents: a step is ticked when it has happened,
// and what did not happen is said. The contract: docs/contracts/oiksys-requests-demo-v1.md.
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createBoard, validate } from "../deploy/example/requests/board.mjs";
import { actedDesk } from "../deploy/example/requests/acted.mjs";
import { roster, samples } from "../deploy/example/requests/fixtures.mjs";
import { storyGuide } from "../deploy/example/requests/guide.mjs";
import T from "../deploy/example/requests/public/texts.js";
import { openBudget } from "../deploy/example/requests-agents/budget.mjs";
import { openDesk } from "../deploy/example/requests-agents/desk.mjs";

const config = JSON.parse(await readFile(new URL("../deploy/example/requests/agency.json", import.meta.url)));
for (const [key, client] of Object.entries(config.clients)) client.id = key;
const { areas, change } = config, team = roster(config), t = T.guide, AGENT = { ver: "agente" };
const grants = Object.fromEntries(["leer", "ask", "answer", "approve", "close"].map(action => [action, [change.client]]));

/** The first day, with both agents attentive, or acted, and what each one can do. */
function begin({ acted = false } = {}) {
  let now = Date.now();
  const board = createBoard(samples(config, team, now), areas, () => now), guide = storyGuide({ config, team, root: "/requests/" });
  const run = (actor, command, agent) => board({ actor, grants, clients: [] }, validate(command, agent)), act = (area, agent, command) => run(team.lead(area, agent), command, agent).item;
  const desk = acted ? actedDesk({ config, team, pace: 5, perform: async (key, command) => run({ ...team.actor(key, true), simulated: true }, command, true) }) : openDesk({ budget: openBudget() });
  board.client = change.client;
  if (!acted) for (const area of [change.from, change.to]) desk.seen(area);
  const page = () => desk.page({ area: change.from, clients: [change.client] });
  const standing = async () => { const { agent, code, turns, agents } = await page(); return { acted, set: true, agents, asker: { state: agent.state, code, turns } }; };
  const read = async (me, at) => { const { steps, writer } = guide.read(board, await standing(), me, at); return { writer, ...Object.fromEntries(steps.map(one => [one.id, one])), done: steps.filter(one => one.done).map(one => one.id), now: steps.find(one => one.now)?.id ?? null }; };
  const reply = { text: change.current, source: change.source };
  return { act, desk, guide, page, read, later: ms => { now -= ms; }, to: async id => guide.step(id, board, await standing()),
    /** The page of her agent has been read, with what it says. */
    give: async () => guide.give("video", (await page()).turns),
    ask: (agent = true) => act(change.from, agent, { action: "ask", to: change.to, client_id: change.client, previous_id: change.id, kind: "question", subject: change.subject, text: change.followUp }),
    draft: one => act(change.to, true, { action: "answer", id: one.id, ...reply }),
    approve: (one, choice = "replaces") => act(change.to, false, { action: "approve", id: one.id, draft_id: one.draft.id, [choice]: change.id }),
    answer: one => act(change.to, false, { action: "answer", id: one.id, ...reply, replaces: change.id }) };
}

test("whoever asked is sent on once what their agent says has been in front of them", async () => {
  const { act, ask, approve, desk, draft, give, read, to } = begin(), asked = ask();
  const row = approve(draft(asked)), { turn } = desk.begin("video", null, row);
  assert.deepEqual((await read("paid")).done, ["ask", "draft", "decide"]);
  assert.equal(await to("close"), "/requests/?rol=video&ver=agente");
  // Being in Peticiones is not reading it, and neither is that the request is closed.
  act("video", true, { action: "close", id: asked.id });
  await give();
  for (const [me, at, working] of [["video", {}, false], ["paid", AGENT, false], ["video", { item: asked.id }, false], ["video", AGENT, true]]) {
    const { now, close } = await read(me, at);
    assert.deepEqual([now, close.agent, close.done, close.working, close.text], ["close", areas.video.agent, false, working, t.tells], JSON.stringify([me, at]));
  }
  desk.end(turn, { answer: "Hoy son 249 €." });
  assert.equal((await read("video", AGENT)).now, "close", "it has been said, and the page has not been given it");
  await give();
  for (const [me, at] of [["paid", AGENT], ["video", {}], ["video", { ...AGENT, item: "other" }]]) assert.equal((await read(me, at)).now, "close", JSON.stringify([me, at]));
  assert.equal((await read("video", AGENT)).now, "told");
  // Once read it stays read, whatever her agent does afterwards.
  await desk.write("video", "Otra cosa");
  const { done, close } = await read("paid");
  assert.deepEqual([done, close.text], [["ask", "draft", "decide", "close"], t.tells]);
});

for (const [what, ended] of [["is cut", { code: "stopped" }], ["ends without words", { answer: "" }]]) test(`when the agent closes and ${what}, the guide does not say that it told them`, async () => {
  const { act, ask, approve, desk, draft, give, read, to } = begin(), asked = ask(), { turn } = desk.begin("video", null, approve(draft(asked)));
  act("video", true, { action: "close", id: asked.id });
  desk.end(turn, ended);
  await give();
  const { now, close } = await read("video", AGENT);
  assert.deepEqual([now, close.done, close.working, close.text], ["close", false, false, t.untold]);
  assert.equal(await to("close"), "/requests/?rol=video&item=" + asked.id, "the answer is in the request");
  const after = await read("video", { item: asked.id });
  assert.deepEqual([after.now, after.close.done, after.close.text], ["told", true, t.untold]);
});

test("when no agent comes to tell it, whoever asked closes the request", async () => {
  const { act, ask, approve, draft, later, read, to } = begin();
  later(30_000);
  const asked = ask();
  approve(draft(asked));
  const { now, close } = await read("video", AGENT);
  assert.deepEqual([now, close.agent, close.text], ["close", null, config.guide.steps.close]);
  assert.equal(await to("close"), "/requests/?rol=video&item=" + asked.id);
  act("video", false, { action: "close", id: asked.id });
  assert.equal((await read("video")).now, "told");
});

test("the answer that a person writes is not ticked as prepared by the agent", async () => {
  const { answer, ask, desk, draft, read } = begin();
  await desk.set("paid", "off");
  const asked = ask(false), words = one => [one.done, one.skipped, one.text];
  let steps = await read("video");
  assert.deepEqual([steps.now, words(steps.draft), steps.decide.text], ["decide", [false, true, t.instead("Marta")], t.asked]);
  answer(asked);
  steps = await read("video");
  assert.deepEqual([steps.now, steps.done, words(steps.draft), steps.decide.text], ["close", ["ask", "decide"], [false, true, t.instead("Marta")], t.asked]);
  // With a draft it is, though the agent is off since.
  const other = begin();
  other.draft(other.ask(false));
  await other.desk.set("paid", "off");
  steps = await other.read("video");
  assert.deepEqual([steps.now, words(steps.draft), steps.decide.text], ["decide", [true, false, config.guide.steps.draft], config.guide.steps.decide]);
});

for (const choice of ["separate", "confirms"]) test(`approved with «${choice}», the story goes on with the same request, and nobody is told`, async () => {
  const { act, approve, ask, draft, read } = begin(), asked = ask(false);
  approve(draft(asked), choice);
  let steps = await read("video");
  assert.deepEqual([steps.now, steps.done, steps.told.skipped, steps.told.text], ["close", ["ask", "draft", "decide"], true, t.same]);
  act("video", false, { action: "close", id: asked.id });
  steps = await read("video");
  assert.deepEqual([steps.now, steps.done, steps.told.done], ["apart", ["ask", "draft", "decide", "close"], false]);
});

test("a second question does not take the place of the one that began the story, and another matter does not begin it", async () => {
  const { act, approve, ask, draft, read } = begin(), other = { action: "ask", to: change.to, client_id: change.client };
  act("video", false, { ...other, kind: "question", subject: "La portada", text: "¿Qué foto va?" });
  act("video", true, { ...other, kind: "assignment", subject: "Subir el presupuesto", text: "A 500 €.", previous_id: change.id });
  assert.equal((await read("video")).now, "ask");
  const first = ask(false), second = ask(true);
  approve(draft(second));
  assert.deepEqual([(await read("video")).done, (await read("video")).now], [["ask"], "draft"], "it is the first one that is followed");
  act(change.to, true, { action: "answer", id: first.id, text: change.current, source: change.source });
  assert.equal((await read("video")).now, "decide");
});

test("on the last errand of the day the agent works, and with none left nobody is sent to write to it", async () => {
  const { ask, page, desk, read } = begin({ acted: true }), errand = async text => { const { turn } = await desk.page({ area: "video", clients: [], command: { text } }); return turn.id; };
  const ends = async id => { for (let i = 0; i < 400; i++) { const turn = (await page()).turns.find(one => one.id === id); if (turn?.state === "done") return; await new Promise(done => setTimeout(done, 5)); } assert.fail("it does not end"); };
  for (let i = 0; i < 9; i++) await ends(await errand("Nada que ver."));
  assert.deepEqual([(await read("video")).ask.agent, (await read("video")).writer], [areas.video.agent, "Lucía"]);
  const last = await errand("Nada que ver.");
  let { ask: first, writer } = await read("video");
  assert.deepEqual([(await page()).code, first.agent, first.working, writer], ["busy", areas.video.agent, true, null]);
  await ends(last);
  ({ ask: first, writer } = await read("video"));
  assert.deepEqual([(await page()).code, first.agent, first.working, first.text, writer], ["daily_limit", null, false, `${t.cannot.spent} ${config.guide.steps.ask}`, null]);
  ask(false);
  assert.equal((await read("video")).writer, null);
  await desk.restart();
});
