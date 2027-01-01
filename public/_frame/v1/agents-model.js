// OikSys frame v1 · Mi perfil → «Tu agente», without the DOM: the agents a person has connected (GET
// /api/bff/v1/agents, oiksys.bff-agents.v1 in docs/contracts/oiksys-agent-connections-v1.md) and the line that connects one.
// Nothing here guesses: an answer that is not understood is "down", never a list without agents.
import P from "./es-profile.js";
import { longMoment } from "./work-dates.js";

export const AGENTS = "/api/bff/v1/agents";
const t = P.agent.door, LEVELS = ["none", "read", "write"];
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
// The address goes in a line that a person pastes in a terminal: nothing that a terminal reads as something else.
const ADDRESS = /^https:\/\/[a-z0-9.-]+(?::\d+)?\/[\w./~-]*$/i;
const moment = (value) => value === null || (Number.isSafeInteger(value) && value >= 0);

// Any program can say any name. What cannot be seen in it, or turns the text around it, goes, and so does what is too long to
// read; and a name of nothing else is still an agent that can be disconnected.
export const programName = (program, limit = 80) => {
  const letters = [...program.replace(/\s+/gu, " ").replace(/[\p{C}\p{Default_Ignorable_Code_Point}\u2800]/gu, "")
    .replace(/(\p{M}{2})\p{M}+/gu, "$1").trim()];
  return letters.length > limit ? letters.slice(0, limit - 1).join("") + "…" : letters.join("") || t.unnamed;
};

/** An agent of the answer, or null when it is not as the contract says. */
export function agentOf(value) {
  const { id, program, verified, goes_to: goesTo, areas, allow_delete: deletes, created_at: since, last_used_at: used, connected, ended_at: ended, ended_by: by } = value ?? {};
  const good = UUID.test(id) && typeof program === "string" && typeof verified === "boolean" && (goesTo === null || typeof goesTo === "string")
    && areas && typeof areas === "object" && Object.values(areas).every((level) => LEVELS.includes(level)) && typeof deletes === "boolean"
    && Number.isSafeInteger(since) && moment(used) && typeof connected === "boolean" && moment(ended) && (connected ? ended === null : by === null || typeof by === "string");
  const choices = (rows, proposal) => Array.isArray(rows) ? rows.filter(r => Boolean(r?.proposal) === proposal && typeof r?.purpose === "string"
    && (r.id === undefined || typeof r.id === "string")
    && (r.app === undefined || typeof r.app === "string" && r.app.length > 0)
    && (r.disabled === undefined || typeof r.disabled === "string" && r.disabled.length > 0)
    && typeof r.allowed === "boolean" && typeof r.stamp === "string" && /^[a-f0-9]{64}$/.test(r.stamp)) : [];
  const reads = [...choices(value?.reads, false), ...choices(value?.proposals, true)];
  return good ? { ...(reads.length ? { reads } : {}), id, program: programName(program), verified, goesTo, areas, deletes, since, used, connected, ended, by } : null;
}

/**
 * Reading one's mail, a client's channel or colleagues' tasks, or writing private pages needs a separate yes. An operation starts with the name of its application, and one
 * without a name does not go among others either.
 */
export const apart = ({ id, proposal }) => !proposal && (typeof id !== "string" || id.startsWith("oiksys-activity.") || id.startsWith("mail.") || id.startsWith("oiksys-pages.") || id === "slack.recent@1" || id.startsWith("plane-tasks.team@"));
const given = (reads, name) => reads.some((read) => read.allowed && read.id?.startsWith(name + "@"));
/** An answer to a letter that is allowed, by whoever has not let their agent read the mail: it is not offered to the agent until then (`list` in app-reads.mjs). */
export const lacksMail = ({ id, allowed, disabled }, reads) => allowed && !disabled && id?.startsWith("mail.reply@") === true && !given(reads, "mail.written-by");
/**
 * What the button of a group gives, of what is written in it: what is not allowed yet and does not go apart. With only one thing in the group
 * there is nothing to give at once, and its own button is that one press.
 */
