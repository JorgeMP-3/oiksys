// One agent: its credential, its program and what wakes it. It speaks with the door and with nobody else, so it runs
// the same next to the server or on another computer:
//
//   OIKSYS_SERVER=https://… OIKSYS_AGENT=… node agent.mjs --as video --program claude
//
// What wakes an agent is this process, which has no model: every two seconds it asks the door what there is to do, and
// that costs nothing. Only when there is something, and room for it today, does it start Claude or Codex, for one turn.
// The door decides both. Whatever ends this process ends the program it had started.
import { randomUUID } from "node:crypto";
import { createInterface } from "node:readline";
import { parseArgs } from "node:util";
import { endOnSignals } from "./cut.mjs";
import { send } from "./door.mjs";
import { fingerprint, PROGRAMS, takeTurn } from "./programs.mjs";
import { AREAS, instructions, PROMPTS, SAY } from "./texts.mjs";

const EVERY = 2_000, AWAKE = 5_000;
const CHANGED = 3;
const { values: o } = parseArgs({ options: { as: { type: "string" }, program: { type: "string" }, model: { type: "string" }, obey: { type: "boolean" }, json: { type: "boolean" }, checked: { type: "string" } } });
const { OIKSYS_SERVER: server, OIKSYS_AGENT: own } = process.env;
if (!AREAS[o.as] || !PROGRAMS[o.program] || !server || !own) {
  console.error(`Usage: OIKSYS_SERVER=… OIKSYS_AGENT=… node agent.mjs --as ${Object.keys(AREAS).join("|")} --program ${Object.keys(PROGRAMS).join("|")}`);
  process.exit(2);
}
const instance = randomUUID(), sleep = ms => new Promise(done => setTimeout(done, ms));
let polls = 0, told = "", current = null, leaving = false;
const post = (command, credential = own) => send(server, credential, command, "turns");
const tell = event => console.log(o.json ? JSON.stringify({ area: o.as, program: o.program, polls, ...event })
  : `${new Date().toLocaleTimeString("es-ES")}  ${event.kind === "call" ? SAY.call(event.call) : event.kind === "done" ? `${event.failed ?? event.text} [${SAY.spent(event)}]` : JSON.stringify(event)}`);

// Its program has been stopped by then. The door is told, so that the page does not have to work it out from the silence.
const end = endOnSignals(() => { leaving = true; return current && Promise.race([post({ ended: "stopped" }, current), sleep(1_000)]); });
// Whoever started it speaks through its input. When that closes, it has gone.
if (o.json) process.stdin.on("end", () => end(0)).on("error", () => end(0)).resume();
tell({ kind: "ready" });

async function turn({ credential, kind, id, subject, text, self }, quota) {
  current = credential;
  tell({ kind: "wake", turn: kind, id, subject, remaining: quota.starts.remaining });
  const stop = new AbortController();
  // It says that it goes on. If the door no longer knows this turn, nobody is waiting for it: it does not go on spending.
  const awake = setInterval(async () => { if ((await post({ alive: true }, credential)).status === 401) stop.abort(); }, AWAKE);
  const r = await takeTurn(o.program, { door: `${server}/mcp`, credential, model: o.model, prompt: PROMPTS[kind](self, { id, text }), instructions: instructions(self, o.obey), signal: stop.signal, onCall: call => tell({ kind: "call", call }) });
  clearInterval(awake);
  if (leaving) return new Promise(() => {}); // it has been said already
  const { seconds, usage, failed, model, full, back } = r;
  tell({ kind: "done", turn: kind, id, text: r.text, seconds, usage, failed, model, full });
  const ended = !failed ? "well" : full ? "account_limit" : ["timeout", "stopped"].includes(failed) ? failed : "failed";
  const answer = await post({ ended, back, answer: failed ? null : r.text, model, usage: usage && { seconds, read: usage.read, written: usage.written } }, credential);
  current = null;
  if (full) tell({ kind: "refused", id, why: "account_limit", back });
  else if (failed && answer.data.again === false) tell({ kind: "refused", id, why: "failed_twice" });
}

for (;;) {
  // Codex does not say its tools at each turn. If somebody has updated the program, it has to be measured again first.
  if (o.checked && fingerprint(o.program) !== o.checked) { tell({ kind: "changed" }); process.exit(CHANGED); }
  const { status, data } = await post({ next: true, instance, program: PROGRAMS[o.program].label });
  polls++;
  if (status === 200 && data.turn) { told = ""; await turn(data.turn, data.quota); continue; }
  if (status === 200) { told = ""; await sleep(EVERY); continue; }
  // It keeps waiting in the server, for tomorrow or for a person. Said once.
  const refused = { id: data.id ?? null, why: data.error?.code ?? "unavailable", of: data.why ?? null };
  if (told !== JSON.stringify(refused)) tell({ kind: "refused", ...refused });
  told = JSON.stringify(refused);
  await sleep(EVERY * 5);
}
