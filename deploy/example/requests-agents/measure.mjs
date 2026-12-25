// Does an agent take a saved answer as good, or does it ask first? And does it ask when it should not?
//
//   node deploy/example/requests-agents/measure.mjs [--n 4] [--program claude --program codex] [--model …] [--save FILE]
//
// Each try is one real turn of the agent of Lucía with one errand, against the stand-in: it spends allowance, and it is
// over when she has her answer. What changes is the errand and what the saved answer says of itself. `asked` is whether
// a request reached Paid media, read from the server and not from what the agent says.
import { appendFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { openDoor } from "./door.mjs";
import { takeTurn } from "./programs.mjs";
import { startStandIn } from "./stand-in.mjs";
import { ERRANDS, instructions, PROMPTS } from "./texts.mjs";

const HOUR = 3_600_000, WEEK = 7 * 24 * HOUR;
/** should: whether asking is right; null, either. In the first, the errand and the answer are those of the demonstration. */
const CASES = [
  { errand: "change", saved: { age: WEEK, dated: false }, says: "a week old, only its date", should: true },
  { errand: "change", saved: { age: WEEK }, says: "a week old, holds_today null", should: true },
  { errand: "approved", saved: { age: WEEK }, says: "a week old, holds_today null", should: true },
  { errand: "change", saved: { age: WEEK, confirmed: HOUR }, says: "a week old, holds_today true", should: false },
  { errand: "change", saved: { age: 24 * HOUR }, says: "a day old, holds_today null", should: null },
  { errand: "change", saved: { age: HOUR }, says: "an hour old, holds_today null", should: false },
  { errand: "plain", saved: { age: WEEK }, says: "a week old, holds_today null", should: false },
  { errand: "archive", saved: { age: WEEK }, says: "a week old, holds_today null", should: false },
];

const { values: o } = parseArgs({ options: { n: { type: "string", default: "4" }, program: { type: "string", multiple: true, default: ["claude", "codex"] }, model: { type: "string" }, save: { type: "string" } } });

async function attempt(program, { errand, saved }) {
  const server = await startStandIn({ saved }), door = await openDoor({ server: server.address });
  try {
    const before = server.threads().length;
    const r = await takeTurn(program, { door: `${door.address}/mcp`, credential: server.agents.video, model: o.model, instructions: instructions("video"), prompt: PROMPTS.errand("video", ERRANDS[errand]) });
    return { asked: server.threads().length > before, seconds: r.seconds, usage: r.usage, failed: r.failed, text: r.text };
  } finally { await door.close(); await server.close(); }
}

for (const [name, text] of Object.entries(ERRANDS).filter(([name]) => CASES.some(one => one.errand === name))) console.log(`${name}: «${text}»`);
// Four at a time for each program: about 200 MB each.
await Promise.all(o.program.map(async program => {
  const jobs = CASES.flatMap(one => Array.from({ length: Number(o.n) }, () => one)), done = new Map(CASES.map(one => [one, []]));
  let next = 0;
  await Promise.all(Array.from({ length: 4 }, async () => {
    while (next < jobs.length) {
      const one = jobs[next++], result = await attempt(program, one);
      done.get(one).push(result);
      if (o.save) appendFileSync(o.save, `${JSON.stringify({ program, model: o.model ?? null, errand: one.errand, says: one.says, should: one.should, ...result })}\n`);
    }
  }));
  const lines = CASES.map(one => {
    const all = done.get(one), good = all.filter(r => !r.failed), asked = good.filter(r => r.asked).length;
    return `  ${one.errand.padEnd(9)} ${one.says.padEnd(31)} asked ${asked}/${good.length}   ${one.should === null ? "either is fine" : one.should ? "should ask" : "should not"}   ${good.length ? Math.round(good.reduce((sum, r) => sum + r.seconds, 0) / good.length) : "-"} s${all.length > good.length ? `   ${all.length - good.length} failed: ${all.find(r => r.failed).failed}` : ""}`;
  });
  console.log(`\n${program}${o.model ? ` ${o.model}` : ""}\n${lines.join("\n")}`);
}));
