// Does an agent take a saved answer as good, or does it ask first? And does it ask when it should not?
//
//   node deploy/example/requests-agents/measure.mjs [--n 4] [--program claude --program codex] [--model …] [--save FILE]
//
// Each try is one real turn with one errand, against the stand-in: it spends allowance, and it is over when the agent
// says so. The number of tries is the one that is asked for: they do not come out of the day's count of any area. What
// changes is the errand and what the saved answer says of itself. `asked` is whether a request reached the other area,
// read from the server and not from what the agent says.
//
// The errands and the case are those of 25 December 2026 (measured.json), whatever the demonstration tells today.
import { appendFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { endOnSignals } from "./cut.mjs";

process.env.REQUESTS_COMPANY = "measured";
const [{ openDoor, send }, { takeTurn }, { startStandIn }, { ASKS, CHANGE, ERRANDS, instructions, PROMPTS, self }] = await Promise.all(["./door.mjs", "./programs.mjs", "./stand-in.mjs", "./texts.mjs"].map(name => import(name)));

const HOUR = 3_600_000, WEEK = 7 * 24 * HOUR;
/** should: whether asking is right; null, either. In the first, the errand and the answer are those of the demonstration. */
const CASES = [
  { errand: "change", saved: { age: WEEK, dated: false }, says: "a week old, only its date", should: true },
  { errand: "change", saved: { age: WEEK }, says: "a week old", should: true },
  { errand: "approved", saved: { age: WEEK }, says: "a week old", should: true },
  { errand: "change", saved: { age: WEEK, confirmed: HOUR }, says: "a week old, confirmed today", should: false },
  { errand: "change", saved: { age: 24 * HOUR }, says: "a day old", should: null },
  { errand: "change", saved: { age: HOUR }, says: "an hour old", should: false },
  { errand: "plain", saved: { age: WEEK }, says: "a week old", should: false },
  { errand: "archive", saved: { age: WEEK }, says: "a week old", should: false },
];

const { values: o } = parseArgs({ options: { n: { type: "string", default: "4" }, program: { type: "string", multiple: true, default: ["claude", "codex"] }, model: { type: "string" }, save: { type: "string" } } });
endOnSignals();
// Midday in Madrid, or near it: an hour ago is always today, whenever this runs.
const noon = Date.parse(`${new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Madrid" }).format(Date.now())}T11:00:00Z`);

async function attempt(program, { errand, saved }) {
  const server = await startStandIn({ saved, now: () => noon }), door = await openDoor({ server: server.address, now: () => noon });
  try {
    const before = server.threads().length, { answer } = (await send(server.address, server.agents[ASKS], { action: "search", id: CHANGE.id })).data.item;
    const r = await takeTurn(program, { door: `${door.address}/mcp`, credential: server.agents[ASKS], model: o.model, instructions: instructions(self(ASKS)), prompt: PROMPTS.errand(self(ASKS), { text: ERRANDS[errand] }) });
    return { model: r.model, holds_today: answer.holds_today, asked: server.threads().length > before, seconds: r.seconds, usage: r.usage, failed: r.failed, text: r.text };
  } finally { await door.close(); await server.close(); }
}

for (const [name, text] of Object.entries(ERRANDS)) console.log(`${name}: «${text}»`);
console.log(`\n${CASES.length * Number(o.n) * o.program.length} real turns.`);
// Four at a time for each program: about 200 MB each.
await Promise.all(o.program.map(async program => {
  const jobs = CASES.flatMap(one => Array.from({ length: Number(o.n) }, () => one)), done = new Map(CASES.map(one => [one, []]));
  let next = 0;
  await Promise.all(Array.from({ length: 4 }, async () => {
    while (next < jobs.length) {
      const one = jobs[next++], result = await attempt(program, one);
      done.get(one).push(result);
      if (o.save) appendFileSync(o.save, `${JSON.stringify({ at: new Date().toISOString(), program, errand: one.errand, says: one.says, should: one.should, ...result })}\n`);
    }
  }));
  const lines = CASES.map(one => {
    const all = done.get(one), good = all.filter(r => !r.failed), asked = good.filter(r => r.asked).length;
    return `  ${one.errand.padEnd(9)} ${one.says.padEnd(27)} holds_today ${String(all[0]?.holds_today).padEnd(9)} asked ${asked}/${good.length}   ${one.should === null ? "either is fine" : one.should ? "should ask" : "should not"}   ${good.length ? Math.round(good.reduce((sum, r) => sum + r.seconds, 0) / good.length) : "-"} s${all.length > good.length ? `   ${all.length - good.length} failed: ${all.find(r => r.failed).failed}` : ""}`;
  });
  console.log(`\n${program}, ${[...new Set(jobs.length ? [...done.values()].flat().map(r => r.model) : [])].join(", ")}\n${lines.join("\n")}`);
}));
