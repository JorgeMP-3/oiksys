// One yes for a list (docs/contracts/oiksys-proposals-v1.md): the agent of Mateo prepares two copies of a piece, he reads the eight
// tasks in Inicio and says yes once. The portal, Tareas, its way out and an invented Plane are the real ones of an installation.
import assert from "node:assert/strict";
import test from "node:test";
import { agency, APP, COPY, FINISH, GIVE, grant, HAND, people, PIECE, workshop } from "../test-support/agency.mjs";
import { bookshop, cafe, companyWithTasks, memberThere, ownerThere } from "../test-support/company-with-tasks.mjs";
import { uuid } from "../test-support/invented-plane.mjs";

const start = await companyWithTasks({ after: (fn) => test.after(fn) });

test("eight tasks are read whole, one yes creates each of them once, and nobody else learns of it", { timeout: 90_000 }, async (t) => {
  const { company, member, owner, a, b, c, agent, lists, decide, made, until } = await agency(t, start);
  assert.deepEqual((await company.listReads(agent)).body.changes.map(({ id, app, input }) => [id, app, Object.keys(input)]), [[COPY, "Tareas", ["item", "copies"]], [GIVE, "Tareas", ["client", "to", "title", "due", "text", "same_title"]], [FINISH, "Tareas", ["tasks"]], [HAND, "Tareas", ["tasks"]], ["plane-tasks.reschedule@1", "Tareas", ["tasks"]]]);
  const asked = await company.prepare(agent, { item: PIECE, copies: [{ client: "BENÍMAR" }, { client: "Canalones Cierzo", due: "2027-02-01", replace: [{ text: "39 €", with: "45 €" }] }] });
  assert.equal(asked.status, 200, JSON.stringify(asked.body));
  assert.deepEqual({ ...asked.body, until: null }, { result: "prepared", id: asked.body.id, operation: COPY, subject: "Cartel de otoño", things: 8, until: null, clients: [{ name: "Cubiertas Benimar", things: 4, without: true }, { name: "Canalones Cierzo", things: 4, without: true }] });
  assert.equal(company.plane.asked.some(({ method }) => method !== "GET"), false, "preparing changes nothing");
  const [one] = await lists();
  // Who each one is here is known only of whoever has connected their account.
  const [him, her] = [{ name: "Mateo", id: member.id, photo: null }, { name: "Lucía", id: null, photo: null }];
  const items = (due) => [["Cartel de otoño", [him], due, ["Sale en: web"]], ["Guion · Cartel de otoño", [him], due, []], ["Diseño · Cartel de otoño", [her], due, []], ["Revisión · Cartel de otoño", [], due, []]];
  assert.deepEqual(one.parts.map(({ client, items: those }) => [client, those.map(({ title, who, due, labels }) => [title, who, due, labels])]), [[{ id: b, name: "Cubiertas Benimar" }, items(null)], [{ id: c, name: "Canalones Cierzo" }, items("2027-02-01")]]);
  assert.deepEqual(one.parts.map(({ text }) => text), ["Tejados desde 39 € el metro.", "Tejados desde 45 € el metro."]);
  assert.deepEqual(one.parts[0].without, [{ kind: "person", name: "Iria", item: 3 }, { kind: "label", name: "Urgente" }, { kind: "pictures", count: 1 }]);
  assert.deepEqual([one.subject, one.program, one.leaves, one.undo, one.state], ["Cartel de otoño", "Claude Code", "Plane", false, "prepared"]);
  assert.deepEqual(await lists(owner), [], "nobody else's");
  assert.equal((await decide(owner, one, "approve")).status, 404);
  // Two devices, at once.
  const both = await Promise.all([decide(member, one, "approve"), decide(member, one, "approve")]);
  assert.deepEqual(both.map(({ status }) => status).sort(), [200, 404]);
  const over = await until(({ state }) => state === "ended");
  assert.deepEqual(over.parts.map(({ state, made: n, outcome, reason }) => [state, n, outcome, reason]), Array(2).fill(["done", 4, ["done", "done", "done", "done"], null]));
  for (const [project, price, due] of [[cafe, "39 €", null], [workshop, "45 €", "2027-02-01"]]) {
    const [piece, ...steps] = made(project);
    assert.deepEqual([piece, ...steps].map(({ name, assignees, target_date, parent }) => [name, assignees, target_date ?? null, parent]), [["Cartel de otoño", [memberThere], due, null], ["Guion · Cartel de otoño", [memberThere], due, piece.id], ["Diseño · Cartel de otoño", [ownerThere], due, piece.id], ["Revisión · Cartel de otoño", [], due, piece.id]]);
    assert.equal(piece.description_html, `<p>Tejados desde <strong>${price}</strong> el metro.</p>`);
  }
  assert.deepEqual((await member.api("/api/tareas/v1/lista")).body.unfinished, [], "the page of Tareas does not say anything new");
  assert.equal((await decide(member, over, "read")).body.result, "read");
  assert.deepEqual(await lists(), []);
  const rows = await company.db.query("SELECT subject FROM oiksys_proposals"), parts = await company.db.query("SELECT body, shown, seals FROM oiksys_proposal_parts");
  assert.deepEqual([...rows.map(({ subject }) => subject), ...parts.flatMap(Object.values)].filter(Boolean), [], "no words are kept");
  assert.equal(grant(a, "*").app, "plane-tasks");
});

