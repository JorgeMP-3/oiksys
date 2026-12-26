// What Peticiones gives to the page, to Inicio, to the page of a client and to the guide of the demonstration, with the
// acted agents and through the portal. The contract: docs/contracts/oiksys-requests-demo-v1.md.
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { setTimeout as wait } from "node:timers/promises";
import { actedDesk } from "../deploy/example/requests/acted.mjs";
import T from "../deploy/example/requests/public/texts.js";
import { startRequests } from "../deploy/example/requests/start.mjs";
import { connect } from "../test-support/requests-change.mjs";

const { areas, change, guide, order } = JSON.parse(await readFile(new URL("../deploy/example/requests/agency.json", import.meta.url)));
const root = "/api/requests/v1/", HOTEL = /Cala Surna|[Ss]alina|Mirador|terraza/;

test("the screen of Peticiones", { timeout: 120_000 }, async t => {
  // While it is held, the agent of whoever writes is working and does not get to ask, however slow the machine is.
  let held = null;
  const holding = async work => { const { promise, resolve } = Promise.withResolvers(); held = promise; try { return await work(); } finally { held = null; resolve(); } };
  const demo = await startRequests({ port: 0, desk: o => actedDesk({ ...o, pace: 15, perform: async (key, command) => { if (command.action === "ask") await held; return o.perform(key, command); } }) });
  t.after(demo.close);
  // The portal reads its installation when it is loaded, so this comes after starting it.
  const { applicationRows } = await import("../public/_frame/v1/home-model.js");
  const { send, login } = connect(demo);
  const lucia = await login("video"), marta = await login("paid"), hugo = await login("accounts"), ines = await login("colleague"), admin = await login("dueno");
  const api = (who, name, body, status = 200) => send(root + name, who.headers, body, status), home = async who => (await api(who, "home")).items;
  const sur = (await lucia.board()).clients[0].id, [{ id: north }] = (await hugo.board()).clients;
  const ask = { action: "ask", client_id: sur, to: "paid", kind: "question", subject: change.subject, text: change.followUp, previous_id: change.id };
  async function until(read, what) { for (let i = 0; i < 200; i++) { const got = await read(); if (got) return got; await wait(15); } assert.fail(what); }
  const story = async () => { const { steps } = await api(lucia, "guide"); return [steps.filter(one => one.done).map(one => one.id), steps.find(one => one.now)?.id ?? null]; };
  let id;

  await t.test("the document is the one of the portal, for whoever has Peticiones", async () => {
    const page = async (who, path = "/requests/") => { const answer = await fetch(demo.address + path, { redirect: "manual", headers: { cookie: who.headers.cookie } }); return { status: answer.status, to: answer.headers.get("location"), csp: answer.headers.get("content-security-policy"), text: await answer.text() }; };
    const own = await page(lucia);
    assert.equal(own.status, 200);
    assert.match(own.csp, /default-src 'none'|script-src 'self'/);
    assert.match(own.text, /Eres <b>Lucía Prado<\/b><span>, de Vídeo/);
    assert.match(own.text, /ver=agente/);
    // Inés has nobody to write to, and Hugo's page says nothing of the client he does not have.
    assert.doesNotMatch((await page(ines)).text, /ver=agente/);
    assert.doesNotMatch((await page(hugo)).text, HOTEL);
    assert.deepEqual([(await page(admin)).status, (await page(admin)).to], [302, "/next/"]);
    for (const file of ["page.js", "page.css", "guide.js", "guide.css", "words.js", "texts.js"]) assert.equal((await page(lucia, "/requests/" + file)).status, 200, file);
    for (const file of ["server.mjs", "../agency.json", "%2e%2e/agency.json", "step/nothing"]) assert.equal((await page(lucia, "/requests/" + file)).status, 404, file);
  });

  await t.test("who has to answer has it in Inicio, and who asked sees that it waits", async () => {
    assert.deepEqual(await story(), [["apart"], "ask"], "Hugo has already looked");
    await api(lucia, "demo", { restart: true });
    assert.deepEqual(await story(), [[], "ask"]);
    ({ item: { id } } = await lucia.call(ask));
    const mine = (await home(lucia)).find(row => row.id === id);
    assert.equal(mine.kind, "waiting");
    // The page of Inicio takes the rows as the server gives them.
    const shown = applicationRows(await api(lucia, "home"), { id: "requests", label: "Peticiones", icon: "tray", href: "/requests/", home: root + "home" }).find(row => row.href === "/requests/?item=" + id);
    assert.deepEqual([shown.kind, shown.title], ["waiting", change.subject]);
    await until(async () => (await marta.get(id)).item.state === "waiting", "the acted agent prepares it");
    const task = (await home(marta)).find(row => row.id === id);
    assert.deepEqual([task.kind, task.title], ["task", `Aprobar la respuesta: ${change.subject}`]);
    assert.deepEqual(await story(), [["ask", "draft"], "decide"]);
    assert.ok(!JSON.stringify(await home(lucia)).includes(change.current), "nobody else sees the draft");
  });

  await t.test("approved, it reaches who had the old one as a notice that is seen, and can be taken back", async () => {
    const { draft } = (await marta.get(id)).item;
    assert.equal(draft.author.simulated, true);
    await marta.call({ action: "approve", id, draft_id: draft.id, replaces: change.id });
    assert.equal((await home(lucia)).find(row => row.id === id).title, `Ya tienes respuesta: ${change.subject}`);
    const [notice] = (await home(ines)).filter(row => row.id === id);
    assert.deepEqual([notice.kind, notice.completion.label], ["notice", "Visto"]);
    assert.match(notice.text, /^Antes: .*239\u00a0€.*\nAhora: .*249\u00a0€/, "one line for each, and each number with its sign");
    assert.match((await marta.get(id)).item.answer.text, /249 €/, "what is kept is what was written");
    const seen = (done, status) => api(ines, "home", { id, revision: notice.revision, done }, status);
    assert.deepEqual(await seen(true), { revision: notice.revision, done: true });
    assert.ok(!(await home(ines)).some(row => row.id === id));
    await seen(true, 409);
    await seen(false);
    assert.ok((await home(ines)).some(row => row.id === id));
    await api(ines, "home", { id, revision: notice.revision + 1, done: true }, 409);
    await api(ines, "home", { id, revision: notice.revision, done: "yes" }, 400);
    await lucia.call({ action: "close", id });
    assert.deepEqual(await story(), [["ask", "draft", "decide", "close"], "told"]);
  });

  await t.test("a notice about a client that is no longer theirs neither arrives nor can be marked", async () => {
    const [notice] = (await home(ines)).filter(row => row.id === id);
    const change = async clients => { const { version } = await send("/api/admin/permisos", admin.headers); await send("/api/admin/permisos", admin.headers, { version, changes: [{ kind: "persona", user_id: ines.id, app: "requests", action: "leer", clients }] }, 200, "PUT"); };
    await change([]);
    assert.deepEqual(await home(ines), []);
    await api(ines, "home", { id, revision: notice.revision, done: true }, 404);
    await api(ines, "client?client=" + sur, undefined, 404);
    await change([sur]);
    await api(ines, "home", { id, revision: notice.revision, done: true });
    assert.deepEqual((await story())[1], "apart");
  });

  await t.test("the page of a client has its answers, and only for who has the client", async () => {
    const { client_id, items } = await api(lucia, "client?client=" + sur);
    assert.equal(client_id, sur);
    const own = items.find(item => item.label === change.subject);
    assert.match(own.text, /249\u00a0€.*Marta Gil.*confirmada hoy/);
    await api(hugo, "client?client=" + sur, undefined, 404);
    assert.ok((await api(hugo, "client?client=" + north)).items.length);
  });

  await t.test("Hugo finds nothing of the other client, whatever he opens", async () => {
    for (const path of [root + "board", root + "home", root + "my-agent", root + "client?client=" + north, "/auth/session", "/api/bff/v1/clientes", "/api/bff/v1/my-clients", "/api/bff/v1/buscar?q=salina", "/next/", "/next/clientes/", "/next/plan/"]) {
      const answer = await fetch(demo.address + path, { headers: { cookie: hugo.headers.cookie } }), text = await answer.text();
      assert.doesNotMatch(text, HOTEL, path);
      assert.ok(!text.includes(sur), path);
    }
    await hugo.get(id, 404);
    await hugo.get(change.id, 404);
  });

  await t.test("one's own agent: it searches, asks, and says it when the answer comes", async () => {
    await api(lucia, "demo", { restart: true });
    assert.deepEqual(await story(), [[], "ask"]);
    const first = await api(lucia, "my-agent");
    assert.deepEqual([first.acted, first.agent.name, first.agent.state, first.accepts, first.turns.length], [true, "Agente de Lucía", "ready", true, 0]);
    assert.doesNotMatch(first.example, /239/, "it does not say the old figure");
    // Only whoever starts the case is offered its errand, and nobody writes to somebody else's agent.
    assert.equal((await api(marta, "my-agent")).example, null);
    assert.equal((await api(ines, "my-agent")).agent, null);
    await api(ines, "my-agent", { text: "Hola" }, 403);
    for (const body of [{}, { text: " " }, { text: "x".repeat(2001) }, { text: "x", area: "paid" }, null, []]) await api(lucia, "my-agent", body, 400);
    const { turn } = await holding(async () => {
      const sent = await api(lucia, "my-agent", { text: first.example });
      await api(lucia, "my-agent", { text: "Otra cosa" }, 409);
      return sent;
    });
    const done = await until(async () => (await api(lucia, "my-agent")).turns.find(one => one.id === turn.id && one.state === "done"), "the errand ends");
    assert.deepEqual(done.steps.map(step => step.action), ["search", "ask"]);
    assert.match(done.answer, /239 €/);
    const asked = done.steps[1].request_id, { draft } = await until(async () => { const { item } = await marta.get(asked); return item.state === "waiting" && item; }, "the other agent prepares it");
    await marta.call({ action: "approve", id: asked, draft_id: draft.id, replaces: change.id });
    const later = await until(async () => (await api(lucia, "my-agent")).turns.find(one => one.errand_id === turn.id && one.state === "done"), "it comes back by itself");
    assert.match(later.answer, /249 €/);
    assert.ok(!JSON.stringify(await api(hugo, "my-agent")).includes(asked));
  });

  await t.test("with the agent off or without anything left the request waits, and a person answers it", async () => {
    await api(lucia, "demo", { restart: true });
    for (const [mode, state] of [["off", "off"], ["spent", "spent"]]) {
      await api(lucia, "demo", { area: "paid", mode });
      const { item } = await lucia.call({ ...ask, previous_id: undefined, subject: "Otra duda " + mode });
      await wait(80);
      assert.equal((await marta.get(item.id)).item.state, "open");
      assert.equal((await api(lucia, "my-agent")).agents.find(one => one.area === "paid").state, state);
      assert.equal((await api(marta, "my-agent")).code, mode === "off" ? "agent_off" : "daily_limit");
      assert.equal((await marta.call({ action: "answer", id: item.id, text: "Sí.", source: "Una llamada" })).item.state, "answered");
    }
    const { item } = await lucia.call(ask);
    await api(lucia, "demo", { area: "paid", mode: "on" });
    await until(async () => (await marta.get(item.id)).item.state === "waiting", "what waited is taken up again");
    for (const body of [{ area: "paid", mode: "delete" }, { area: "nobody", mode: "on" }, { restart: false }, { area: "paid", mode: "on", more: 1 }]) await api(lucia, "demo", body, 400);
  });

  await t.test("the first step is for the agent of whoever asks, and by hand when it cannot work", async () => {
    await api(lucia, "demo", { restart: true });
    const first = async () => { const { agent, text, now, working } = (await api(lucia, "guide")).steps[0]; return { agent, text, now, working }; };
    const led = { agent: areas.video.agent, text: guide.steps.write, now: true, working: false };
    assert.deepEqual(await first(), led);
    for (const mode of ["off", "spent"]) {
      await api(lucia, "demo", { area: "video", mode });
      assert.deepEqual(await first(), { agent: null, text: `${T.guide.cannot[mode]} ${guide.steps.ask}`, now: true, working: false }, mode);
    }
    // That the other agent cannot is another matter: hers asks all the same.
    await api(lucia, "demo", { area: "video", mode: "on" });
    await api(lucia, "demo", { area: "paid", mode: "off" });
    assert.deepEqual(await first(), led);
    await holding(async () => {
      await api(lucia, "my-agent", { text: (await api(lucia, "my-agent")).example });
      assert.deepEqual(await first(), { ...led, working: true }, "while it works there is nothing to press");
    });
    await until(async () => (await story())[1] === "decide", "it has asked, and Marta answers by hand");
    assert.deepEqual(await first(), { ...led, now: false });
    // Asked by hand, the step says so, whatever the agent can do.
    await api(lucia, "demo", { restart: true });
    await lucia.call(ask);
    assert.deepEqual(await first(), { agent: null, text: guide.steps.ask, now: false, working: false });
    await api(lucia, "demo", { restart: true });
  });

  await t.test("an order stays as information, and the agent says what it cannot do", async () => {
    const { item } = await lucia.call({ action: "ask", client_id: sur, to: "paid", kind: "assignment", subject: order.subject, text: order.text });
    const { draft } = await until(async () => { const { item: one } = await marta.get(item.id); return one.state === "waiting" && one; }, "it is prepared");
    assert.equal(draft.text, order.reply);
    assert.ok(draft.text.includes(areas.paid.lead === "paid" ? "Marta" : ""));
  });

  await t.test("an order that cites the price does not touch it nor the story, and a question about something else can stay apart", async () => {
    await api(lucia, "demo", { restart: true });
    await api(lucia, "demo", { area: "paid", mode: "off" });
    const cites = more => lucia.simulate({ ...ask, previous_id: change.id, ...more });
    const now = async () => (await ines.board()).items.filter(one => one.answer?.holds_today !== false && one.answer?.text === change.previous).map(one => one.id);
    const told = async () => (await home(ines)).filter(row => row.kind === "notice" && /escapada/i.test(row.title)).length, before = await told();
    // A real agent sends the order with the saved price beside it.
    const { item: sent } = await cites({ kind: "assignment", subject: order.subject, text: order.text });
    assert.deepEqual(await story(), [[], "ask"], "an order is not the story of the guide");
    const { item: ready } = await marta.simulate({ action: "answer", id: sent.id, text: order.reply, source: order.source });
    assert.deepEqual([ready.reference, ready.cites.answer.text], [null, change.previous]);
    await marta.call({ action: "approve", id: sent.id, draft_id: ready.draft.id });
    assert.deepEqual([await now(), await told(), await story()], [[change.id], before, [[], "ask"]]);
    const { item: rooms } = await cites({ subject: "¿Quedan habitaciones para la escapada Salina?", text: "¿Cuántas?" });
    assert.deepEqual(await story(), [["ask"], "decide"], "a question is");
    await marta.call({ action: "answer", id: rooms.id, text: "Cuatro.", source: "Reservas", separate: change.id });
    assert.deepEqual([await now(), await told(), await story()], [[change.id], before, [["ask", "decide"], "close"]], "the story goes on with the same request");
    await lucia.call({ action: "close", id: rooms.id });
    assert.deepEqual(await story(), [["ask", "decide", "close"], "apart"], "nobody is told, because nothing has been replaced");
    await api(lucia, "demo", { restart: true });
  });

  await t.test("the guide takes each person to where their step is, without saying an identifier before", async () => {
    const step = async name => { const answer = await fetch(demo.address + "/requests/step/" + name, { redirect: "manual" }); return answer.headers.get("location"); };
    await api(lucia, "demo", { restart: true });
    assert.equal(await step("ask"), "/requests/?rol=video&item=escapada-salina&ver=respondidas");
    assert.equal(await step("decide"), "/requests/?rol=paid");
    assert.equal(await step("write"), "/requests/?rol=video&ver=agente&escribir=1");
    const example = async () => (await api(lucia, "my-agent")).example;
    assert.ok(await example());
    const { item } = await lucia.call({ ...ask, text: T.still.text });
    assert.equal(await example(), null, "the errand of the case is only to begin it");
    // What is open is said to the guide, and nothing else is.
    for (const [query, status] of [["?ver=agente", 200], ["?item=" + item.id, 200], ["?ver=agente&item=x", 200], ["?q=x", 400], ["?ver=a&ver=b", 400]]) await api(lucia, "guide" + query, undefined, status);
    assert.equal(await step("close"), "/requests/?rol=video&item=" + item.id);
    assert.equal(await step("decide"), "/requests/?rol=paid&item=" + item.id);
    const { draft } = await until(async () => { const { item: one } = await marta.get(item.id); return one.state === "waiting" && one; }, "it is prepared with the words of the page");
    assert.equal(draft.text, change.current);
    const said = JSON.stringify(await api(hugo, "guide"));
    assert.ok(!said.includes(item.id) && !said.includes(sur));
    await fetch(demo.address + "/requests/?rol=accounts").then(answer => answer.text());
  });
});
