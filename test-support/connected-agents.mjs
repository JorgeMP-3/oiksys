// The connector as the portal sees it (docs/contracts/oiksys-agent-connections-v1.md), in memory: which agents each person
// has connected, and how they are ended. For the tests, and to look at the pages with agents of nobody:
// `PORT=4396 node test-support/connected-agents.mjs`, with FAILS=down for a connector that does not answer.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { pathToFileURL } from "node:url";

export const AGENTS = { origin: "http://connector:8000", token: "t".repeat(40), address: "https://oiksys.example/mcp" };
const SCHEMA = "oiksys.agent-connections.v1", READS = { plane: "none", anuncios: "none", crm: "none", tableros: "none", context: "read", mcp: "read" };

/** `fails(method, path)` decides what happens to each request: "down", "lost" (done, and nobody hears it) or a Response. `now`, in seconds: when one ends. */
export function connector({ now = () => 1_800_000_500 } = {}) {
  const state = { connections: [], fails: () => null, asked: [] };
  const answer = (status, body) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  state.fetch = async (url, { method, headers, body, redirect }) => {
    const { origin, pathname } = new URL(url), path = pathname.replace("/internal/connections/v1/", "");
    assert.equal(origin, AGENTS.origin);
    assert.equal(headers.authorization, "Bearer " + AGENTS.token);
    assert.equal(redirect, "manual");
    state.asked.push(method + " " + path);
    const failure = state.fails(method, path);
    if (failure === "down") throw new TypeError("fetch failed");
    if (failure && failure !== "lost") return failure;
    const list = connections => answer(200, { schema_version: SCHEMA, connections });
    if (method === "GET") return list(path === "all" ? state.connections : state.connections.filter(one => "people/" + one.person_id === path));
    const { person_id, by } = JSON.parse(body), one = state.connections.find(found => path === found.id + "/end" && found.person_id === person_id);
    if (!one) return answer(404, { error: { code: "not_found" } });
    if (one.ended_at === null) Object.assign(one, { ended_at: now(), ended_by: by });
    if (failure === "lost") throw new TypeError("terminated");
    return answer(200, { schema_version: SCHEMA, connection: one });
  };
  /** A connection of that person, with the generation of now. */
  state.connect = async (db, person, own = {}) => {
    const [{ agents_generation }] = await db.query("SELECT agents_generation FROM oiksys_users WHERE id=$1", [person]);
    const one = { id: randomUUID(), person_id: person, agents_generation, program: "Claude Code", verified: false, goes_to: null, areas: { ...READS },
      allow_delete: false, created_at: 1_800_000_000, last_used_at: 1_800_000_100, ended_at: null, ended_by: null, ...own };
    state.connections.unshift(one);
    return one;
  };
  return state;
}

/** A company just installed, without any application, with the door for the agents open. `wire` is its connector and `people`, the identifiers of two. */
export async function companyWithAgents(t, options = {}) {
  const { justInstalled } = await import("./just-installed.mjs");
  const start = await justInstalled(t, { mcpUrl: AGENTS.address }), wire = connector();
  const company = await start({ ...options, config: { agents: AGENTS }, fetchImpl: wire.fetch });
  t.after(company.close);
  // The portal reads its installation once: nothing that reads it can be loaded before justInstalled().
  const { OWNER, ANA } = await import("./tools.mjs");
  return { ...company, wire, people: { owner: OWNER, other: ANA } };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const closers = [], company = await companyWithAgents({ after: fn => closers.push(fn) }, { port: Number(process.env.PORT ?? 4396), host: process.env.HOST });
  const at = days => Math.floor(Date.now() / 1000) - days * 86_400;
  const { db, wire, people } = company;
  await wire.connect(db, people.owner, { program: "ChatGPT", verified: true, goes_to: "chat.example", created_at: at(40), last_used_at: at(9), ended_at: at(8), ended_by: "person" });
  await wire.connect(db, people.other, { program: "Codex", created_at: at(2), last_used_at: null });
  await wire.connect(db, people.owner, { created_at: at(12), last_used_at: at(0) });
  if (process.env.FAILS) wire.fails = () => process.env.FAILS;
  console.log(`A company with agents: ${company.address}/  (its owner; the other person, /__entrar?quien=empleado. Stop with Ctrl+C)`);
  const stop = async () => { for (const close of closers.reverse()) await close(); process.exit(0); };
  process.once("SIGINT", stop); process.once("SIGTERM", stop);
}