test("what is read before the yes is all that is created: where a link leads, who is mentioned and each character of a name", { timeout: 90_000 }, async (t) => {
  const { company, member, b, agent, lists, decide, made, until } = await agency(t, start), { tasks } = company.plane.projects[bookshop], folder = "https://drive.example.test/alameda/contratos-privados?clave=ABC&n=1";
  tasks[0].name = "Cartel de oto\u200bño \u202eXYZ\u2028ya\u3164";
  tasks[1].name = "Gui\u00adon · " + tasks[0].name;
  tasks[0].description_html = `<p>Mira la <a href="${folder.replace("&", "&amp;")}">carpeta de Alameda</a>, <a href="https://drive.example.test/b"><strong>https://bien.example.test</strong></a> y <a href="https://drive.example.test/c">https://drive.example.test/c</a>.</p>
    <p><mention-component entity_identifier="${ownerThere}" entity_name="user_mention"></mention-component> lo revisa, y <mention-component entity_identifier="${uuid(2, 9)}" entity_name="user_mention"></mention-component> no.</p><p>Precio 45\u200b €, &#x202e;uno\u2028dos</p>`;
  assert.equal((await company.prepare(agent, { item: PIECE, copies: [{ client: b, replace: [{ text: "45 €", with: "4\u200b7 €" }, { text: "Alameda", with: "Benimar" }] }] })).status, 200);
  // The page is of the company that is open now, so it is brought when there is one.
  const { changeRows } = await import("../public/_frame/v1/proposals-model.js"), [one] = await lists(), [row] = changeRows({ proposals: [one] }), [part] = one.parts;
  assert.equal(part.text, `Mira la carpeta de Benimar (${folder}), https://bien.example.test (https://drive.example.test/b) y https://drive.example.test/c.\n\n@Lucía lo revisa, y no.\nPrecio 47 €, uno dos`);
  assert.equal(row.list.parts[0].text, part.text, "the page shows it as it is");
  assert.ok(part.without.some(({ kind, count }) => kind === "mentions" && count === 1), "who is not there is not mentioned, and it is said");
  assert.equal((await decide(member, one, "approve")).status, 200);
  assert.deepEqual((await until(ended)).parts.map(({ outcome }) => outcome), [["done", "done", "done", "done"]]);
  const there = made(cafe);
  assert.deepEqual([there.map(({ name }) => name), part.items.map(({ title }) => title)], Array(2).fill(row.list.parts[0].items.map(({ title }) => title)), "the same in Plane, in the answer and on the page");
  assert.equal(there[0].name, "Cartel de otoño XYZ ya");
  // Everything that Plane was given and is not a word: each address and each account has been read.
  const [{ description_html: html }] = there, said = [...html.matchAll(/="([^"]*)"/g)].map(([, value]) => value.replaceAll("&amp;", "&")).filter((value) => value !== "user_mention");
  assert.deepEqual(said, [folder, "https://drive.example.test/b", "https://drive.example.test/c", ownerThere]);
  assert.doesNotMatch(html, /[^\P{C}\n]/u);
});

const BOTH = [{ client: "Cubiertas Benimar" }, { client: "Canalones Cierzo" }];
const ended = ({ state }) => state === "ended", outcomes = (one) => one.parts.map(({ state, reason, made, outcome }) => [state, reason, made, outcome]);

