// The agent of a person finds what that person finds (oiksys.agent-search.v1), in an agency with Campañas and Citas: the portal, the passes, both
// applications and the sessions are real. A company without any application is in agent-search-portal.test.mjs.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import { companyWithApplications } from "../test-support/company-with-applications.mjs";
import { bookshop, cafe } from "../test-support/company-with-tasks.mjs";
import { connector } from "../test-support/connected-agents.mjs";
import { ended, heldOpen } from "../test-support/held-open.mjs";

const start = await companyWithApplications({ after });
const { ANA: MEMBER, OWNER } = await import("../test-support/tools.mjs"), { INSTALLED } = await import("../src/modules.mjs");
const TODAY = "2026-12-31", FIND = "app-reads/v1/search", LINE = "Buscar en OikSys lo mismo que encuentro yo", NEXT = "Ver el día, la hora y el cliente de cada cita que veo en Citas", TASKS = "Ver mis tareas abiertas con cliente, estado y fecha", HIDDEN = { status: 404, body: { error: { code: "not_found" } } };
const POSTER = "¿está aprobado ya el cartel de Reyes?", ORDER = "¿qué cliente pide el número de pedido en la factura?";

async function agency(t, { areas = {}, allow = [LINE] } = {}) {
  const wire = connector(), company = await start({ wire, day: () => TODAY });
  t.after(company.close);
  const { address, db, pieces, visits } = company;
  const enter = async who => {
    const cookie = (await fetch(address + "/__entrar?quien=" + who, { redirect: "manual" })).headers.getSetCookie().map(line => line.split(";")[0]).join("; ");
    const { csrf_token } = await (await fetch(address + "/auth/session", { headers: { cookie } })).json();
    return async (url, method = "GET", body) => {
      const answer = await fetch(address + url, { method, headers: { cookie, "content-type": "application/json", "x-csrf-token": csrf_token }, body: JSON.stringify(body) });
      return { status: answer.status, body: await answer.json() };
    };
  };
  const owner = await enter("dueno"), member = await enter("empleado"), ok = ({ status, body }) => { assert.ok(status < 300, status + JSON.stringify(body)); return body; };
  const client = async name => ok(await owner("/api/admin/client-registry", "POST", { name })).id;
  const [bakery, kitchens] = [await client("Obrador Lumbre"), await client("Cocinas Brizal")], every = [bakery, kitchens];
  /** The owner gives a person those permissions, each one as `app.action`, over those clients. */
  const give = async (person, clients, ...actions) => {
    const { version } = ok(await owner("/api/admin/permisos"));
    ok(await owner("/api/admin/permisos", "PUT", { version, changes: actions.map(one => one.split(".")).map(([app, action]) => ({ kind: "persona", user_id: person, app, action, clients })) }));
  };
  await give(OWNER, every, "clientes.leer", "context.leer", "context.editar", "campaigns.leer", "campaigns.aprobar", "appointments.leer", "appointments.editar");
  await give(MEMBER, [bakery], "clientes.leer", "context.leer", "campaigns.leer", "appointments.leer");
  const piece = (client, name, { by = MEMBER, approve = false, due = "2027-01-04" } = {}) => {
    const id = randomUUID(), picture = randomUUID();
    pieces.keep({ id: picture, client, small: { bytes: Buffer.from("s") }, picture: { bytes: Buffer.from("p"), width: 30, height: 40 } }, by);
    pieces.make({ id, client, name, due, picture, file: "cartel.jpg" }, by);
    if (approve) pieces.decide({ id, n: 1, key: randomUUID(), decision: "approve" }, OWNER);
    return id;
  };
  const write = async (client, title, text) => { const id = randomUUID(); ok(await owner(`/api/bff/v1/clients/${client}/context/${id}`, "PUT", { version: 0, title, text })); return id; };
  const visit = (client, reason, date = "2027-01-08") => visits.make({ id: randomUUID(), client, date, time: "10:00", reason }, OWNER);
  const api = { [OWNER]: owner, [MEMBER]: member };
  const lines = async (person, agent) => ok(await api[person]("/api/bff/v1/agents")).agents.find(({ id }) => id === agent.id).reads;
  const consent = async (person, agent, purpose, method = "PUT") => ok(await api[person](`/api/bff/v1/agents/${agent.id}/reads/${(await lines(person, agent)).find(one => one.purpose === purpose).stamp}`, method));
  const connect = async (person, own = {}) => {
    const agent = await wire.connect(db, person, own);
    Object.assign(agent.areas, areas, own.areas);
    for (const purpose of allow) await consent(person, agent, purpose);
    return agent;
  };
  const find = (agent, words) => wire.ask(agent, FIND, { words });
  const turn = async (key, value) => { const { version } = ok(await owner("/api/admin/config")); ok(await owner("/api/admin/config", "PUT", { version, values: { [key]: value } })); };
  const asked = () => db.query("SELECT person_id AS person, operation, clients FROM oiksys_app_reads ORDER BY id");
  return { ...company, wire, api, bakery, kitchens, give, piece, write, visit, lines, consent, connect, find, turn, asked };
}
const titles = ({ status, body }) => { assert.equal(status, 200, JSON.stringify(body)); return body.found.map(({ kind, title }) => kind + ": " + title); };
const NOTHING = { schema_version: "oiksys.agent-search.v1", found: [], more: [], failed: [], partial: [], disabled: [], not_allowed: [], not_offered: [] };

