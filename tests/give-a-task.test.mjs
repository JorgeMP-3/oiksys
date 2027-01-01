// Giving somebody a task with one yes (docs/contracts/oiksys-proposals-v1.md, «Giving somebody a task»): the agent of Mateo prepares it, he reads in Inicio
// what, for whom, for which client and by when, corrects the words if he wants, and it is in Plane once, made by him. The portal, Tareas, its way out and
// an invented Plane are the real ones of an installation.
import assert from "node:assert/strict";
import test from "node:test";
import { agency, at, colleagues, GIVE, grant, people, projects, stranger, workshop } from "../test-support/agency.mjs";
import { bookshop, cafe, companyWithTasks, memberThere, ownerThere } from "../test-support/company-with-tasks.mjs";
import { task, uuid } from "../test-support/invented-plane.mjs";

const start = await companyWithTasks({ after: (fn) => test.after(fn) }), limit = { timeout: 120_000 };
const LIST = "/api/bff/v1/proposals", B = "Cubiertas Benimar", ended = ({ state }) => state === "ended";
const outcomes = (one) => one.parts.map(({ state, reason, outcome }) => [state, reason, outcome]);

/** The agency with both of them connected to Plane. `give(more)`: what the agent of Mateo is answered when it prepares one for Lucía. `yes(words)`: he says yes to the last one, with these words or as it is. */
async function open(t, options = {}) {
  const all = await agency(t, start, options), { company, member, owner, agent, lists, connect } = all, { plane } = company;
  const hers = await connect(owner, people[0]);
  const give = async (more = {}, who = agent) => {
    const { status, body } = await company.prepare(who, { client: B, to: "Lucía Roble", title: "Enviar el presupuesto", due: "2027-01-08", ...more }, GIVE);
    return status === 200 ? body : [status, body.error?.code, body.reason ?? body.field ?? null].filter(Boolean).join(" ");
  };
  const waits = async (who = member) => (await lists(who)).findLast(({ state }) => state === "prepared");
  const yes = async ({ title, text, ...more } = {}, one = null, who = member) => { const it = one ?? await waits(who); return (await who.api(LIST, "POST", { id: it.id, decision: "approve", seen: it.seen, ...(title === undefined ? {} : { subject: title }), ...(text === undefined ? {} : { text }), ...more })).status; };
  const over = async (one, who = member) => { for (const end = Date.now() + 60_000; ;) { const it = (await lists(who)).find(({ id }) => id === one.id); if (ended(it)) return it; if (Date.now() > end) assert.fail(JSON.stringify(it)); await new Promise((go) => setTimeout(go, 60)); } };
  const read = async () => { for (const one of (await lists()).filter(ended)) assert.equal((await member.api(LIST, "POST", { id: one.id, decision: "read" })).status, 200); };
  const sent = () => plane.asked.filter(({ method }) => method !== "GET");
  return { ...all, hers, plane, give, waits, yes, over, read, sent };
}

