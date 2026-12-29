// «Mi perfil» → «Mi agente», without a browser: what is understood of GET /api/bff/v1/agents (oiksys.agent-connections.v1),
// what each agent may do in words, the line that connects one, and the companies that have nothing of it.
import assert from "node:assert/strict";
import test from "node:test";
import { LINES, agentOf, agentsView, endedNow, mayDo, serverName } from "../public/_frame/v1/agents-model.js";
import T from "../public/_frame/v1/es.js";
import { profilePage } from "../src/render-frame.mjs";

const ID = "00000000-0000-4000-8000-000000000001", READS = { plane: "none", anuncios: "none", crm: "none", tableros: "none", context: "none", mcp: "read" };
const agent = (own = {}) => ({ id: ID, program: "Codex", verified: false, goes_to: null, areas: READS, allow_delete: false, created_at: 1_800_000_000, last_used_at: null,
  connected: true, ended_at: null, ended_by: null, ...own });
const answer = (own = {}) => ({ schema_version: "oiksys.bff-agents.v1", address: "https://agentes.example/mcp", may_connect: true, agents: [agent()], ...own });
const kind = (status, body) => agentsView({ status, body }).kind;

test("what is not known is never a list without agents", () => {
  assert.deepEqual(agentsView({ status: 200, body: answer({ agents: [] }) }), { kind: "ready", address: "https://agentes.example/mcp", may: true, connected: [], ended: [] });
  for (const status of [0, 500, 502, 503]) assert.equal(kind(status, null), "down");
  // The door is closed, or a guest: nothing is shown.
  for (const status of [403, 404]) assert.equal(kind(status, null), "hidden");
  for (const broken of [null, {}, answer({ schema_version: "other" }), answer({ agents: null }), answer({ may_connect: undefined }), answer({ agents: [agent(), null] })]) assert.equal(kind(200, broken), "down", JSON.stringify(broken));
  for (const own of [{ id: "1" }, { program: null }, { verified: 1 }, { goes_to: 3 }, { areas: { mcp: "all" } }, { allow_delete: null }, { created_at: "ayer" }, { last_used_at: -1 }, { connected: "yes" }, { ended_at: 5 }])
    assert.equal(kind(200, answer({ agents: [agent(own)] })), "down", JSON.stringify(own));
});

test("an agent whose person lost the access is not connected, though nobody has written when it ended", () => {
  const view = agentsView({ status: 200, body: answer({ agents: [agent(), agent({ connected: false, ended_by: "access" })] }) });
  assert.deepEqual([view.connected.length, view.ended.length, view.ended[0].by, view.ended[0].ended], [1, 1, "access", null]);
});

test("it has ended only when the server says so of that same one", () => {
  const ended = agent({ connected: false, ended_at: 1_800_000_500, ended_by: "person" });
  assert.equal(endedNow({ status: 200, body: { agent: ended } }, ID), true);
  for (const [status, body] of [[200, { agent: agent() }], [200, {}], [200, null], [0, null], [503, null], [404, null], [200, { agent: { ...ended, id: ID.replace(/1$/, "2") } }]])
    assert.equal(endedNow({ status, body }, ID), false, JSON.stringify([status, body]));
});

test("a program gives itself any name: it cannot hide, nor turn the text around it, and it can be disconnected", () => {
  const name = (program) => agentOf(agent({ program })).program;
  assert.equal(name("  Claude\n\tCode "), "Claude Code");
  assert.equal(name("Cod\u202eex\u200b"), "Codex");
  assert.equal(name("\u200b\u202e "), "Programa sin nombre");
  assert.equal(name("<b>x</b>"), "<b>x</b>");
  assert.deepEqual([[...name("a".repeat(300))].length, name("a".repeat(300)).endsWith("…"), name("a".repeat(80)).length], [80, true, 80]);
});