test("Marta's two questions: the state of the poster, and which client asks for the order number, each one with where it opens", async t => {
  const f = await agency(t), agent = await f.connect(OWNER), id = f.piece(f.bakery, "Cartel de Reyes", { approve: true });
  f.piece(f.kitchens, "Folleto de encimeras");
  const text = await f.write(f.kitchens, "Facturas", "Sus facturas llevan siempre el número de pedido. Sin él no pagan.");
  await f.write(f.bakery, "Cómo paga", "A 30 días.");
  const poster = await f.find(agent, "cartel reyes");
  assert.deepEqual(poster.body, { ...NOTHING, not_allowed: ["Citas"], found: [{ kind: "work", app: "Campañas", title: "Cartel de Reyes", client: { id: f.bakery, name: "Obrador Lumbre" }, state: "Aprobada", for_day: "2027-01-04", url: "/campanas/?item=" + id }] });
  const order = await f.find(agent, "número pedido factura");
  assert.deepEqual(order.body.found.map(({ url, ...one }) => one), [{ kind: "known", title: "Facturas", text: "Sus facturas llevan siempre el número de pedido.", client: { id: f.kitchens, name: "Cocinas Brizal" } }]);
  assert.match(order.body.found[0].url, new RegExp(`^/next/clientes/\\?cliente=${f.kitchens}&texto=${text}&version=1`));
  // With the name of the client, only what is known of that one.
  assert.deepEqual(titles(await f.find(agent, "cómo paga lumbre")), ["known: Cómo paga"]);
  // The question as she says it finds nothing: which words to look for is for the agent to know (mcp/plane_mcp/tools/search.py).
  for (const words of [POSTER, ORDER]) assert.deepEqual(titles(await f.find(agent, words)), []);
  // And it is what her own page shows her.
  const page = (await f.api[OWNER]("/api/bff/v1/buscar?q=" + encodeURIComponent("número pedido factura"))).body.fuentes.flatMap(({ resultados }) => resultados);
  assert.deepEqual(page.map(({ asunto, contexto, url }) => [asunto, contexto, url]), order.body.found.map(({ title, text, url }) => [title, text, url]));
});

