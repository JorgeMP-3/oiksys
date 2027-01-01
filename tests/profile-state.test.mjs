// Mi perfil without a screen: what it reads, what it writes and what it says when it goes wrong.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createProfile } from "../public/_frame/v1/profile-state.js";
import { placesOf } from "../public/_frame/v1/profile-rows.js";

const refusal = (status) => Object.assign(new Error("http_" + status), { status });
/** `answers`: what each address says, a body or a status. Every write is kept in `sent`. */
function page({ search = "", about = {}, capabilities = { personal_tokens: true }, answers = {}, write = () => ({ status: 200, body: {} }) } = {}) {
  const sent = [], reads = [], place = { search }, all = { "/api/profile": { profile: null }, "/api/bff/v1/my-clients": { clients: [] },
    "/api/bff/v1/personal-tokens": { tokens: [], tokens_next: null, audit: [], audit_next: null }, ...answers };
  const profile = createProfile({ about: { local: false, guides: [], ...about }, session: async () => ({ user: { role: "paid" }, capabilities }),
    read: async (url) => { reads.push(url); const said = all[url]; if (said === undefined || typeof said === "number") throw refusal(said ?? 404); return typeof said === "function" ? said() : said; },
    send: async (url, body, method = "POST") => { sent.push([method, url, body]); return write(method, url, body); },
    address: { search: () => place.search, push: (query) => { place.search = query; }, replace: (query) => { place.search = query; } } });
  return { profile, sent, reads, place, all };
}

test("each part opens in the address, and one that does not exist is the list", () => {
  const { profile, place } = page({ search: "?ver=puesto&x=1" });
  assert.equal(profile.state().open, "puesto");
  profile.go(null);
  assert.deepEqual([place.search, profile.state().open, profile.state().focus.key], ["?x=1", null, "puesto"]);
  assert.equal(page({ search: "?ver=otra" }).profile.state().open, null);
});

test("a company without Plane is not asked for what it does not have", async () => {
  const { profile, reads } = page({ about: { local: true, guides: null } });
  await profile.start();
  assert.deepEqual(reads.filter((url) => /tokens|whatsapp/.test(url)), []);
  assert.equal(profile.state().keys.kind, "off");
});

test("the access tokens are asked for only where the installation has them", async () => {
  const asked = async (capabilities) => { const { profile, reads } = page({ capabilities }); await profile.start(); return [profile.state().keys.kind, reads.includes("/api/bff/v1/personal-tokens")]; };
  assert.deepEqual([await asked({}), await asked({ personal_tokens: true })], [["off", false], ["ready", true]]);
});

test("what cannot be read is never a no", async () => {
  const { profile } = page({ answers: { "/api/profile": 503, "/api/bff/v1/profile-permissions": 503, "/api/bff/v1/my-clients": 503, "/api/bff/v1/personal-tokens": 503 } });
  await profile.start();
  const { profile: own, can, clients, keys } = profile.state();
  assert.deepEqual([own.kind, can.kind, clients.kind, keys.kind], ["down", "down", "down", "down"]);
});

test("only an older portal without profile permissions falls back to the scopes alone", async () => {
  const overview = "/api/bff/v1/profile-permissions", scopes = "/api/bff/v1/my-permissions";
  for (const status of [404, 403, 503]) {
    const { profile, reads } = page({ answers: { [overview]: status, [scopes]: { schema_version: "oiksys.bff-my-permissions.v1", apps: [] } } });
    await profile.start();
    assert.equal(reads.includes(scopes), status === 404);
    assert.equal(profile.state().can.kind, status === 404 ? "ready" : status === 403 ? "hidden" : "down");
  }
});

test("one stopped proposal can be discarded once, never approved, and the decision is read back", async () => {
  let complete;
  const { profile, sent } = page({ write: () => new Promise(resolve => { complete = resolve; }) });
  const row = { id: "p1", title: "Preparar la visita", list: { disabled: true } };
  const action = profile.discard(row);
  assert.equal(await profile.discard(row), false);
  assert.deepEqual(sent, [["POST", "/api/bff/v1/proposals", { id: "p1", decision: "discard" }]]);
  complete({ status: 409 });
  assert.equal(await action, false);
  assert.equal(profile.state().problem.action, "discard");
  assert.equal(profile.state().done, null);
});

