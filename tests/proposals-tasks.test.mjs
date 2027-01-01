// Finishing tasks and handing them over with one yes (docs/contracts/oiksys-proposals-v1.md): the agent of Mateo prepares them, he reads
// each one in Inicio and says yes once. The portal, Tareas, its way out and an invented Plane are the real ones of an installation.
import assert from "node:assert/strict";
import test from "node:test";
import { agency, APP, at, colleagues, COPY, FINISH, GIVE, grant, HAND, MOVE, people, PIECE, work } from "../test-support/agency.mjs";
import { bookshop, cafe, companyWithTasks, memberThere, ownerThere } from "../test-support/company-with-tasks.mjs";
import { stateId, uuid } from "../test-support/invented-plane.mjs";

const start = await companyWithTasks({ after: (fn) => test.after(fn) });
const ended = ({ state }) => state === "ended", done = stateId("Hecha");
const outcomes = (one) => one.parts.map(({ state, reason, outcome }) => [state, reason, outcome]);
const found = (plane, item) => { const [project, id] = item.split("."); return plane.projects[project].tasks.find((one) => one.id === id); };
const changes = (plane) => plane.asked.filter(({ method }) => method !== "GET");

test("three tasks of two clients are finished with one yes, each one once, and the one that has changed stops alone", { timeout: 120_000 }, async (t) => {
  const { company, member, owner, a, b, agent, lists, decide, until, set } = await agency(t, start, { projects: work() }), { plane } = company;
  assert.deepEqual((await company.listReads(agent)).body.changes.map(({ id }) => id).slice(1), [GIVE, FINISH, HAND, MOVE]);
  const items = [at(bookshop, 70), at(cafe, 80), at(bookshop, 71)], asked = await company.prepare(agent, { tasks: items.map((item) => ({ item })) }, FINISH);
  assert.equal(asked.status, 200, JSON.stringify(asked.body));
  assert.deepEqual({ ...asked.body, until: null }, { result: "prepared", id: asked.body.id, operation: FINISH, subject: "Medir el alero", things: 3, until: null, clients: [["Tejados Alameda", 1], ["Tejados Alameda", 1], ["Cubiertas Benimar", 1]].map(([name, things]) => ({ name, things, without: false })) });
  assert.equal(changes(plane).length, 0, "preparing changes nothing");
  const [one] = await lists();
  assert.deepEqual(one.parts.map(({ client, items: [item] }) => [client.id, item]), [[a, "Medir el alero", "2027-01-08", "P301-70"], [a, "Pedir la chapa", null, "P301-71"], [b, "Llamar al perito", null, "P302-80"]].map(([client, title, due, number]) => [client, { title, who: [], due, labels: [], notes: [number + " en Plane"] }]));
  assert.deepEqual([one.undo, one.yes_at, one.begins_at], [false, undefined, undefined]);
  assert.deepEqual([await lists(owner), (await decide(owner, one, "approve")).status], [[], 404]);
  // Somebody writes in one of them after he has read the list.
  Object.assign(found(plane, items[2]), { name: "Pedir la chapa y los clavos", updated_at: "2026-12-29T09:00:00.000000Z" });
  const both = await Promise.all([decide(member, one, "approve"), decide(member, one, "approve")]);
  assert.deepEqual(both.map(({ status }) => status).sort(), [200, 404]);
  const over = await until(ended);
  assert.deepEqual(outcomes(over), [["done", null, ["done"]], ["stopped", "changed", ["none"]], ["done", null, ["done"]]]);
  const cards = "/api/bff/v1/proposal-card", path = cards + "?id=" + one.id;
  const opened = await member.api(path);
  assert.equal(opened.body.decision, "yes");
  assert.deepEqual(opened.body.parts.map(({ client, items: [item] }) => [client.id, item.title, item.result]),
    [[a, "Medir el alero", "done"], [a, "Pedir la chapa", "none"], [b, "Llamar al perito", "done"]]);
  assert.equal((await owner.api(path)).status, 404, "even an administrator with both clients");
  assert.doesNotMatch(JSON.stringify((await owner.api("/api/admin/agent-reads")).body), /alero|chapa|perito/);
  await set([grant(member.id, [a])]);
  assert.deepEqual((await member.api(cards)).body.available, []);
  assert.equal((await member.api(path)).status, 404, "losing even one client closes the whole card");
  await set([grant(member.id, "*")]);
  assert.deepEqual((await member.api(path)).body, opened.body);
  await company.db.run("UPDATE oiksys_proposals SET ended=0 WHERE id=$1", [one.id]);
  assert.equal((await member.api(path)).status, 404, "one week, even before the next cleanup");
  assert.ok(Date.parse(over.yes_at) <= Date.parse(over.begins_at));
  assert.deepEqual(items.map((item) => found(plane, item).state), ["Hecha", "Hecha", "En curso"]);
  assert.deepEqual(changes(plane).map(({ method, key, text }) => [method, key, JSON.parse(text)]), Array(2).fill(["PATCH", "plane_api_mateo", { state: done }]));
  assert.equal((await decide(member, over, "read")).body.result, "read");
  const kept = await company.db.query("SELECT body, shown, seals, people FROM oiksys_proposal_parts");
  assert.deepEqual(kept.flatMap(Object.values).filter(Boolean), [], "no words are kept");
});