test("a yes is only for what was on the screen, and what changes in Plane afterwards is not created", { timeout: 90_000 }, async (t) => {
  const { company, owner, member, b, c, agent, lists, decide, made, until } = await agency(t, start), { plane } = company;
  const ready = async () => { const said = await company.prepare(agent, { item: PIECE, copies: [{ client: b }, { client: c }] }); assert.equal(said.status, 200, JSON.stringify(said.body)); return (await lists())[0]; };
  const old = await ready();
  assert.equal((await owner.api(`/api/admin/client-registry/${b}`, "PATCH", { name: "Cubiertas Benimar y Cía", version: 1 })).status, 200);
  assert.deepEqual([(await decide(member, old, "approve")).status, (await decide(member, { ...old, seen: undefined }, "approve")).status], [409, 400]);
  const [now] = await lists();
  assert.deepEqual([now.state, now.parts[0].client.name, now.seen === old.seen], ["prepared", "Cubiertas Benimar y Cía", false], "it waits, and shows what there is");
  assert.equal((await decide(member, now, "discard")).status, 200);
  // The title of a piece, its text, a new step: each of them is something that was not read. Three pieces, and each one changes in one way.
  const { tasks } = plane.projects[bookshop], others_ = [60, 61, 62].map((n) => ({ ...tasks[0], id: uuid(7, n), name: "Pieza " + n, created: n }));
  tasks.push(...others_);
  for (const { id } of others_) assert.equal((await company.prepare(agent, { item: `${bookshop}.${id}`, copies: [{ client: b }] })).status, 200);
  others_[0].name = "Cartel de invierno";
  others_[1].description_html = others_[1].description_html.replace("39", "29");
  tasks.push({ ...tasks[1], id: uuid(7, 90), parent: others_[2].id, name: "Paso nuevo", created: 90 });
  for (const one of await lists()) assert.equal((await decide(member, one, "approve")).status, 200);
  for (const _ of others_) {
    const over = await until(ended);
    assert.deepEqual(outcomes(over), [["stopped", "changed", 0, ["none"]]]);
    assert.equal((await decide(member, over, "read")).status, 200);
  }
  assert.deepEqual([made(cafe), made(workshop), plane.asked.some(({ method }) => method !== "GET")], [[], [], false]);
  // What an agent may ask with the key of its person in a minute runs out. It is told that, and not that nobody knows what happened.
  let said;
  for (let n = 0; n < 6 && said?.status !== 429; n++) {
    said = await company.prepare(agent, { item: PIECE, copies: [{ client: c, title: "Vez " + n }] });
    for (const one of await lists()) await decide(member, one, "discard");
  }
  assert.deepEqual(said, { status: 429, body: { error: { code: "try_later" } } });
});

test("cut half way it goes on by itself, each task is there once, and meanwhile it says why it waits", { timeout: 120_000 }, async (t) => {
  const { company, member, wire, agent, lists, decide, made, until } = await agency(t, start), { plane } = company;
  const yes = async (copies) => { const said = await company.prepare(agent, { item: PIECE, copies }); assert.equal(said.status, 200, JSON.stringify(said.body)); const [one] = await lists(); assert.equal((await decide(member, one, "approve")).status, 200); };
  const read = async () => decide(member, (await lists())[0], "read"), names = (project) => made(project).map(({ name }) => name), four = ["Cartel de otoño", "Guion · Cartel de otoño", "Diseño · Cartel de otoño", "Revisión · Cartel de otoño"];
  // Plane creates the first one and the third one and nobody hears it, and the portal does not hear the program either.
  let posts = 0, unheard = 0;
  plane.fault = ({ method }) => (method === "POST" && [1, 3].includes(++posts) ? "lost" : null);
  wire.gateway = async (url, options) => { const answer = await fetch(url, options); if (url.endsWith("/aprobada") && ++unheard === 2) { await answer.arrayBuffer(); throw new TypeError("terminated"); } return answer; };
  await yes(BOTH.slice(0, 1));
  assert.deepEqual(outcomes(await until(ended, member, 60_000)), [["done", null, 4, Array(4).fill("done")]]);
  assert.deepEqual([names(cafe), unheard > 2], [four, true]);
  await read();
  // Plane does not answer at all, and then the key of its person stops working. Nobody has to say yes again.
  wire.gateway = null;
  plane.fault = () => null;
  assert.equal((await company.prepare(agent, { item: PIECE, copies: BOTH.slice(1) })).status, 200);
  plane.fault = () => 503;
  assert.equal((await decide(member, (await lists())[0], "approve")).status, 200);
  const waits = await until(({ parts: [one] }) => one.reason === "unavailable");
  assert.deepEqual([waits.state, waits.parts[0].state, names(workshop)], ["approved", "waiting", []]);
  plane.fault = () => null;
  plane.dead.add("plane_api_mateo");
  assert.equal((await until(({ parts: [one] }) => one.reason === "no_key")).state, "approved");
  plane.dead.clear();
  people[1].key = "plane_api_mateo_2";
  try {
    assert.ok([200, 201].includes((await member.api("/api/tareas/_key/me", "PUT", { key: people[1].key })).status));
    assert.deepEqual(outcomes(await until(ended, member, 60_000)), [["done", null, 4, Array(4).fill("done")]]);
  } finally { people[1].key = "plane_api_mateo"; }
  assert.deepEqual(names(workshop), four);
});

