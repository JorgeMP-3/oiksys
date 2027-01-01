// «Mi perfil» → «Tu agente», without a browser: what is understood of GET /api/bff/v1/agents (oiksys.agent-connections.v1),
// what each agent may do in words, the line that connects one, and the companies that have nothing of it.
import assert from "node:assert/strict";
import test from "node:test";
import { LINES, agentOf, agentsView, endedNow, lacksMail, mayDo, missing, serverName } from "../public/_frame/v1/agents-model.js";
import T from "../public/_frame/v1/es-profile.js";
import { profilePage } from "../src/render-profile.mjs";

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
  assert.equal(may({ context: "read" }), "Lo que sabemos de tus clientes: ver. No puede cambiar ni borrar nada.");
  assert.equal(may({ context: "write", mcp: "write" }), "Lo que sabemos de tus clientes: ver y preparar preguntas y respuestas. No puede enviar, aprobar, cambiar ni borrar nada.");
  assert.equal(may({ context: "write", plane: "write", mcp: "write" }, true), "Plane: ver, cambiar y borrar · Lo que sabemos de tus clientes: ver y preparar preguntas y respuestas. Nunca más que tú.");
  assert.equal(may({ context: "write" }), "Lo que sabemos de tus clientes: ver. No puede cambiar ni borrar nada.");
  // With permissions written under it, it says that the rest is there.
  assert.equal(mayDo({ areas: { ...READS, context: "write", mcp: "write" }, deletes: false, reads: [{}] }), "Lo que sabemos de tus clientes: ver y preparar preguntas y respuestas. Para lo demás necesita tu permiso. No puede enviar, aprobar, cambiar ni borrar nada.");
  // Every call also asks for `mcp`: with that one only to read, nothing can be changed.
  assert.equal(may({ plane: "write" }, true), "Plane: ver. No puede cambiar ni borrar nada.");
  assert.equal(may({ plane: "write", mcp: "none" }), T.agent.door.notAllowed);
  assert.equal(may({ plane: "write", mcp: "write" }, true, false), T.agent.door.nothing);
});

test("one press gives what is not allowed yet in its group, and reading one's mail never goes among other things", () => {
  const line = (id, own = {}) => ({ id, purpose: id, allowed: false, ...own }), of = (...rows) => missing(rows).map((read) => read.id);
  const tasks = line("plane-tasks.mine@1"), next = line("appointments.next@1"), mail = line("mail.written-by@1");
  assert.deepEqual(of(tasks, line("oiksys-pages.draft@1"), next), ["plane-tasks.mine@1", "appointments.next@1"]);
  assert.deepEqual(of(tasks, mail, next), ["plane-tasks.mine@1", "appointments.next@1"]);
  assert.deepEqual(of(tasks, line("mail.recent@1"), line("slack.recent@1"), next), ["plane-tasks.mine@1", "appointments.next@1"]);
  assert.deepEqual(of(tasks, line("plane-tasks.team@1"), line("oiksys-activity.read@1"), next), ["plane-tasks.mine@1", "appointments.next@1"]);
  assert.deepEqual(of({ ...tasks, allowed: true }, mail, next), ["appointments.next@1"]);
  assert.deepEqual(of({ ...tasks, allowed: true }, mail, { ...next, allowed: true }), []);
  // Another version of that reading, or another one of the mail, goes apart too, and so does one that nobody can name.
  assert.deepEqual(of(tasks, next, line("mail.written-by@2"), line("mail.search@1"), line(undefined)), ["plane-tasks.mine@1", "appointments.next@1"]);
  // An answer or a new letter are only prepared, and wait for a yes of their own.
  assert.deepEqual(of(line("mail.reply@1", { proposal: true }), line("mail.write@1", { proposal: true })), ["mail.reply@1", "mail.write@1"]);
  // With one thing in the group, its own button is already one press.
  assert.deepEqual([of(tasks), of(tasks, mail), of(mail), of()], [[], [], [], []]);
  assert.deepEqual([1, 5].map(T.agent.door.allowAll), ["Permitir el que falta", "Permitir los cinco que faltan"]);
});

test("an answer to a letter is of no use until its person lets the agent read the mail, and its line says so", () => {
  const line = (id, own = {}) => ({ id, purpose: id, allowed: true, ...own }), reply = line("mail.reply@1", { proposal: true }), mail = line("mail.written-by@1");
  const lacks = (read, ...others) => lacksMail(read, [read, ...others]);
  assert.deepEqual([lacks(reply, { ...mail, allowed: false }), lacks(reply), lacks(reply, mail)], [true, true, false]);
  // Not while it is not allowed, nor when the company has turned the mail off. A new letter does not need it, nor anything else.
  assert.deepEqual([lacks({ ...reply, allowed: false }), lacks({ ...reply, disabled: "Buzón" }), lacks(line("mail.write@1", { proposal: true })), lacks(line("plane-tasks.finish@2", { proposal: true })), lacks(line(undefined))], [false, false, false, false, false]);
});

test("the line to paste has nothing that a terminal reads as something else", () => {
  assert.deepEqual(["Taller Veta", "Gestoría Alameda", "L'Àrea · 7", "株式会社", "Ñ", "a".repeat(60)].map(serverName), ["taller-veta", "gestoria-alameda", "l-area-7", "oiksys", "n", "a".repeat(40)]);
  const line = (id) => LINES[id][1]("taller-veta", "https://agentes.example/mcp");
  assert.equal(line("claude"), "claude mcp add --scope user --transport http taller-veta https://agentes.example/mcp; claude mcp logout taller-veta; claude mcp login taller-veta");
  assert.equal(line("codex"), "codex mcp add taller-veta --url https://agentes.example/mcp");
  for (const address of ["http://agentes.example/mcp", "https://agentes.example/mcp;id", "https://agentes.example/$(id)", "https://agentes.example/a b", "https://u:p@agentes.example/mcp", "https://agentes.example/mcp?x=1&y"])
    assert.equal(kind(200, answer({ address })), "down", address);
});

test("the page writes nothing of the agents, which the session says, and names no tool of any role", () => {
  const matrix = {
    roles: [{ id: "studio", label: "Estudio", access: { studio: "full", crm: "full" }, menu: ["home", "clients", "tool:nominas", "studio", "crm"] }],
    sections: [{ id: "home", label: "Inicio" }, { id: "studio", label: "Piezas" }, { id: "crm", label: "CRM" }],
    administrators: [],
  };
  const html = profilePage({ site: { installation: { name: "Taller Veta" }, mcpUrl: "https://agentes.example/mcp" }, lockup: "", local: true, guides: false, matrix });
  assert.doesNotMatch(html, /agentes\.example|tool:|nominas|Piezas/);
  const about = JSON.parse(html.match(/data-ok-profile="([^"]*)"/)[1].replaceAll("&quot;", '"').replaceAll("&#39;", "'").replaceAll("&amp;", "&"));
  assert.deepEqual([about.company, about.guides, about.roles[0].menu], ["Taller Veta", null, ["Inicio", "clients", "CRM"]]);
  // What the page says of the agents names nothing that a company without applications does not have.
  const words = JSON.stringify(T.agent.door, (_, value) => (typeof value === "function" ? value(value === T.agent.door.stopped ? ["Codex"] : "Codex", "ayer") : value));
  assert.doesNotMatch(words, /Plane|WhatsApp|Anuncios|CRM|Tableros|MCP|undefined/);
});