test("a task for somebody else is read whole, corrected and made once, in the name of whoever says yes", limit, async (t) => {
  const { company, owner, member, b, agent, give, waits, yes, over, made, sent, lists } = await open(t);
  const { changes } = (await company.listReads(agent)).body, card = changes.find(({ id }) => id === GIVE);
  assert.deepEqual([card.app, Object.keys(card.input)], ["Tareas", ["client", "to", "title", "due", "text", "same_title"]]);
  // By part of the names, as a person says them. The agent hears of nobody.
  const { id, ...prepared } = await give({ client: "Benimar", to: "lucia", text: "Con el alero nuevo.\nY sin la chapa." });
  assert.deepEqual({ ...prepared, until: null },
    { result: "prepared", operation: GIVE, subject: "Enviar el presupuesto", things: 1, until: null, clients: [{ name: B, things: 1, without: false }] });
  assert.equal(sent().length, 0, "preparing changes nothing");
  const one = await waits(), [part] = one.parts;
  assert.equal(one.id, id);
  assert.deepEqual([one.words, one.leaves, one.undo, part.client, part.text, part.items], [{ title: 255, text: 500 }, "Plane", false, { id: b, name: B }, "Con el alero nuevo.\nY sin la chapa.",
    [{ title: "Enviar el presupuesto", who: [{ name: "Lucía Roble", id: owner.id, photo: null }], due: "2027-01-08", labels: [] }]]);
  assert.deepEqual([await lists(owner), (await owner.api(LIST, "POST", { id: one.id, decision: "approve", seen: one.seen })).status], [[], 404]);
  // What is made has the words that he leaves, and what is a sign for a page is only a sign.
  const both = await Promise.all([1, 2].map(() => yes({ title: "Enviar el presupuesto <b>final</b> & firmarlo", text: "Con el alero.\n\n<i>Sin</i> la chapa." }, one)));
  assert.deepEqual(both.sort(), [200, 404]);
  const it = await over(one);
  assert.deepEqual([outcomes(it), it.words, it.subject], [[["done", null, ["done"]]], undefined, "Enviar el presupuesto <b>final</b> & firmarlo"]);
  const [task_, ...more] = made(cafe);
  assert.deepEqual([more, task_.created_by, task_.assignees, task_.name, task_.target_date, task_.description_html, task_.labels],
    [[], memberThere, [ownerThere], "Enviar el presupuesto <b>final</b> & firmarlo", "2027-01-08", "<p>Con el alero.</p><p></p><p>&lt;i&gt;Sin&lt;/i&gt; la chapa.</p>", []]);
  assert.deepEqual(sent().map(({ method, key }) => [method, key]), [["POST", "plane_api_mateo"]]);
  // She has it as any other of hers, and it is not one of his.
  const list = async (who) => (await who.api("/api/tareas/v1/lista")).body.items.map(({ title, due }) => [title, due]);
  assert.deepEqual([(await list(owner)).filter(([title]) => title.startsWith("Enviar")), (await list(member)).filter(([title]) => title.startsWith("Enviar"))], [[["Enviar el presupuesto <b>final</b> & firmarlo", "2027-01-08"]], []]);
  const log = await company.db.query("SELECT event, receiver_id FROM oiksys_proposal_log WHERE operation=$1 AND part_id IS NOT NULL", [GIVE]);
  assert.deepEqual(log.map(({ event, receiver_id: id }) => [event, id]), [["done", owner.id]]);
  assert.equal((await member.api(LIST, "POST", { id: it.id, decision: "read" })).status, 200);
  assert.deepEqual((await company.db.query("SELECT body, shown, seals, people FROM oiksys_proposal_parts")).flatMap(Object.values).filter(Boolean), [], "no words are kept");
});

test("what cannot be is said before anything waits, the person last, and of what he does not see nothing", limit, async (t) => {
  const { company, owner, member, a, b, hers, plane, give, waits, set, sent } = await open(t), closed = task(90, { name: "Enviar el presupuesto", state: "Hecha", assignees: [ownerThere] });
  plane.projects[cafe].tasks.push(closed, task(91, { name: "en\u200bviar  el PRESUPUÉSTO.", assignees: [ownerThere] }));
  // One that is open there, of whoever it is, and that he sees in Plane. With the person who cannot have it, the same.
  assert.deepEqual([await give(), await give({ to: "Nadie Conocido" }), await give({ same_title: "Otra cosa" })], Array(3).fill("409 refused same_title"));
  plane.projects[cafe].tasks.at(-1).archived = true;
  assert.equal((await give()).result, "prepared", "one that Plane does not show him is as if there was none");
  plane.projects[cafe].tasks.at(-1).archived = false;
  assert.deepEqual([await give({ client: "Obrador Inventado", title: "Otra" }), await give({ to: "Nadie Conocido", title: "Otra" })], ["404 not_found", "404 not_found no_person"]);
  // The person is looked at last: with a client that he does not see, the answer is the one of the client.
  assert.equal(await give({ client: "Obrador Inventado", to: "Nadie Conocido", title: "Otra" }), "404 not_found");
  // Only he can want both, and he reads that there is another one.
  assert.equal((await give({ same_title: "Enviar el presupuesto", title: "Enviar el presupuesto", due: null })).result, "prepared");
  const two = await waits();
  assert.deepEqual([two.parts[0].items[0].notes, two.parts[0].items[0].due], [["Ya hay otra tarea abierta con ese nombre. Si dices que sí, habrá dos."], null]);
  // What is not as the card says.
  assert.deepEqual([await give({ title: "Dos\nlíneas" }), await give({ title: " " }), await give({ title: "x".repeat(256) }), await give({ text: "x".repeat(501) }), await give({ due: "2027-02-30" }), await give({ state: "Hecha" }), await give({ title: undefined })],
    ["title", "title", "title", "text", "due", "state", "title"].map((field) => "400 invalid_request " + field));
  // She sees that client and cannot be given anything there: out of its project in Plane, or without her account.
  plane.projects[cafe].left = [ownerThere];
  assert.equal(await give({ title: "Otra" }), "409 refused cannot_receive");
  plane.projects[cafe].left = [memberThere];
  assert.equal(await give({ title: "Otra" }), "409 refused outside");
  plane.projects[cafe].left = [];
  // Where he may not create, that he sees, it is said. And of a client that she does not see, she is nobody.
  await set([grant(member.id, [a], "crear")]);
  assert.equal(await give({ title: "Otra" }), "409 refused no_permission");
  await set([grant(member.id, "*", "crear"), grant(owner.id, [a])]);
  assert.equal(await give({ title: "Otra" }), "404 not_found no_person");
  assert.deepEqual([sent().length, Boolean(hers), Boolean(b), Boolean(company)], [0, true, true, true]);
});