test("the portal dies while Plane is creating the second task, and the one that opens afterwards finishes, each task once", { timeout: 120_000 }, async (t) => {
  const { Proposals } = await import("../src/proposals.mjs"), born = t.mock.method(Proposals.prototype, "follow");
  const { company, member, agent, lists, decide, made, until } = await agency(t, start), { plane, db } = company, first = born.mock.calls[0].this;
  born.mock.restore();
  assert.equal((await company.prepare(agent, { item: PIECE, copies: BOTH })).status, 200);
  const second = new Proposals(first.reads, { hold: 0 });
  t.after(() => second.close());
  let posts = 0;
  plane.after = async ({ method }) => {
    if (method !== "POST" || ++posts !== 2) return;
    // Nothing that it had in memory is there any more, and it does not write anything else either. The doors ask the new one.
    const gone = async () => { throw new Error("the process is gone"); };
    first.db = { query: gone, run: gone, tx: gone };
    for (const name of ["me", "list"]) first[name] = (one) => second[name](one);
  };
  assert.equal((await decide(member, (await lists())[0], "approve")).status, 200);
  for (const end = Date.now() + 30_000; posts < 2 && Date.now() < end;) await new Promise((go) => setTimeout(go, 20));
  await first.settled();
  assert.ok(posts >= 2 && made(cafe).length < 4, "it was cut half way");
  assert.deepEqual((await db.query("SELECT state, outcome FROM oiksys_proposal_parts ORDER BY n")), Array(2).fill({ state: "waiting", outcome: null }));
  // Half a minute later: the part was still of the one that died.
  await second.follow();
  assert.equal((await db.query("SELECT 1 FROM oiksys_proposal_parts WHERE outcome IS NOT NULL")).length, 0);
  await db.run("UPDATE oiksys_proposal_parts SET next=0");
  await second.follow();
  assert.deepEqual(outcomes(await until(ended, member, 60_000)), Array(2).fill(["done", null, 4, Array(4).fill("done")]));
  assert.deepEqual([made(cafe).length, made(workshop).length], [4, 4]);
});