test("what cannot be finished or handed over is said, and what is not theirs is the same as what is not there", { timeout: 90_000 }, async (t) => {
  const { company, owner, member, a, agent, set, lists } = await agency(t, start, { projects: work() }), one = (item, to) => ({ item, ...(to ? { to } : {}) });
  const said = async (operation, ...tasks) => { const { status, body } = await company.prepare(agent, { tasks }, operation); return [status, body.error?.code, body.reason ?? null].join(" "); };
  assert.deepEqual([await said(FINISH, one(at(bookshop, 73))), await said(FINISH, one(at(bookshop, 999))), await said(FINISH, one(at(uuid(3, 9), 70))), await said(FINISH, one(at(cafe, 81))), await said(FINISH, one(at(bookshop, 70)), one(at(bookshop, 70)))],
    ["409 refused not_theirs", "409 refused not_theirs", "404 not_found ", "409 refused is_over", "409 refused repeated"]);
  // One that he shares: whoever hands it over would take it from the other one. And nobody receives what is already theirs, or without their account.
  assert.deepEqual([await said(HAND, one(at(bookshop, 72), "Lucía Roble")), await said(HAND, one(at(bookshop, 70), "Lucía Roble"))], ["409 refused shared", "409 refused cannot_receive"]);
  assert.equal(changes(company.plane).length, 0);
  // Without the permission nowhere there is no such change. Without it in one of the clients, that they see, it is said.
  await set([{ ...grant(member.id, [], "terminar"), clients: [] }]);
  assert.equal(await said(FINISH, one(at(bookshop, 70))), "404 not_found ");
  await set([grant(member.id, [a], "terminar")]);
  assert.deepEqual([await said(FINISH, one(at(bookshop, 70)), one(at(cafe, 80))), await said(FINISH, one(at(bookshop, 70)))], ["409 refused no_permission", "200  "]);
  // The permission is taken away from the one that waits, and it is not seen.
  await set([{ ...grant(member.id, [], "terminar"), clients: [] }]);
  assert.deepEqual(await lists(), []);
  assert.deepEqual(await lists(owner), []);
});