test("«apúntame…» is a task for oneself, with no name or with their own, and after the yes it is in their tasks, made by them", limit, async (t) => {
  const { company, owner, member, b, give, waits, yes, over, made, sent, lists, read } = await open(t), own = { to: undefined, title: "Llamar a Cubiertas Benimar" };
  const { until, id: change, ...answer } = await give(own);
  assert.deepEqual([answer, typeof until, typeof change], [{ result: "prepared", operation: GIVE, for_you: true, subject: own.title, things: 1, clients: [{ name: B, things: 1, without: false }] }, "string", "string"]);
  // The same, said with his name in any way: it is already there, and it counts as no guess. More than the five that stop an agent.
  for (const to of ["Mateo Lino", "mateo", "LINO", "Matéo", "mateo lino", "Mateo"]) assert.equal(await give({ ...own, to }), "409 already_proposed", to);
  assert.equal(await give({ ...own, to: "Nadie Conocido" }), "404 not_found no_person", "and somebody else is still looked for");
  const one = await waits(), [part] = one.parts;
  assert.deepEqual([one.for_you, one.words, part.client, part.items], [true, { title: 255, text: 500 }, { id: b, name: B }, [{ title: own.title, who: [{ name: "Mateo Lino", id: member.id, photo: null }], due: "2027-01-08", labels: [] }]]);
  assert.deepEqual([await lists(owner), sent().length], [[], 0]);
  assert.equal(await yes({ title: "Llamar a Benimar", text: "" }, one), 200);
  const it = await over(one);
  assert.deepEqual([outcomes(it), it.for_you, it.subject], [[["done", null, ["done"]]], true, "Llamar a Benimar"]);
  assert.deepEqual(made(cafe).map((each) => [each.name, each.created_by, each.assignees, each.target_date]), [["Llamar a Benimar", memberThere, [memberThere], "2027-01-08"]]);
  assert.deepEqual(sent().map(({ method, key }) => [method, key]), [["POST", "plane_api_mateo"]]);
  const list = async (who) => (await who.api("/api/tareas/v1/lista")).body.items.filter(({ title }) => title.startsWith("Llamar")).map(({ title, due }) => [title, due]);
  assert.deepEqual([await list(member), await list(owner)], [[["Llamar a Benimar", "2027-01-08"]], []]);
  // What is kept of it is that it was his, and his record says so, without a name.
  const log = await company.db.query("SELECT event, receiver_id FROM oiksys_proposal_log WHERE operation=$1 AND part_id IS NOT NULL", [GIVE]);
  assert.deepEqual(log.map(({ event, receiver_id: id }) => [event, id]), [["done", member.id]]);
  await read();
  const { changes } = (await member.api("/api/bff/v1/agent-reads")).body, line = (changes.lines ?? changes).find(({ change }) => change === GIVE);
  assert.deepEqual([line.for_you, line.to, line.state], [true, undefined, "done"]);
});