test("asking for a role writes the two keys and nothing else", async () => {
  const { profile, sent } = page({ write: () => ({ status: 200, body: { profile: { proposed_role: "studio" } } }) });
  assert.equal(await profile.askPost({ role: "studio", department: "" }, "Estudio"), true);
  assert.deepEqual(sent, [["PATCH", "/api/profile", { proposed_role: "studio", proposed_department: null }]]);
  assert.equal(profile.state().profile.value.proposed_role, "studio");
});

test("an older server without PATCH gets back the whole document, just read, and is not asked again", async () => {
  const { profile, sent } = page({ answers: { "/api/profile": { profile: { apps: ["crm"], status: "complete" } } }, write: (method) => (method === "PATCH" ? { status: 405 } : { status: 200, body: { profile: {} } }) });
  await profile.askPost({ role: "studio", department: "" });
  await profile.askPost({ role: "paid", department: "" });
  assert.deepEqual(sent.map(([method]) => method), ["PATCH", "PUT", "PUT"]);
  assert.deepEqual([sent[1][2].apps, sent[1][2].proposed_role], [["crm"], "studio"]);
});

test("if that read fails nothing is written, and it says so", async () => {
  const { profile, sent, all } = page({ write: () => ({ status: 405 }) });
  all["/api/profile"] = 503;
  assert.equal(await profile.askPost({ role: "studio", department: "" }), false);
  assert.deepEqual([sent.map(([method]) => method), profile.state().problem.action], [["PATCH"], "post"]);
});

test("one write at a time", async () => {
  let let_go;
  const { profile, sent } = page({ write: () => new Promise((done) => { let_go = () => done({ status: 200, body: {} }); }) });
  const first = profile.askPost({ role: "studio", department: "" });
  assert.equal(await profile.forget(), false);
  let_go();
  assert.deepEqual([await first, sent.length], [true, 1]);
});

test("a key is shown once: it goes when the part is closed", async () => {
  const { profile } = page({ search: "?ver=claves", write: () => ({ status: 201, body: { token: "a-new-key" } }) });
  await profile.createKey();
  assert.equal(profile.state().secret, "a-new-key");
  profile.go(null);
  assert.equal(profile.state().secret, null);
  for (const [status, kind, code] of [[403, "again", "reauthentication_required"], [403, "factor", "mfa_required"], [409, "limit", "token_limit"], [503, "failed"]]) {
    const other = page({ write: () => ({ status, body: code ? { error: { code } } : null }) }).profile;
    await other.createKey();
    assert.deepEqual([other.state().problem.kind, other.state().secret], [kind, null]);
  }
});

test("a refusal that is not a missing PATCH writes nothing else, and what was chosen is not taken for saved", async () => {
  const { profile, sent } = page({ write: () => ({ status: 503, body: null }) });
  await profile.start();
  assert.equal(await profile.askPost({ role: "studio", department: "" }), false);
  assert.deepEqual([sent.map(([method]) => method), profile.state().problem, profile.state().profile.value, profile.state().busy], [["PATCH"], { action: "post", kind: "failed" }, null, null]);
});

test("the permission of WhatsApp: one write with its link and its version, then it is read again; a failure keeps the button", async () => {
  const link = (state) => ({ state, last_four: "4821", binding_id: "b1", version: 2 });
  let now = link("verified"), status = 503;
  const { profile, sent } = page({ answers: { "/api/whatsapp-binding": () => now }, write: () => { if (status === 200) now = link("opted_in"); return { status, body: {} }; } });
  await profile.start();
  assert.equal(await profile.whatsapp(profile.state().whatsapp), false);
  assert.deepEqual([profile.state().problem.kind, profile.state().whatsapp.action], ["failed", "opt_in"]);
  status = 200;
  assert.equal(await profile.whatsapp(profile.state().whatsapp), true);
  assert.deepEqual(sent[1], ["POST", "/api/whatsapp-binding", { action: "opt_in", binding_id: "b1", version: 2 }]);
  assert.equal(profile.state().whatsapp.action, "revoke");
  // With no link, or with one that cannot be read, there is nothing to press.
  for (const answer of [{ state: "none" }, 503]) { const other = page({ answers: { "/api/whatsapp-binding": answer } }).profile; await other.start(); assert.equal(other.state().whatsapp, null); }
});