test("two tasks go to the person who was named, with their face, and stop if that person can no longer have them", { timeout: 120_000 }, async (t) => {
  const { company, wire, owner, member, a, b, agent, connect, set, lists, decide, until } = await agency(t, start, { projects: work() }), { plane } = company;
  await connect(owner, { email: "lucia@example.test", key: "plane_api_lucia" });
  // By part of the name, as a person says it. The agent does not get the name of anybody: only its person reads it.
  const asked = await company.prepare(agent, { tasks: [{ item: at(bookshop, 70), to: "lucia" }, { item: at(cafe, 80), to: "Lucía Roble" }] }, HAND);
  assert.equal(asked.status, 200, JSON.stringify(asked.body));
  assert.equal(JSON.stringify(asked.body).includes("Roble"), false);
  const [one] = await lists();
  assert.deepEqual(one.parts.map(({ client, items: [{ title, who }] }) => [client.id, title, who]), [[a, "Medir el alero"], [b, "Llamar al perito"]].map(([client, title]) => [client, title, [{ name: "Lucía Roble", id: owner.id, photo: null }]]));
  assert.deepEqual(one.parts.map(({ items: [item] }) => item.notes), [["P301-70 en Plane"], ["P302-80 en Plane"]]);
  // She loses the second client after the yes and before it leaves.
  wire.gateway = async (url, options) => { if (url.endsWith("/aprobada") && JSON.parse(options.body).do.item === at(cafe, 80)) await set([grant(owner.id, [a])]); return fetch(url, options); };
  assert.equal((await decide(member, one, "approve")).status, 200);
  const over = await until(ended);
  assert.deepEqual(outcomes(over), [["done", null, ["done"]], ["stopped", "cannot_receive", ["none"]]]);
  assert.deepEqual([found(plane, at(bookshop, 70)).assignees, found(plane, at(cafe, 80)).assignees], [[ownerThere], [memberThere]]);
  assert.deepEqual(changes(plane).map(({ method, key, text }) => [method, key, JSON.parse(text)]), [["PATCH", "plane_api_mateo", { assignees: [ownerThere] }]]);
  const log = await company.db.query("SELECT event, receiver_id FROM oiksys_proposal_log WHERE part_id IS NOT NULL ORDER BY id");
  assert.deepEqual(log.map(({ event, receiver_id: id }) => [event, id]), [["done", owner.id], ["stopped", owner.id]]);
});

test("a name is nobody when it is of two or looks like another, and an agent cannot go through the company by guessing", { timeout: 90_000 }, async (t) => {
  const { company, owner, agent, connect, lists } = await agency(t, start, { projects: work() }), tasks = (to) => ({ tasks: [{ item: at(bookshop, 70), to }] });
  await connect(owner, { email: "lucia@example.test", key: "plane_api_lucia" });
  const said = async (to) => { const { status, body } = await company.prepare(agent, tasks(to), HAND); return status === 200 ? "prepared" : body.error.code; };
  // Himself, a piece of a word, nobody, and the same letters of another alphabet.
  assert.deepEqual([await said("Mateo Lino"), await said("Luc"), await said("Nora"), await said("Lucía Rоble")], Array(4).fill("not_found"));
  // Somebody else comes to be called so that nobody could tell them apart on a screen.
  const other = uuid(4, 1);
  await company.db.run("INSERT INTO oiksys_users (id,status,created) VALUES ($1,'active',0)", [other]);
  await company.db.run("INSERT INTO identities (user_id,name,is_guest) VALUES ($1,'Lucia Roble',false)", [other]);
  assert.deepEqual([await said("Lucía Roble"), await said("Lucía Roble"), (await lists()).length], ["not_found", "too_many_names", 0]);
  // It is of that connection and for ten minutes, and the name that is of one alone works again.
  await company.db.run("UPDATE oiksys_handover_attempts SET at=at-600001");
  await company.db.run("UPDATE identities SET name='Bruno Vera' WHERE user_id=$1", [other]);
  assert.deepEqual([await said("Lucía"), (await lists()).length], ["prepared", 1]);
  // She is called another way after it was prepared: it is not what he would read.
  await company.db.run("UPDATE identities SET name='Lucía Robles' WHERE user_id=$1", [owner.id]);
  assert.deepEqual(await lists(), []);
});