test("for oneself too, what is missing is said before anything waits, and a client that is not theirs is as one that is not there", limit, async (t) => {
  const { company, member, a, b, plane, give, waits, yes, over, made, set, sent, join } = await open(t), own = (more = {}) => give({ to: undefined, title: "Llamar", ...more });
  // Of no client there is nothing to prepare.
  assert.deepEqual([await own({ client: undefined }), await own({ client: null }), await own({ client: " " })], Array(3).fill("400 invalid_request client"));
  // Out of that project of Plane, or there only to look.
  plane.projects[cafe].left = [memberThere];
  assert.equal(await own(), "409 refused outside");
  plane.projects[cafe].left = [];
  plane.projects[cafe].members[memberThere] = 5;
  assert.equal(await own(), "409 refused outside");
  plane.projects[cafe].members[memberThere] = 15;
  // One with that name, and then both if he wants them.
  plane.projects[cafe].tasks.push(task(92, { name: "Llamar", assignees: [ownerThere] }));
  assert.deepEqual([await own(), (await own({ same_title: "Llamar" })).for_you], ["409 refused same_title", true]);
  plane.projects[cafe].tasks.pop();
  // Without his account of Plane.
  const key = (method, body) => member.api("/api/tareas/_key/me", method, body).then(({ status }) => status);
  assert.equal(await key("DELETE"), 200);
  assert.equal(await own({ title: "Otra" }), "409 refused no_key");
  assert.equal(await key("PUT", { key: "plane_api_mateo" }), 200);
  // What he sees and where he may not create, and what he does not see, that is as if it was not there.
  await set([grant(member.id, [a], "crear")]);
  assert.equal(await own({ title: "Otra" }), "409 refused no_permission");
  await set([grant(member.id, [a]), grant(member.id, [a], "crear"), grant(member.id, [a], "leer", "clientes")]);
  assert.deepEqual([await own({ title: "Otra" }), await own({ title: "Otra", client: "Obrador Inventado" })], Array(2).fill("404 not_found"));
  await set([grant(member.id, "*"), grant(member.id, "*", "crear"), grant(member.id, "*", "leer", "clientes")]);
  // A colleague comes who is called as he is: that name is of nobody, so it is never taken for his. Without it, it is.
  const [twin] = colleagues("Mateo Lino");
  await join(twin, (id) => [grant(id, "*"), grant(id, "*", "leer", "clientes")]);
  assert.deepEqual([await own({ title: "Otra", to: "Mateo Lino" }), await own({ title: "Otra", to: "Mateo" })], Array(2).fill("404 not_found no_person"));
  // Between the reading and the yes he goes out of the project: nothing is made.
  assert.equal((await own({ title: "Medir el patio" })).for_you, true);
  const it = await waits();
  plane.projects[cafe].left = [memberThere];
  assert.equal(await yes({}, it), 200);
  assert.deepEqual([outcomes(await over(it)), made(cafe), sent().length, Boolean(company && b)], [[["stopped", "outside", ["none"]]], [], 0, true]);
});

/** The agency with some colleagues more. Luis has another client. Bea has this one, and no account in Tareas. Nora has it and can be given a task there. */
async function withColleagues(t) {
  const crew = colleagues("Luis Vega", "Bea Soto", "Nora Campos", "Hugo Rey", "Iria Paz", "Iria P\u0430z"), [luis, bea, free] = crew, whole = ["clientes", "context", "plane-tasks"];
  const all = await open(t, { people: [...people, ...crew.map(({ plane }) => plane)] }), { company, owner, member, a, b, agent, set, join } = all;
  const sees = (client, ...apps) => (id) => apps.map((app) => grant(id, client, "leer", app));
  const said = async (to) => { const { status, body } = await company.prepare(agent, { client: B, to, title: "Enviar el presupuesto" }, GIVE); return [status, body.reason ?? body.error?.code ?? body.result, body.instead]; };
  await join(luis, sees([a], ...whole), cafe);
  await join(bea, sees([b], ...whole));
  await join(free, sees([b], ...whole), cafe);
  /** Lucía and Mateo also see what is known of every client. */
  const known = () => set([owner, member].map(({ id }) => grant(id, "*", "leer", "context")));
  return { ...all, crew, sees, whole, said, known, can: [{ client: B, names: ["Nora Campos"], administer: ["Lucía Roble"], more: 0 }] };
}

