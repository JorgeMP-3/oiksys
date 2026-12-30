// OikSys frame v1 · what the agents have read of a client, without the DOM (oiksys.agent-reads.v1): a line for each day, agent and
// client, in Mi perfil, those of one's own (GET /api/bff/v1/agent-reads), and in the record of Administración, everybody's (GET
// /api/admin/agent-reads). An answer that is not understood is "down", never «nobody has read anything».
import { programName } from "./agents-model.js";

export const AGENT_READS = "/api/bff/v1/agent-reads", EVERYBODYS = "/api/admin/agent-reads";
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const count = (value) => Number.isSafeInteger(value) && value >= 0, moment = (value) => typeof value === "string" && !Number.isNaN(Date.parse(value));
const clientOf = (one) => (typeof one?.id === "string" && typeof one.name === "string" ? { id: one.id, name: one.name } : null);
const personOf = (one) => (typeof one?.id === "string" ? { id: one.id, name: typeof one.display_name === "string" ? one.display_name : "" } : null);
const agentOf = (one) => (typeof one?.id === "string" && typeof one.program === "string" ? { id: one.id, program: programName(one.program) } : null);

function lineOf(one) {
  const agent = agentOf(one?.agent), client = clientOf(one?.client);
  return agent && client && DAY.test(one.day) && count(one.known) && count(one.questions) && one.known + one.questions > 0 && moment(one.last_at)
    ? { day: one.day, agent, client, known: one.known, questions: one.questions, last: one.last_at, person: personOf(one.person) } : null;
}
/** What the page shows for a read, { status, body } with status 0 when there was no answer: "hidden" (not for this person, or a server
 * from before), "down" or "ready". `total`: how many lines there are, when not all of them come. */
export function readsOf(read) {
  if ([403, 404].includes(read?.status)) return { kind: "hidden", lines: [], total: 0, agents: [], clients: [] };
  const { schema_version: schema, lines, total, agents = [], clients = [] } = read?.status === 200 ? read.body ?? {} : {}, down = { kind: "down", lines: [], total: 0, agents: [], clients: [] };
  if (schema !== "oiksys.agent-reads.v1" || !Array.isArray(lines) || !count(total) || !Array.isArray(agents) || !Array.isArray(clients)) return down;
  const all = { lines: lines.map(lineOf), agents: agents.map((one) => { const agent = agentOf(one); return agent && moment(one.last_at) ? { ...agent, person: personOf(one.person), last: one.last_at } : null; }), clients: clients.map(clientOf) };
  return Object.values(all).some((list) => list.includes(null)) ? down : { kind: "ready", total, ...all };
}
/** The name of an agent, as every page draws it. Any program can say any name, a whole sentence too: between quotes that it cannot close, it reads as a name. */
export const quoted = (program) => `«${program.replace(/[«»≪≫⟪⟫《》]/gu, "'")}»`;
/**
 * What tells apart the agents of one person that have the same name, by the id of each one: connecting a program again makes another agent.
 * `sinceOf(id)`: since when it is connected, in words, or nothing when it is not known. When that is not enough, a number too, which stays
 * while the same ones are there. An agent that shares its name with nobody has nothing here.
 */
export function twins(agents, sinceOf = () => "") {
  const alike = new Map(), apart = new Map(), nameOf = (one) => JSON.stringify([one.program, one.person?.name ?? ""]);
  for (const one of new Map(agents.map((agent) => [agent.id, agent])).values()) alike.set(nameOf(one), [...(alike.get(nameOf(one)) ?? []), { id: one.id, since: sinceOf(one.id) || "" }]);
  for (const own of alike.values()) {
    if (own.length < 2) continue;
    const enough = new Set(own.map((one) => one.since).filter(Boolean)).size === own.length;
    own.sort((a, b) => (a.id < b.id ? -1 : 1)).forEach(({ id, since }, i) => apart.set(id, { since, number: enough ? null : i + 1 }));
  }
  return apart;
}
/** The address of everybody's, with the agent and the client that were chosen. */
export function everybodysAt({ agent, client }) {
  const chosen = new URLSearchParams(Object.entries({ agent, client }).filter(([, value]) => value));
  return EVERYBODYS + (chosen.size ? "?" + chosen : "");
}