const grant = (all) => ({ all, clients: [] }), APPS = (...apps) => ({ schema_version: "oiksys.bff-my-permissions.v1", apps });
test("in a company without Plane the person sees what they can do in its applications, and nothing about those it does not have", async () => {
  const crm = { id: "crm", per_client: true, actions: { leer: grant(false), editar: grant(false), borrar: grant(false) } };
  const visits = { id: "visits", label: "Citas", per_client: true, action_labels: { leer: "Ver citas", notes: "Ver notas" }, actions: { leer: grant(true), notes: grant(false) } };
  const { profile } = page({ about: { local: true, guides: null }, answers: { "/api/bff/v1/profile-permissions": APPS(crm, visits) } });
  await profile.start();
  const { can } = profile.state();
  assert.deepEqual([can.kind, can.rows.map((row) => [row.id, row.cells.map((cell) => cell.scope)])], ["ready", [["visits", ["all", "none"]]]]);
});

test("the session already says the tools route is off, including on retry", async () => {
  const { profile, reads } = page({ capabilities: { herramientas: false }, answers: { "/api/bff/v1/profile-permissions": APPS() } });
  await profile.start();
  await profile.readCan();
  assert.equal(reads.includes("/api/bff/v1/my-tools"), false);
  assert.equal(profile.state().can.tools, null);
});

test("tools that could not be read are said, and are there once they are read", async () => {
  const { profile, all } = page({ answers: { "/api/bff/v1/profile-permissions": APPS(), "/api/bff/v1/my-tools": 503 } });
  await profile.start();
  assert.equal(profile.state().can.tools.kind, "down");
  all["/api/bff/v1/my-tools"] = { schema_version: "oiksys.bff-my-tools.v1", tools: [{ name: "cuts", title: "Cortes", path: "/m/cuts/" }] };
  await profile.readCan();
  assert.deepEqual(placesOf({ catalogue: [], view: profile.state().can }).tools.map((one) => [one.label, one.href]), [["Cortes", "/m/cuts/"]]);
});

test("the next page of the keys that does not come is said, and what was there stays", async () => {
  const { profile, all } = page({ answers: { "/api/bff/v1/personal-tokens": { tokens: [{ id: 1 }], tokens_next: "c", audit: [], audit_next: null } } });
  await profile.start();
  all["/api/bff/v1/personal-tokens?part=tokens&cursor=c"] = 503;
  await profile.more("tokens");
  assert.deepEqual([profile.state().problem.kind, profile.state().keys.items.length, profile.state().keys.next], ["notMore", 1, "c"]);
});

const AGENT = { id: "00000000-0000-4000-8000-000000000001", program: "Codex", verified: false, goes_to: null, areas: { mcp: "read" }, allow_delete: false, created_at: 1_800_000_000, last_used_at: null, connected: true, ended_at: null, ended_by: null }, DOOR = "/api/bff/v1/agents";
const door = (agents) => ({ schema_version: "oiksys.bff-agents.v1", address: "https://agentes.example/mcp", may_connect: true, agents }), ENDED = { ...AGENT, connected: false, ended_at: 1_800_000_500, ended_by: "person" };

test("the agents are asked for only where the session says that their door is open", async () => {
  const kinds = async (capabilities, answers = {}) => { const { profile, reads } = page({ capabilities, answers }); await profile.start(); return [profile.state().agents.kind, reads.includes(DOOR)]; };
  assert.deepEqual([await kinds({}), await kinds({ agents: true }, { [DOOR]: door([]) }), await kinds({ agents: true }, { [DOOR]: 503 }), await kinds({ agents: true })], [["off", false], ["ready", true], ["down", true], ["off", true]]);
  // The permission of the agents is not named either in a company where nobody can connect one.
  const permissions = { schema_version: "oiksys.bff-my-permissions.v1", apps: [{ id: "mcp", per_client: false, actions: { leer: { all: true, clients: [] }, editar: { all: false, clients: [] }, borrar: { all: false, clients: [] } } }] };
  const rows = async (capabilities) => { const { profile } = page({ capabilities, about: { local: true, guides: null }, answers: { "/api/bff/v1/profile-permissions": permissions, [DOOR]: door([]) } }); await profile.start(); return profile.state().can.rows.map((row) => row.id); };
  assert.deepEqual([await rows({}), await rows({ agents: true })], [[], ["mcp"]]);
});