test("who cannot have it is not the end: the agent is told who of the colleagues who see that client can, and nobody who leads to another no", limit, async (t) => {
  const { company, agent, b, join, crew, sees, whole, said, known, can } = await withColleagues(t), [, , , hugo, one, two] = crew;
  // Hugo could have it, and does not see what is known of the client. The last two are called alike.
  await join(hugo, sees([b], "clientes", "plane-tasks"), cafe);
  for (const same of [one, two]) await join(same, sees([b], ...whole), cafe);
  // Both lookalikes can receive it. Neither spelling can be suggested safely.
  can[0].more = 2;
  // Whoever asks does not see what is known of the clients either: it is said that it cannot be, and not who does.
  assert.deepEqual(await said("Nadie Conocido"), [404, "no_person", undefined]);
  await known();
  // The same of whoever does not see it as of a name of nobody: it does not say which. Of who sees it and cannot, it is said.
  assert.deepEqual([await said("Luis Vega"), await said("Nadie Conocido"), await said("Bea")], [[404, "no_person", can], [404, "no_person", can], [409, "cannot_receive", can]]);
  assert.doesNotMatch(JSON.stringify((await company.prepare(agent, { client: B, to: "Bea", title: "Otra" }, GIVE)).body), /@|\b[0-9a-f]{8}-/, "neither an identifier nor an address");
  assert.deepEqual(await said("Nora Campos"), [200, "prepared", undefined], "the one that it names can");
});

test("whom they can name is of this moment, is told to nobody who has lost the client, and what is not known is not said", limit, async (t) => {
  const { wire, member, a, b, agent, set, plane, crew, said, known, can } = await withColleagues(t), free = crew[2], only = (client) => [grant(member.id, client, "leer", "clientes")];
  await known();
  /** `change` happens once Tareas has answered, and may be of its answer. */
  const after = async (change) => { let once = true; wire.gateway = async (...o) => { const answer = await fetch(...o), body = await answer.json(); if (once && body.error) { once = false; await change(body); } return Response.json(body, { status: answer.status }); }; const answer = await said("Bea"); wire.gateway = undefined; return answer; };
  // Nora leaves the client, and then Mateo does.
  assert.deepEqual(await after(() => set([grant(free.id, [], "leer", "clientes")])), [409, "cannot_receive", [{ ...can[0], names: [] }]]);
  await set([grant(free.id, [b], "leer", "clientes")]);
  assert.deepEqual(await after(() => set(only([a]))), [404, "not_found", undefined]);
  await set(only("*"));
  // An agent that may not read what is known of the clients is not told of them this way either.
  agent.areas.context = "none";
  assert.deepEqual([await said("Bea"), await said("Luis Vega")], [[409, "cannot_receive", undefined], [404, "no_person", undefined]]);
  agent.areas.context = "read";
  // A Tareas of before says no more than its no, and one that says what is not so is as that one.
  for (const change of [(body) => { delete body.able; }, (body) => { body.able[0].client.id = a; }, (body) => { body.able[0].people.push("Nora"); }, (body) => { body.able = []; }])
    assert.deepEqual(await after(change), [409, "cannot_receive", undefined]);
  // Nobody can: that is known, and it is not the same.
  plane.projects[cafe].left = [ownerThere, free.plane.id];
  assert.deepEqual(await said("Bea"), [409, "cannot_receive", [{ client: B, names: [], administer: [], more: 0 }]]);
});