test("whoever loses the client or the agent half way creates nothing more, and what is there is said", { timeout: 120_000 }, async (t) => {
  const { company, owner, member, a, b, c, agent, set, lists, decide, made, until } = await agency(t, start), { plane } = company;
  const prepared = async () => { const said = await company.prepare(agent, { item: PIECE, copies: BOTH }); assert.equal(said.status, 200, JSON.stringify(said.body)); return (await lists())[0]; };
  /** Does something in the portal just when Plane receives the change number `n` of a project. */
  const at = (project, n, what) => { let seen = 0; plane.after = async (request) => { if (request.method === "POST" && request.project === project && ++seen === n) await what(); }; };
  const first = await prepared();
  // Before the yes it is as if it was not there, also for whoever had it on the screen.
  await set([grant(member.id, [a, b], "crear")]);
  assert.deepEqual([await lists(), (await decide(member, first, "approve")).status], [[], 404]);
  await set([grant(member.id, "*", "crear")]);
  // Half way: two of the second client are there. They still read it, so its name is said.
  at(workshop, 2, () => set([grant(member.id, [a, b], "crear")]));
  assert.equal((await decide(member, (await lists())[0], "approve")).status, 200);
  const half = await until(ended);
  assert.deepEqual([outcomes(half), half.parts[1].client.name], [[["done", null, 4, Array(4).fill("done")], ["stopped", "client", 2, ["done", "done", "none", "none"]]], "Canalones Cierzo"]);
  assert.deepEqual([made(cafe).length, made(workshop).length], [4, 2]);
  // Without the client at all, neither its name nor what was in it.
  await set([grant(member.id, [a, b])]);
  const [without] = await lists();
  assert.deepEqual([without.parts[1].client, without.parts[1].items, without.parts[1].text, without.parts[1].made, without.subject, JSON.stringify(without).includes("Cierzo")], [null, null, null, 2, null, false]);
  assert.equal((await decide(member, without, "read")).status, 200);
  await set([grant(member.id, "*"), grant(member.id, "*", "crear")]);
  // The agent is disconnected while its list is being done.
  const again = await prepared();
  at(cafe, 1, async () => { assert.equal((await member.api("/api/bff/v1/agents/" + agent.id, "DELETE")).status, 200); });
  assert.equal((await decide(member, again, "approve")).status, 200);
  assert.deepEqual(outcomes(await until(ended)), [["stopped", "access", 1, ["done", "none", "none", "none"]], ["stopped", "access", 0, Array(4).fill("none")]]);
  assert.deepEqual([made(cafe).length, made(workshop).length], [5, 2]);
  assert.equal((await company.prepare(agent, { item: PIECE, copies: BOTH })).status, 404);
  assert.deepEqual(await lists(owner), []);
});

test("while the company has the program off for agents nothing is prepared, approved or gone on with, and then it goes on by itself", { timeout: 120_000 }, async (t) => {
  const { company, owner, member, a, b, agent, set, lists, decide, made, until } = await agency(t, start), { plane } = company, url = "/api/admin/config", off = [409, "program_off"];
  const turn = async (enabled) => { const { version } = (await owner.api(url)).body; assert.equal((await owner.api(url, "PUT", { version, values: { ["agent_program." + APP]: enabled } })).status, 200); };
  const prepare = async (copies = BOTH) => { const { status, body } = await company.prepare(agent, { item: PIECE, copies }); return [status, body.error?.code ?? body.result]; }, answer = ({ status, body }) => [status, body.error?.code ?? body.result];
  assert.deepEqual(await prepare(), [200, "prepared"]);
  const [ready] = await lists();
  await turn(false);
  assert.deepEqual((await company.listReads(agent)).body, { operations: [], changes: [], disabled: ["Plane"],
    not_allowed: [{ app: "Inicio", purpose: "Leer lo que me espera en Inicio y qué ha pasado con lo que me preparó" }, { app: "Inicio", purpose: "Dejar en mi Inicio, solo para mí, lo que lee y espera mi respuesta" }, { app: "Búsqueda", purpose: "Buscar en OikSys lo mismo que encuentro yo" }] });
  // That it is off is only for whoever could do it.
  assert.deepEqual([await prepare([{ client: b }]), await prepare([{ client: "Nadie" }])], [off, [404, "not_found"]]);
  const [seen] = await lists();
  assert.deepEqual([seen.disabled, seen.seen === ready.seen, answer(await decide(member, seen, "approve"))], [true, true, off]);
  // Off when Plane has received two of the tasks. What was read is still what the yes was for.
  await turn(true);
  let posts = 0;
  plane.after = async ({ method }) => { if (method === "POST" && ++posts === 2) await turn(false); };
  assert.deepEqual(answer(await decide(member, ready, "approve")), [200, "approved"]);
  const waits = await until(({ parts: [one] }) => one.reason === "program_off");
  assert.deepEqual([waits.state, waits.disabled, posts, made(cafe).length + made(workshop).length], ["approved", undefined, 2, 2]);
  await turn(true);
  assert.deepEqual(outcomes(await until(ended, member, 60_000)), Array(2).fill(["done", null, 4, Array(4).fill("done")]));
  assert.deepEqual([posts, made(cafe).length, made(workshop).length], [8, 4, 4]);
  // Whoever loses it while it is off is told that, and not that it waits.
  await decide(member, (await lists())[0], "read");
  assert.deepEqual(await prepare([{ client: b, title: "Otra vez" }]), [200, "prepared"]);
  await turn(false);
  await set([grant(member.id, [a], "crear")]);
  assert.deepEqual([await lists(), answer(await decide(member, ready, "approve"))], [[], [404, "not_found"]]);
});

