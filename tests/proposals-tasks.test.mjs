// Finishing tasks and handing them over with one yes (docs/contracts/oiksys-proposals-v1.md): the agent of Mateo prepares them, he reads
// each one in Inicio and says yes once. The portal, Tareas, its way out and an invented Plane are the real ones of an installation.
import assert from "node:assert/strict";
import test from "node:test";
import { agency, FINISH, grant, HAND, projects, workshop } from "../test-support/agency.mjs";
import { bookshop, cafe, companyWithTasks, memberThere, ownerThere } from "../test-support/company-with-tasks.mjs";
import { stateId, task, uuid } from "../test-support/invented-plane.mjs";

const start = await companyWithTasks({ after: (fn) => test.after(fn) });
const at = (project, n) => `${project}.${uuid(7, n)}`, ended = ({ state }) => state === "ended", done = stateId("Hecha");
/** The projects of the agency with some tasks of Mateo: two in the first client, one that he shares there, and one in the second. */
function work() {
  const all = projects(), mine = (n, name, more = {}) => task(n, { name, assignees: [memberThere], state: "En curso", ...more });
  all[bookshop].tasks.push(mine(70, "Medir el alero", { target_date: "2027-01-08" }), mine(71, "Pedir la chapa"), mine(72, "Fotos de la obra", { assignees: [memberThere, ownerThere] }), task(73, { name: "De Lucía", assignees: [ownerThere] }));
  all[cafe].tasks.push(mine(80, "Llamar al perito"), mine(81, "Ya está", { state: "Hecha" }));
  return all;
}
const outcomes = (one) => one.parts.map(({ state, reason, outcome }) => [state, reason, outcome]);
const found = (plane, item) => { const [project, id] = item.split("."); return plane.projects[project].tasks.find((one) => one.id === id); };
const changes = (plane) => plane.asked.filter(({ method }) => method !== "GET");

test("three tasks of two clients are finished with one yes, each one once, and the one that has changed stops alone", { timeout: 120_000 }, async (t) => {
  const { company, member, owner, a, b, agent, lists, decide, until } = await agency(t, start, { projects: work() }), { plane } = company;
  assert.deepEqual((await company.listReads(agent)).body.changes.map(({ id }) => id).slice(1), [FINISH, HAND]);
  const items = [at(bookshop, 70), at(cafe, 80), at(bookshop, 71)], asked = await company.prepare(agent, { tasks: items.map((item) => ({ item })) }, FINISH);
  assert.equal(asked.status, 200, JSON.stringify(asked.body));
  assert.deepEqual({ ...asked.body, until: null }, { result: "prepared", operation: FINISH, subject: "Medir el alero", things: 3, until: null, clients: [["Tejados Alameda", 1], ["Tejados Alameda", 1], ["Cubiertas Benimar", 1]].map(([name, things]) => ({ name, things, without: false })) });
  assert.equal(changes(plane).length, 0, "preparing changes nothing");
  const [one] = await lists();
  assert.deepEqual(one.parts.map(({ client, items: [item] }) => [client.id, item]), [[a, "Medir el alero", "2027-01-08"], [a, "Pedir la chapa", null], [b, "Llamar al perito", null]].map(([client, title, due]) => [client, { title, who: [], due, labels: [] }]));
  assert.deepEqual([one.undo, one.yes_at, one.begins_at], [false, undefined, undefined]);
  assert.deepEqual([await lists(owner), (await decide(owner, one, "approve")).status], [[], 404]);
  // Somebody writes in one of them after he has read the list.
  Object.assign(found(plane, items[2]), { name: "Pedir la chapa y los clavos", updated_at: "2026-12-29T09:00:00.000000Z" });
  const both = await Promise.all([decide(member, one, "approve"), decide(member, one, "approve")]);
  assert.deepEqual(both.map(({ status }) => status).sort(), [200, 404]);
  const over = await until(ended);
  assert.deepEqual(outcomes(over), [["done", null, ["done"]], ["stopped", "changed", ["none"]], ["done", null, ["done"]]]);
  assert.ok(Date.parse(over.yes_at) <= Date.parse(over.begins_at));
  assert.deepEqual(items.map((item) => found(plane, item).state), ["Hecha", "Hecha", "En curso"]);
  assert.deepEqual(changes(plane).map(({ method, key, text }) => [method, key, JSON.parse(text)]), Array(2).fill(["PATCH", "plane_api_mateo", { state: done }]));
  assert.equal((await decide(member, over, "read")).body.result, "read");
  const kept = await company.db.query("SELECT body, shown, seals, people FROM oiksys_proposal_parts");
  assert.deepEqual(kept.flatMap(Object.values).filter(Boolean), [], "no words are kept");
});

test("what cannot be finished or handed over is said, and what is not theirs is not there", { timeout: 90_000 }, async (t) => {
  const { company, owner, member, a, agent, set, lists } = await agency(t, start, { projects: work() }), one = (item, to) => ({ item, ...(to ? { to } : {}) });
  const said = async (operation, ...tasks) => { const { status, body } = await company.prepare(agent, { tasks }, operation); return [status, body.error?.code, body.reason ?? null].join(" "); };
  assert.deepEqual([await said(FINISH, one(at(bookshop, 73))), await said(FINISH, one(at(bookshop, 999))), await said(FINISH, one(at(uuid(3, 9), 70))), await said(FINISH, one(at(cafe, 81))), await said(FINISH, one(at(bookshop, 70)), one(at(bookshop, 70)))],
    ["404 not_found ", "404 not_found ", "404 not_found ", "409 refused is_over", "409 refused repeated"]);
  // One that he shares: whoever hands it over would take it from the other one. And nobody receives what is already theirs, or without their account.
  assert.deepEqual([await said(HAND, one(at(bookshop, 72), "Lucía Roble")), await said(HAND, one(at(bookshop, 70), "Lucía Roble"))], ["409 refused shared", "409 refused cannot_receive"]);
  assert.equal(changes(company.plane).length, 0);
  // Without the permission in one of the clients, all of the list is the same answer.
  await set([{ ...grant(member.id, [], "terminar"), clients: [] }]);
  assert.equal(await said(FINISH, one(at(bookshop, 70))), "404 not_found ");
  await set([grant(member.id, [a], "terminar")]);
  assert.deepEqual([await said(FINISH, one(at(bookshop, 70)), one(at(cafe, 80))), await said(FINISH, one(at(bookshop, 70)))], ["404 not_found ", "200  "]);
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
  assert.deepEqual([again.state, again.seen, again.yes_at], ["prepared", one.seen, undefined]);
  await new Promise((go) => setTimeout(go, 3000));
  assert.deepEqual([changes(plane).length, (await lists())[0].state], [0, "prepared"], "nothing begins by itself");
  assert.equal((await decide(member, again, "approve")).status, 200);
  const over = await until(ended);
  assert.deepEqual([outcomes(over), found(plane, at(bookshop, 70)).state], [[["done", null, ["done"]]], "Hecha"]);
  assert.equal((await decide(member, over, "undo")).status, 404);
  assert.deepEqual((await company.db.query("SELECT event FROM oiksys_proposal_log WHERE part_id IS NULL ORDER BY id")).map(({ event }) => event), ["prepared", "approved", "undone", "approved", "ended"]);
});