test("Luis's agent never finds a client that he does not have, nor any sign that there is one", async t => {
  const f = await agency(t, { allow: [LINE, NEXT] }), his = await f.connect(MEMBER), hers = await f.connect(OWNER);
  f.piece(f.bakery, "Cartel de Reyes");
  const words = ["brizal", "encimeras", "reyes", "600 111 222"], before = [];
  for (const one of words) before.push(await f.find(his, one));
  // Everything that can be of a client, and more than fit in one answer.
  for (let n = 0; n < 12; n++) { f.piece(f.kitchens, "Folleto de encimeras y Reyes " + n); await f.write(f.kitchens, "Pedido " + n, "Las encimeras de Reyes"); f.visit(f.kitchens, "Medidas para Reyes " + n); }
  const contact = await f.api[OWNER](`/api/bff/v1/clients/${f.kitchens}/contacts/${randomUUID()}`, "PUT", { version: 0, name: "Inés Brizal", role: "Encimeras de Reyes", phone: "600 111 222", email: null });
  assert.equal(contact.status, 200, JSON.stringify(contact.body));
  for (const [n, one] of words.entries()) assert.deepEqual(await f.find(his, one), before[n], one);
  assert.deepEqual(before.map(titles), [[], [], ["work: Cartel de Reyes"], []]);
  assert.deepEqual(before.map(({ body }) => ({ ...body, found: [] })), words.map(() => NOTHING));
  // Marta has it, and there are more.
  const { body: all } = await f.find(hers, "reyes");
  assert.deepEqual([all.more, all.found.length, all.found[0]], [["known", "Citas", "Campañas"], 31, { kind: "contact", title: "Inés Brizal", text: "Encimeras de Reyes", phone: "600 111 222", client: { id: f.kitchens, name: "Cocinas Brizal" }, url: all.found[0].url }]);
  // In his record there is only what came out, and in hers both.
  assert.deepEqual([...new Set((await f.asked()).filter(({ person }) => person === MEMBER).map(({ clients }) => clients))].sort(), [JSON.stringify([f.bakery]), "[]"]);
});

test("Citas is found only with a line of its own allowed, and what the company turns off or its person has not allowed is said", async t => {
  const f = await agency(t), agent = await f.connect(OWNER);
  f.piece(f.bakery, "Fotos del horno"); f.visit(f.bakery, "Fotos del horno");
  await f.write(f.bakery, "Fotos", "Las hace siempre Nora.");
  const all = ["work: 10:00 · Fotos del horno", "work: Fotos del horno", "known: Fotos"], look = async () => { const { body } = await f.find(agent, "fotos"); return [body.found.map(({ kind, title }) => kind + ": " + title), body.disabled, body.not_allowed]; };
  assert.deepEqual(await look(), [all.slice(1), [], ["Citas"]]);
  await f.consent(OWNER, agent, NEXT);
  assert.deepEqual(await look(), [all, [], []]);
  const [visit] = (await f.find(agent, "fotos horno")).body.found.filter(({ app }) => app === "Citas");
  assert.deepEqual([visit.for_day, visit.time, visit.client.name], ["2027-01-08", "10:00", "Obrador Lumbre"]);
  await f.turn("agent_program.campaigns", false);
  assert.deepEqual(await look(), [[all[0], all[2]], ["Campañas"], []]);
  await f.turn("agent_program.appointments", false);
  assert.deepEqual(await look(), [[all[2]], ["Citas", "Campañas"], []]);
  // Who has nothing there is not told that it is off.
  const his = await f.connect(MEMBER);
  await f.give(MEMBER, [], "campaigns.leer", "appointments.leer");
  assert.deepEqual((await f.find(his, "fotos")).body.disabled, []);
  await f.turn("agent_program.oiksys", false);
  assert.deepEqual(await f.find(agent, "fotos"), { status: 409, body: { error: { code: "program_off" } } });
  assert.equal((await f.lines(OWNER, agent)).find(({ purpose }) => purpose === LINE).disabled, "Búsqueda");
});