test("two that wait for the same make one, and another one with that name that nobody had read about stops it", limit, async (t) => {
  const { plane, give, waits, yes, over, made, read, member, lists } = await open(t);
  assert.equal((await give()).result, "prepared");
  assert.equal(await give(), "409 already_proposed");
  assert.equal((await give({ due: "2027-01-09" })).result, "prepared");
  // Both yeses at once. The first one reaches Plane, that takes its time and says nothing.
  let first = true;
  plane.fault = ({ method }) => { if (method !== "POST" || !first) return null; first = false; return "lost"; };
  const some = await lists();
  assert.deepEqual(await Promise.all(some.map((one) => yes({}, one))), [200, 200]);
  const ends = await Promise.all(some.map((one) => over(one)));
  assert.deepEqual(ends.map(outcomes).sort(), [[["done", null, ["done"]]], [["stopped", "same_title", ["none"]]]]);
  assert.equal(made(cafe).length, 1);
  await read();
  // He corrects the title, and with the new one there is another that he had not read about.
  plane.projects[cafe].tasks.push(task(92, { name: "Llamar al perito", assignees: [ownerThere] }));
  assert.equal((await give({ title: "Pedir la chapa" })).result, "prepared");
  const it = await waits();
  assert.equal(await yes({ title: "Llamar al perito", text: "" }), 200);
  assert.deepEqual([outcomes(await over(it)), made(cafe).length], [[["stopped", "same_title", ["none"]]], 1]);
  await read();
  // The signs at the end do not make another name: the agent asks once more.
  plane.projects[cafe].tasks.push(task(94, { name: "Migrar a C" }), task(95, { name: "Subir el 5" }));
  assert.deepEqual([await give({ title: "Migrar a C#" }), await give({ title: "Subir el 5%…" })], Array(2).fill("409 refused same_title"));
  // One that was there when he read it does not stop it, and there are two.
  assert.equal((await give({ title: "Llamar al perito", same_title: "llamar al perito" })).result, "prepared");
  const both = await waits();
  assert.equal(await yes(), 200);
  assert.deepEqual([outcomes(await over(both)), made(cafe).length, Boolean(member)], [[["done", null, ["done"]]], 2, true]);
});

test("two people who say yes at the same moment to the same task make one", limit, async (t) => {
  const { company, owner, member, hers, plane, give, waits, yes, over, made, connect, set } = await open(t);
  // A third one, of the team, who both can give it to.
  const { status } = await company.prepare(hers, { client: B, to: "Mateo Lino", title: "Medir la terraza" }, GIVE);
  assert.equal((await give({ title: "Medir la terraza", due: null })).result, "prepared");
  assert.equal(status, 200);
  plane.before = async ({ method }) => { if (method === "POST") await new Promise((go) => setTimeout(go, 400)); };
  const [mine, theirs] = [await waits(member), await waits(owner)];
  assert.deepEqual(await Promise.all([yes({}, mine, member), yes({}, theirs, owner)]), [200, 200]);
  const ends = await Promise.all([over(mine, member), over(theirs, owner)]);
  assert.deepEqual(ends.map(outcomes).sort(), [[["done", null, ["done"]]], [["stopped", "same_title", ["none"]]]]);
  assert.deepEqual([made(cafe).length, Boolean(connect && set)], [1, true]);
});

test("an answer that is lost, a cut and Tareas put back from an older copy make it once, and it is said", limit, async (t) => {
  const { company, plane, give, waits, yes, over, made, read, sent } = await open(t), { written } = company;
  const done = [[["done", null, ["done"]]]][0], one = async (title, way) => { assert.equal((await give({ title })).result, "prepared"); const it = await waits(); way(); assert.equal(await yes({}, it), 200); const last = await over(it); plane.fault = () => null; plane.after = () => {}; await read(); return outcomes(last); };
  // Plane saves it and nobody hears it.
  let times = 0;
  assert.deepEqual(await one("Primera", () => { plane.fault = ({ method }) => (method === "POST" && !times++ ? "lost" : null); }), done);
  // It is cut before it leaves.
  let cuts = 0;
  assert.deepEqual(await one("Segunda", () => { plane.fault = ({ query }) => (query.includes("state__group") && !cuts++ ? 503 : null); }), done);
  // What Tareas had written down is not there any more, and the answer neither.
  let back = 0;
  assert.deepEqual(await one("Tercera", () => { plane.fault = ({ method }) => { if (method !== "POST" || back++) return null; setTimeout(() => { for (const table of ["creations", "parts", "pieces"]) written.exec("DELETE FROM " + table); }, 200); return "lost"; }; }), done);
  assert.deepEqual([made(cafe).map(({ name }) => name), sent().length], [["Primera", "Segunda", "Tercera"], 3]);
  // Plane says no to it: nothing is there, and that is known.
  assert.deepEqual(await one("Cuarta", () => { plane.fault = ({ method }) => (method === "POST" ? 400 : null); }), [["stopped", "refused", ["none"]]]);
  assert.equal(made(cafe).length, 3);
});