test("what an agent may do names only what its person allowed, and never more than the connector lets through", () => {
  const may = (areas, deletes = false, now = true) => mayDo({ areas: { ...READS, ...areas }, deletes }, now);
  assert.equal(may({}), T.agent.door.alone.read);
  assert.match(may({}), /No puede cambiar ni borrar nada/);
  assert.equal(may({ plane: "write", anuncios: "read", mcp: "write" }), "Plane: ver y cambiar · Anuncios: ver. Nunca más que tú.");
  assert.equal(may({ plane: "write", anuncios: "read", mcp: "write" }, true), "Plane: ver, cambiar y borrar · Anuncios: ver. Nunca más que tú.");
  assert.equal(may({ context: "read" }), "Lo que sabemos: ver. No puede cambiar ni borrar nada.");
  assert.equal(may({ context: "write", mcp: "write" }), "Lo que sabemos: ver, preguntar a otras áreas y preparar respuestas. No puede aprobar, cambiar ni borrar nada.");
  assert.equal(may({ context: "write", plane: "write", mcp: "write" }, true), "Plane: ver, cambiar y borrar · Lo que sabemos: ver, preguntar a otras áreas y preparar respuestas. Nunca más que tú.");
  assert.equal(may({ context: "write" }), "Lo que sabemos: ver. No puede cambiar ni borrar nada.");
  // Every call also asks for `mcp`: with that one only to read, nothing can be changed.
  assert.equal(may({ plane: "write" }, true), "Plane: ver. No puede cambiar ni borrar nada.");
  assert.equal(may({ plane: "write", mcp: "none" }), T.agent.door.notAllowed);
  assert.equal(may({ plane: "write", mcp: "write" }, true, false), T.agent.door.nothing);
});

test("the line to paste has nothing that a terminal reads as something else", () => {
  assert.deepEqual(["Taller Veta", "Gestoría Alameda", "L'Àrea · 7", "株式会社", "Ñ", "a".repeat(60)].map(serverName), ["taller-veta", "gestoria-alameda", "l-area-7", "oiksys", "n", "a".repeat(40)]);
  const line = (id) => LINES[id][1]("taller-veta", "https://agentes.example/mcp");
  assert.equal(line("claude"), "claude mcp add --scope user --transport http taller-veta https://agentes.example/mcp; claude mcp logout taller-veta; claude mcp login taller-veta");
  assert.equal(line("codex"), "codex mcp add taller-veta --url https://agentes.example/mcp");
  for (const address of ["http://agentes.example/mcp", "https://agentes.example/mcp;id", "https://agentes.example/$(id)", "https://agentes.example/a b", "https://u:p@agentes.example/mcp", "https://agentes.example/mcp?x=1&y"])
    assert.equal(kind(200, answer({ address })), "down", address);
});

test("a company without the door has nothing of it, and one with it and without applications names none", () => {
  const page = (site, more) => profilePage({ site: { installation: { name: "Taller Veta" }, ...site }, lockup: "", local: true, guides: false, ...more });
  assert.doesNotMatch(page({}), /mi-agente|data-ok-agents|Mi agente/);
  // The sentence of the page names the agent only where there is something of it. With the door it is for the session to say.
  const lede = (html) => html.match(/data-ok-profile-lede>([^<]*)</)[1];
  assert.deepEqual([page({}), page({ mcpUrl: "https://agentes.example/mcp" }), page({}, { guides: true })].map(lede), [T.profile.lede, T.profile.lede, T.profile.ledeAgents]);
  assert.doesNotMatch(T.profile.lede, /agente/i);
  const html = page({ mcpUrl: "https://agentes.example/mcp" }), section = html.slice(html.indexOf('id="mi-agente"'), html.indexOf('id="ok-s-role"'));
  assert.match(section, /^id="mi-agente" aria-labelledby="ok-s-agent" data-ok-agents-only hidden>/);
  assert.match(section, /data-ok-agents="Taller Veta" hidden>/);
  // The script looks for its own place: a hidden part of the section with the guides where the company has them.
  assert.match(page({ mcpUrl: "https://agentes.example/mcp" }, { guides: true }), /id="mi-agente" aria-labelledby="ok-s-agent" data-ok-agents-guides>/);
  const words = JSON.stringify(T.agent.door, (_, value) => (typeof value === "function" ? value("Codex", "ayer") : value)) + section;
  assert.doesNotMatch(words, /Plane|WhatsApp|Anuncios|CRM|Tableros|MCP|undefined/);
});