test("a client that they do not have, one that is not there and a name of two are the same answer, and nobody else says yes", { timeout: 90_000 }, async (t) => {
  const { company, wire, owner, member, a, b, c, agent, set, lists, decide, made } = await agency(t, start), { plane } = company;
  const ask = (copies, item = PIECE) => company.prepare(agent, { item, copies });
  await set([grant(member.id, [a, b]), grant(member.id, [a, b], "leer", "clientes")]);
  const twin = (await owner.api("/api/admin/client-registry", "POST", { name: "Cubiertas Benimar" })).body.id;
  await set([grant(member.id, [a, b, twin]), grant(member.id, [a, b, twin], "leer", "clientes")]);
  const asked = plane.asked.length, hidden = [await ask([{ client: "Canalones Cierzo" }]), await ask([{ client: c }]), await ask([{ client: "Nadie" }]), await ask([{ client: "Cubiertas Benimar" }]), await ask([{ client: "benimar" }]), await ask([{ client: "Cierzo" }]), await ask([{ client: "Benim" }]), await ask([{ client: b }], `${workshop}.${uuid(7, 50)}`), await ask([{ client: b }], `${uuid(3, 9)}.${uuid(7, 50)}`)];
  assert.deepEqual(hidden, Array(9).fill({ status: 404, body: { error: { code: "not_found" } } }));
  // One that they see and where they may not create is said, but not when another one is not theirs.
  await set([grant(member.id, [a, twin], "crear")]);
  assert.deepEqual([await ask([{ client: b }]), (await ask([{ client: c }, { client: b }])).status], [{ status: 409, body: { error: { code: "refused" }, reason: "no_permission", client: "Cubiertas Benimar" } }, 404]);
  await set([grant(member.id, "*", "crear")]);
  assert.equal(plane.asked.length, asked, "and Plane is not asked either");
  assert.equal((await ask([{ client: b }])).status, 200);
  const [one] = await lists(), pass = wire.pass, internal = "/internal/proposals/v1/prepare";
  // Whoever administers does not see it, does not decide it and does not learn that it is there.
  for (const decision of ["approve", "discard", "read"]) assert.equal((await decide(owner, one, decision)).status, 404);
  // Neither the pass of an agent nor the door of the connector says yes, and a session is not the connector.
  for (const [path, method] of [["/api/tareas/v1/aprobada", "POST"], ["/api/tareas/v1/hecha?id=" + one.id, "GET"], ["/api/tareas/v1/crear", "POST"], ["/api/tareas/v1/lista", "GET"]])
    assert.ok([401, 403].includes((await wire.gate(path, { method, headers: { "x-oiksys-identity": pass, "content-type": "application/json" }, ...(method === "POST" ? { body: "{}" } : {}) })).status), path);
  assert.ok([401, 403].includes((await fetch(company.address + "/api/bff/v1/proposals", { headers: { authorization: "Bearer " + "0".repeat(80) } })).status));
  assert.ok([401, 403, 404].includes((await member.api(internal, "POST", {})).status));
  for (const more of [{ decision: "approve" }, { seen: one.seen }]) assert.equal((await company.prepare({ ...agent, ...more }, { item: PIECE, copies: [{ client: b }], ...more })).status, 400);
  assert.deepEqual([(await member.api("/api/bff/v1/proposals", "POST", { id: one.id, decision: "approve", seen: one.seen }, { "x-csrf-token": "no" })).status, (await lists())[0].state, made(cafe)], [403, "prepared", []]);
});

test("«en ese, a 45»: the only price is changed without saying which one it was, and with none or with two nobody guesses", { timeout: 60_000 }, async (t) => {
  const { company, b, agent, lists } = await agency(t, start), [piece] = company.plane.projects[bookshop].tasks;
  const said = async (item, price) => { const { status, body: { result, reason } } = await company.prepare(agent, { item, copies: [{ client: b, replace: [{ with: price }] }] }); return [status, result ?? reason]; };
  assert.deepEqual([await said(PIECE, "45"), await said(`${bookshop}.${uuid(7, 54)}`, "45 €")], [[200, "prepared"], [409, "price_missing"]]);
  assert.equal((await lists())[0].parts[0].text, "Tejados desde 45 € el metro.");
  piece.description_html += "<p>Y con aislante, 59,50 €.</p>";
  assert.deepEqual(await said(PIECE, "44 €"), [409, "price_several"]);
});