test("what changes between the reading and the yes stops it, and nothing is made", { timeout: 200_000 }, async (t) => {
  const { company, wire, owner, member, a, plane, give, waits, yes, over, made, read, set, lists } = await open(t);
  /** Something happens when it is about to be done. */
  const meanwhile = async (change, back) => {
    assert.equal((await give()).result, "prepared");
    const it = await waits();
    let once = true;
    wire.gateway = async (url, options) => { if (url.endsWith("/aprobada") && once) { once = false; await change(); } return fetch(url, options); };
    assert.equal(await yes({}, it), 200);
    const last = await over(it);
    wire.gateway = undefined;
    await back(); await read();
    return outcomes(last)[0];
  };
  // She loses the client, or leaves the project in Plane only.
  assert.deepEqual(await meanwhile(() => set([grant(owner.id, [a])]), () => set([grant(owner.id, "*")])), ["stopped", "cannot_receive", ["none"]]);
  assert.deepEqual(await meanwhile(() => { plane.projects[cafe].left = [ownerThere]; }, () => { plane.projects[cafe].left = []; }), ["stopped", "cannot_receive", ["none"]]);
  // He is out of that project in Plane himself, or may only look there. To wait would not mend it.
  assert.deepEqual(await meanwhile(() => { plane.projects[cafe].left = [memberThere]; }, () => { plane.projects[cafe].left = []; }), ["stopped", "outside", ["none"]]);
  assert.deepEqual(await meanwhile(() => { plane.projects[cafe].members[memberThere] = 5; }, () => { plane.projects[cafe].members[memberThere] = 15; }), ["stopped", "outside", ["none"]]);
  // He may not create there any more.
  assert.deepEqual(await meanwhile(() => set([grant(member.id, [a], "crear")]), () => set([grant(member.id, "*", "crear")])), ["stopped", "client", ["none"]]);
  // Somebody makes one by hand with the same name.
  assert.deepEqual(await meanwhile(() => { plane.projects[cafe].tasks.push(task(93, { name: "Enviar el presupuesto" })); }, () => { plane.projects[cafe].tasks.pop(); }), ["stopped", "same_title", ["none"]]);
  // With another account in the middle it would not be made by who he was.
  plane.projects[cafe].members[stranger] = 15;
  assert.deepEqual(await meanwhile(async () => {
    assert.equal((await owner.api("/api/tareas/_key/people/" + member.id, "PUT", { account: "iria@example.test" })).status, 200);
    assert.equal((await member.api("/api/tareas/_key/me", "PUT", { key: "plane_api_iria" })).status, 200);
  }, () => {}), ["stopped", "changed", ["none"]]);
  assert.deepEqual([made(cafe), await lists(), Boolean(company)], [[], [], true]);
});

test("only the title and the text of one's own are corrected, both or none, and nothing that is not seen goes in", limit, async (t) => {
  const { company, agent, give, waits, yes, over, made, member } = await open(t, { projects: projects() });
  assert.equal((await give()).result, "prepared");
  const it = await waits(), post = async (more) => (await member.api(LIST, "POST", { id: it.id, decision: "approve", seen: it.seen, ...more })).status;
  assert.deepEqual([await post({ text: "Solo el texto" }), await post({ subject: "Solo el título" }), await post({ subject: "", text: "" }), await post({ subject: "Dos\nlíneas", text: "" }), await post({ subject: "x".repeat(256), text: "" }), await post({ subject: "Bien", text: "x".repeat(501) }), await post({ subject: "Bien\u202emal", text: "" }), await post({ subject: "Bien", text: "", everybody: true })], Array(8).fill(400));
  assert.deepEqual((await waits()).parts, it.parts);
  // An invisible space goes out by itself, and with no text there is none.
  assert.equal(await yes({ title: "Enviar\u200b el presupuesto ", text: "  " }), 200);
  assert.deepEqual([outcomes(await over(it)), made(cafe).map(({ name, description_html: html }) => [name, html])], [[["done", null, ["done"]]], [["Enviar el presupuesto", undefined]]]);
  // A copy has no words to correct.
  assert.equal((await company.prepare(agent, { item: at(bookshop, 50), copies: [{ client: "Cierzo" }] })).status, 200);
  assert.deepEqual([await yes({ title: "Otro cartel", text: "" }), made(workshop).length, uuid(3, 3) === workshop], [400, 0, true]);
});