test("what is refused of a task, or because there is no room, is the same for any name and counts none", { timeout: 90_000 }, async (t) => {
  const { company, owner, agent, connect } = await agency(t, start, { projects: work() }), { plane } = company;
  await connect(owner, people[0]);
  const said = async (item, to) => { const before = plane.asked.length, { status, body } = await company.prepare(agent, { tasks: [{ item, to }] }, HAND); return [status, body.error?.code, body.reason ?? null, plane.asked.length - before].join(" "); };
  const counted = async () => (await company.db.query("SELECT count(*)::int AS n FROM oiksys_handover_attempts"))[0].n;
  // Of somebody else, not there, shared and finished: of Lucía, who could receive them, and of nobody. The same is asked of Plane.
  for (const [item, reason] of [[at(bookshop, 73), "not_theirs"], [at(bookshop, 999), "not_theirs"], [at(bookshop, 72), "shared"], [at(cafe, 81), "is_over"]]) {
    const [right, nobody] = [await said(item, "Lucía"), await said(item, "Rosa")];
    assert.match(right, new RegExp(`^409 refused ${reason} [1-9]$`));
    assert.equal(nobody, right);
  }
  // With the task right, a name of nobody is said as before.
  assert.equal(await counted(), 0);
  assert.match(await said(at(bookshop, 70), "Rosa"), /^404 not_found no_person [1-9]$/);
  assert.equal(await counted(), 1);
  for (const item of [at(bookshop, 70), at(bookshop, 71), at(cafe, 80)]) assert.equal((await company.prepare(agent, { tasks: [{ item }] }, FINISH)).status, 200);
  // Until ten wait: seven more as the last one.
  await company.db.query(`WITH more AS (INSERT INTO oiksys_proposals (id, person_id, connection_id, generation, program, grant_id, operation, digest, named, subject, made, result, mail_read_grant)
    SELECT gen_random_uuid(), person_id, connection_id, generation, program, grant_id, operation, md5(digest || n) || md5(n::text), named, subject, made, result, mail_read_grant
    FROM (SELECT * FROM oiksys_proposals WHERE result='prepared' ORDER BY made DESC LIMIT 1) last, generate_series(1, 7) n RETURNING id) SELECT count(*) FROM more`);
  for (const name of ["Lucía", "Rosa", "Roble", "Mateo"]) assert.equal(await said(at(bookshop, 70), name), "429 proposal_limit waiting_agent 0");
  assert.equal(await counted(), 1);
});

test("whom he can hand them over to is said of each client where somebody cannot have one, and of no other", { timeout: 90_000 }, async (t) => {
  const [free] = colleagues("Nora Campos"), { company, owner, member, a, b, agent, connect, set, join } = await agency(t, start, { projects: work(), people: [...people, free.plane] });
  await connect(owner, people[0]);
  await set([owner, member].map(({ id }) => grant(id, "*", "leer", "context")));
  // Lucía has only the first one, and Nora only the second.
  await set(["clientes", APP].map((app) => grant(owner.id, [a], "leer", app)));
  await join(free, (id) => ["clientes", "context", APP].map((app) => grant(id, [b], "leer", app)), cafe);
  const said = async (...tasks) => { const { body } = await company.prepare(agent, { tasks: tasks.map(([item, to]) => ({ item, to })) }, HAND); return [body.reason ?? body.result, body.instead]; };
  const first = { client: "Tejados Alameda", names: ["Lucía Roble"], administer: [], more: 0 }, second = { client: "Cubiertas Benimar", names: ["Nora Campos"], administer: [], more: 0 };
  assert.deepEqual(await said([at(bookshop, 70), "Lucía"], [at(cafe, 80), "Lucía"]), ["no_person", [second]]);
  const [reason, instead] = await said([at(bookshop, 70), "Nora"], [at(bookshop, 71), "Rosa"], [at(cafe, 80), "Lucía"]);
  assert.deepEqual([reason, instead.toSorted((one, other) => other.client.localeCompare(one.client))], ["no_person", [first, second]]);
  assert.deepEqual(await said([at(bookshop, 70), "Lucía"], [at(cafe, 80), "Nora"]), ["prepared", undefined]);
});

test("each name of nobody counts, also several in one call, and a right one never does", { timeout: 90_000 }, async (t) => {
  const { company, owner, member, agent, connect, set, a, b } = await agency(t, start, { projects: work() });
  const said = async (...tasks) => { const { status, body } = await company.prepare(agent, { tasks: tasks.map(([item, to]) => ({ item, to })) }, HAND); return [status, body.error?.code, body.reason ?? ""].join(" ").trim(); };
  const counted = async () => (await company.db.query("SELECT count(*)::int AS n FROM oiksys_handover_attempts"))[0].n;
  // Lucía is right and has not connected her account: whatever is answered of the task, her name is no guess.
  for (let n = 0; n < 6; n++) assert.equal(await said([at(bookshop, 70), "Lucía"]), "409 refused cannot_receive");
  assert.equal(await counted(), 0);
  await connect(owner, people[0]);
  // The one that is right does not count beside the others, and one that is said twice is one.
  await said([at(bookshop, 70), "Lucía"], [at(bookshop, 71), "Rosa"], [at(cafe, 80), "Rosa"]);
  assert.equal(await counted(), 1);
  // One that is right for a client that she sees, and not for the other one, is of nobody there.
  await set([grant(owner.id, [a])]);
  assert.deepEqual([await said([at(cafe, 80), "Lucía"]), await counted()], ["404 not_found no_person", 2]);
  assert.deepEqual([await said([at(bookshop, 70), "Olga"], [at(bookshop, 71), "Rita"], [at(cafe, 80), "Paz"]), await counted()], ["404 not_found no_person", 5]);
  assert.equal(await said([at(bookshop, 70), "Lucía"]), "429 too_many_names");
  await company.db.run("UPDATE oiksys_handover_attempts SET at=at-600001");
  assert.equal(await said([at(bookshop, 70), "Lucía"]), "200");
});

