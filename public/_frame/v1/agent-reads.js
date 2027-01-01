// OikSys frame v1 · what the agents have read of a client, asked the applications for and proposed, without the DOM (oiksys.agent-reads.v1): in
// Mi perfil, those of one's own (GET /api/bff/v1/agent-reads), and in the record of Administración, everybody's (GET /api/admin/agent-reads). An
// answer that is not understood is "down", never «nobody has done anything». How it is told is in agent-record.js.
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
    ? { day: one.day, agent, client, known: one.known, questions: one.questions, last: one.last_at, at: one.last_at, person: personOf(one.person) } : null;
}
const STATES = new Set(["waiting", "doing", "discarded", "expired", "withdrawn", "done", "partly", "refused", "unknown"]);
const appOf = (one) => (typeof one?.id === "string" && typeof one.name === "string" ? { id: one.id, name: one.name } : null);
/** What was asked of an application in a day, always of the same clients. */
function askedOf(one) {
  const agent = agentOf(one?.agent), app = appOf(one?.app), clients = Array.isArray(one?.clients) ? one.clients.map(clientOf) : [];
  return agent && app && DAY.test(one.day) && clients.length && !clients.includes(null) && count(one.times) && one.times > 0 && moment(one.last_at)
    ? { day: one.day, agent, app, clients, times: one.times, at: one.last_at, person: personOf(one.person) } : null;
}
/** A change that an agent proposed. One whose state this page does not know is not understood: it would look as if it had been done, or not. */
function changeOf(one) {
  const agent = agentOf(one?.agent), app = appOf(one?.app), counts = ({ things, made, unknown }) => [things, made, unknown].every(count) && made + unknown <= things;
  const clients = Array.isArray(one?.clients) ? one.clients.map((client) => (clientOf(client) && counts(client) ? { ...clientOf(client), things: client.things, made: client.made, unknown: client.unknown } : null)) : [];
  if (!agent || !app || !clients.length || clients.includes(null) || !DAY.test(one.day) || !STATES.has(one.state) || typeof one.id !== "string" || typeof one.change !== "string" || ![one.prepared_at, one.at].every(moment) || one.yes_at !== null && !moment(one.yes_at)) return null;
  return { id: one.id, day: one.day, agent, app, clients, change: one.change, purpose: typeof one.purpose === "string" ? one.purpose : null, href: typeof one.href === "string" && /^https?:\/\//.test(one.href) ? one.href : null,
    to: personOf(one.to), for_you: one.for_you === true, prepared: one.prepared_at, yes: one.yes_at, state: one.state, ...(one.closed === true ? { closed: true } : {}), ...(one.changed === true ? { changed: true } : {}), ...(one.taken === true ? { taken: true } : {}), at: one.at, person: personOf(one.person) };
}
/**
 * What is only of the person who looks, as the rest is: the program where it was goes in the place of the client, with `program`, its identifier.
 * One reply or one message is one thing, that is there, is not, or nobody knows.
 */
const programIn = (app, own = {}) => ({ id: "app " + app.id, name: app.name, program: app.id, ...own });
function personalAskedOf(one) {
  const line = appOf(one?.app) && typeof one.read === "string" ? askedOf({ ...one, clients: [one.app] }) : null;
  return line && { ...line, clients: [programIn(line.app)], read: one.read, purpose: typeof one.purpose === "string" ? one.purpose : null };
}
function personalChangeOf(one) {
  const own = { things: 1, made: Number(one?.state === "done"), unknown: Number(one?.state === "unknown") }, line = appOf(one?.app) && one.state !== "partly" ? changeOf({ ...one, clients: [{ ...one.app, ...own }] }) : null;
  return line && { ...line, clients: [programIn(line.app, own)], personal: true };
}
/** One that waits, of a client that they do not see any more: how many things it was, and nothing of whom. */
function lostOf(one) {
  const line = count(one?.things) && one.things > 0 && one.state === "waiting" ? changeOf({ ...one, closed: true, clients: [{ id: "", name: "", things: one.things, made: 0, unknown: 0 }] }) : null;
  return line && { ...line, clients: [], things: one.things };
}
/** Two lists as one, the last ones first. Where one was cut the other one ends too: a day would look as if nothing else had happened. */
function together(...lists) {
  const when = (one) => Date.parse(one.at), from = Math.max(0, ...lists.filter(({ lines, total }) => total > lines.length).map(({ lines }) => (lines.length ? when(lines.at(-1)) : 0)));
  return { total: lists.reduce((all, { total }) => all + total, 0), lines: lists.flatMap(({ lines }) => lines).filter((one) => when(one) >= from).sort((a, b) => when(b) - when(a)) };
}
/** One of the lists that came after the first one. A server of before does not send them, and whoever administers does not get what is only of a person. */
const listOf = (list, each) => (list === undefined ? { lines: [], total: 0 } : Array.isArray(list?.lines) && count(list.total) ? { lines: list.lines.map(each), total: list.total } : { lines: [null], total: 0 });
const none = () => ({ lines: [], total: 0, asked: { lines: [], total: 0 }, changes: { lines: [], total: 0 }, agents: [], clients: [] });
/** What the page shows for a read, { status, body } with status 0 when there was no answer: "hidden" (not for this person, or a server
 * from before), "down" or "ready". `total`: how many lines there are, when not all of them come. */
export function readsOf(read) {
  if ([403, 404].includes(read?.status)) return { kind: "hidden", ...none() };
  const { schema_version: schema, lines, total, agents = [], clients = [], ...rest } = read?.status === 200 ? read.body ?? {} : {}, down = { kind: "down", ...none() };
  if (schema !== "oiksys.agent-reads.v1" || !Array.isArray(lines) || !count(total) || !Array.isArray(agents) || !Array.isArray(clients)) return down;
  const all = { lines: lines.map(lineOf), agents: agents.map((one) => { const agent = agentOf(one); return agent && moment(one.last_at) ? { ...agent, person: personOf(one.person), last: one.last_at } : null; }), clients: clients.map(clientOf) };
  const asked = listOf(rest.asked, askedOf), changes = listOf(rest.changes, changeOf), { personal = {} } = rest, gone = rest.changes?.lost,
    own = [listOf(personal?.asked, personalAskedOf), listOf(personal?.changes, personalChangeOf), listOf(gone && { lines: gone, total: gone.length }, lostOf)];
  if (personal === null || [...Object.values(all), asked.lines, changes.lines, ...own.map(({ lines: each }) => each)].some((list) => list.includes(null))) return down;
  return { kind: "ready", total, ...all, asked: together(asked, own[0]), changes: together(changes, own[1], own[2]) };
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