test("an application of before the portal, or whose search nobody confirmed for the agents, is named as one that was not looked in, and only to whoever reads a client there", async t => {
  const app = INSTALLED.get("campaigns"), { manifest, readInstances } = app, { agent_operations: gone, ...before } = manifest;
  t.after(() => Object.assign(app, { manifest, readInstances }));
  for (const [what, own] of Object.entries({ "the card of before": { manifest: { ...before, version: "1.5.0" } }, "not confirmed": { readInstances: {} } })) {
    Object.assign(app, { manifest, readInstances }, own);
    const f = await agency(t), hers = await f.connect(OWNER), his = await f.connect(MEMBER);
    f.piece(f.bakery, "Cartel de Reyes");
    // Her own page does find it.
    assert.deepEqual((await f.api[OWNER]("/api/campanas/v1/buscar?word=reyes")).body.found.map(({ title }) => title), ["Cartel de Reyes"], what);
    assert.deepEqual((await f.find(hers, "reyes")).body, { ...NOTHING, not_allowed: ["Citas"], not_offered: ["Campañas"] }, what);
    await f.give(MEMBER, [], "campaigns.leer");
    assert.deepEqual((await f.find(his, "reyes")).body, { ...NOTHING, not_allowed: ["Citas"] }, what);
  }
});

test("the open tasks of its person are found with their key of Plane, once they allow the agent to see their tasks, and never those of somebody else", async t => {
  const f = await agency(t), hers = await f.connect(OWNER), his = await f.connect(MEMBER), look = async (agent, words) => { const { status, body } = await f.find(agent, words); assert.equal(status, 200); return [body.found.map(({ title }) => title), body.failed, body.partial, body.not_allowed]; };
  const owner = f.api[OWNER], ok = ({ status, body }) => { assert.ok(status < 300, status + JSON.stringify(body)); return body; };
  const link = async (id, project) => { const { version } = ok(await owner("/api/admin/client-registry")).clients.find(one => one.id === id); return ok(await owner("/api/admin/client-registry/" + id, "PATCH", { version, plane_project_id: project })); };
  await link(f.bakery, bookshop); await link(f.kitchens, cafe);
  await f.give(OWNER, [f.bakery, f.kitchens], "plane-tasks.leer"); await f.give(MEMBER, [f.bakery], "plane-tasks.leer");
  for (const [person, name] of [[OWNER, "marta"], [MEMBER, "luis"]]) {
    ok(await owner("/api/tareas/_key/people/" + person, "PUT", { account: name + "@example.test" }));
    ok(await f.api[person]("/api/tareas/_key/me", "PUT", { key: "plane_api_" + name }));
  }
  const closed = ["Plane", "Citas"];
  assert.deepEqual((await look(hers, "presupuesto")).map(one => [...one].sort()), [[], [], [], [...closed].sort()], "the line of the search is not the one of her tasks");
  for (const [person, agent] of [[OWNER, hers], [MEMBER, his]]) await f.consent(person, agent, TASKS);
  const { body } = await f.find(hers, "presupuesto estanteria");
  assert.deepEqual(body.found.map(({ for_day, url, ...one }) => one), [{ kind: "work", app: "Tareas", title: "Revisar el presupuesto de la estantería", client: { id: f.bakery, name: "Obrador Lumbre" }, state: "En curso" }]);
  assert.match(body.found[0].url, new RegExp(`^/tareas/\\?item=${bookshop}\\.`));
  // By the client that she names, as in her own page. Luis has another task in that project, and nothing of the other client.
  assert.deepEqual((await look(hers, "brizal tarea"))[0], ["Cartel de Reyes", "Ideas para la primavera"]);
  assert.deepEqual(await look(his, "presupuesto"), [[], [], [], ["Citas"]]);
  assert.deepEqual((await look(his, "transportista"))[0], ["Llamar al transportista"]);
  assert.deepEqual(await look(his, "reyes"), [[], [], [], ["Citas"]], "a task that is his, of a client that he does not have here");
  // Neither the program turned off nor the line withdrawn, and without the key nothing is found: Inicio tells its person why.
  await f.turn("agent_program.plane-tasks", false);
  assert.deepEqual([(await f.find(hers, "presupuesto")).body.disabled, (await look(hers, "presupuesto"))[0]], [["Plane"], []]);
  await f.turn("agent_program.plane-tasks", true);
  await f.consent(OWNER, hers, TASKS, "DELETE");
  assert.deepEqual((await look(hers, "presupuesto"))[0], []);
  await f.consent(OWNER, hers, TASKS);
  assert.deepEqual((await look(hers, "presupuesto"))[0], ["Revisar el presupuesto de la estantería"]);
  // Another project for that client, and the permission: what was read before serves nobody.
  await link(f.bakery, null);
  assert.deepEqual((await look(hers, "presupuesto"))[0], []);
  await f.give(OWNER, [], "plane-tasks.leer");
  assert.deepEqual((await look(hers, "reyes"))[0], []);
});