test("before finishing, its person reads that a task is of several people and which steps of a piece are open, and the agent does not", { timeout: 90_000 }, async (t) => {
  const { company, agent, lists } = await agency(t, start, { projects: work() }), { tasks } = company.plane.projects[bookshop], step = (n, name, more = {}) => ({ ...tasks.find(({ id }) => id === uuid(7, 51)), id: uuid(7, n), name, created: n, ...more });
  // One that is over, and one of another piece, that has more than fit.
  tasks.find(({ id }) => id === uuid(7, 52)).state = "Hecha";
  tasks.push(...Array.from({ length: 8 }, (_, n) => step(100 + n, `Foto ${n + 1}`, { parent: uuid(7, 71) })));
  const asked = await company.prepare(agent, { tasks: [PIECE, at(bookshop, 72), at(bookshop, 51), at(bookshop, 71), at(cafe, 80)].map((item) => ({ item })) }, FINISH);
  assert.equal(asked.status, 200, JSON.stringify(asked.body));
  assert.doesNotMatch(JSON.stringify(asked.body), /Revisión|varias|notes/);
  assert.deepEqual((await lists())[0].parts.map(({ items: [{ title, notes }] }) => [title, notes]), [["Cartel de otoño", ["P301-50 en Plane", "Pasos sin terminar: Guion y Revisión"]], ["Fotos de la obra", ["P301-72 en Plane", "Es de varias personas"]],
    ["Guion · Cartel de otoño", ["P301-51 en Plane"]], ["Pedir la chapa", ["P301-71 en Plane", "Pasos sin terminar: Foto 1, Foto 2, Foto 3, Foto 4, Foto 5 y 3 más"]], ["Llamar al perito", ["P302-80 en Plane"]]]);
  // What cannot be read is not taken for nothing.
  company.plane.fault = ({ path }) => (path.endsWith("/work-items/") ? 500 : null);
  assert.equal((await company.prepare(agent, { tasks: [{ item: at(bookshop, 70) }] }, FINISH)).status, 503);
  assert.equal((await lists()).length, 1);
});

test("whoever was taken out of the project only in Plane receives nothing, nor when they come back", { timeout: 90_000 }, async (t) => {
  const { company, owner, member, agent, connect, lists, decide, until } = await agency(t, start, { projects: work() }), { plane } = company;
  await connect(owner, people[0]);
  assert.equal((await company.prepare(agent, { tasks: [{ item: at(bookshop, 70), to: "Lucía" }, { item: at(cafe, 80), to: "Lucía" }] }, HAND)).status, 200);
  plane.projects[bookshop].left = [ownerThere];
  assert.equal((await decide(member, (await lists())[0], "approve")).status, 200);
  assert.deepEqual(outcomes(await until(ended)), [["stopped", "cannot_receive", ["none"]], ["done", null, ["done"]]]);
  plane.projects[bookshop].left = [];
  await new Promise((go) => setTimeout(go, 1500));
  assert.deepEqual([found(plane, at(bookshop, 70)).assignees, changes(plane).length], [[memberThere], 1]);
});

test("a change that Plane saves late is sent once, and does not close again what somebody opened", { timeout: 60_000 }, async (t) => {
  const { company, member, agent, lists, decide, until } = await agency(t, start, { projects: work() }), { plane } = company, item = at(bookshop, 70);
  let saved, n = 0;
  const first = new Promise((go) => { saved = go; });
  plane.before = async ({ method }) => { if (method === "PATCH" && ++n === 1) await new Promise((go) => setTimeout(go, 9000)); };
  plane.after = ({ method }) => { if (method === "PATCH" && found(plane, item).state === "Hecha") saved(); };
  assert.equal((await company.prepare(agent, { tasks: [{ item }] }, FINISH)).status, 200);
  assert.equal((await decide(member, (await lists())[0], "approve")).status, 200);
  assert.deepEqual(outcomes(await until(ended)), [["done", null, ["done"]]]);
  Object.assign(found(plane, item), { state: "En curso", updated_at: "2026-12-30T12:00:00.000000Z" });
  await first;
  await new Promise((go) => setTimeout(go, Math.max(0, n > 1 ? 4000 : 200)));
  assert.deepEqual([found(plane, item).state, n], ["En curso", 1]);
});