test("the agent that somebody has just connected is said when they come back, and one that is not there, when they ask", async () => {
  const { profile, all } = page({ capabilities: { agents: true }, answers: { [DOOR]: door([]) } });
  await profile.start();
  await profile.readAgents({ asked: true });
  assert.deepEqual(profile.state().problem, { action: "look", kind: "notYet" });
  all[DOOR] = door([AGENT]);
  await profile.readAgents();
  assert.deepEqual([profile.state().problem, profile.state().done], [null, { action: "arrived", agent: AGENT.id, title: "Codex" }]);
});

test("an agent has ended when the server says so, and when nobody knows only the list says it", async () => {
  const ending = async (answer, list) => {
    const { profile, all } = page({ capabilities: { agents: true }, answers: { [DOOR]: door([AGENT]) }, write: () => { all[DOOR] = list; if (!answer) throw new Error("lost"); return answer; } });
    await profile.start();
    await profile.endAgent(profile.state().agents.connected[0]);
    return { profile, all, said: [profile.state().problem?.kind ?? null, profile.state().done?.action ?? null] };
  };
  const good = { status: 200, body: { agent: ENDED } };
  assert.deepEqual((await ending(good, door([ENDED]))).said, [null, "end"]);
  assert.deepEqual((await ending(good, 503)).said, [null, "end"], "whatever the next read says");
  assert.deepEqual((await ending(null, door([ENDED]))).said, [null, "end"], "the answer was lost and the list says it");
  assert.deepEqual((await ending({ status: 503, body: {} }, door([AGENT]))).said, ["still", null]);
  const blind = await ending({ status: 503, body: {} }, 503);
  assert.deepEqual(blind.said, ["unknown", null]);
  blind.all[DOOR] = door([ENDED]);
  await blind.profile.readAgents();
  assert.deepEqual([blind.profile.state().problem, blind.profile.state().done.action], [null, "end"]);
});

/** An agent with three things to read and two to prepare. `answer(stamp, given)` is what the server says to each yes: it is kept only with a 200. */
async function asking(answer = () => ({ status: 200, body: { allowed: true } })) {
  const given = new Set(), more = [], line = (stamp, own = {}) => ({ id: "app." + stamp, purpose: "Purpose " + stamp, stamp: stamp.repeat(64), allowed: given.has(stamp.repeat(64)), ...own });
  const list = () => door([{ ...AGENT, reads: ["a", "b", "c", ...more].map((stamp) => line(stamp)), proposals: ["d", "e"].map((stamp) => line(stamp, { proposal: true })) }]);
  const own = page({ capabilities: { agents: true }, answers: { [DOOR]: list }, write: (method, url) => {
    const stamp = url.split("/").at(-1), said = answer(stamp[0], given);
    if (said?.status === 200) given.add(stamp);
    if (!said) throw new Error("lost");
    return said;
  } });
  await own.profile.start();
  const agent = () => own.profile.state().agents.connected[0], rows = (proposal = false) => agent().reads.filter((read) => Boolean(read.proposal) === proposal);
  return { ...own, given, more, agent, rows, asked: () => own.sent.map(([method, url]) => [method, url.replace(`${DOOR}/${AGENT.id}/`, "").replace(/(.)\1+$/, "$1")].join(" ")), allowed: () => agent().reads.filter((read) => read.allowed).map((read) => read.stamp[0]).join("") };
}

test("one press asks for each thing that was missing on that screen, one by one, and for nothing that came later", async () => {
  const { profile, more, agent, rows, asked, allowed } = await asking((stamp) => { if (stamp === "a") more.push("f"); return { status: 200, body: { allowed: true } }; });
  assert.equal(await profile.allowAll(agent(), rows()), true);
  // What it was about goes with it: the page says it by its names.
  const { action, reads } = profile.state().done;
  assert.deepEqual([asked(), allowed(), action, reads.map((read) => read.purpose), profile.state().problem], [["PUT reads/a", "PUT reads/b", "PUT reads/c"], "abc", "allowAll", ["Purpose a", "Purpose b", "Purpose c"], null]);
  assert.deepEqual(rows().filter((read) => !read.allowed).map((read) => read.purpose), ["Purpose f"], "the new one waits for its own yes");
  // What prepares a change has an address of its own. And one alone is one permission.
  await profile.allowAll(agent(), rows(true));
  assert.deepEqual([asked().slice(3), allowed()], [["PUT proposals/d", "PUT proposals/e"], "abcde"]);
  await profile.allowAll(agent(), rows().filter((read) => !read.allowed));
  assert.deepEqual([asked().at(-1), profile.state().done.action], ["PUT reads/f", "allowRead"]);
});