test("until the company says which kinds of piece it has nobody copies, and nobody looks for the fault in a name", { timeout: 60_000 }, async (t) => {
  const { company, b, agent } = await agency(t, start), file = company.kinds();
  const said = async (client) => { const { status, body: { error, reason } } = await company.prepare(agent, { item: PIECE, copies: [{ client }] }); return [status, error?.code, reason]; };
  company.kinds(null);
  assert.deepEqual([await said(b), await said("Nadie")], [[409, "refused", "no_kinds"], [404, "not_found", undefined]]);
  company.kinds(() => { throw Error("kinds: it is not JSON"); });
  assert.deepEqual(await said(b), [409, "refused", "kinds_unreadable"]);
  company.kinds(file);
  assert.deepEqual(await said(b), [200, undefined, undefined]);
});

test("what cannot be prepared is said with its reason", { timeout: 90_000 }, async (t) => {
  const { company, owner, a, b, agent } = await agency(t, start), ask = (copies, item = PIECE) => company.prepare(agent, { item, copies });
  const none = (await owner.api("/api/admin/client-registry", "POST", { name: "Sin proyecto" })).body.id;
  const said = async (...o) => { const { status, body: { error, reason, field } } = await ask(...o); return [status, error.code, reason ?? field]; };
  for (const [copies, item, ...expected] of [
    [[{ client: b }], `${bookshop}.${uuid(7, 52)}`, 409, "refused", "not_theirs"], [[{ client: b }], `${bookshop}.${uuid(7, 999)}`, 409, "refused", "not_theirs"],
    [[{ client: a }], PIECE, 409, "refused", "same_client"], [[{ client: b }, { client: b }], PIECE, 409, "refused", "repeated"], [[{ client: b }], `${bookshop}.${uuid(7, 51)}`, 409, "refused", "is_a_step"], [[{ client: none }], PIECE, 409, "refused", "no_project"],
    [[{ client: b, replace: [{ text: "99 €", with: "1 €" }] }], PIECE, 409, "refused", "text_missing"], [[{ client: b, replace: [{ text: "desde 39 €", with: "a 1 €" }] }], PIECE, 409, "refused", "text_split"],
    [[{ client: b, replace: [{ with: "" }] }], PIECE, 400, "invalid_request", "copies.0.replace.0.with"],
    [[], PIECE, 400, "invalid_request", "copies"], [Array.from({ length: 11 }, () => ({ client: b })), PIECE, 400, "invalid_request", "copies"], [[{ client: b, due: "2027-02-30" }], PIECE, 400, "invalid_request", "copies.0.due"], [[{ client: b, who: "Lucía" }], PIECE, 400, "invalid_request", "copies.0.who"], [[{ client: b }], "x", 400, "invalid_request", "item"],
  ]) assert.deepEqual(await said(copies, item), expected);
  assert.equal(company.plane.asked.some(({ method }) => method !== "GET"), false);
});

// Apart from the one before: what an agent may ask of Plane in a minute has an end (way-out.mjs), and that one comes near it.
test("what waits already is not prepared twice", { timeout: 90_000 }, async (t) => {
  const { company, member, b, c, agent, lists, decide } = await agency(t, start), ask = (copies) => company.prepare(agent, { item: PIECE, copies });
  const said = async (...o) => { const { status, body: { error, reason } } = await ask(...o); return [status, error?.code, reason]; };
  assert.equal((await ask([{ client: b }])).status, 200);
  // The same one, also by its name or with the clients the other way round, waits already. How many fit is in appointment-proposals.test.mjs.
  assert.deepEqual(await said([{ client: "Cubiertas Benimar" }]), [409, "already_proposed", undefined]);
  for (const title of ["Uno", "Dos"]) assert.equal((await ask([{ client: b, title }])).status, 200);
  assert.deepEqual((await lists()).map(({ parts }) => parts[0].items[0].title), ["Cartel de otoño", "Uno", "Dos"]);
  assert.equal((await decide(member, (await lists())[0], "discard")).body.result, "discarded");
  assert.equal((await ask([{ client: c }])).status, 200);
  // Nobody who has no key learns less: it is said to its person, and nothing is asked with the key of somebody else.
  company.plane.dead.add("plane_api_mateo");
  await decide(member, (await lists())[0], "discard");
  assert.deepEqual(await said([{ client: b, title: "Tres" }]), [409, "refused", "no_key"]);
});