export function missing(rows) {
  const together = rows.filter((read) => !apart(read));
  return together.length > 1 ? together.filter((read) => !read.allowed) : [];
}

/** Keep the programs apart even if two applications have the same visible name. An older server may only name the operation. */
export function programsOf(rows) {
  const programs = new Map();
  for (const row of rows) {
    const id = row.id?.split(".")[0] || row.stamp;
    if (!programs.has(id)) programs.set(id, { id, name: t.program(id, row.app ?? row.disabled ?? id), rows: [] });
    programs.get(id).rows.push(row);
  }
  return [...programs.values()];
}

/**
 * What the page shows for a read, { status, body } with status 0 when there was no answer: "hidden" (the door is closed, or
 * a guest), "down" (it is not known) or "ready", with the ones connected apart from the ones that ended.
 */
export function agentsView(read) {
  if ([403, 404].includes(read?.status)) return { kind: "hidden" };
  const { schema_version: schema, address, may_connect: may, agents } = read?.status === 200 ? read.body ?? {} : {};
  if (schema !== "oiksys.bff-agents.v1" || typeof address !== "string" || !ADDRESS.test(address) || typeof may !== "boolean" || !Array.isArray(agents)) return { kind: "down" };
  const all = agents.map(agentOf);
  if (all.includes(null)) return { kind: "down" };
  return { kind: "ready", address, may, connected: all.filter((one) => one.connected), ended: all.filter((one) => !one.connected) };
}

/** Whether the answer of a DELETE says that this agent has ended. Anything else is not known, and the list is read again. */
export function endedNow(read, id) {
  const agent = read?.status === 200 ? agentOf(read.body?.agent) : null;
  return Boolean(agent) && agent.id === id && !agent.connected;
}

/**
 * What an agent may do, in a sentence. The areas are what its person allowed: only the ones allowed are named, so a company
 * is not told about an application it does not have, and none goes beyond `mcp`, which the connector asks for on every call.
 * `may`: the person may use agents now. `reads`: what is allowed apart, that the page writes under it.
 */
export function mayDo({ areas, deletes, reads }, may = true) {
  const rank = (area) => LEVELS.indexOf(areas[area] ?? "none"), top = rank("mcp");
  if (!may) return t.nothing;
  if (top === 0) return t.notAllowed;
  const level = (area) => ["none", "read", deletes ? "delete" : "write"][Math.min(rank(area), top)];
  const apps = Object.keys(areas).filter((area) => area !== "mcp" && rank(area) > 0);
  if (!apps.length) return t.alone[level("mcp")];
  const says = (area) => area === "context" && level(area) !== "read" ? t.asks : t.levels[level(area)], changes = apps.filter((area) => level(area) !== "read");
  const end = !changes.length ? t.onlyReads : changes.every((area) => area === "context") ? t.neverApproves : t.asYou;
  return `${apps.map((area) => `${(area === "context" ? t.known : P.can.apps[area]) ?? area}: ${says(area)}`).join(" · ")}. ${reads ? t.rest + " " : ""}${end}`;
}

/** When, as a person says it. The contract gives whole seconds. */
export const when = (seconds, now = new Date()) => longMoment(seconds * 1000, now);

/** The name the program keeps the company under: its own, in letters, digits and hyphens. */
export function serverName(company) {
  return String(company ?? "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40).replace(/-$/, "") || "oiksys";
}

/**
 * The line of each program, from its own help (Claude Code 2.1.358, Codex 0.180.0). `;` and not `&&`: PowerShell 5 does not
 * know the second one, and to connect again the first half says that it is already there and the second one goes on.
 * Claude Code asks for «user» to be in every folder. It keeps who it was here and does not register again, also when the
 * connector no longer knows it (a restored backup): `logout` makes it forget, and does no harm the first time. Codex signs
 * in by itself when it adds one, and registers each time.
 */
export const LINES = {
  claude: ["Claude Code", (name, address) => `claude mcp add --scope user --transport http ${name} ${address}; claude mcp logout ${name}; claude mcp login ${name}`],
  codex: ["Codex", (name, address) => `codex mcp add ${name} --url ${address}`],
};