test("each one is seen given as soon as the server says so", async () => {
  const { profile, agent, rows, allowed } = await asking(), seen = [];
  profile.subscribe(() => { if (profile.state().busy) seen.push(allowed()); });
  await profile.allowAll(agent(), rows());
  assert.deepEqual([...new Set(seen)], ["", "a", "ab", "abc"]);
});

test("one that is refused is said by its name, and the others stay given", async () => {
  const { profile, agent, rows, asked, allowed } = await asking((stamp) => ({ status: stamp === "b" ? 404 : 200, body: {} }));
  assert.equal(await profile.allowAll(agent(), rows()), false);
  assert.deepEqual([asked().length, allowed(), profile.state().done], [3, "ac", null]);
  assert.deepEqual(profile.state().problem, { action: "allowAll", kind: "left", agent: AGENT.id, proposal: false, left: ["Purpose b"], some: true, title: "Codex" });
});

test("when nobody answers the rest is not asked for, and the list says what had been given", async () => {
  const down = await asking(() => ({ status: 503, body: {} }));
  await down.profile.allowAll(down.agent(), down.rows());
  assert.deepEqual([down.asked(), down.profile.state().problem.left.length, down.profile.state().problem.some], [["PUT reads/a"], 3, false]);
  // The answer was lost on the way, and the server had kept it.
  const lost = await asking((stamp, given) => { if (stamp !== "b") return { status: 200, body: {} }; given.add(stamp.repeat(64)); return null; });
  await lost.profile.allowAll(lost.agent(), lost.rows());
  assert.deepEqual([lost.asked(), lost.allowed(), lost.profile.state().problem.left], [["PUT reads/a", "PUT reads/b"], "ab", ["Purpose c"]]);
  // And if the list does not come either, nobody says what there is.
  const blind = await asking(() => { blind.all[DOOR] = 503; return null; });
  await blind.profile.allowAll(blind.agent(), blind.rows());
  assert.deepEqual([blind.profile.state().problem.kind, blind.profile.state().agents.kind], ["unknown", "down"]);
});

test("an answer that never comes is not said to have failed: what there is now is read", async () => {
  const lost = () => { throw new Error("no answer"); }, { profile, all } = page({ write: lost });
  await profile.start();
  await profile.askPost({ role: "studio", department: "" }, "Estudio");
  assert.deepEqual([profile.state().problem.kind, all["/api/profile"].profile], ["unknown", null]);
});

test("the words of a proposal only arrive for the row still open in this visit to the record", async () => {
  const path = "/api/bff/v1/proposal-card", schema_version = "oiksys.proposal-card.v1", change = "mail.reply@1";
  const line = id => ({ id, agent: { id: "agent", program: "Assistant" }, app: { id: "mail", name: "Mail" }, change,
    day: "2026-12-30", prepared_at: "2026-12-30T12:00Z", at: "2026-12-30T12:02Z", state: "done", yes_at: "2026-12-30T12:01Z" });
  const result = id => ({ schema_version, id, operation: change, decision: "yes", parts: [{ to: "info@example.test", text: id }] });
  let finish;
  const { profile, reads, sent, all } = page({ answers: {
    "/api/bff/v1/agent-reads": { schema_version: "oiksys.agent-reads.v1", lines: [], total: 0, personal: { changes: { lines: [line("a"), line("b")], total: 2 } } },
    [path]: { schema_version, available: ["a", "b"] }, [path + "?id=a"]: () => new Promise(resolve => { finish = () => resolve(result("a")); }),
    [path + "?id=b"]: result("b"),
  } });
  await profile.start();
  assert.ok(!reads.includes(path));
  profile.go("registro");
  await profile.readAgentReads();
  assert.deepEqual(reads.filter(url => url.includes("?id=")), []);
  const first = profile.toggleCard(line("a"));
  await profile.toggleCard(line("b"));
  finish();
  await first;
  assert.deepEqual(profile.state().card.body, result("b"));
  const late = profile.toggleCard(line("a"));
  profile.go(null);
  finish();
  await late;
  assert.equal(profile.state().card, null);
  profile.go("registro");
  await profile.readAgentReads();
  all[path + "?id=b"] = 404;
  await profile.toggleCard(line("b"));
  assert.equal(profile.state().card, null);
  assert.deepEqual([...profile.state().cards.available], ["a"]);
  assert.deepEqual(sent, []);
});