test("an application that could look only in a part says so, and what came is given", async t => {
  const f = await agency(t), his = await f.connect(MEMBER), row = { id: randomUUID(), title: "Cartel de Reyes", due: null, client: { id: f.bakery } };
  for (const found of [[row], []]) {
    f.wire.gateway = async () => new Response(JSON.stringify({ schema_version: "oiksys-work.v1", found, more: false, incomplete: true }), { headers: { "content-type": "application/json" } });
    const { body } = await f.find(his, "reyes");
    assert.deepEqual([body.found.map(({ title }) => title), body.partial, body.failed], [found.map(({ title }) => title), ["Campañas"], []]);
  }
});

test("what is taken away while it searches is not given: a permission, a client, a switch, the line and the agent", async t => {
  const f = await agency(t), his = await f.connect(MEMBER);
  f.piece(f.bakery, "Cartel de Reyes");
  const during = async act => {
    let done = false;
    f.wire.gateway = async (url, options) => { const answer = await fetch(url, options), copy = new Response(await answer.text(), answer); if (!done) { done = true; await act(); } return copy; };
    const answer = await f.find(his, "reyes");
    f.wire.gateway = null;
    assert.ok(done);
    return answer;
  };
  const AGAIN = { status: 503, body: { error: { code: "unavailable" } } }, there = ["work: Cartel de Reyes"], all = ["clientes.leer", "campaigns.leer"];
  assert.deepEqual(titles(await f.find(his, "reyes")), there);
  assert.deepEqual(await during(() => f.give(MEMBER, [], "campaigns.leer")), AGAIN);
  assert.deepEqual(titles(await f.find(his, "reyes")), []);
  await f.give(MEMBER, [f.bakery], ...all);
  assert.deepEqual(await during(() => f.give(MEMBER, [], "clientes.leer")), AGAIN);
  await f.give(MEMBER, [f.bakery], ...all);
  // Another client, given before the application is asked and taken away after: the pass was made for the ones of the beginning.
  f.piece(f.kitchens, "Folleto de Reyes");
  f.wire.gateway = async (url, options) => { await f.give(MEMBER, [f.bakery, f.kitchens], ...all); const answer = await fetch(url, options), copy = new Response(await answer.text(), answer); await f.give(MEMBER, [f.bakery], ...all); return copy; };
  const { body: moved } = await f.find(his, "reyes");
  f.wire.gateway = null;
  assert.deepEqual([moved.found, moved.failed], [[], ["Campañas"]]);
  assert.deepEqual(await during(() => f.turn("agent_program.campaigns", false)), AGAIN);
  await f.turn("agent_program.campaigns", true);
  assert.equal((await during(() => f.turn("agent_program.oiksys", false))).body.error.code, "program_off");
  await f.turn("agent_program.oiksys", true);
  const kept = (await f.asked()).length;
  assert.deepEqual(await during(() => f.consent(MEMBER, his, LINE, "DELETE")), HIDDEN);
  await f.consent(MEMBER, his, LINE);
  assert.deepEqual(await during(() => { Object.assign(his, { ended_at: 1, ended_by: "person" }); }), HIDDEN);
  assert.equal((await f.asked()).length, kept, "what was not given is in no record");
});