test("a reply that is lost is looked for and nothing is done twice, and somebody else's change after it is not undone", { timeout: 120_000 }, async (t) => {
  const { company, member, wire, agent, lists, decide, until } = await agency(t, start, { projects: work() }), { plane } = company;
  const yes = async (...items) => { const said = await company.prepare(agent, { tasks: items.map((item) => ({ item })) }, FINISH); assert.equal(said.status, 200, JSON.stringify(said.body)); assert.equal((await decide(member, (await lists())[0], "approve")).status, 200); };
  // Plane does it and nobody hears it. Then the portal does not hear the program.
  let lost = 0, unheard = 0;
  plane.fault = ({ method, path }) => (method === "PATCH" && ++lost === 1 ? "lost" : method === "GET" && path.includes(uuid(7, 70)) && lost === 1 && unheard === 0 ? 503 : null);
  wire.gateway = async (url, options) => { const answer = await fetch(url, options); if (url.endsWith("/aprobada") && ++unheard === 1) { await answer.arrayBuffer(); throw new TypeError("terminated"); } return answer; };
  await yes(at(bookshop, 70), at(bookshop, 71));
  assert.deepEqual(outcomes(await until(ended, member, 60_000)), Array(2).fill(["done", null, ["done"]]));
  assert.deepEqual([changes(plane).length, unheard > 2], [2, true]);
  await decide(member, (await lists())[0], "read");
  // The program did it and wrote it down, the portal did not hear it, and somebody opens the task again: it stays open.
  [lost, unheard, wire.gateway] = [0, 0, async (url, options) => { const answer = await fetch(url, options); if (url.endsWith("/aprobada") && ++unheard === 1) { await answer.arrayBuffer(); Object.assign(found(plane, at(cafe, 80)), { state: "En curso", updated_at: "2026-12-30T09:00:00.000000Z" }); throw new TypeError("terminated"); } return answer; }];
  plane.fault = () => null;
  await yes(at(cafe, 80));
  assert.deepEqual(outcomes(await until(ended)), [["done", null, ["done"]]]);
  assert.deepEqual([found(plane, at(cafe, 80)).state, changes(plane).length], ["En curso", 3]);
});

test("for some seconds a yes can be taken back from any page, and then it cannot", { timeout: 90_000 }, async (t) => {
  const { company, member, owner, agent, lists, decide, until } = await agency(t, start, { projects: work(), hold: 2500 }), { plane } = company;
  assert.equal((await company.prepare(agent, { tasks: [{ item: at(bookshop, 70) }] }, FINISH)).status, 200);
  const [one] = await lists();
  assert.equal((await decide(member, one, "undo")).status, 404, "there is nothing to take back yet");
  assert.equal((await decide(member, one, "approve")).status, 200);
  const [held] = await lists();
  assert.deepEqual([held.state, held.parts[0].state, Date.parse(held.begins_at) - Date.parse(held.yes_at)], ["approved", "waiting", 2500]);
  assert.equal((await decide(owner, one, "undo")).status, 404);
  const twice = await Promise.all([decide(member, one, "undo"), decide(member, one, "undo")]);
  assert.deepEqual(twice.map(({ status, body }) => [status, body.result ?? null]).sort(), [[200, "undone"], [404, null]]);
  const [again] = await lists();
  assert.deepEqual([again.state, again.parts, again.seen === one.seen, again.yes_at], ["prepared", one.parts, false, undefined]);
  const late = await decide(member, one, "approve");
  assert.deepEqual([late.status, late.body.error.code], [409, "changed"], "a yes from before it was taken back");
  await new Promise((go) => setTimeout(go, 3000));
  assert.deepEqual([changes(plane).length, (await lists())[0].state], [0, "prepared"], "nothing begins by itself");
  assert.equal((await decide(member, again, "approve")).status, 200);
  const over = await until(ended);
  assert.deepEqual([outcomes(over), found(plane, at(bookshop, 70)).state], [[["done", null, ["done"]]], "Hecha"]);
  assert.equal((await decide(member, over, "undo")).status, 404);
  assert.deepEqual((await company.db.query("SELECT event FROM oiksys_proposal_log WHERE part_id IS NULL ORDER BY id")).map(({ event }) => event), ["prepared", "approved", "undone", "approved", "ended"]);
});

