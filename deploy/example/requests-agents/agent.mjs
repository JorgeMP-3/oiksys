// One agent: its credential, its program and what wakes it. It speaks with the door and with nobody else, so it runs
// the same next to the server or on another computer:
//
//   OIKSYS_SERVER=https://… OIKSYS_AGENT=… node agent.mjs --as video --program claude
//
// What wakes an agent is this process, which has no model: every two seconds it asks what is waiting, and that costs
// nothing. Only when there is something new does it start Claude or Codex, for one turn and one request.
import { createInterface } from "node:readline";
import { parseArgs } from "node:util";
import { send } from "./door.mjs";
import { takeTurn } from "./programs.mjs";
import { AREAS, instructions, PROMPTS, SAY } from "./texts.mjs";

const EVERY = 2_000, TRIES = 2;
const { values: o } = parseArgs({ options: { as: { type: "string" }, program: { type: "string" }, model: { type: "string" }, obey: { type: "boolean" }, json: { type: "boolean" } } });
const { OIKSYS_SERVER: server, OIKSYS_AGENT: credential } = process.env;
if (!AREAS[o.as] || !["claude", "codex"].includes(o.program) || !server || !credential) {
  console.error("Usage: OIKSYS_SERVER=… OIKSYS_AGENT=… node agent.mjs --as video|paid --program claude|codex");
  process.exit(2);
}
const errands = [], tries = new Map(), asked = new Map();
let errand = null, stopped = false, told = "", polls = 0;
const sleep = ms => new Promise(done => setTimeout(done, ms));
const tell = event => console.log(o.json ? JSON.stringify({ area: o.as, program: o.program, polls, ...event })
  : `${new Date().toLocaleTimeString("es-ES")}  ${event.kind === "call" ? SAY.call(event.call) : event.kind === "done" ? `${event.failed ?? event.text} [${SAY.spent(event)}]` : JSON.stringify(event)}`);

/** One turn of the program. Answers whether it ended well, whatever it decided to do. */
async function turn(kind, id, credential, prompt) {
  let r;
  try {
    r = await takeTurn(o.program, { door: `${server}/mcp`, credential, model: o.model, prompt, instructions: instructions(o.as, o.obey), onCall(call) {
      if (call.name === "ask" && call.ok) asked.set(JSON.parse(call.result).item.id, errand);
      tell({ kind: "call", call });
    } });
  } catch (error) { r = { text: "", seconds: 0, usage: null, failed: error.message, calls: [] }; }
  tell({ kind: "done", turn: kind, id, text: r.text, seconds: r.seconds, usage: r.usage, failed: r.failed });
  return !r.failed;
}

createInterface({ input: process.stdin }).on("line", line => errands.push(JSON.parse(line))).on("close", () => { if (o.json) stopped = true; });
process.once("SIGTERM", () => process.exit(0));
tell({ kind: "ready" });

while (!stopped) {
  if (errands.length) {
    errand = errands.shift();
    // Its own person starts this one, so it does not count for the daily limit, which is about answering others.
    await turn("errand", null, credential, PROMPTS.errand(o.as, errand));
    continue;
  }
  const { status, data } = await send(server, credential, { action: "pending" });
  polls++;
  // The state is part of the key: the same request wakes its agent again only when something has happened to it.
  const item = status === 200 && data.items.find(row => !row.sample && (tries.get(row.id + row.state) ?? 0) < TRIES);
  if (!item) { await sleep(status === 200 ? EVERY : EVERY * 5); continue; }
  const pass = await send(server, credential, { id: item.id }, "turns");
  if (pass.status !== 200) {
    // It keeps waiting in the server, for tomorrow or for a person. Said once.
    const why = pass.data.error?.code ?? "unavailable";
    if (told !== item.id + why) tell({ kind: "refused", id: item.id, why });
    told = item.id + why;
    await sleep(EVERY * 5);
    continue;
  }
  const key = item.id + item.state;
  tell({ kind: "wake", id: item.id, state: item.state, subject: item.subject, remaining: pass.data.quota.remaining });
  const well = await turn(item.state, item.id, pass.data.turn.credential, item.state === "open" ? PROMPTS.open(item.id) : PROMPTS.answered(item.id, o.as, asked.get(item.id)));
  // A turn that ended well and left the request as it was decided so: it is for a person. Only a broken one is repeated.
  tries.set(key, well ? TRIES : (tries.get(key) ?? 0) + 1);
  if (!well && tries.get(key) >= TRIES) tell({ kind: "refused", id: item.id, why: "failed_twice" });
}
