// Connecting GitHub from the page of Administración: each step, what it says when it goes wrong, and that nothing is lost by
// going back, by opening it twice or by an answer that does not come.
import assert from "node:assert/strict";
import test from "node:test";
import { createGithub, githubOf, organisationOf, saidIn } from "../public/_frame/v1/admin-github.js";
import { topicsOf } from "../public/_frame/v1/admin-model.js";
import G from "../public/_frame/v1/es-admin-github.js";

const body = (more = {}) => ({ schema_version: "oiksys-handed-in.v1", by: null, organisation: null, all: null, looked: null, state: "not_connected", pending: null, left: null, can_connect: true, manage: null, install: null, ...more });
function page({ now = body(), answers = {} } = {}) {
  let state = {};
  const sent = [], left = [], server = { now };
  const github = createGithub({ get: () => state, set: (change) => { state = { ...state, ...change }; }, leave: (...form) => left.push(form),
    read: async () => { if (!server.now) throw Object.assign(new Error("x"), { status: 503 }); return server.now; },
    send: async (url, value) => { const part = url.split("/").at(-1); sent.push([part, value]); const answer = answers[part]; if (answer === undefined) throw new Error("no answer"); return typeof answer === "function" ? answer(server) : answer; } });
  return { github, sent, left, server, state: () => state };
}

test("the name of the organisation, also if its address is pasted", () => {
  for (const [text, name] of [["empresa-ejemplo", "empresa-ejemplo"], [" https://github.com/Empresa-Ejemplo/ ", "Empresa-Ejemplo"], ["github.com/orgs/empresa/repositories", "empresa"], ["www.github.com/empresa?tab=x", null], ["a b", null], ["", null], [null, null], ["a--b", null], ["-a", null], ["a".repeat(40), null], ["a".repeat(39), "a".repeat(39)]]) assert.equal(organisationOf(text), name, String(text));
});
test("what the return says is read once, and the rest of the address stays", () => {
  assert.deepEqual(saidIn("?ver=ajustes&abre=github&github=installed"), { said: "installed", search: "?ver=ajustes&abre=github" });
  assert.equal(saidIn("?ver=ajustes&abre=github"), null); assert.deepEqual(saidIn("?github="), { said: "", search: "?" });
});
test("only an address of a page is a link, and an answer that is not understood is none", () => {
  assert.deepEqual([githubOf(body({ manage: "javascript:alert(1)", install: "//x.example" })).manage, githubOf(body({ install: "//x.example" })).install], [null, null]);
  assert.equal(githubOf(body({ install: "/__github/apps/x/installations/new" })).install, "/__github/apps/x/installations/new");
  for (const odd of [null, {}, body({ by: "somebody" }), body({ can_connect: undefined })]) assert.throws(() => githubOf(odd));
});
test("it goes to GitHub with the form of the server, and coming back with the browser it can be pressed again", async () => {
  const { github, sent, left, state } = page({ answers: { begin: { status: 200, body: { action: "https://git.example/x", manifest: "{}" } } } });
  await github.arrive(null);
  await github.begin("a b"); assert.equal(state().problem, "wrong"); assert.equal(sent.length, 0);
  await github.begin("https://github.com/empresa");
  assert.deepEqual([sent, left, state().doing], [[["begin", { organisation: "empresa" }]], [["https://git.example/x", "{}"]], "begin"]);
  await github.begin("empresa"); assert.equal(sent.length, 1, "twice is once");
  await github.back(); assert.equal(state().doing, null);
});
test("back from installing it, it is finished, read and said", async () => {
  const connected = body({ by: "app", organisation: "empresa", state: "never" }), { github, sent, server, state } = page({ now: body({ pending: { organisation: "empresa" } }),
    answers: { finish: (server) => { server.now = connected; return { status: 200, body: connected }; }, look: (server) => { server.now = { ...connected, state: "ok", looked: 5 }; return { status: 200, body: {} }; } } });
  await github.arrive("installed");
  assert.deepEqual([sent.map(([part]) => part), state().done, state().doing, state().looked, state().pending], [["finish", "look"], true, null, 5, null]);
  // A reading that does not come does not undo it.
  server.now = connected; const slow = page({ now: connected, answers: { finish: { status: 200, body: connected } } });
  await slow.github.finish(); assert.deepEqual([slow.state().done, slow.state().doing, slow.state().problem], [true, null, null]);
});
test("what goes wrong is said with its own words, and what was connected is still there", async () => {
  const now = body({ by: "app", organisation: "empresa", pending: { organisation: "otra" } });
  for (const [answer, problem] of [[{ status: 409, body: { error: "not_installed" } }, "not_installed"], [{ status: 403, body: { error: "forbidden" } }, "forbidden"], [{ status: 503, body: { error: "collector_down" } }, "down"], [undefined, "down"], [{ status: 409, body: { error: { code: "x" } } }, "down"]]) {
    const { github, state } = page({ now, answers: { finish: answer } });
    await github.finish();
    assert.deepEqual([state().problem, state().organisation, state().doing], [problem, "empresa", null]);
  }
  const twice = page({ now: body({ by: "app", organisation: "empresa" }), answers: { finish: { status: 409, body: { error: "nothing_pending" } } } });
  await twice.github.finish(); assert.equal(twice.state().problem, null, "the other window had finished it");
  const lost = page({ now: null }); await lost.github.arrive("expired"); assert.deepEqual([lost.state().kind, lost.state().problem], ["down", "expired"]);
  for (const word of ["expired", "session", "forbidden", "code_refused", "other_organisation", "other_permissions", "nothing_pending", "unreachable", "refused", "strange_answer", "down"]) assert.match(G.problems[word], /\.$/, word);
});
test("only a company with a collector has it in Ajustes", () => {
  const ids = (github) => topicsOf({ config: null, tokens: false, local: true, agents: false, github }).map((one) => one.id);
  assert.deepEqual([ids(true), ids(false)], [["github"], []]);
});
test("Ajustes has a row for the tools of the team only while they are off, whatever the state is", () => {
  const ids = (team_tools) => topicsOf({ config: { settings: [], ...(team_tools && { team_tools }) }, tokens: false, local: true, agents: false }).map((one) => one.id);
  assert.deepEqual([undefined, { state: "on" }, { state: "kept", left: [] }, { state: "closed", left: null }, { state: "another" }].map(ids), [[], [], ["teamTools"], ["teamTools"], []]);
});
