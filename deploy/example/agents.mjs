// The agents of the example company: no program is connected, and what each one is and has read is invented. The connector is the one
// of the tests, in memory. What they read is written again at each start, with its hours counted from there.
import { AGENTS, connector } from "../../test-support/connected-agents.mjs";
import { TIME_ZONE } from "../../src/installation.mjs";
import { ids } from "./directory.mjs";

export { AGENTS };
const MINUTE = 60_000, DAY = 86_400_000;
const uuid = (n) => `00000000-0000-4000-8000-0000000009${String(n).padStart(2, "0")}`;
const BEAS = uuid(1), LUIS = uuid(2), BEFORE = uuid(3);
/** A question that Bea asked, her agent read and she withdrew: no other page shows it. What is kept from one start to the next leaves it out (kept.mjs). */
export const INVENTED_QUESTION = uuid(10);

const seconds = (at) => Math.floor(at / 1000);
const hourOf = (at, options) => Number(new Intl.DateTimeFormat("en-GB", { timeZone: TIME_ZONE, hourCycle: "h23", ...options }).format(at));
/** How long ago the day of the company began, on the clock. */
const intoDay = (at) => hourOf(at, { hour: "numeric" }) * 60 * MINUTE + hourOf(at, { minute: "numeric" }) * MINUTE + at % MINUTE;

/** The connector, and `fill`, which connects the agents and writes what they read once the people and the clients are there. */
export function inventedAgents(now = Date.now) {
  const wire = connector({ now: () => seconds(now()) });
  async function fill(db, clients) {
    const at = now(), [hotel, optician, bakery] = clients.map((one) => one.id);
    // Today, and never before midnight nor later than now: just after it, all of it is in the first minute of the day.
    const today = (minutes) => at - Math.min(minutes * MINUTE, intoDay(at)), before = (days, hour, minute = 0) => at - intoDay(at) - days * DAY + (hour * 60 + minute) * MINUTE;
    await wire.connect(db, ids.bea, { id: BEAS, program: "Claude Code", created_at: seconds(at - 20 * DAY), last_used_at: seconds(today(25)) });
    await wire.connect(db, ids.luis, { id: BEFORE, program: "Codex", created_at: seconds(at - 40 * DAY), last_used_at: seconds(before(6, 16, 5)), ended_at: seconds(before(5, 9, 30)), ended_by: "person" });
    await wire.connect(db, ids.luis, { id: LUIS, program: "ChatGPT", verified: true, goes_to: "chat.example", created_at: seconds(at - 5 * DAY), last_used_at: seconds(before(1, 17, 48)) });
    const read = (person, connection, program, client, ...moments) => Promise.all(moments.map((moment) => db.run(
      "INSERT INTO oiksys_context_reads (person_id, connection_id, program, client_id, versions, at) VALUES ($1, $2, $3, $4, '[]', $5)", [person, connection, program, client, moment])));
    await read(ids.bea, BEAS, "Claude Code", bakery, today(70), today(41), today(25));
    await read(ids.bea, BEAS, "Claude Code", optician, before(2, 11, 20));
    await read(ids.bea, BEAS, "Claude Code", hotel, before(4, 10, 5), before(4, 12, 34));
    await read(ids.luis, LUIS, "ChatGPT", hotel, before(1, 9, 15), before(1, 17, 48));
    await read(ids.luis, BEFORE, "Codex", bakery, before(6, 16, 5));
    await db.run("INSERT INTO oiksys_requests (id, kind, client_id, area, question, asked_by, asked_at, deleted_at) VALUES ($1, 'question', $2, 'management', NULL, $3, $4, $5)",
      [INVENTED_QUESTION, optician, ids.bea, before(3, 13, 10), before(1, 10, 2)]);
    for (const [action, connection, moment] of [["asked", null, before(3, 13, 10)], ["read", BEAS, before(2, 11, 24)], ["deleted", null, before(1, 10, 2)]])
      await db.run("INSERT INTO oiksys_request_log (request_id, action, person, connection, program, at) VALUES ($1, $2, $3, $4, $5, $6)", [INVENTED_QUESTION, action, ids.bea, connection, connection && "Claude Code", moment]);
  }
  return { wire, fill };
}
