// How a change that an agent prepared ended, for the agent of its person (agent-home.mjs, oiksys.agent-home.v1): **what the page says of it** (mail-reply.js, proposals.js), and nobody
// is named: who it was for is told apart, to whoever may know it. One of a person and of no client has its words in es-proposals.js, also without its letter in front: a new kind of it needs nothing here.
import { counted, endOf } from "./agent-record.mjs";
import D from "../public/_frame/v1/es-agent-record.js";
import { kindOf, messageKind } from "../public/_frame/v1/es-proposals.js";
import { endingOf, whyOf } from "../public/_frame/v1/proposals-model.js";

/**
 * `result`, once all of it has ended, and `why`, what stopped what was not done. **Of what nobody knows there is no `why`:** it would pass for something that was not done, and it would be done twice.
 * @param {{ operation: string, personal: boolean, program: string, bot?: boolean, parts: { things: number, state: string | null, outcome: string[] | null, reason: string | null }[] }} change
 *   `personal`: it is of no client. `bot`: it leaves by the bot of the company. `program`: how the one where it goes is called
 * @returns {{ result?: string, why?: string }}
 */
export function endingFor({ operation, personal, program, bot = false, parts }) {
  const over = parts.filter(({ state }) => ["done", "stopped"].includes(state)), all = over.length > 0 && over.length === parts.length, kind = kindOf(operation);
  if (personal) {
    if (!all) return {};
    const { said, why } = endingOf(kind.unknown ? kind : messageKind({ program, from: bot, account: null, where: null }), over[0]);
    return { result: said, why };
  }
  const left = over.find(({ state, outcome, reason }) => state === "stopped" && reason && outcome?.includes("none")), why = left && whyOf(operation, left.reason, { leaves: program });
  if (!all) return { why };
  const each = over.map(({ things, outcome }) => ({ things, over: true, ...counted(outcome ?? Array(things).fill("unknown")) })), sum = key => each.reduce((n, one) => n + one[key], 0), unknown = sum("unknown");
  const result = D.result[endOf(each)]({ change: operation, personal, app: program, things: sum("things"), made: sum("made"), unknown });
  return { result: unknown ? `${result}. ${kind.outcomes.unknown[1]}` : result, why };
}