test("an application that asks who it is for waits for a permission that is being taken away, and not for the others that ask", {
  skip: !process.env.OIKSYS_TEST_PG_URL && "needs independent PostgreSQL connections", timeout: 240_000,
}, async t => {
  const f = await agency(t), his = await f.connect(MEMBER), hers = await f.connect(OWNER);
  f.piece(f.bakery, "Cartel de Reyes");
  // The application asks with his search, and what it is told is still being told when hers is asked and ends.
  const telling = heldOpen(f.db, { shared: true, turn: 2 }), first = f.find(his, "reyes");
  await telling.reached;
  assert.deepEqual(titles(await f.find(hers, "reyes")), ["work: Cartel de Reyes"]);
  telling.go();
  assert.deepEqual(titles(await first), ["work: Cartel de Reyes"]);
  const answered = [];
  f.wire.gateway = async (url, options) => {
    const change = heldOpen(f.db), taking = f.give(MEMBER, [], "campaigns.leer");
    await change.reached;
    const answer = fetch(url, options);
    answered.push(await ended(answer));
    change.go(); await taking;
    answered.push((await answer).ok);
    return answer;
  };
  assert.equal((await f.find(his, "reyes")).status, 503);
  assert.deepEqual(answered, [false, false], "it was told who it is for with a permission on its way out");
});

test("a portal has the limits of the contracts: a second for each source and five for each application, and in Inicio eight and thirteen in all", async () => {
  // The companies of the tests have longer ones, or what is found with the machine full would depend on what came in time.
  const { AgentSearch } = await import("../src/agent-search.mjs"), { AgentHome } = await import("../src/agent-home.mjs"), now = () => 0;
  const { answers, limit, wakes } = new AgentHome({}, { now });
  assert.deepEqual([new AgentSearch({}, { now }).waits, { answers, limit, wakes }], [{ source: 1000, application: 5000 }, { answers: 8000, limit: 13_000, wakes: 1500 }]);
});

test("an application that does not answer, or says what it was not asked, is a source that failed, and the rest is found", async t => {
  const f = await agency(t), his = await f.connect(MEMBER);
  await f.write(f.bakery, "Reyes", "El roscón se encarga antes del día 3.");
  const row = { id: randomUUID(), title: "Cartel de Reyes", due: null, client: { id: f.bakery } }, given = (found, more = false) => new Response(JSON.stringify({ schema_version: "oiksys-work.v1", found, more }), { headers: { "content-type": "application/json" } });
  const wrong = { "nothing": () => { throw new TypeError("fetch failed"); }, "another client": () => given([row, { ...row, client: { id: f.kitchens } }]), "too many": () => given(Array.from({ length: 11 }, () => ({ ...row, id: randomUUID() }))),
    "a page": () => new Response("<p>", { headers: { "content-type": "text/html" } }), "a refusal": () => new Response("{}", { status: 403 }), "a way out": () => new Response(null, { status: 302, headers: { location: "https://elsewhere.example" } }) };
  for (const [name, answer] of Object.entries(wrong)) {
    f.wire.gateway = async () => answer();
    const { body } = await f.find(his, "reyes");
    assert.deepEqual([body.found.map(({ title }) => title), body.failed, body.more], [["Reyes"], ["Campañas"], []], name);
  }
  f.wire.gateway = async () => given([row], true);
  const { body } = await f.find(his, "reyes");
  assert.deepEqual([body.found.map(({ title }) => title), body.failed, body.more], [["Cartel de Reyes", "Reyes"], [], ["Campañas"]]);
});