/** Opens the agency where an `undo` that comes late can be tried, also to the portal that opens after this one. */
async function late(t) {
  const { Proposals } = await import("../src/proposals.mjs"), born = t.mock.method(Proposals.prototype, "follow");
  const all = await agency(t, start, { projects: work(), hold: 1000 }), { company, member, owner, agent, lists, decide } = all, first = born.mock.calls[0].this, url = "/api/admin/config";
  born.mock.restore();
  return { ...all,
    turn: async (enabled) => { const { version } = (await owner.api(url)).body; assert.equal((await owner.api(url, "PUT", { version, values: { ["agent_program." + APP]: enabled } })).status, 200); },
    yes: async (input, operation) => { const said = await company.prepare(agent, input, operation); assert.equal(said.status, 200, JSON.stringify(said.body)); const [one] = await lists(); assert.equal((await decide(member, one, "approve")).status, 200); return one; },
    begun: async (one, when) => {
      const { status, body } = await decide(member, one, "undo"), next = new Proposals(first.reads, { hold: 1000 });
      assert.deepEqual([status, body.error?.code, (await lists())[0].state], [409, "begun", "approved"], when);
      try { await assert.rejects(next.decide(member.id, { id: one.id, decision: "undo" }), { status: 409, code: "begun" }, when); } finally { await next.close(); }
    } };
}
test("a yes is not taken back when the program is turned off with a copy already there", { timeout: 90_000 }, async (t) => {
  const { company, member, b, made, until, turn, yes, begun } = await late(t);
  let posts = 0;
  company.plane.after = async ({ method }) => { if (method === "POST" && ++posts === 1) await turn(false); };
  const copy = await yes({ item: PIECE, copies: [{ client: b }] }, COPY);
  await until(({ parts: [one] }) => one.reason === "program_off");
  assert.equal(made(cafe).length, 1);
  await begun(copy, "off");
  await turn(true);
  await begun(copy, "on again");
  assert.deepEqual([outcomes(await until(ended, member, 60_000)), made(cafe).length], [[["done", null, Array(4).fill("done")]], 4]);
});
test("a yes is not taken back when Plane stops with two of the four tasks there", { timeout: 90_000 }, async (t) => {
  const { company, member, b, made, until, yes, begun } = await late(t);
  let posts = 0, down = true;
  company.plane.fault = ({ method }) => (down && method === "POST" && ++posts > 2 ? 503 : null);
  const half = await yes({ item: PIECE, copies: [{ client: b }] }, COPY);
  await until(({ parts: [one] }) => one.outcome?.includes("done"));
  await begun(half);
  down = false;
  assert.deepEqual([outcomes(await until(ended, member, 60_000)), made(cafe).length], [[["done", null, Array(4).fill("done")]], 4]);
});
test("a yes is not taken back when the task is already of somebody else and nobody heard it", { timeout: 90_000 }, async (t) => {
  const { company, wire, owner, member, connect, until, turn, yes, begun } = await late(t), { plane } = company;
  await connect(owner, people[0]);
  let asked = 0;
  wire.gateway = async (to, options) => { const answer = await fetch(to, options); if (to.endsWith("/aprobada") && ++asked === 1) { await answer.arrayBuffer(); await turn(false); throw new TypeError("terminated"); } return answer; };
  const hand = await yes({ tasks: [{ item: at(bookshop, 70), to: "Lucía" }] }, HAND);
  await until(({ parts: [one] }) => one.reason === "program_off");
  assert.deepEqual(found(plane, at(bookshop, 70)).assignees, [ownerThere]);
  await begun(hand, "off");
  await turn(true);
  await begun(hand, "on again");
  assert.deepEqual([outcomes(await until(ended, member, 60_000)), changes(plane).filter(({ method }) => method === "PATCH").length], [[["done", null, ["done"]]], 1]);
});
